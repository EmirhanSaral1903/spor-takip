// Ekranların ortak parçaları. Metinler hep textContent ile yazılır; kayıtlardaki metin kod sayılmaz.
import { InputError, SHORT_DAYS, fmt, fmtInput, isoToTr, ordinal, parseNumber, shiftDay, shortDate, todayIso, weekBounds, weekday } from "./calc.js";

/** app.js doldurur: db, render(), show(sayfa, bölüm) */
export const app = {};

const SVG = "http://www.w3.org/2000/svg";
function fill(node, props, children) {
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key === "value" || key === "checked") node[key] = value;
    else if (key === "style") node.style.cssText = value;
    else node.setAttribute(key, value === true ? "" : value);
  }
  Element.prototype.append.call(node, ...children.flat(9).filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}
/** append'i koşullu parçaları ("koşul && öğe") ve dizileri kabul eden kapsayıcı. */
export function container(props) {
  const box = h("div", props);
  box.append = (...children) => { fill(box, null, children); };
  return box;
}
export const h = (tag, props, ...children) => fill(document.createElement(tag), props, children);
export const s = (tag, props, ...children) => fill(document.createElementNS(SVG, tag), props, children);

const ICONS = {
  home: "M3.5 11.5 12 4l8.5 7.5M6 10v10h12V10",
  barbell: "M8 12h8M8 6v12M16 6v12M4.5 8.5v7M19.5 8.5v7",
  food: "M7.5 4v16M4.5 4v4.5l3 2.5 3-2.5V4M17.5 20V4l-3 4v5h3",
  chart: "M4 4v16h16M7.5 15l4-4.5 3 2.5 5-6",
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4M9 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4",
  drop: "M12 3.5 7.2 10.6a6 6 0 1 0 9.6 0Z",
  steps: "M3.5 19.5H8v-5h4.5v-5H17v-5h3.5",
  pill: "M5.2 13.2l8-8a3.96 3.96 0 0 1 5.6 5.6l-8 8a3.96 3.96 0 0 1-5.6-5.6M9.2 9.2l5.6 5.6",
  save: "M12 4v11M7.5 10.5 12 15l4.5-4.5M4.5 16.5V20h15v-3.5",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4",
  dots: "M5 12h.01M12 12h.01M19 12h.01", close: "M6 6l12 12M18 6 6 18",
  left: "M14.5 5.5 8 12l6.5 6.5", right: "M9.5 5.5 16 12l-6.5 6.5", check: "m5 12.5 4.5 4.5L19 7.5",
  up: "M5.5 14.5 12 8l6.5 6.5", down: "M5.5 9.5 12 16l6.5-6.5", info: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 11v5M12 8h.01",
};
export const icon = (name) => s("svg", { class: "icon", viewBox: "0 0 24 24", "aria-hidden": "true",
  style: name === "dots" ? "stroke-width:3.4" : null }, s("path", { d: ICONS[name] }));

// ------------------------------------------------------------- bildirimler
let toastTimer;
export function toast(text, { seconds = 2.6, bad = false, action = null } = {}) {
  clearTimeout(toastTimer);
  const box = document.getElementById("toast");
  box.replaceChildren(h("div", { class: bad ? "bad" : null, onclick: action ?? (() => box.replaceChildren()) }, text));
  if (seconds) toastTimer = setTimeout(() => box.replaceChildren(), seconds * 1000);
}
/** Giriş hatalarını kullanıcıya gösterir, beklenmeyen hataları da gizlemez. */
export const guarded = (work) => async (...args) => {
  try { return await work(...args); } catch (error) {
    if (!(error instanceof InputError)) console.error(error);
    toast(error instanceof InputError ? error.message : `Bir sorun oldu: ${error.message}`, { bad: true, seconds: 5 });
    return undefined;
  }
};

// -------------------------------------------------------------- düğmeler
export const button = (text, onclick, kind = "", props = {}) =>
  h("button", { type: "button", class: `btn ${kind}`, onclick: guarded(onclick), ...props }, text);
export const link = (text, onclick) => h("button", { type: "button", class: "link", onclick: guarded(onclick) }, text);
export const round = (name, title, onclick, props = {}) =>
  h("button", { type: "button", class: "round", "aria-label": title, onclick: guarded(onclick), ...props }, icon(name));
