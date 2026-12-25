// İlerleme: vücut ölçümleri, haftalık rapor, grafikler ve kalori ihtiyacı.
import * as D from "./data.js";
import { ENERGY_GOALS, InputError, KCAL_PER_KG, WINDOW, amount, buildReport, calorieTarget, compareMeasurements, energyNeed, fmt, fmtInput,
  isoToTr, longDate, records, regionRows, round as rounded, shiftDay, signed, todayIso, weekBounds, weightForecast } from "./calc.js";
import { app, askNumber, barChart, button, confirm, field, figures, h, icon, lineChart, link, more, rowBars, segment, select, sheet, toast, weekNav } from "./ui.js";

const ESSENTIAL = ["weight", "body_fat_pct", "muscle_mass", "waist"];
const LIMITS = { weight: 400, body_fat_pct: 80, bmr: 8000, bmi: 120 };
let metric = "weight", week = weekBounds(todayIso())[0], kind = "Kalori", days = "14 gün", exercise = "", strengthKey = "max_weight";
export function resetProgress() { week = weekBounds(todayIso())[0]; }

// ================================================================== vücut
function renderBody(page) {
  const db = app.db, rows = db.measurements(), goals = db.goals(), goal = goals.goal_weight;
  const [, name, unit] = D.MEASURES.find(([c]) => c === metric);
  page.append(h("div", { class: "row", style: "margin-bottom:12px" }, button("Ölçüm ekle", () => editMeasurement(null), "primary grow"),
    more("Seçenekler", () => [["Yalnızca kilomu kaydet", askWeight], [goal === null ? "Hedef kilo koy" : "Hedef kiloyu değiştir", askGoal],
      goal !== null && ["Hedef kiloyu kaldır", () => { db.saveSettings({ goal_weight: "", goal_weight_from: "" }); app.render(); }], ["İki ölçümü karşılaştır", openCompare]])),
  goal !== null ? h("p", { style: "margin-bottom:12px" }, forecastText(rows, goal, goals.goal_weight_from)) : link("Hedef kilo koy", askGoal),
  h("section", { class: "card" }, select(D.MEASURES.map(([c, label]) => [c, label]), metric, (value) => { metric = value; app.render(); }, { "aria-label": "Ölçü" }),
    lineChart(name, unit, rows.filter((r) => r[metric] !== null).map((r) => [r.date, r[metric]]), metric === "weight" ? goal : null)),
  h("section", { class: "card" }, h("h2", {}, "Ölçümler"), rows.length ? [...rows].reverse().map((r) => h("button", { type: "button", class: "item", onclick: () => editMeasurement(r) },
    h("div", { class: "grow" }, h("div", {}, isoToTr(r.date)), h("div", { class: "muted small" }, [r.body_fat_pct !== null && `yağ %${fmt(r.body_fat_pct)}`,
      r.muscle_mass !== null && `kas ${fmt(r.muscle_mass)} kg`, r.waist !== null && `bel ${fmt(r.waist)} cm`, r.note].filter(Boolean).join(", "))),
    h("b", { class: "right num" }, `${fmt(r.weight)} kg`), icon("right"))) : h("p", { class: "muted" }, "Henüz ölçüm yok.")));
}
function forecastText(rows, goal, start) {
  const data = weightForecast(rows, goal, start, todayIso()), name = `${fmt(goal)} kg`;
  if (data.reached) return `${name} hedefine ulaştın.`;
  if (data.left === null) return `Hedefin ${name}. ${data.reason}`;
  return `${name} hedefine ${fmt(data.left)} kg kaldı. ${data.date ? `Bu hızla yaklaşık ${longDate(data.date)}.` : data.reason}`;
}
function askGoal() {
  const db = app.db;
  askNumber("Hedef kilo", "Hedef kilon (kg)", db.goals().goal_weight, "decimal", [30, 300], (value) => {
    if (value === null) throw new InputError("Hedef kilonu yaz.");
    db.saveSettings({ goal_weight: value, goal_weight_from: db.measurements().at(-1)?.weight ?? "" });
    metric = "weight";
    toast("Hedef kilo kaydedildi");
  });
}
function askWeight() {
  askNumber("Bugünkü kilon", "Kilo (kg)", null, "decimal", [30, 300], (value) => {
    if (value === null) throw new InputError("Kilonu yaz.");
    app.db.saveWeight(todayIso(), value);
    toast("Kilon kaydedildi");
  });
}

