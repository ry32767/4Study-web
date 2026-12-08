import test from "node:test";
import assert from "node:assert/strict";
import "../public/games/bit-shift/questions.js";
const { TOPICS, GUIDE, createDeck, checkAnswer } = globalThis.BitQuestions;
const rng = (seed) => () =>
  (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
const bin = (s) => {
  const [a, b = ""] = s.split(".");
  return parseInt(a + b, 2) / 2 ** b.length;
};
const key = (q) => `${q.prompt}|${q.signal}`;
function verify(q) {
  const nums = (q.signal.match(/\d+/g) || []).map(Number);
  let expected;
  switch (q.skill) {
    case "normalize":
      expected = Math.log2(
        bin(q.signal.slice(0, -1)) / bin(q.prompt.match(/([01]+\.[01]+)₂/)[1]),
      );
      break;
    case "restore": {
      const [, m, e] = q.signal.match(/([01.]+)₂ × 2\^(-?\d+)/);
      expected = bin(m) * 2 ** Number(e);
      break;
    }
    case "align": {
      const [, m, e] = q.signal.match(/([01.]+)₂ × 2\^(-?\d+)/);
      expected =
        bin(m) * 2 ** (Number(e) - Number(q.prompt.match(/2\^(-?\d+)/)[1]));
      break;
    }
    case "float-add":
      expected = Number(q.signal.match(/2\^(-?\d+)/)[1]) + 1;
      break;
    case "float-arithmetic": {
      const p = [...q.signal.matchAll(/([01.]+)₂ × 2\^(-?\d+)/g)],
        val = (x) => bin(x[1]) * 2 ** Number(x[2]);
      expected =
        (val(p[0]) + (q.signal.includes(" − ") ? -1 : 1) * val(p[1])) /
        2 ** Number(q.prompt.match(/2\^(-?\d+)/)[1]);
      break;
    }
    case "ieee": {
      const [s, e, f] = q.signal.split(" | ");
      expected = q.prompt.includes("正なら")
        ? Number(s)
        : q.prompt.includes("指数")
          ? parseInt(e, 2) - 127
          : 1 + parseInt(f, 2) / 2 ** 23;
      break;
    }
    case "mask":
      expected = 256 - 2 ** (32 - nums.at(-1));
      break;
    case "cidr":
      expected = 32 - Math.log2(256 - nums.at(-1));
      break;
    case "hosts":
      expected =
        2 ** (32 - nums.at(-1)) - 2 - Number(q.prompt.includes("ルーター"));
      break;
    case "router-if":
    case "address": {
      const size = 2 ** (32 - nums[4]),
        start = Math.floor(nums[3] / size) * size,
        end = start + size - 1;
      expected =
        q.skill === "router-if"
          ? q.prompt.includes("割当可能な末尾")
            ? end - 1
            : start + 1
          : q.prompt.includes("ネットワーク")
            ? start
            : q.prompt.includes("ブロードキャスト")
              ? end
              : q.prompt.includes("範囲の先頭")
                ? start + 1
                : end - 1;
      break;
    }
    case "convert":
      expected = parseInt(q.signal, 2);
      break;
    case "add": {
      const [a, b] = q.signal.split("₂ + ");
      expected = parseInt(a, 2) + parseInt(b, 2);
      break;
    }
    case "shift":
      expected = (parseInt(q.signal.split(" ")[0], 2) << 1) & 255;
      break;
    case "complement":
      expected = 2 ** Number(q.prompt.match(/\d+/)[0]) - nums[0];
      break;
    default:
      assert.fail(q.skill);
  }
  assert.equal(
    q.entryKind.startsWith("binary") ? bin(q.answer) : Number(q.answer),
    expected,
    JSON.stringify(q),
  );
  assert.ok(checkAnswer(q, q.answer));
  for (const value of [
    "",
    "-",
    "1e0",
    "2.3.4",
    q.entryKind.startsWith("binary") ? "2" : String(expected + 1),
  ])
    assert.ok(!checkAnswer(q, value), `${key(q)}: ${value}`);
}
test("全技能の計算結果、入力形式と図解を照合", () => {
  const ids = new Set(GUIDE.map((g) => g.id)),
    seen = new Set();
  assert.equal(ids.size, GUIDE.length);
  for (const g of GUIDE)
    assert.ok(TOPICS[g.topic] && g.diagram.length && g.visual.length && g.text);
  for (const topic of [...Object.keys(TOPICS), "mix"])
    for (const level of ["easy", "normal", "hard"]) {
      const next = createDeck(topic, level, rng(47));
      for (let i = 0; i < 1800; i++) {
        const q = next();
        assert.ok(
          ids.has(q.skill) && q.prompt && q.signal && q.hint && q.explanation,
        );
        assert.equal(typeof q.answer, "string");
        verify(q);
        seen.add(q.skill);
      }
    }
  assert.deepEqual(seen, ids);
});
test("一巡内と巡回境界の重複を防ぎ、技能と分野を巡回", () => {
  for (const topic of [...Object.keys(TOPICS), "mix"])
    for (const level of ["easy", "normal", "hard"]) {
      const next = createDeck(topic, level, rng(4321)),
        seen = new Set();
      let previous,
        repeat = false;
      for (let i = 0; i < 3000; i++) {
        const q = next(),
          k = key(q);
        assert.notEqual(k, previous);
        previous = k;
        if (seen.has(k)) {
          repeat = true;
          break;
        }
        seen.add(k);
      }
      assert.ok(repeat && seen.size >= 20);
      const next2 = createDeck(topic, level, rng(99)),
        first = Array.from({ length: 9 }, next2);
      assert.ok(new Set(first.map((q) => q.skill)).size >= 3);
      if (topic === "mix")
        assert.equal(
          new Set(first.map((q) => GUIDE.find((g) => g.id === q.skill).topic))
            .size,
          3,
        );
    }
});
test("負数、等価表記と固定幅を判定", () => {
  const q = (skill, entryKind, answer) => ({ skill, entryKind, answer });
  assert.ok(checkAnswer(q("restore", "decimal", "-0.5"), "-0.50"));
  assert.ok(!checkAnswer(q("restore", "decimal", "0.5"), "-0.5"));
  assert.ok(checkAnswer(q("normalize", "integer", "-2"), "-02"));
  assert.ok(!checkAnswer(q("normalize", "integer", "2"), "-2"));
  assert.ok(checkAnswer(q("align", "binaryFraction", "0.110"), "0.11"));
  assert.ok(checkAnswer(q("add", "binary", "11"), "011"));
  assert.ok(!checkAnswer(q("shift", "binary", "00000110"), "110"));
  assert.ok(!checkAnswer(q("shift", "binary", "00000110"), "000001100"));
  assert.ok(!checkAnswer(q("add", "binary", "11"), "11.0"));
  assert.throws(() => createDeck("unknown", "easy"), RangeError);
  assert.throws(() => createDeck("ip", "other"), RangeError);
});

test("全角入力と小数の正確な等価判定", () => {
  const q = (skill, entryKind, answer) => ({ skill, entryKind, answer });
  assert.ok(checkAnswer(q("normalize", "integer", "-2"), "−２"));
  assert.ok(checkAnswer(q("normalize", "integer", "-2"), "－２"));
  assert.ok(checkAnswer(q("restore", "decimal", "0.5"), "．５００"));
  assert.ok(checkAnswer(q("restore", "decimal", "-0.5"), "−．５"));
  assert.ok(checkAnswer(q("restore", "decimal", "1"), "００１．００"));
  assert.ok(checkAnswer(q("restore", "decimal", "0"), "-0.000"));
  assert.ok(!checkAnswer(q("restore", "decimal", "1"), "1.000000000000000001"));
  assert.ok(
    !checkAnswer(q("restore", "decimal", "0.5"), ".500000000000000001"),
  );
  assert.ok(!checkAnswer(q("restore", "decimal", "0"), "."));
  assert.ok(checkAnswer(q("align", "binaryFraction", "0.101"), "．１０１０"));
  assert.ok(!checkAnswer(q("align", "binaryFraction", "0.101"), ".1011"));
  assert.ok(checkAnswer(q("shift", "binary", "00000110"), "０００００１１０"));
  assert.ok(!checkAnswer(q("shift", "binary", "00000110"), "１１０"));
});

test("上級IEEEの指数問題で負・ゼロ・正が出題される", () => {
  const next = createDeck("float", "hard", rng(123)),
    values = new Set();
  for (let i = 0; i < 500; i++) {
    const q = next();
    if (q.skill === "ieee" && q.prompt.includes("指数")) {
      verify(q);
      values.add(q.answer);
    }
  }
  assert.deepEqual(values, new Set(["-1", "0", "1"]));
});