export function segment(names, chosen, onpick, scroll = false) {
  const box = h("div", { class: `segment${scroll ? " scroll" : ""}`, role: "group" }, names.map((name) =>
    h("button", { type: "button", "aria-pressed": String(name === chosen), onclick: guarded(() => {
      for (const b of box.children) b.setAttribute("aria-pressed", String(b.textContent === name));
      return onpick(name);
    }) }, name)));
  return box;
}
export const select = (options, chosen, onpick, props = {}) =>
  h("select", { onchange: guarded((e) => onpick(e.target.value)), ...props }, options.map((o) => {
    const [value, text] = Array.isArray(o) ? o : [o, o];
    return h("option", { value, selected: String(value) === String(chosen) }, text);
  }));

/** Etiketli kutu. kind: "decimal" (virgüllü), "numeric" (tam sayı), "text" veya "date" */
export function field(label, value = "", kind = "text", props = {}) {
  const input = h("input", { type: kind === "date" ? "date" : "text", autocomplete: "off",
    inputmode: kind === "decimal" || kind === "numeric" ? kind : null, value, ...props });
  const box = h("label", { class: "field" }, h("span", {}, label), input);
  box.input = input;
  /** Sayıyı okur; sınırların dışındaysa anlaşılır hata verir. */
  box.number = (min, max, required = false) => parseNumber(input.value, label, { min, max, required, whole: kind === "numeric" });
  return box;
}
export const check = (label, checked, onchange) => h("label", { class: "check" },
  h("input", { type: "checkbox", checked, onchange: guarded((e) => onchange(e.target.checked)) }), h("span", {}, label));

// ---------------------------------------------------------- alt pencereler
const stack = [];
/** build(gövde, kapat) içeriği kurar. beforeClose false dönerse pencere açık kalır. */
export function sheet(title, build, { tall = false, menu = false, beforeClose = null } = {}) {
  const opener = document.activeElement;
  const body = container({ class: "sheet-body" });
  const close = async (force = false) => {
    if (force !== true && beforeClose && !(await beforeClose())) return;
    back.remove();
    stack.splice(stack.indexOf(entry), 1);
    inert();
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  };
  const heading = h("h2", {}, title);
  const box = h("section", { class: `sheet${tall ? " tall" : ""}${menu ? " menu" : ""}`, role: "dialog", "aria-modal": "true",
    "aria-label": title, tabindex: "-1" }, h("header", {}, heading, round("close", "Kapat", close)), body);
  const back = h("div", { class: "back", onclick: (e) => { if (e.target === back) guarded(close)(); } }, box);
  const entry = { back, close };
  stack.push(entry);
  document.getElementById("sheets").append(back);
  inert();
  build(body, () => close(true), heading);
  if (!box.contains(document.activeElement)) box.focus({ preventScroll: true });
  return entry;
}
function inert() {
  document.getElementById("app").inert = stack.length > 0;
  stack.forEach((entry, i) => { entry.back.inert = i < stack.length - 1; });
}
export function closeAll() { for (const entry of [...stack].reverse()) entry.close(true); }
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && stack.length) guarded(stack.at(-1).close)(); });

export const menu = (title, entries) => sheet(title, (body, close) => body.append(...entries.filter(Boolean)
  .map(([text, action, kind]) => button(text, () => { close(); return action(); }, kind ?? ""))), { menu: true });
export const more = (title, entries) => round("dots", title, () => menu(title, entries()));

export const confirm = (text, yes = "Devam et", danger = false) => new Promise((resolve) => {
  let answer = false;
  sheet("Emin misin?", (body, close) => {
    const pick = (value) => () => { answer = value; close(); resolve(value); };
    body.append(h("p", { style: "margin-bottom:16px;white-space:pre-line" }, text), h("div", { class: "row" },
      button("Vazgeç", pick(false), "grow"), button(yes, pick(true), "primary grow", danger ? { style: "background:var(--danger)" } : {})));
  }, { beforeClose: () => { if (!answer) resolve(false); return true; } });
});

