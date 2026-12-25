// Beslenme: öğünler, haftalık plan ve besinler.
import * as D from "./data.js";
import { DAYS, InputError, SHORT_DAYS, fmt, fmtInput, fold, itemMacros, macroKcal, remaining, shiftDay, shoppingList, shortDate, suggest,
  sumItems, todayIso, weekBounds, weekday } from "./calc.js";
import { app, button, check, confirm, dateNav, field, figures, guarded, h, icon, link, more, round, segment, select, sheet, toast, weekNav } from "./ui.js";
import { dailyRows, foodPicker, macroText, mealNow, mealsLeft } from "./shared.js";

let day = todayIso(), monday = weekBounds(todayIso())[0];
export function resetFood() { day = todayIso(); monday = weekBounds(day)[0]; }

// ================================================================ öğünler
function renderMeals(page) {
  const db = app.db, goals = db.goals(), totals = db.dayTotals(day), meals = db.mealsOn(day);
  const need = Math.max(goals.protein_min - totals.protein, 0), low = goals.kcal_min - totals.kcal, high = totals.kcal - goals.kcal_max;
  const protein = need ? `${fmt(need, 0)} g protein kaldı` : "protein tamam";
  const waiting = db.plannedMeals(day, day).filter((m) => !m.logged).length;
  page.append(dateNav(day, (iso) => { day = iso; app.render(); }),
    h("div", { class: "row", style: "margin-bottom:12px" }, h("div", { class: "grow" }, h("div", { class: "big num" }, `${fmt(totals.kcal, 0)} kcal`),
      h("div", { class: "muted small" }, low > 0 ? `${fmt(low, 0)} kcal ${need ? "ve" : "kaldı,"} ${protein}` : high > 0 ? `Hedefin ${fmt(high, 0)} kcal üzerinde, ${protein}` : `Kalori hedefte, ${protein}`)),
    more("Seçenekler", () => [["Önceki günden kopyala", copyMenu], ["Günün besin değerleri", () => sheet("Günün besin değerleri", (body) => body.append(figures([
      ["Protein", `${fmt(totals.protein, 0)} g`, `hedef ${fmt(goals.protein_min, 0)}–${fmt(goals.protein_max, 0)} g`],
      ["Karbonhidrat", `${fmt(totals.carb, 0)} g`, `hedef ${fmt(goals.carb_g, 0)} g`], ["Yağ", `${fmt(totals.fat, 0)} g`, `hedef ${fmt(goals.fat_g, 0)} g`],
      ["Lif", `${fmt(totals.fiber, 0)} g`, `hedef ${fmt(goals.fiber_g, 0)} g`]])))]])),
    button("Öğün ekle", () => openAdd(day), "primary wide", { style: "margin-bottom:12px" }),
    waiting > 0 && h("div", { class: "card row" }, h("span", { class: "grow" }, `Bu günün planında ${waiting} yemek var`),
      button("Öğünlere ekle", () => { const n = db.logPlanned(day); app.render(); toast(`Plandan ${n} yemek eklendi`); })),
    h("section", { class: "card" }, meals.length ? D.MEALS.map((category) => {
      const rows = meals.filter((m) => m.category === category);
      return rows.length > 0 && [h("div", { class: "group" }, h("span", {}, category), h("span", { class: "muted num" }, `${fmt(rows.reduce((t, m) => t + m.kcal, 0), 0)} kcal`)),
        rows.map((m) => h("button", { type: "button", class: "item", onclick: () => editMeal(m) }, h("div", { class: "grow" }, h("div", {}, m.name),
          h("div", { class: "muted small" }, `${fmt(m.grams, 0)} g, protein ${fmt(m.protein, 0)} g`)), h("span", { class: "right num" }, fmt(m.kcal, 0))))];
    }) : h("p", { class: "muted" }, "Henüz öğün yok.")),
    day !== todayIso() && h("section", { class: "card" }, h("h2", {}, "Su, adım ve takviye"), dailyRows(day)));
}

