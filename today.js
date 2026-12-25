// Bugün: ne kaldı ve sırada ne var.
import { DAYS, MONTHS, fmt, remaining, suggest, todayIso, weekday } from "./calc.js";
import { app, button, h, link, meter, s, toast } from "./ui.js";
import { action, dailyRows, mealNow, mealsLeft, todaysRoutine } from "./shared.js";
import { hasInput, startWorkout } from "./training.js";
import { openAdd } from "./food.js";
import { backupReminder, exportBackup } from "./settings.js";

let details = false;

function ring(ratio, value, text, color) {
  const length = 2 * Math.PI * 58;
  return h("div", { class: "ring" }, s("svg", { viewBox: "0 0 132 132", "aria-hidden": "true" },
    s("circle", { cx: 66, cy: 66, r: 58, fill: "none", stroke: "#282d34", "stroke-width": 11 }),
    ratio > 0 && s("circle", { cx: 66, cy: 66, r: 58, fill: "none", stroke: color, "stroke-width": 11, "stroke-linecap": "round",
      "stroke-dasharray": `${Math.min(ratio, 1) * length} ${length}` })), h("div", {}, h("b", { class: "num" }, value), text));
}

export function renderToday(page) {
  const db = app.db, today = todayIso(), goals = db.goals(), totals = db.dayTotals(today);
  const [, month, day] = today.split("-").map(Number), eaten = totals.kcal;
  const circle = eaten < goals.kcal_min ? [eaten / goals.kcal_max, fmt(goals.kcal_min - eaten, 0), "kcal kaldı", "#338ced"]
    : eaten <= goals.kcal_max ? [eaten / goals.kcal_max, fmt(eaten, 0), "kcal, hedefte", "#53c556"]
      : [1, fmt(eaten - goals.kcal_max, 0), "kcal fazla", "#fbb315"];
  page.append(h("div", { class: "head" }, h("h1", {}, `${DAYS[weekday(today)]}, ${day} ${MONTHS[month - 1]}`)),
    h("div", { class: "today" }, ring(...circle), h("div", { class: "grow" },
      meter("Protein", totals.protein, goals.protein_min),
      details && [["Karb", "carb", "orange"], ["Yağ", "fat", "aqua"], ["Lif", "fiber", "muted"]].map(([name, key, color]) => meter(name, totals[key], goals[`${key}_g`], color)),
      link(details ? "Ayrıntıyı gizle" : "Karb, yağ ve lif", () => { details = !details; app.render(); }))),
    button("Öğün ekle", () => openAdd(today), "primary wide", { style: "margin:14px 0 8px" }));

  const planned = db.plannedProgram(today);
  const week = `Bu hafta ${db.workoutDaysInWeek(today)} / ${fmt(goals.weekly_workouts, 0)} antrenman`;
  const training = hasInput() ? action("barbell", "Antrenman sürüyor", "Yazdıkların duruyor", button("Devam et", () => app.show("Antrenman", "Kayıt")))
    : db.workoutDates(today, today).has(today) ? action("barbell", h("span", { class: "good" }, "Antrenman tamam ✓"), week)
      : planned ? action("barbell", planned.name, `${db.programExercises(planned.id).length} hareket. ${week}`, button("Başla", () => startWorkout(planned.id)))
        : action("barbell", "Bugün dinlenme günü", week, button("Programlar", () => app.show("Antrenman", "Programlar")));

  const category = mealNow(), routine = todaysRoutine();
  const best = eaten < goals.kcal_min ? suggest(remaining(goals, totals, mealsLeft(today)), db.foods(), db.recipes(), db.frequentItems(), category)[0] : null;
  const reminder = backupReminder();
  page.append(h("div", {}, reminder && action("save", "Yedek alma zamanı", reminder, button("Yedekle", exportBackup)), training,
    best ? action("food", `${category} önerisi`, best.text, button("Ekle", () => {
      db.addMeals(today, category, best.items);
      app.render();
      toast(`${category} öğününe eklendi`);
    })) : action("food", "Öğün önerisi", "Bugünkü kalori hedefin tamam."),
    best && h("div", { class: "extra", style: "margin-top:-8px" }, link("Başka öneri göster", () => openAdd(today, true))),
    action("sun", routine.name, `Yaklaşık ${routine.minutes} dk`, button("Aç", () => app.show("Antrenman", "Esneme"))),
    dailyRows(today)));
}