// --------------------------------------------------------- gün ve hafta seçimi
export function dateNav(iso, onpick, { future = true } = {}) {
  const today = todayIso(), last = !future && iso >= today;
  const text = `${shortDate(iso)} ${SHORT_DAYS[weekday(iso)]}${iso === today ? ", bugün" : iso.slice(0, 4) !== today.slice(0, 4) ? ` ${iso.slice(0, 4)}` : ""}`;
  return h("div", { class: "datenav" }, round("left", "Önceki gün", () => onpick(shiftDay(iso, -1))),
    h("label", {}, text, h("input", { type: "date", value: iso, max: future ? null : today, "aria-label": "Tarih seç",
      onchange: guarded((e) => { if (e.target.value && (future || e.target.value <= today)) return onpick(e.target.value); }) })),
    round("right", "Sonraki gün", () => onpick(shiftDay(iso, 1)), { disabled: last }));
}
export function weekNav(monday, onpick, { future = true } = {}) {
  const now = weekBounds(todayIso())[0];
  const text = monday === now ? "Bu hafta" : monday === shiftDay(now, -7) ? "Geçen hafta" : monday === shiftDay(now, 7) ? "Gelecek hafta"
    : `${shortDate(monday)} – ${shortDate(shiftDay(monday, 6))}`;
  return h("div", { class: "datenav" }, round("left", "Önceki hafta", () => onpick(shiftDay(monday, -7))),
    h("label", {}, text), round("right", "Sonraki hafta", () => onpick(shiftDay(monday, 7)), { disabled: !future && monday >= now }));
}

export const meter = (name, now, goal, color = null) => h("div", { class: "meter" },
  h("div", { class: "row" }, h("span", {}, name), h("span", { class: "muted num" }, `${fmt(now, 0)} / ${fmt(goal, 0)} g`)),
  h("i", { style: `--w:${Math.min(now / Math.max(goal, 1), 1) * 100}%${color ? `;--c:var(--${color})` : ""}` }));
export const figures = (list) => h("div", { class: "figures" }, list.map(([title, value, hint]) =>
  h("div", { class: "figure" }, title, h("b", {}, value), hint)));

// --------------------------------------------------------------- grafikler
const W = 340, H = 190, LEFT = 40, RIGHT = 12, TOP = 18, BASE = H - 24;

function ticks(low, high) {
  const raw = (high - low) / 4 || 1, power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((n) => n * power).find((n) => n >= raw - 1e-9);
  const list = [];
  for (let v = Math.floor(low / step) * step; v < high + step * 0.999; v += step) list.push(Number(v.toFixed(6)));
  return list;
}
function frame(marks, y) {
  const span = marks.at(-1) - marks[0];
  return marks.map((v) => [s("line", { x1: LEFT, x2: W - RIGHT, y1: y(v), y2: y(v), stroke: "#30353c" }),
    s("text", { x: LEFT - 6, y: y(v) + 4, "text-anchor": "end" }, fmt(v, span < 4 ? 1 : 0))]);
}
function interactive(svg, marks, reading) {
  // Dokununca en yakın değerin tarihi ve sayısı üstte yazar
  const show = (event) => {
    const box = svg.getBoundingClientRect(), x = (event.clientX - box.left) / box.width * W;
    reading(marks.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a)));
  };
  svg.addEventListener("pointerdown", show);
  svg.addEventListener("pointermove", show);
}

/** points: [[tarih, değer]]; target: hedef çizgisi */
export function lineChart(title, unit, points, target = null) {
  if (!points.length) return h("p", { class: "muted" }, "Henüz kayıt yok.");
  const values = points.map((p) => p[1]).concat(target ?? []);
  const low = Math.min(...values), high = Math.max(...values), room = (high - low) * 0.08 || Math.max(high * 0.02, 1);
  const marks = ticks(low - room, high + room), first = ordinal(points[0][0]), last = ordinal(points.at(-1)[0]);
  const y = (v) => BASE - (v - marks[0]) / (marks.at(-1) - marks[0]) * (BASE - TOP);
  const x = (iso) => (last === first ? (LEFT + W - RIGHT) / 2 : LEFT + 8 + (ordinal(iso) - first) / (last - first) * (W - RIGHT - LEFT - 16));
  const dots = points.map(([iso, value]) => ({ x: x(iso), y: y(value), iso, value }));
  const end = dots.at(-1), text = h("div", { class: "reading muted" });
  const cursor = s("circle", { r: 6, fill: "none", stroke: "#efefef", "stroke-width": 2, visibility: "hidden" });
  const svg = s("svg", { class: "chart", viewBox: `0 0 ${W} ${H}`, role: "img",
    "aria-label": `${title}: ${points.length} kayıt, son değer ${fmt(end.value, 1, unit)}` }, frame(marks, y),
  target !== null && s("line", { x1: LEFT, x2: W - RIGHT, y1: y(target), y2: y(target), stroke: "#a3a9b1", "stroke-width": 1.5, "stroke-dasharray": "6 4" }),
  target !== null && s("text", { x: LEFT + 4, y: y(target) - 5 }, `Hedef ${fmt(target, 1, unit)}`),
  s("polyline", { points: dots.map((d) => `${d.x},${d.y}`).join(" "), fill: "none", stroke: "#338ced", "stroke-width": 2, "stroke-linejoin": "round" }),
  dots.length < 40 && dots.map((d) => s("circle", { cx: d.x, cy: d.y, r: 4, fill: "#338ced", stroke: "#1e2227", "stroke-width": 1.5 })),
  s("text", { class: "value", x: Math.min(end.x, W - RIGHT - 2), y: end.y < TOP + 14 ? end.y + 18 : end.y - 9, "text-anchor": dots.length > 1 ? "end" : "middle" }, fmt(end.value)),
  s("text", { x: dots[0].x, y: H - 6, "text-anchor": dots.length > 1 ? "start" : "middle" }, shortDate(points[0][0])),
  dots.length > 1 && s("text", { x: end.x, y: H - 6, "text-anchor": "end" }, shortDate(points.at(-1)[0])), cursor);
  const base = `${title}${unit ? ` (${unit})` : ""}`;
  text.textContent = base;
  interactive(svg, dots, (d) => {
    text.textContent = `${isoToTr(d.iso)}: ${fmt(d.value, 2, unit)}`;
    cursor.setAttribute("cx", d.x); cursor.setAttribute("cy", d.y); cursor.setAttribute("visibility", "visible");
  });
  return h("div", {}, text, svg);
}

