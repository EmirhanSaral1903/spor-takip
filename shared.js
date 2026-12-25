// Birden çok ekranın kullandığı parçalar: günlük satırlar, besin ve hareket seçici, vücut haritası.
import * as D from "./data.js";
import { EXERCISES, InputError, findExercise, fmt, fmtInput, fold, itemMacros, ordinal, shiftDay, suggestMorning, todayIso } from "./calc.js";
import { app, askNumber, button, check, field, guarded, h, icon, link, menu, round, s, select, sheet, toast } from "./ui.js";

export const PRIMARY = "Yalnızca asıl hedef", HELPERS = "Yardımcı olanlar da";

/** Saate göre en olası öğün. */
export function mealNow() {
  const hour = new Date().getHours();
  return D.MEALS[hour >= 4 && hour < 11 ? 0 : hour >= 11 && hour < 16 ? 1 : hour >= 16 && hour < 18 ? 3 : 2];
}
/** Günün henüz girilmemiş ana öğün sayısı (en az 1); geçmiş saatlerdekiler sayılmaz. */
export function mealsLeft(iso) {
  const eaten = new Set(app.db.mealsOn(iso).map((m) => m.category));
  const now = iso === todayIso() ? D.MEALS.indexOf(mealNow()) : 0;
  return Math.max(D.MEALS.slice(now === 3 ? 2 : now, 3).filter((c) => !eaten.has(c)).length, 1);
}
export function todaysRoutine() {
  const today = todayIso();
  return suggestMorning(ordinal(today), app.db.trainedOn(shiftDay(today, -1)));
}
export const macroText = (m) => `${fmt(m.kcal, 0)} kcal, protein ${fmt(m.protein, 0)} g, karb ${fmt(m.carb, 0)} g, yağ ${fmt(m.fat, 0)} g, lif ${fmt(m.fiber, 0)} g`;

export const action = (name, title, hint, ...buttons) => h("div", { class: "action" }, icon(name),
  h("div", { class: "grow" }, h("div", {}, title), hint && h("div", { class: "muted small" }, hint)), buttons);

// ------------------------------------------------------ su, adım, takviye
let showSupplements = false;
export function dailyRows(iso, redraw = () => app.render()) {
  const db = app.db, goals = db.goals(), log = db.dailyLog(iso), items = db.supplements(), taken = db.supplementsTaken(iso);
  const water = (value) => { db.setDaily(iso, { water_l: Math.round(Math.min(value, 20) * 100) / 100 }); redraw(); };
  const count = items.filter((i) => taken.has(i.id)).length;
  return h("div", {},
    action("drop", "Su", `${fmt(log.water_l, 2)} / ${fmt(goals.water_l, 2)} L`,
      log.water_l > 0 && button("−", () => water(Math.max(log.water_l - 0.25, 0)), "", { "aria-label": "250 ml azalt" }),
      button("+ 250 ml", () => water(log.water_l + 0.25))),
    action("steps", "Adım", `${fmt(log.steps, 0)} / ${fmt(goals.steps_min, 0)}`, button(log.steps ? "Düzelt" : "Gir", () =>
      askNumber("Adım", "Adım sayısı", log.steps || "", "numeric", [0, 200000], (steps) => { db.setDaily(iso, { steps: steps ?? 0 }); setTimeout(redraw); }))),
    action("pill", "Takviyeler", items.length ? `${count} / ${items.length} alındı` : "Listen boş, Ayarlar'dan ekleyebilirsin",
      items.length > 0 && button(showSupplements ? "Gizle" : "İşaretle", () => { showSupplements = !showSupplements; redraw(); })),
    showSupplements && items.length > 0 && h("div", { class: "extra" }, items.map((item) =>
      check(item.name, taken.has(item.id), (on) => { db.setSupplement(iso, item.id, on); redraw(); }))));
}