function editMeal(meal) {
  sheet(meal.name, (body, close) => {
    const grams = field("Gram", fmtInput(meal.grams), "decimal");
    let category = meal.category;
    body.append(h("div", { class: "stack" }, segment(D.MEALS, category, (value) => { category = value; }), grams, h("p", { class: "muted small" }, macroText(meal)),
      h("div", { class: "row" }, button("Sil", () => { app.db.deleteMeal(meal.id); close(); app.render(); toast("Silindi"); }, "danger"),
        button("Kaydet", () => { app.db.updateMeal(meal.id, grams.number(0.1, 5000, true), category); close(); app.render(); }, "primary grow"))));
  });
}

function copyMenu() {
  const db = app.db, source = shiftDay(day, -1);
  sheet("Önceki günden kopyala", (body, close) => body.append(["Tüm gün", ...D.MEALS].map((name, i) => {
    const category = i ? name : null, count = (iso) => db.mealsOn(iso).filter((m) => !category || m.category === category).length;
    return button(`${name} (${count(source)} kayıt)`, async () => {
      if (count(day) && !(await confirm("Bu günde zaten kayıt var. Yine de eklensin mi?", "Ekle"))) return;
      const copied = db.copyMeals(source, day, category);
      close(); app.render(); toast(`${copied} kayıt kopyalandı`);
    }, "", { disabled: !count(source) });
  }).reduce((box, b) => { box.append(b); return box; }, h("div", {}))), { menu: true });
}

/** Öğün ekleme penceresi; açık kalır, art arda besin eklenebilir. */
export function openAdd(iso, ideas = false) {
  let category = mealNow(), mode = ideas ? "Bana öner" : "Listeden seç";
  const redraw = () => app.render();
  sheet("Öğün ekle", (body) => {
    const area = h("div", {});
    const draw = () => area.replaceChildren(mode === "Bana öner" ? ideaList(iso, () => category, redraw) : foodPicker("Ekle", (item, _recipe, grams) => {
      app.db.addMeals(iso, category, [[item.name, grams, itemMacros(item, grams)]]);
      redraw();
      toast(`${category}: ${item.name} eklendi`);
    }));
    draw();
    body.append(h("div", { class: "stack" }, segment(D.MEALS, category, (value) => { category = value; if (mode === "Bana öner") draw(); }),
      segment(["Listeden seç", "Bana öner"], mode, (value) => { mode = value; draw(); }), area));
  }, { tall: true });
}

function ideaList(iso, category, redraw) {
  const db = app.db, box = h("div", { class: "stack" }), search = field("Elimde ne var?", "", "text", { placeholder: "Ör. tavuk, yoğurt" });
  let meals = Math.min(mealsLeft(iso), 4), shown = 5;
  const draw = () => {
    const goals = db.goals(), eaten = db.dayTotals(iso);
    const ideas = suggest(remaining(goals, eaten, meals), db.foods(), db.recipes(), db.frequentItems(), category(), search.input.value);
    box.replaceChildren(...ideas.slice(0, shown).map((idea) => h("div", { class: "card", style: "margin:0" }, idea.text.split(" + ").map((line) => h("div", {}, line)),
      h("div", { class: "row", style: "margin-top:8px" }, h("span", { class: "grow muted small" }, `${fmt(idea.kcal, 0)} kcal, ${fmt(idea.protein, 0)} g protein`),
        button("Ekle", () => { db.addMeals(iso, category(), idea.items); redraw(); meals = Math.max(meals - 1, 1); draw(); toast(`${category()} öğününe eklendi`); })))),
    ideas.length > shown ? link("Daha fazla öneri", () => { shown += 5; draw(); }) : "",
    ideas.length ? "" : h("p", { class: "muted" }, eaten.kcal > goals.kcal_max - 60 ? "Bu günün kalori sınırına ulaştın."
      : "Buna uyan bir öğün bulamadım. Listeyi kısalt ya da öğün sayısını değiştir."));
  };
  search.input.addEventListener("input", () => { shown = 5; draw(); });
  draw();
  return h("div", { class: "stack" }, search, h("div", {}, h("div", { class: "muted small", style: "margin-bottom:4px" }, "Kalan öğün sayısı"),
    segment(["1", "2", "3", "4"], String(meals), (value) => { meals = Number(value); draw(); })), box);
}