function editMeasurement(row) {
  const db = app.db;
  sheet(row ? "Ölçümü düzenle" : "Ölçüm ekle", (body, close) => {
    const day = field("Tarih", row?.date ?? todayIso(), "date", { max: todayIso() }), note = field("Not", row?.note ?? ""), fields = {};
    const make = ([column, label, unit]) => { fields[column] = field(unit ? `${label} (${unit})` : label, fmtInput(row?.[column]), "decimal"); return fields[column]; };
    const pick = (test) => D.MEASURES.filter(([c, , , , group]) => !ESSENTIAL.includes(c) && test(group)).map(make);
    const essential = ESSENTIAL.map((c) => make(D.MEASURES.find(([column]) => column === c)));
    const rest = h("div", { class: "stack", hidden: true }, h("b", {}, "Genel"), h("div", { class: "grid2" }, pick((g) => g === "main")),
      h("b", {}, "Bölge analizi"), h("div", { class: "grid2" }, pick((g) => g.startsWith("seg"))), h("b", {}, "Mezura"), h("div", { class: "grid2" }, pick((g) => g === "tape")),
      button("Boş alanları hesapla", () => {
        const v = read(), derived = { bmi: v.weight / (db.goals().height_cm / 100) ** 2 };
        if (v.body_fat_pct !== null) { derived.fat_mass = v.weight * v.body_fat_pct / 100; derived.ffm = v.weight - derived.fat_mass; }
        for (const [c, value] of Object.entries(derived)) if (v[c] === null) fields[c].input.value = fmtInput(rounded(value, 1));
      }));
    const toggle = link("Tüm alanlar", () => { rest.hidden = !rest.hidden; toggle.textContent = rest.hidden ? "Tüm alanlar" : "Daha az alan"; });
    if (row && Object.keys(fields).some((c) => !ESSENTIAL.includes(c) && c !== "bmi" && row[c] !== null)) { rest.hidden = false; toggle.textContent = "Daha az alan"; }
    const read = () => {
      const v = Object.fromEntries(Object.entries(fields).map(([c, f]) => [c, f.number(0, LIMITS[c] ?? 300, c === "weight")]));
      if (!v.weight) throw new InputError("Kilo sıfırdan büyük olmalı.");
      for (const c of ["fat_mass", "muscle_mass", "ffm", "body_water"]) {
        if (v[c] !== null && v[c] > v.weight) throw new InputError(`${D.MEASURES.find(([x]) => x === c)[1]} toplam kilodan büyük olamaz.`);
      }
      return v;
    };
    body.append(h("div", { class: "stack" }, day, h("div", { class: "grid2" }, essential), note, toggle, rest, button("Kaydet", async () => {
      const iso = day.input.value, values = read();
      if (!iso) throw new InputError("Tarihi seç.");
      if (iso > todayIso()) throw new InputError("Tarih gelecekte olamaz.");
      const existing = db.measurementOn(iso);
      if (existing && existing.id !== row?.id && !(await confirm(`${isoToTr(iso)} için zaten bir ölçüm var (${fmt(existing.weight)} kg). Bu formdaki değerlerle değiştirilsin mi?`, "Değiştir"))) return;
      db.saveMeasurement({ date: iso, note: note.input.value.trim(), ...values }, row?.id ?? null);
      close(); app.render(); toast("Ölçüm kaydedildi");
    }, "primary wide"), row && button("Ölçümü sil", async () => {
      if (!(await confirm(`${isoToTr(row.date)} tarihli ölçüm silinsin mi? Geri alınamaz.`, "Sil", true))) return;
      db.deleteMeasurement(row.id);
      close(); app.render(); toast("Ölçüm silindi");
    }, "danger wide")));
  }, { tall: true });
}

function openCompare() {
  const rows = app.db.measurements();
  if (rows.length < 2) throw new InputError("Karşılaştırmak için iki ölçüm gerekiyor.");
  let first = rows[0].date, second = rows.at(-1).date;
  sheet("Karşılaştır", (body) => {
    const area = h("div", {}), options = [...rows].reverse().map((r) => [r.date, isoToTr(r.date)]);
    const draw = () => {
      if (first === second) { area.replaceChildren(h("p", { class: "muted" }, "Karşılaştırmak için iki farklı tarih seç.")); return; }
      const [old, now] = [first, second].sort().map((iso) => rows.find((r) => r.date === iso));
      area.replaceChildren(h("table", { class: "table" }, h("tr", {}, h("th", {}, "Değer"), h("th", {}, "Önce"), h("th", {}, "Sonra"), h("th", {}, "Fark")),
        compareMeasurements(old, now).map((r) => {
          const n = r.unit === "kcal" ? 0 : 1, mark = { 1: " ✓", "-1": " ✗" }[r.verdict] ?? "";
          return h("tr", {}, h("td", {}, r.label, r.unit && h("span", { class: "muted" }, ` (${r.unit})`)), h("td", {}, fmt(r.old, n)), h("td", {}, fmt(r.new, n)),
            h("td", { class: r.verdict > 0 ? "good" : r.verdict < 0 ? "bad" : "" }, r.diff === null ? "–" : signed(r.diff, n) + mark));
        })), h("p", { class: "muted small", style: "margin-top:10px" }, "✓ hedefe uygun değişim, ✗ ters yönde."));
    };
    draw();
    body.append(h("div", { class: "stack" }, h("div", { class: "grid2" }, select(options, first, (v) => { first = v; draw(); }, { "aria-label": "İlk tarih" }),
      select(options, second, (v) => { second = v; draw(); }, { "aria-label": "İkinci tarih" })), area));
  }, { tall: true });
}