/** points: [[tarih, değer | null]]; range: hedef aralığı [alt, üst] */
export function barChart(unit, points, range, caption = "") {
  if (!points.some((p) => p[1])) return h("p", { class: "muted" }, "Bu dönemde kayıt yok.");
  const marks = ticks(0, Math.max(...points.map((p) => p[1] ?? 0), range[1]));
  const y = (v) => BASE - v / marks.at(-1) * (BASE - TOP);
  const step = (W - RIGHT - LEFT) / points.length, wide = Math.min(step - 2, 28);
  const bars = points.map(([iso, value], i) => ({ iso, value, x: LEFT + step * (i + 0.5) }));
  const text = h("div", { class: "reading muted" }, caption);
  const every = Math.ceil(points.length / 7);
  const svg = s("svg", { class: "chart", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": caption || `Günlük değerler, ${unit}` },
    s("rect", { x: LEFT, width: W - RIGHT - LEFT, y: y(range[1]), height: Math.max(y(range[0]) - y(range[1]), 1.5), fill: "#a3a9b1", opacity: 0.22 }),
    frame(marks, y), bars.map((b) => {
      if (!b.value) return null;
      const top = y(b.value), r = Math.min(4, wide / 2, BASE - top), l = b.x - wide / 2;
      return s("path", { fill: "#338ced", d: `M${l} ${BASE}V${top + r}q0 ${-r} ${r} ${-r}h${wide - 2 * r}q${r} 0 ${r} ${r}V${BASE}Z` });
    }), bars.map((b, i) => i % every === 0 && s("text", { x: b.x, y: H - 6, "text-anchor": "middle" },
      points.length === 7 ? SHORT_DAYS[weekday(b.iso)] : shortDate(b.iso))));
  interactive(svg, bars, (b) => { text.textContent = `${isoToTr(b.iso)}: ${b.value ? fmt(b.value, 0, unit) : "kayıt yok"}`; });
  return h("div", {}, text, svg, h("p", { class: "muted small" }, range[0] === range[1] ? `Gri çizgi hedefin: ${fmt(range[0], 0, unit)}`
    : `Gri bant hedefin: ${fmt(range[0], 0)}–${fmt(range[1], 0, unit)}`));
}
export function rowBars(rows) {
  const most = Math.max(...rows.map((r) => r[1]), 1);
  return h("div", {}, rows.map(([name, value]) => h("div", { class: "bar-row" }, h("span", {}, name),
    h("i", { style: `--w:${value / most * 100}%` }), h("span", { class: "num" }, fmt(value)))));
}

/** Kayıt yerine ne yazılacağını bekleyen küçük pencere (su, adım, kilo…). */
export function askNumber(title, label, value, kind, [min, max], onsave) {
  sheet(title, (body, close) => {
    const box = field(label, fmtInput(value), kind);
    const save = () => { onsave(box.number(min, max)); close(); app.render(); };
    box.input.addEventListener("keydown", (e) => { if (e.key === "Enter") guarded(save)(); });
    body.append(h("div", { class: "stack" }, box, button("Kaydet", save, "primary wide")));
    box.input.focus();
    box.input.select();
  });
}