// =================================================================== plan
function renderPlan(page) {
  const db = app.db, sunday = shiftDay(monday, 6), planned = db.plannedMeals(monday, sunday), today = todayIso();
  page.append(weekNav(monday, (iso) => { monday = iso; app.render(); }),
    h("div", { class: "row", style: "margin-bottom:12px" }, button("Alışveriş listesi", openShopping, "primary grow"), more("Seçenekler", () => [["Önceki haftayı kopyala", async () => {
      const source = shiftDay(monday, -7);
      if (!db.plannedMeals(source, shiftDay(source, 6)).length) throw new InputError("Önceki haftada plan yok.");
      if (planned.length && !(await confirm("Bu haftada zaten plan var. Önceki haftanınki de eklensin mi?", "Ekle"))) return;
      const count = db.copyPlanWeek(source, monday);
      app.render(); toast(`${count} yemek kopyalandı`);
    }]])),
    ...DAYS.map((name, i) => {
      const iso = shiftDay(monday, i), meals = planned.filter((m) => m.date === iso).sort((a, b) => D.MEALS.indexOf(a.category) - D.MEALS.indexOf(b.category));
      return h("section", { class: "card", style: "padding:6px 6px 6px 16px" }, h("div", { class: "row" }, h("h2", { class: "grow" }, `${name}${iso === today ? " (bugün)" : ""}`),
        meals.length > 0 && h("span", { class: "muted small num" }, `${fmt(meals.reduce((t, m) => t + m.kcal, 0), 0)} kcal`), button("Ekle", () => addPlan(i))),
      meals.map((m) => h("div", { class: "item" }, h("div", { class: "grow" }, h("div", {}, `${m.logged ? "✓ " : ""}${m.name}`),
        h("div", { class: "muted small" }, `${m.category}, ${fmt(m.grams, 0)} g, ${fmt(m.kcal, 0)} kcal`)),
      round("close", `${m.name} plandan çıkar`, () => { db.deletePlanned(m.id); app.render(); }))));
    }));
}

function addPlan(first) {
  const wanted = new Set([first]);
  let category = mealNow();
  sheet("Plana ekle", (body) => body.append(h("div", { class: "stack" }, h("div", { class: "segment", role: "group", "aria-label": "Günler" }, SHORT_DAYS.map((name, i) =>
    h("button", { type: "button", "aria-pressed": String(wanted.has(i)), onclick: (e) => {
      if (!wanted.delete(i)) wanted.add(i);
      e.currentTarget.setAttribute("aria-pressed", String(wanted.has(i)));
    } }, name))), segment(D.MEALS, category, (value) => { category = value; }), foodPicker("Plana ekle", (item, recipe, grams) => {
    app.db.planMeal([...wanted].sort().map((i) => shiftDay(monday, i)), category, grams, item, recipe);
    app.render(); toast(`${item.name} ${wanted.size} güne planlandı`);
  }))), { tall: true });
}