// ========================================================== haftalık rapor
function renderReport(page) {
  const db = app.db, data = buildReport(db, week), goals = db.goals(), marks = { good: "✓", warn: "!", note: "•" };
  const average = (title, key, unit) => {
    const now = data.average[key], before = data.previous[key];
    return [title, fmt(now, 0, now === null ? "" : unit), now === null ? "tamamlanan gün yok" : before === null ? `${data.average[`${key}_days`]} günlük kayıt` : `Önceki hafta ${fmt(before, 0)}`];
  };
  const history = [0, 1, 2, 3, 4, 5, 6].map((i) => shiftDay(week, i)).map((d) => [d, data.history[d]?.kcal ?? null]);
  page.append(weekNav(week, (iso) => { week = iso; app.render(); }, { future: false }), figures([
    ["Kilo hızı", data.rate === null ? "–" : signed(data.rate, 2, "kg/hf"), "son haftaların eğilimi"], average("Ortalama kalori", "kcal", "kcal"),
    average("Ortalama protein", "protein", "g"), average("Ortalama adım", "steps", ""), ["Antrenman", `${data.workouts} / ${fmt(goals.weekly_workouts, 0)}`, "gün"]]),
  h("section", { class: "card" }, data.insights.map(([type, text]) => h("div", { class: "note" }, h("b", { class: type === "note" ? "muted" : type }, marks[type]), h("span", {}, text)))),
  h("section", { class: "card" }, h("h2", {}, "Bölge başına set"), Object.keys(data.sets).length ? [rowBars(regionRows(data.sets)), h("p", { class: "muted small" }, "Yardımcı çalışan bölge yarım set sayılır.")]
    : h("p", { class: "muted" }, "Bu hafta direnç antrenmanı kaydı yok.")),
  h("section", { class: "card" }, h("h2", {}, "Günlük kalori"), barChart("kcal", history, [goals.kcal_min, goals.kcal_max])));
}

// =============================================================== grafikler
const DAILY = { Kalori: ["kcal", "kcal", "kcal_min", "kcal_max"], Protein: ["protein", "g", "protein_min", "protein_max"],
  Lif: ["fiber", "g", "fiber_g", "fiber_g"], Adım: ["steps", "adım", "steps_min", "steps_max"] };
const STRENGTH = { max_weight: ["Maks. ağırlık", "kg"], one_rm: ["Tahmini 1RM", "kg"], max_reps: ["Maks. tekrar", ""], volume: ["Hacim", "kg"] };

function renderCharts(page) {
  const db = app.db, today = todayIso();
  page.append(h("div", { style: "margin-bottom:12px" }, segment([...Object.keys(DAILY), "Kuvvet", "Rekorlar"], kind, (value) => { kind = value; app.render(); }, true)));
  if (kind === "Rekorlar") {
    const rows = records(db.setLog());
    page.append(h("p", { class: "muted small", style: "margin-bottom:10px" }, rows.length ? "Her harekette en ağır setin; ağırlık eşitse en çok tekrarlısı." : "Antrenman kaydettikçe rekorların burada listelenecek."),
      rows.length > 0 && h("section", { class: "card" }, rows.map((r) => h("div", { class: "item" }, h("div", { class: "grow" }, h("div", {}, r.name),
        h("div", { class: "muted small" }, `${isoToTr(r.date)}, ${r.previous ? `önceki ${amount(r.name, ...r.previous)}` : "ilk kayıt"}`)), h("b", { class: "right num" }, amount(r.name, r.weight, r.reps))))));
  } else if (kind === "Kuvvet") {
    const names = db.exercises(true).map((e) => e.name);
    if (!names.length) { page.append(h("p", { class: "muted" }, "Antrenman kaydettikçe gelişimin burada çizilecek.")); return; }
    if (!names.includes(exercise)) exercise = names[0];
    const rows = db.exerciseProgress(exercise), [title, unit] = STRENGTH[strengthKey], points = rows.filter((r) => r[strengthKey]).map((r) => [r.date, r[strengthKey]]);
    page.append(h("div", { class: "stack", style: "margin-bottom:12px" }, select(names, exercise, (value) => { exercise = value; app.render(); }, { "aria-label": "Hareket" }),
      select(Object.entries(STRENGTH).map(([key, [text]]) => [key, text]), strengthKey, (value) => { strengthKey = value; app.render(); }, { "aria-label": "Değer" })),
    h("section", { class: "card" }, points.length ? lineChart(title, unit, points) : h("p", { class: "muted" }, "Bu hareket ağırlıksız kaydedilmiş, “Maks. tekrar”ı seç."),
      points.length > 1 && h("p", { class: "muted small" }, `İlk kayda göre ${signed(points.at(-1)[1] - points[0][1], 1, unit)}`)),
    h("section", { class: "card" }, h("table", { class: "table" }, h("tr", {}, ["Tarih", "Ağırlık", "1RM", "Tekrar"].map((x) => h("th", {}, x))), [...rows].reverse().slice(0, 30).map((r) =>
      h("tr", {}, h("td", {}, isoToTr(r.date)), h("td", {}, fmt(r.max_weight, 2)), h("td", {}, fmt(r.one_rm)), h("td", {}, String(r.max_reps)))))));
  } else {
    const [key, unit, low, high] = DAILY[kind], count = parseInt(days, 10), start = shiftDay(today, 1 - count), history = db.dailyHistory(start, today), goals = db.goals();
    const points = Array.from({ length: count }, (_, i) => shiftDay(start, i)).map((d) => [d, history[d]?.[key] || null]), logged = points.filter((p) => p[1]).map((p) => p[1]);
    page.append(h("div", { style: "margin-bottom:12px" }, segment(["14 gün", "30 gün"], days, (value) => { days = value; app.render(); })), h("section", { class: "card" },
      barChart(unit, points, [goals[low], goals[high]], logged.length ? `Kayıtlı ${logged.length} günün ortalaması ${fmt(logged.reduce((a, b) => a + b, 0) / logged.length, 0, unit)}` : "")));
  }
}

