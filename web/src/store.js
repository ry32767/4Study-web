import { createClient } from "@supabase/supabase-js";
import { samples } from "./sample.js";
import {
  keyOf,
  SCHEMA_VERSION,
  selectDaily,
  validateQuestions,
} from "./core.js";
import { latestRecords } from "./planner.js";
import { validateTest } from "./school.js";

const DEMO_USER = "00000000-0000-4000-8000-000000000000";
const env = import.meta.env || {};
export const localEnabled = !!env.DEV && env.VITE_STUDY_MODE !== "cloud";
export const client =
  !localEnabled && env.VITE_SUPABASE_URL && env.VITE_SUPABASE_PUBLISHABLE_KEY
    ? createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, {
        global: {
          fetch: (input, options) =>
            fetch(input, {
              ...options,
              signal: options?.signal
                ? AbortSignal.any([options.signal, AbortSignal.timeout(12000)])
                : AbortSignal.timeout(12000),
            }),
        },
      })
    : null;
const LOCAL_USER = "00000000-0000-4000-8000-000000000001";
const tables = [
  "questions",
  "attempts",
  "activities",
  "daily_sets",
  "test_results",
  "recall_events",
  "study_records",
];
const empty = () => Object.fromEntries(tables.map((table) => [table, []]));
const firstLoad = ["questions", "attempts", "test_results", "study_records"];
function read(key, fallback) {
  const text = localStorage.getItem(key);
  if (text === null) return fallback;
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(
      "端末内の記録を読めません。保存領域を消去せず、データを確認してください。",
    );
  }
}
export class Store {
  constructor(user = null, connection = client, local = false) {
    this.user = user;
    this.connection = connection;
    this.local = local;
    this.owner = user?.id || (local ? LOCAL_USER : DEMO_USER);
    this.prefix = `four-study:v1:${connection ? new URL(connection.supabaseUrl).hostname : "local"}:${this.owner}`;
    this.data = empty();
    this.loaded = new Set();
    this.loading = new Map();
  }
  get demo() {
    return !this.user && !this.local;
  }
  get onDevice() {
    return !this.user;
  }
  get pending() {
    return this.onDevice ? [] : read(`${this.prefix}:queue`, []);
  }
  get conflicts() {
    return this.onDevice ? [] : read(`${this.prefix}:conflicts`, []);
  }
  privateValue(key, fallback) {
    return read(`${this.prefix}:${key}`, fallback);
  }
  write(key, value) {
    localStorage.setItem(`${this.prefix}:${key}`, JSON.stringify(value));
  }
  async lock(task) {
    // Web Locks serialize tabs on this origin; required for preserving the local outbox.
    if (!globalThis.navigator?.locks)
      throw new Error(
        "このブラウザでは安全な記録保存を利用できません。HTTPSまたはlocalhostで開いてください。",
      );
    return navigator.locks.request(this.prefix, task);
  }
  async load(selected = tables) {
    if (this.onDevice) {
      this.data = {
        ...empty(),
        questions: this.demo ? samples : [],
        ...this.privateValue("demo", {}),
      };
      return;
    }
    await Promise.all(selected.map((table) => this.loadTable(table)));
  }
  loadInitial(extra = []) {
    return this.load([...firstLoad, ...extra]);
  }
  ensure(selected = tables) {
    if (this.onDevice) return;
    const missing = selected.filter((table) => !this.loaded.has(table));
    if (missing.length) return this.load(missing);
  }
  refresh() {
    return this.load([...this.loaded]);
  }
  loadTable(table) {
    if (this.loading.has(table)) return this.loading.get(table);
    // Keep fetched data in this signed-in Store only.
    const previous = new Set(this.data[table]);
    const request = this.fetchRows(table)
      .then((rows) => {
        const key =
          table === "questions"
            ? keyOf
            : table === "daily_sets"
              ? (row) => row.day
              : (row) => row.id;
        const byKey = new Map(rows.map((row) => [key(row), row]));
        const added = this.data[table].filter((row) => !previous.has(row));
        for (const item of this.pending)
          if (item.table === table) added.push(...(item.rows ?? [item.row]));
        for (const row of added)
          if (!byKey.has(key(row))) byKey.set(key(row), row);
        this.data[table] = [...byKey.values()];
        this.loaded.add(table);
      })
      .finally(() => this.loading.delete(table));
    this.loading.set(table, request);
    return request;
  }
  async fetchRows(table) {
    const rows = [];
    for (let from = 0; ; from += 1000) {
      let query = this.connection
        .from(table)
        .select("*")
        .eq("user_id", this.owner)
        .order(table === "daily_sets" ? "day" : "id");
      if (table === "questions") query = query.order("version");
      const { data, error } = await query.range(from, from + 999);
      if (error)
        throw new Error(
          "記録を取得できません。接続とDB設定を確認してください。",
        );
      rows.push(...data);
      if (data.length < 1000) return rows;
    }
  }
  merge(table, row) {
    if (!this.data[table].some((r) => r.id === row.id))
      this.data[table].push(row);
  }
  persistDemo() {
    this.write("demo", this.data);
  }
  async record(table, row, options) {
    return this.recordBatch(table, [row], options);
  }
  async recordBatch(table, rows, { defer = false } = {}) {
    if (!rows.length) return;
    const owned = rows.map((row) => ({ ...row, user_id: this.owner }));
    await this.lock(() => {
      if (this.onDevice) {
        const latest = this.privateValue("demo", this.data);
        const existing = latest[table] ?? [];
        for (const row of owned) {
          if (table === "study_records") {
            const previous = latestRecords(existing, row.kind).find(
              (r) => r.record_key === row.record_key,
            );
            if (row.revision !== (previous?.revision ?? 0) + 1)
              throw new Error(
                "別のタブで更新されました。再読み込みして変更内容を確認してください。",
              );
          }
          if (table === "recall_events" && row.session_id) {
            const prior = existing.filter(
              (r) =>
                r.session_id === row.session_id &&
                r.question_id === row.question_id &&
                r.question_version === row.question_version &&
                r.blank_id === row.blank_id,
            );
            const active = prior.find(
              (r) =>
                r.result === "wrong" &&
                !prior.some((undo) => undo.supersedes === r.id),
            );
            if (
              (row.result === "wrong" && active) ||
              (row.result === "undo" && active?.id !== row.supersedes)
            )
              throw new Error(
                "別のタブで記録が変更されました。再読み込みしてください。",
              );
          }
        }
        const next = {
          ...this.data,
          ...latest,
          [table]: [
            ...existing,
            ...owned.filter((r) => !existing.some((e) => e.id === r.id)),
          ],
        };
        this.write("demo", next);
        this.data = next;
      } else {
        const queue = this.pending;
        if (
          !queue.some(
            (item) =>
              item.table === table &&
              owned.every((row) =>
                (item.rows ?? [item.row]).some(
                  (pending) => pending.id === row.id,
                ),
              ),
          )
        )
          queue.push({ table, rows: owned });
        this.write("queue", queue);
        for (const row of owned) this.merge(table, row);
      }
    });
    if (!defer) await this.flush();
  }
  async flush() {
    if (this.onDevice) return;
    const conflicts = new Set();
    if (!this.pending.length) return;
    await navigator.locks.request(`${this.prefix}:delivery`, async () => {
      const pending = this.pending;
      const attempts = pending
        .filter((item) => item.table === "attempts")
        .flatMap((item) => item.rows ?? [item.row]);
      const answers = attempts.filter((row) => !row.supersedes);
      for (let offset = 0; offset < answers.length; offset += 20)
        await this.deliver("attempts", answers.slice(offset, offset + 20));
      // A correction references an already delivered answer or correction.
      for (const row of attempts.filter((row) => row.supersedes))
        await this.deliver("attempts", [row], () => conflicts.add("attempts"));
      for (const item of pending) {
        if (item.table === "attempts") continue;
        await this.deliver(item.table, item.rows ?? [item.row], () => {
          conflicts.add(item.table);
        });
      }
    });
    if (conflicts.size) {
      await this.load([...conflicts]);
      throw new Error(
        "別端末の更新を取り込みました。変更案を見直してください。競合した入力は設定から書き出せます。",
      );
    }
  }
  async deliver(table, rows, onConflict) {
    const { error } = await this.connection
      .from(table)
      .upsert(rows.length === 1 ? rows[0] : rows, {
        onConflict: "user_id,id",
        ignoreDuplicates: true,
      });
    const ids = new Set(rows.map((row) => row.id));
    await this.lock(() => {
      const remove = () =>
        this.write(
          "queue",
          this.pending.flatMap((item) => {
            if (item.table !== table) return [item];
            const remaining = (item.rows ?? [item.row]).filter(
              (row) => !ids.has(row.id),
            );
            return remaining.length ? [{ table, rows: remaining }] : [];
          }),
        );
      if (
        error?.code === "23505" &&
        onConflict &&
        ["attempts", "study_records", "recall_events"].includes(table)
      ) {
        this.write("conflicts", [...this.conflicts, { table, rows }]);
        this.data[table] = this.data[table].filter((r) => !ids.has(r.id));
        remove();
        onConflict();
        return;
      }
      if (error)
        throw new Error(
          "端末には記録済みです。未同期のため、接続後に「同期」を押してください。",
        );
      remove();
    });
  }
  async saveStudy(kind, record_key, payload, base, options) {
    const previous = latestRecords(this.data.study_records, kind).find(
      (r) => r.record_key === record_key,
    );
    const revision = previous?.revision ?? 0;
    if (base !== undefined && base !== revision)
      throw new Error("計画の版が変わりました。差分を再確認してください。");
    const row = {
      id: crypto.randomUUID(),
      kind,
      record_key,
      revision: revision + 1,
      payload,
      created_at: new Date().toISOString(),
    };
    try {
      await this.record("study_records", row, options);
    } catch (error) {
      if (
        !this.pending.some(
          (item) =>
            item.table === "study_records" &&
            (item.rows ?? [item.row]).some((pending) => pending.id === row.id),
        )
      )
        throw error;
    }
    return row;
  }
  async classroomStatus(manual = null) {
    if (this.onDevice) return [];
    if (manual !== null) {
      const { error } = await this.connection.rpc("request_classroom", {
        p_manual: manual,
      });
      if (error)
        throw new Error(
          "Classroomの更新を依頼できませんでした。接続を確認してください。",
        );
    }
    const table = this.connection.from("classroom_requests");
    const { data, error } = await table
      .select("*")
      .eq("user_id", this.owner)
      .order("requested_at", { ascending: false })
      .limit(1);
    const success = await table
      .select("*")
      .eq("user_id", this.owner)
      .eq("status", "success")
      .order("finished_at", { ascending: false })
      .limit(1);
    if (error || success.error)
      throw new Error("Classroomの更新状況を取得できませんでした。");
    return [...data, ...success.data];
  }
  async plan(day, budget) {
    let plan = this.data.daily_sets.find((p) => p.day === day);
    if (plan) return plan;
    if (this.onDevice) {
      plan = {
        ...selectDaily(this.data.questions, this.data.attempts, day, budget),
        user_id: this.owner,
      };
      this.data.daily_sets.push(plan);
      this.persistDemo();
    } else {
      const { data, error } = await this.connection.rpc("get_daily_set", {
        p_budget: budget,
      });
      if (error)
        throw new Error(
          "今日の問題を作成できません。Supabaseの関数設定と接続を確認してください。",
        );
      plan = data;
      this.data.daily_sets.push(plan);
    }
    return plan;
  }
  async importQuestions(input) {
    const rows = validateQuestions(input);
    const contexts = new Map(
      [...this.data.questions, ...rows].map((q) => [`${q.id}@${q.version}`, q]),
    );
    for (const row of rows.filter((q) => q.context_ref)) {
      const target = contexts.get(row.context_ref);
      if (
        target?.status !== "verified" ||
        !Object.keys(target.shared_context ?? {}).length
      )
        throw new Error("参照先の確認済み共通本文または図が見つかりません。");
    }
    if (this.onDevice) {
      const keys = new Map(
        this.data.questions.map((q) => [`${q.id}@${q.version}`, q]),
      );
      for (const q of rows) {
        const k = `${q.id}@${q.version}`;
        if (
          keys.has(k) &&
          JSON.stringify(validateQuestions([keys.get(k)])[0]) !==
            JSON.stringify(q)
        )
          throw new Error(
            "既存の問題と同じID・版の内容が異なります。版を増やしてください。",
          );
      }
      for (const q of rows) keys.set(`${q.id}@${q.version}`, q);
      this.data.questions = [...keys.values()];
      this.persistDemo();
    } else {
      // RPC verifies identical duplicates and rejects changed versions atomically.
      const { error } = await this.connection.rpc("import_questions", {
        p_questions: rows,
      });
      if (error)
        throw new Error(
          "取り込みに失敗しました。既存版の変更や入力形式を確認してください。",
        );
      await this.load(["questions"]);
    }
    return rows.length;
  }
  async restoreDevice(input) {
    if (
      !this.local ||
      input?.schema_version !== SCHEMA_VERSION ||
      !Number.isInteger(input.pending_count) ||
      input.pending_count < 0
    )
      throw new Error("4Studyから書き出した記録JSONを選んでください。");
    const restored = empty();
    const questions = validateQuestions(input.questions);
    const keys = new Set(questions.map((q) => `${q.id}@${q.version}`));
    restored.questions = questions.map((q) => ({ ...q, user_id: this.owner }));
    const seen = new Set();
    for (const table of tables.filter((name) => name !== "questions")) {
      const rows = input[table] ?? [];
      if (!Array.isArray(rows) || rows.length > 200000)
        throw new Error("書き出しファイルの記録形式を確認してください。");
      restored[table] = rows.map((row) => {
        const id = row?.id ?? (table === "daily_sets" ? row?.day : null);
        if (!id || seen.has(`${table}:${id}`) || row.user_id !== input.user_id)
          throw new Error("記録IDの重複または所有者の不一致があります。");
        seen.add(`${table}:${id}`);
        if (
          ["attempts", "recall_events"].includes(table) &&
          !keys.has(`${row.question_id}@${row.question_version}`)
        )
          throw new Error("演習・暗記の参照先がファイルにありません。");
        if (
          table === "daily_sets" &&
          (!Array.isArray(row.items) ||
            row.items.some(
              (i) => !keys.has(`${i.question_id}@${i.question_version}`),
            ))
        )
          throw new Error("日次プランの参照先がファイルにありません。");
        if (table === "test_results") validateTest(row);
        if (
          table === "study_records" &&
          (!row.payload ||
            Array.isArray(row.payload) ||
            typeof row.record_key !== "string" ||
            !Number.isInteger(row.revision))
        )
          throw new Error("課題・計画の記録形式を確認してください。");
        return { ...row, user_id: this.owner };
      });
    }
    await this.lock(() => {
      const existing = this.privateValue("demo", {});
      if (
        tables.some(
          (table) =>
            existing[table]?.length &&
            !(
              table === "daily_sets" &&
              existing[table].every((p) => p.items?.length === 0)
            ),
        )
      )
        throw new Error(
          "入力済みの記録があります。復元には空の端末内領域を使ってください。",
        );
      this.write("demo", restored);
      this.data = restored;
    });
  }
  async export() {
    await this.ensure();
    return {
      schema_version: SCHEMA_VERSION,
      exported_at: new Date().toISOString(),
      user_id: this.owner,
      ...this.data,
      pending_count: this.pending.length,
    };
  }
}