function openShopping() {
  const db = app.db, sunday = shiftDay(monday, 6), today = todayIso(), start = monday <= today && today <= sunday ? today : monday;
  const list = shoppingList(db.plannedMeals(monday, sunday).filter((m) => m.date >= start && !m.logged));
  const pantry = () => {
    try { const saved = JSON.parse(db.settings().pantry || "{}"); return new Set(saved.week === monday ? saved.have : []); } catch { return new Set(); }
  };
  sheet("Alışveriş listesi", (body) => {
    if (!list.length) { body.append(h("p", { class: "muted" }, "Bu hafta için alınacak bir şey yok. Önce plana yemek ekle.")); return; }
    const have = pantry();
    const text = () => {
      const needed = list.filter((e) => !have.has(e.name));
      if (!needed.length) throw new InputError("Listede alınacak ürün yok.");
      return [...new Set(needed.map((e) => e.kind))].map((kind) => [kind, ...needed.filter((e) => e.kind === kind).map((e) => `- ${e.name}: ${e.amount}`)].join("\n")).join("\n\n");
    };
    body.append(h("p", { class: "muted small" }, `${shortDate(start)} – ${shortDate(sunday)} için, yaklaşık çiğ ağırlık. Aldıklarını veya evde olanları işaretle.`),
      ...[...new Set(list.map((e) => e.kind))].flatMap((kind) => [h("div", { class: "group" }, kind), ...list.filter((e) => e.kind === kind).map((e) =>
        check(`${e.name}, ${e.amount}`, have.has(e.name), (on) => {
          if (on) have.add(e.name); else have.delete(e.name);
          db.saveSettings({ pantry: JSON.stringify({ week: monday, have: [...have].sort() }) });
        }))]),
      button("Listeyi paylaş", async () => {
        const content = text();
        if (navigator.share) await navigator.share({ text: content }).catch((e) => { if (e.name !== "AbortError") throw e; });
        else { await navigator.clipboard.writeText(content); toast("Liste kopyalandı"); }
      }, "wide", { style: "margin-top:12px" }));
  }, { tall: true });
}

// =============================================================== besinler
let mode = "Besinler", query = "", kind = "";
function renderFoods(page) {
  const db = app.db, foods = mode === "Besinler", list = h("section", { class: "card" });
  const search = field("Ara", query, "text", { type: "search", enterkeyhint: "search" });
  const fill = () => {
    const words = fold(query.trim());
    const rows = foods ? db.foods().filter((f) => fold(f.name).includes(words) && (!kind || f.kind === kind)) : db.recipes().filter((r) => fold(r.name).includes(words));
    list.replaceChildren(...rows.slice(0, 80).map((item) => h("button", { type: "button", class: "item", onclick: () => (foods ? editFood(item) : editRecipe(item)) },
      h("div", { class: "grow" }, h("div", {}, item.name), h("div", { class: "muted small" }, foods
        ? `100 g: ${fmt(item.kcal, 0)} kcal, protein ${fmt(item.protein)} g` : `${fmt(item.kcal, 0)} kcal, protein ${fmt(item.protein, 0)} g`)), icon("right"))),
    rows.length ? "" : h("p", { class: "muted" }, foods ? "Bulunamadı. “Yeni besin” ile ekleyebilirsin." : "Henüz tarif yok."),
    rows.length > 80 ? h("p", { class: "muted small" }, `${rows.length - 80} besin daha var, aramayla daralt.`) : "");
  };
  search.input.addEventListener("input", () => { query = search.input.value; fill(); });
  fill();
  page.append(h("div", { class: "stack" }, segment(["Besinler", "Tarifler"], mode, (value) => { mode = value; app.render(); }),
    h("div", { class: foods ? "grid2" : "" }, search, foods && h("label", { class: "field" }, h("span", {}, "Tür"),
      select([["", "Tüm türler"], ...D.KINDS], kind, (value) => { kind = value; fill(); }))),
    button(foods ? "Yeni besin" : "Yeni tarif", () => (foods ? editFood(null) : editRecipe(null)), "wide"), list));
}