// ------------------------------------------------------------ besin seçici
/** Arama + sık yenenler. onpick(besin veya tarif, tarif mi, gram). chosenOnly: seçim sonrası gram sorulmaz. */
export function foodPicker(addText, onpick, { recipes = true } = {}) {
  const db = app.db, frequent = db.frequentItems();
  const items = [...(recipes ? db.recipes().map((r) => ({ item: r, recipe: true })) : []), ...db.foods().map((f) => ({ item: f, recipe: false }))];
  const list = h("div", {}), search = field("Ara", "", "text", { placeholder: recipes ? "Besin veya tarif adı" : "Besin adı", type: "search", enterkeyhint: "search" });
  const row = ({ item, recipe }) => h("button", { type: "button", class: "item", onclick: () => gramSheet(item, recipe, frequent[item.name], addText, onpick) },
    h("div", { class: "grow" }, h("div", {}, item.name), h("div", { class: "muted small" }, recipe ? `Tarif, ${fmt(item.grams, 0)} g` : `${item.portion_name}, ${fmt(item.portion_g, 0)} g`)),
    h("div", { class: "right muted small num" }, `${fmt(item.kcal * (recipe ? 1 : item.portion_g / 100), 0)} kcal`));
  const fill = () => {
    const query = fold(search.input.value.trim()), found = items.filter(({ item }) => fold(item.name).includes(query));
    const rank = Object.keys(frequent), often = found.filter(({ item }) => rank.includes(item.name))
      .sort((a, b) => rank.indexOf(a.item.name) - rank.indexOf(b.item.name)).slice(0, 8);
    const rest = found.filter((f) => !often.includes(f)), shown = rest.slice(0, 60);
    list.replaceChildren(...[
      often.length && h("div", { class: "group" }, "Sık yediklerin"), ...often.map(row),
      often.length && rest.length && h("div", { class: "group" }, "Diğerleri"), ...shown.map(row),
      rest.length > shown.length && h("p", { class: "muted small" }, `${rest.length - shown.length} besin daha var, aramayla daralt.`),
      !found.length && h("p", { class: "muted" }, "Bulunamadı. Beslenme > Besinler'den ekleyebilirsin.")].filter(Boolean));
  };
  search.input.addEventListener("input", fill);
  fill();
  return h("div", { class: "stack" }, search, list);
}

function gramSheet(item, recipe, usual, addText, onpick) {
  const portion = recipe ? item.grams : item.portion_g;
  sheet(item.name, (body, close) => {
    const grams = field("Gram", fmtInput(usual ?? portion), "decimal"), preview = h("p", { class: "muted small" });
    const update = () => {
      try { preview.textContent = macroText(itemMacros(item, grams.number(0.1, 5000, true))); } catch { preview.textContent = "Gramı yaz."; }
    };
    const unit = recipe ? "tarif" : item.portion_name.replace(/^1 /, "");
    const quick = [0.5, 1, 2, 3].map((n) => button(`${fmt(n)} ${unit}`, () => { grams.input.value = fmtInput(portion * n); update(); }));
    grams.input.addEventListener("input", update);
    grams.input.addEventListener("focus", () => grams.input.select());
    update();
    body.append(h("div", { class: "stack" }, grams, h("div", { class: "row wrap" }, quick), preview,
      button(addText, () => { onpick(item, recipe, grams.number(0.1, 5000, true)); close(); }, "primary wide")));
  });
}