// ========================================================= kalori ihtiyacı
let how = false;
function renderEnergy(page) {
  const db = app.db, today = todayIso(), goals = db.goals(), rows = db.measurements(), data = energyNeed(db.dailyHistory(shiftDay(today, -WINDOW), today), rows, goals, today);
  const saved = db.settings().energy_goal, goal = saved in ENERGY_GOALS ? saved : "Yağ yak";
  const target = data.need === null ? null : calorieTarget(data.need, rows.at(-1).weight, goal), range = (a, b) => `${fmt(a, 0)}–${fmt(b, 0)} kcal`;
  const same = target && Math.max(Math.abs(target[0] - goals.kcal_min), Math.abs(target[1] - goals.kcal_max)) < 100;
  page.append(figures([["Günlük ihtiyacın", fmt(data.need, 0, data.need === null ? "" : "kcal"), data.need === null ? "henüz yeterli kayıt yok" : `hata payı ±${fmt(rounded(data.margin / 10) * 10, 0)}`],
    ["Ortalama yediğin", fmt(data.average, 0, data.average === null ? "" : "kcal"), `${data.days} eksiksiz gün`],
    ["Kilo değişimin", data.weekly === null ? "–" : signed(data.weekly, 2, "kg/hf"), `${data.weights} tartı`]]),
  h("section", { class: "card" }, h("h2", {}, "Önerilen hedef"), segment(Object.keys(ENERGY_GOALS), goal, (value) => { db.saveSettings({ energy_goal: value }); app.render(); }),
    h("div", { style: "margin-top:12px" }, target ? [h("p", {}, `Günde ${range(...target)}. Şu anki hedefin ${range(goals.kcal_min, goals.kcal_max)}${same ? ", bununla uyumlu." : "."}`),
      button("Hedefimi güncelle", async () => {
        if (!(await confirm(`Günlük kalori hedefin ${range(...target)} olsun mu? Protein ve yağ hedefin aynı kalır.`, "Güncelle"))) return;
        db.saveSettings({ kcal_min: target[0], kcal_max: target[1] });
        app.render(); toast("Kalori hedefin güncellendi");
      }, "primary wide", { style: "margin-top:12px" })] : [h("p", {}, "Hesap için eksik olanlar:"), ...data.missing.map((text) => h("p", { class: "muted small", style: "margin-top:6px" }, `• ${text}`))])),
  button("Bugünkü kilomu kaydet", askWeight, "wide"),
  link("Nasıl hesaplanıyor?", () => { how = !how; app.render(); }),
  how && h("p", { class: "muted small" }, `Ortalama yediğin kalori − günlük kilo değişimi × ${fmt(KCAL_PER_KG, 0)} kcal. En fazla son ${WINDOW} gün kullanılır, bugün sayılmaz. `
    + "Diyetin ilk iki haftasındaki hızlı su kaybı sonucu olduğundan yüksek gösterebilir. Haftada 2–3 sabah, aç karnına tartılman hesabı isabetli yapar."));
}
export const progress = { Vücut: renderBody, "Haftalık rapor": renderReport, Grafikler: renderCharts, "Kalori ihtiyacı": renderEnergy };