function editFood(food) {
  const db = app.db;
  sheet(food ? "Besini düzenle" : "Yeni besin", (body, close) => {
    const name = field("Ad", food?.name ?? ""), portion = field("Porsiyon adı", food?.portion_name ?? "", "text", { placeholder: "1 porsiyon" });
    const grams = field("Porsiyon gramı", fmtInput(food?.portion_g), "decimal", { placeholder: "100" });
    const number = (label, key) => field(label, fmtInput(food?.[key]), "decimal");
    const f = { protein: number("Protein (g)", "protein"), carb: number("Karbonhidrat (g)", "carb"), fat: number("Yağ (g)", "fat"),
      fiber: number("Lif (g)", "fiber"), kcal: number("kcal (boş: hesapla)", "kcal") };
    const type = select(D.KINDS, food?.kind ?? D.OTHER, () => {});
    body.append(h("div", { class: "stack" }, name, h("p", { class: "muted small" }, "Değerleri 100 g için yaz."), h("div", { class: "grid2" }, f.protein, f.carb, f.fat, f.fiber, f.kcal,
      h("label", { class: "field" }, h("span", {}, "Tür"), type), portion, grams), button("Kaydet", () => {
      if (!name.input.value.trim()) throw new InputError("Besin adı boş olamaz.");
      const [protein, carb, fat, fiber] = ["protein", "carb", "fat", "fiber"].map((k) => f[k].number(0, 100) ?? 0);
      if (protein + carb + fat > 100.5) throw new InputError("100 g içinde protein + karbonhidrat + yağ 100 g'ı aşamaz.");
      const kcal = f.kcal.number(0, 900) ?? Math.round(macroKcal(protein, carb, fat) * 10) / 10;
      db.saveFood({ name: name.input.value.trim(), kcal, protein, carb, fat, fiber, kind: type.value,
        portion_name: portion.input.value.trim() || "1 porsiyon", portion_g: grams.number(0.1, 5000) ?? 100 }, food?.id ?? null);
      close(); app.render(); toast("Besin kaydedildi");
    }, "primary wide"), food && button("Besini sil", async () => {
      if (!(await confirm(`“${food.name}” silinsin mi? Yemek planından da çıkar, geçmiş öğün kayıtların değişmez.`, "Sil", true))) return;
      db.deleteFood(food.id);
      close(); app.render(); toast("Besin silindi");
    }, "danger wide")));
  });
}

function editRecipe(recipe) {
  const db = app.db, items = (recipe?.items ?? []).map((i) => ({ ...i }));
  const name = field("Tarif adı (boşsa malzemelerden oluşur)", recipe?.name ?? "");
  const state = () => JSON.stringify([name.input.value, items.map((i) => [i.food_id, i.grams])]), clean = state();
  sheet(recipe ? "Tarifi düzenle" : "Yeni tarif", (body, close) => {
    const list = h("div", {});
    const draw = () => list.replaceChildren(...items.map((item, i) => h("div", { class: "item" }, h("div", { class: "grow" }, h("div", {}, item.name),
      h("div", { class: "muted small" }, `${fmt(item.grams, 0)} g, ${fmt(item.kcal * item.grams / 100, 0)} kcal`)),
    round("close", `${item.name} çıkar`, () => { items.splice(i, 1); draw(); }))), h("p", { class: "muted small" }, items.length ? `Toplam ${fmt(sumItems(items).grams, 0)} g: ${macroText(sumItems(items))}` : "Henüz malzeme yok."));
    draw();
    body.append(h("div", { class: "stack" }, name, list, button("+ Malzeme ekle", () => sheet("Malzeme ekle", (inner, done) =>
      inner.append(foodPicker("Ekle", (food, _recipe, grams) => { items.push({ ...food, food_id: food.id, grams }); draw(); done(); }, { recipes: false })), { tall: true }), "wide"),
    button("Kaydet", () => {
      db.saveRecipe(recipe?.id ?? null, name.input.value.trim() || items.map((i) => `${fmt(i.grams, 0)} g ${i.name}`).join(" + "), items.map((i) => [i.food_id, i.grams]));
      close(); app.render(); toast("Tarif kaydedildi");
    }, "primary wide"), recipe && button("Tarifi sil", async () => {
      if (!(await confirm(`“${recipe.name}” tarifi silinsin mi? Yemek planından da çıkar, geçmiş öğün kayıtların değişmez.`, "Sil", true))) return;
      db.deleteRecipe(recipe.id);
      close(); app.render(); toast("Tarif silindi");
    }, "danger wide")));
  }, { tall: true, beforeClose: () => state() === clean || confirm("Tarifteki kaydedilmemiş değişiklikler silinsin mi?") });
}
export const nutrition = { Öğünler: renderMeals, Plan: renderPlan, Besinler: renderFoods };