// ---------------------------------------------------------- hareket listesi
export function exerciseSearch(exercises, onpick, { custom = null, region = null, withHelpers = false, kinds = null, detail = true } = {}) {
  const list = h("div", {}), search = field("Ara", "", "text", { placeholder: "Hareket adı", type: "search", enterkeyhint: "search" });
  const groups = D.GROUPS.filter((g) => exercises.some((e) => e.group === g));
  const group = select([["", "Tüm bölgeler"], ...groups], "", () => fill(), { "aria-label": "Bölge" });
  const kind = select(kinds ?? Object.keys(D.KIND_FILTERS), "Tüm ekipman", () => fill(), { "aria-label": "Ekipman" });
  const role = (e) => {
    if (!region) return !group.value || e.group === group.value ? `${e.group}, ${e.kind}` : null;
    return e.primary.includes(region) ? `Asıl hedef, ${e.kind}` : withHelpers && e.helpers.includes(region) ? `Yardımcı, ${e.kind}` : null;
  };
  const fill = () => {
    const words = fold(search.input.value).split(/\s+/).filter(Boolean), allowed = D.KIND_FILTERS[kind.value];
    const rows = exercises.map((e) => {
      const text = fold(`${e.name} ${e.group} ${e.kind} ${e.how}`), title = role(e);
      if (!title || (allowed && !allowed.includes(e.kind)) || !words.every((w) => text.includes(w))) return null;
      return { e, title, rank: (title.startsWith("Yardımcı") ? 2 : 0) + (words.every((w) => fold(e.name).includes(w)) ? 0 : 1) };
    }).filter(Boolean).sort((a, b) => a.rank - b.rank);
    const typed = search.input.value.trim();
    list.replaceChildren(...rows.map(({ e, title }) => h("div", { class: "item", style: "padding:0" },
      h("button", { type: "button", class: "grow", style: "text-align:left;padding:8px 0;min-height:52px", onclick: guarded(() => onpick(e)) },
        h("div", {}, e.name), h("div", { class: "muted small" }, title)),
      detail && round("info", `${e.name}: nasıl yapılır?`, () => exerciseSheet(e)))),
    ...(custom && typed && !exercises.some((e) => fold(e.name) === fold(typed)) ? [link(`“${typed}” adıyla kendi hareketini ekle`, () => custom(typed))] : []),
    ...(rows.length ? [] : [h("p", { class: "muted" }, "Buna uyan hareket yok.")]));
  };
  search.input.addEventListener("input", fill);
  fill();
  return h("div", { class: "stack" }, search, h("div", { class: region ? "" : "grid2" }, !region && group, kind), list);
}

export function exerciseSheet(e, buttons = null) {
  sheet(e.name, (body, close) => body.append(h("div", { class: "stack" }, h("p", {}, e.how),
    h("p", { class: "muted small" }, `Hedef: ${e.primary.join(", ") || "Kardiyo"}.${e.helpers.length ? ` Yardımcı: ${e.helpers.join(", ")}.` : ""}`),
    h("p", { class: "muted small" }, `${e.kind}, öneri ${e.sets} × ${e.reps}`), bodyMap(e.primary, e.helpers),
    buttons && buttons(close))));
}

/** Hareketi var olan bir programın sonuna ekler. */
export function addToProgram(e) {
  menu("Hangi programa?", app.db.programs().map((p) => [p.name, () => {
    const items = app.db.programExercises(p.id).map((i) => [i.name, i.sets, i.reps]);
    if (items.some(([name]) => name.toLowerCase() === e.name.toLowerCase())) throw new InputError(`“${e.name}” bu programda zaten var.`);
    app.db.saveProgram(p.id, p.name, p.description, [...items, [e.name, e.sets, e.reps]]);
    app.render();
    toast(`${p.name} programına eklendi`);
  }]));
}

export function pickExercise(title, onpick) {
  sheet(title, (body, close) => {
    const done = guarded((e) => { onpick(e); close(); });
    body.append(exerciseSearch(EXERCISES, done, { custom: (name) => done(findExercise(name) ?? { name, sets: 3, reps: "10-12" }) }));
  }, { tall: true });
}

// ------------------------------------------------------------ vücut haritası
let clipCount = 0;
export function bodyMap(primary = [], helpers = [], onpick = null) {
  const id = `yarim${++clipCount}`;
  const figure = (shapes, x) => [1, -1].map((side) => s("g", { transform: `translate(${x} 0) scale(${side} 1)`, "clip-path": `url(#${id})` },
    D.BODY.outline.map((d) => s("path", { d, fill: "#2b3138" })),
    shapes.map(([region, d]) => s("path", { d, class: `m ${primary.includes(region) ? "primary" : helpers.includes(region) ? "helper" : ""}`,
      onclick: onpick && (() => onpick(region)) }, s("title", {}, region)))));
  return s("svg", { class: "body-map", viewBox: "0 -22 400 474", role: "img", "aria-label": primary.length ? `Çalışan bölge: ${primary.join(", ")}` : "Vücut haritası" },
    s("defs", {}, s("clipPath", { id }, s("rect", { x: -0.6, y: -30, width: 200, height: 500 }))),
    s("text", { x: 100, y: -8 }, "Ön"), s("text", { x: 300, y: -8 }, "Arka"), figure(D.BODY.front, 100), figure(D.BODY.back, 300));
}
