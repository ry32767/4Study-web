export const titles = {
  dashboard: "ダッシュボード",
  today: "今日の学習",
  inbox: "受信箱",
  goals: "目標",
  subjects: "教科別の演習",
  memory: "暗記シート",
  practice: "問題を解く",
  analysis: "学習の見取り図",
  test_records: "テストの記録",
  history: "学習の記録",
  author: "教材を作る",
  settings: "設定とデータ",
};

const sections = [
  ["計画", ["today", "goals", "inbox"]],
  ["学習", ["subjects", "author"]],
  ["振り返り", ["analysis", "test_records", "history"]],
];

export function routeUrl(tab, period = "today", worksheet = "", unit = 0) {
  const url = new URL(location.href);
  for (const key of ["view", "period", "worksheet", "unit"])
    url.searchParams.delete(key);
  if (tab !== "dashboard") url.searchParams.set("view", tab);
  if (tab === "today" && period !== "today")
    url.searchParams.set("period", period);
  if (tab === "memory" && worksheet)
    url.searchParams.set("worksheet", worksheet);
  if (tab === "memory" && worksheet && unit > 0)
    url.searchParams.set("unit", String(unit + 1));
  url.hash = "";
  return url.pathname + url.search;
}

export function readRoute() {
  const query = new URLSearchParams(location.search);
  const view = query.get("view");
  const worksheet = query.get("worksheet");
  return {
    tab: Object.hasOwn(titles, view)
      ? view
      : worksheet
        ? "memory"
        : "dashboard",
    planView: ["tomorrow", "week"].includes(query.get("period"))
      ? query.get("period")
      : "today",
    worksheet,
    unit: Math.max(0, Number(query.get("unit")) - 1),
  };
}

function navLink(key, label, selected) {
  return `<a href="${routeUrl(key)}" data-action="tab" data-tab="${key}" ${selected ? 'aria-current="page"' : ""}>${label}</a>`;
}

export function navigation(tab) {
  const selected = ["memory", "practice"].includes(tab) ? "subjects" : tab;
  const link = (key) => navLink(key, titles[key], key === selected);
  return `<aside class="sidebar"><div class="nav-head"><div class="brand"><span class="brand-mark" aria-hidden="true">4</span>4Study</div><button type="button" class="menu-toggle" aria-expanded="false" aria-controls="main-navigation" data-action="menu">メニュー</button></div>
    <nav id="main-navigation" aria-label="主なメニュー">${link("dashboard")}${sections.map(([title, keys]) => `<div class="nav-group"><p>${title}</p>${keys.map(link).join("")}</div>`).join("")}<div class="nav-group"><p>息抜き</p><a href="./games/index.html">ミニゲーム</a></div><div class="nav-settings">${link("settings")}</div></nav></aside>`;
}

export function exerciseNavigation(tab) {
  return `<nav class="exercise-nav" aria-label="学習方法">${navLink("subjects", "問題演習", tab === "subjects")}${navLink("memory", titles.memory, tab === "memory")}</nav>`;
}
