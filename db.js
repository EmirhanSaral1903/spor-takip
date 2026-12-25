// Veri katmanı: tablolar bellekte tutulur, bilgisayar sürümünün JSON yedeğiyle birebir aynı yapıdadır.
// Her değişiklikten sonra onChange(değişen tablo adları) çağrılır; kalıcı kaydı store.js yapar.
import * as D from "./data.js";
import { InputError, balanceCarbs, byFold, estimate1rm, fold, isStrength, itemMacros, round, scaleFood,
  shiftDay, sumItems, todayIso, validIso, weekBounds, weekday } from "./calc.js";

const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id);
const byId = (a, b) => a.id - b.id;
const between = (start, end) => (row) => start <= row.date && row.date <= end;
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

// Silme ve geri yükleme denetimi için bağlantılar: tablo -> {sütun: üst tablo}
const LINKS = {
  program_exercises: { program_id: "programs", exercise_id: "exercises" },
  workouts: { program_id: "programs" },
  workout_exercises: { workout_id: "workouts", exercise_id: "exercises" },
  workout_sets: { workout_exercise_id: "workout_exercises" },
  recipe_items: { recipe_id: "recipes", food_id: "foods" },
  meal_plan: { food_id: "foods", recipe_id: "recipes" },
  supplement_log: { supplement_id: "supplements" },
};
const UNIQUE = { settings: ["key"], measurements: ["date"], exercises: ["name"], programs: ["name"], foods: ["name"],
  recipes: ["name"], daily_log: ["date"], supplements: ["name"], supplement_log: ["date", "supplement_id"] };

export class Db {
  constructor(tables, onChange = () => {}) {
    this.t = tables;
    this.onChange = onChange;
  }

  /** Kişisel bilgi içermeyen başlangıç: hazır besinler, programlar ve genel hedefler. */
  static fresh() {
    const db = new Db(Object.fromEntries(D.TABLES.map((name) => [name, []])));
    db.t.settings = Object.entries(D.SETTINGS).map(([key, value]) => ({ key, value }));
    db.t.foods = D.FOODS.map(([name, kcal, protein, carb, fat, fiber, portion_name, portion_g, kind], i) =>
      ({ id: i + 1, name, kcal, protein, carb, fat, portion_name, portion_g, fiber, kind }));
    for (const [name, items] of D.RECIPES) {
      db.saveRecipe(null, name, items.map(([food, grams]) => [db.t.foods.find((f) => f.name === food).id, grams]));
    }
    for (const [name, about, items] of D.PROGRAMS) db.saveProgram(null, name, about, items);
    return db;
  }

  // -------------------------------------------------------------- altyapı
  /** work() hata verirse adı geçen tablolar eski hâline döner; yarım kayıt oluşmaz. */
  change(names, work) {
    const before = names.map((name) => [name, this.t[name].map((row) => ({ ...row }))]);
    let result;
    try {
      result = work();
    } catch (error) {
      for (const [name, rows] of before) this.t[name] = rows;
      throw error;
    }
    this.onChange(names);
    return result;
  }
  insert(table, values) {
    const id = this.t[table].reduce((most, row) => Math.max(most, row.id), 0) + 1;
    this.t[table].push({ id, ...values });
    return id;
  }
  remove(table, test) { this.t[table] = this.t[table].filter((row) => !test(row)); }
  get(table, id) { return this.t[table].find((row) => row.id === id) ?? null; }

  // -------------------------------------------------------------- ayarlar
  settings() {
    return { ...D.SETTINGS, ...Object.fromEntries(this.t.settings.map((r) => [r.key, r.value])) };
  }
  saveSettings(values) {
    this.change(["settings"], () => {
      for (const [key, value] of Object.entries(values)) {
        const row = this.t.settings.find((r) => r.key === key);
        if (row) row.value = String(value);
        else this.t.settings.push({ key, value: String(value) });
      }
    });
  }
  goals() {
    const s = this.settings(), goals = {};
    for (const key of ["height_cm", "kcal_min", "kcal_max", "protein_min", "protein_max", "fat_g",
      "steps_min", "steps_max", "water_l", "weekly_workouts"]) goals[key] = Number(s[key]);
    goals.goal_text = s.goal_text;
    for (const key of ["goal_weight", "goal_weight_from"]) goals[key] = s[key] ? Number(s[key]) : null;
    goals.carb_auto = s.carb_auto === "1";
    goals.carb_g = goals.carb_auto ? balanceCarbs(goals) : Number(s.carb_g);
    goals.fiber_g = round(14 * (goals.kcal_min + goals.kcal_max) / 2000);
    return goals;
  }

  // -------------------------------------------------------------- ölçümler
  measurements() { return [...this.t.measurements].sort(byDate); }
  measurementOn(iso) { return this.t.measurements.find((m) => m.date === iso) ?? null; }
  /** Bir güne tek ölçüm: aynı tarihteki kayıt (ve düzenlenen eski kayıt) değiştirilir. */
  saveMeasurement(values, replaceId = null) {
    const row = { date: values.date };
    for (const [column] of D.MEASURES) row[column] = values[column] ?? null;
    row.note = values.note ?? "";
    this.change(["measurements"], () => {
      this.remove("measurements", (m) => m.date === row.date || m.id === replaceId);
      this.insert("measurements", row);
    });
  }
  saveWeight(iso, weight) {
    const old = this.measurementOn(iso);
    if (old && D.MEASURES.some(([c]) => c !== "weight" && c !== "bmi" && old[c] !== null)) {
      throw new InputError("Bugün ayrıntılı bir ölçümün var. Kiloyu İlerleme > Vücut'tan düzenle.");
    }
    const bmi = round(weight / (this.goals().height_cm / 100) ** 2, 1);
    this.saveMeasurement({ date: iso, weight, bmi, note: old?.note ?? "" });
  }
  deleteMeasurement(id) { this.change(["measurements"], () => this.remove("measurements", (m) => m.id === id)); }

  // ------------------------------------------------------------ programlar
  exercises(loggedOnly = false) {
    const used = new Set(this.t.workout_exercises.map((r) => r.exercise_id));
    return this.t.exercises.filter((e) => !loggedOnly || used.has(e.id)).sort(byFold((e) => e.name));
  }
  exerciseId(name) {
    name = name.trim();
    if (!name) throw new InputError("Hareket adı boş olamaz.");
    return this.t.exercises.find((e) => same(e.name, name))?.id ?? this.insert("exercises", { name });
  }
  exerciseName(id) { return this.get("exercises", id).name; }
  programs() { return [...this.t.programs].sort(byId); }
  programExercises(programId) {
    return this.t.program_exercises.filter((r) => r.program_id === programId).sort((a, b) => a.position - b.position)
      .map((r) => ({ name: this.exerciseName(r.exercise_id), sets: r.target_sets, reps: r.target_reps }));
  }
  /** items: [[hareket adı, hedef set, hedef tekrar]] */
  saveProgram(id, name, description, items) {
    name = name.trim();
    if (!name) throw new InputError("Program adı boş olamaz.");
    if (this.t.programs.some((p) => p.name === name && p.id !== id)) throw new InputError(`“${name}” adında bir program zaten var.`);
    return this.change(["programs", "program_exercises", "exercises"], () => {
      if (id === null) id = this.insert("programs", { name, description: description.trim() });
      else Object.assign(this.get("programs", id), { name, description: description.trim() });
      this.remove("program_exercises", (r) => r.program_id === id);
      items.forEach(([exercise, sets, reps], position) => this.insert("program_exercises",
        { program_id: id, exercise_id: this.exerciseId(exercise), position, target_sets: sets, target_reps: reps }));
      return id;
    });
  }
  deleteProgram(id) {
    this.change(["programs", "program_exercises", "workouts"], () => {
      this.remove("programs", (p) => p.id === id);
      this.remove("program_exercises", (r) => r.program_id === id);
      for (const w of this.t.workouts) if (w.program_id === id) w.program_id = null;
    });
  }

  // ----------------------------------------------------------- antrenmanlar
  /** exercises: [{name, note, sets: [[tekrar, ağırlık | null], …]}] */
  saveWorkout(iso, programId, programName, note, exercises, id = null) {
    if (!exercises.length || !exercises.every((e) => e.sets.length)) throw new InputError("En az bir hareket için set girmelisin.");
    return this.change(["workouts", "workout_exercises", "workout_sets", "exercises"], () => {
      const head = { date: iso, program_id: programId, program_name: programName, note: note.trim() };
      if (id === null) id = this.insert("workouts", head);
      else {
        Object.assign(this.get("workouts", id), head);
        this.dropSets(id);
      }
      exercises.forEach((item, position) => {
        const row = this.insert("workout_exercises", { workout_id: id, exercise_id: this.exerciseId(item.name),
          position, note: (item.note ?? "").trim() });
        item.sets.forEach(([reps, weight], i) => this.insert("workout_sets",
          { workout_exercise_id: row, set_no: i + 1, reps, weight }));
      });
      return id;
    });
  }
  dropSets(workoutId) {
    const gone = new Set(this.t.workout_exercises.filter((r) => r.workout_id === workoutId).map((r) => r.id));
    this.remove("workout_sets", (s) => gone.has(s.workout_exercise_id));
    this.remove("workout_exercises", (r) => gone.has(r.id));
  }
  deleteWorkout(id) {
    this.change(["workouts", "workout_exercises", "workout_sets"], () => {
      this.dropSets(id);
      this.remove("workouts", (w) => w.id === id);
    });
  }
  workoutDetail(id) {
    const workout = this.get("workouts", id);
    return workout && { ...workout, exercises: this.t.workout_exercises.filter((r) => r.workout_id === id)
      .sort((a, b) => a.position - b.position)
      .map((r) => ({ name: this.exerciseName(r.exercise_id), note: r.note, sets: this.sets(r.id) })) };
  }
  sets(rowId) {
    return this.t.workout_sets.filter((s) => s.workout_exercise_id === rowId).sort((a, b) => a.set_no - b.set_no)
      .map((s) => [s.reps, s.weight]);
  }
  /** Yeniden eskiye antrenmanlar; set sayısı ve toplam hacim (kg × tekrar) ile. */
  workouts() {
    const totals = new Map();
    const owner = new Map(this.t.workout_exercises.map((r) => [r.id, r.workout_id]));
    for (const s of this.t.workout_sets) {
      const total = totals.get(owner.get(s.workout_exercise_id)) ?? [0, 0];
      totals.set(owner.get(s.workout_exercise_id), [total[0] + 1, total[1] + s.reps * (s.weight ?? 0)]);
    }
    return [...this.t.workouts].sort((a, b) => byDate(b, a))
      .map((w) => ({ ...w, set_count: totals.get(w.id)?.[0] ?? 0, volume: totals.get(w.id)?.[1] ?? 0 }));
  }
  /** Hareketin verilen tarihe kadarki son kayıtları, yeniden eskiye. */
  performances(exercise, before, excludeWorkout = null, limit = 1) {
    const id = this.t.exercises.find((e) => same(e.name, exercise))?.id;
    if (!id) return [];
    return this.t.workout_exercises.filter((r) => r.exercise_id === id)
      .map((r) => ({ row: r, workout: this.get("workouts", r.workout_id) }))
      .filter(({ workout }) => workout.date <= before && workout.id !== excludeWorkout)
      .sort((a, b) => byDate(b.workout, a.workout)).slice(0, limit)
      .map(({ row, workout }) => ({ date: workout.date, note: row.note, sets: this.sets(row.id) }));
  }
  /** Bütün setler, eskiden yeniye: {name, date, reps, weight} */
  setLog() {
    const names = new Map(this.t.exercises.map((e) => [e.id, e.name]));
    const workouts = new Map(this.t.workouts.map((w) => [w.id, w]));
    const rows = new Map(this.t.workout_exercises.map((r) => [r.id, r]));
    return this.t.workout_sets.map((s) => {
      const row = rows.get(s.workout_exercise_id), workout = workouts.get(row.workout_id);
      return { name: names.get(row.exercise_id), date: workout.date, reps: s.reps, weight: s.weight,
        order: [workout.id, row.position, s.set_no] };
    }).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1
      : a.order[0] - b.order[0] || a.order[1] - b.order[1] || a.order[2] - b.order[2]));
  }
  exerciseProgress(exercise) {
    const days = new Map();
    for (const row of this.setLog().filter((r) => same(r.name, exercise))) {
      if (!days.has(row.date)) days.set(row.date, { date: row.date, max_weight: null, one_rm: null, max_reps: 0, volume: 0 });
      const day = days.get(row.date);
      day.max_reps = Math.max(day.max_reps, row.reps);
      if (row.weight) {
        day.max_weight = Math.max(day.max_weight ?? 0, row.weight);
        day.one_rm = Math.max(day.one_rm ?? 0, estimate1rm(row.weight, row.reps));
        day.volume += row.weight * row.reps;
      }
    }
    return [...days.values()];
  }
  setsByExercise(start, end) {
    const counts = {};
    for (const row of this.setLog().filter(between(start, end))) counts[row.name] = (counts[row.name] ?? 0) + 1;
    return counts;
  }
  workoutDates(start, end) { return new Set(this.t.workouts.filter(between(start, end)).map((w) => w.date)); }
  /** Yalnızca esneme, mobilite veya kardiyo yapılan günler sayılmaz. */
  strengthDays(start, end) {
    return new Set(this.t.workouts.filter(between(start, end)).filter((w) => this.t.workout_exercises
      .some((r) => r.workout_id === w.id && isStrength(this.exerciseName(r.exercise_id)))).map((w) => w.date));
  }
  workoutDaysInWeek(iso) { return this.strengthDays(...weekBounds(iso)).size; }
  trainedOn(iso) { return this.strengthDays(iso, iso).size > 0; }

  // ---------------------------------------------------------- haftalık plan
  plan() {
    const s = this.settings(), number = (key) => (/^\d+$/.test(s[key]) ? Number(s[key]) : null);
    return { days: [0, 1, 2, 3, 4, 5, 6].map((d) => number(`plan_${d}`)),
      exam_program: number("exam_program"), exam_on: s.exam_week === weekBounds(todayIso())[0] };
  }
  plannedProgram(iso) {
    const s = this.settings(), find = (id) => this.t.programs.find((p) => String(p.id) === id) ?? null;
    const planned = find(s[`plan_${weekday(iso)}`]);
    return planned && s.exam_week === weekBounds(iso)[0] ? find(s.exam_program) ?? planned : planned;
  }

  // --------------------------------------------------------------- besinler
  foods() { return [...this.t.foods].sort(byFold((f) => f.name)); }
  saveFood(values, id = null) {
    if (this.t.foods.some((f) => f.name === values.name && f.id !== id)) throw new InputError(`“${values.name}” adında bir besin zaten var.`);
    return this.change(["foods"], () => {
      if (id === null) return this.insert("foods", values);
      Object.assign(this.get("foods", id), values);
      return id;
    });
  }
  deleteFood(id) {
    const used = [...new Set(this.t.recipe_items.filter((i) => i.food_id === id).map((i) => this.get("recipes", i.recipe_id).name))];
    if (used.length) throw new InputError(`Bu besin şu tariflerde kullanılıyor, önce tariften çıkar: ${used.join("; ")}`);
    this.change(["foods", "meal_plan"], () => {
      this.remove("foods", (f) => f.id === id);
      this.remove("meal_plan", (p) => p.food_id === id);
    });
  }
  recipes() {
    return [...this.t.recipes].sort(byFold((r) => r.name)).map((recipe) => {
      const items = this.t.recipe_items.filter((i) => i.recipe_id === recipe.id).sort(byId)
        .map((i) => ({ ...this.get("foods", i.food_id), food_id: i.food_id, grams: i.grams }));
      return { ...recipe, items, ...sumItems(items) };
    });
  }
  /** items: [[besin kimliği, gram]] */
  saveRecipe(id, name, items) {
    name = name.trim();
    if (!name) throw new InputError("Tarif adı boş olamaz.");
    if (!items.length) throw new InputError("Tarife en az bir malzeme ekle.");
    if (this.t.recipes.some((r) => r.name === name && r.id !== id)) throw new InputError(`“${name}” adında bir tarif zaten var.`);
    return this.change(["recipes", "recipe_items"], () => {
      if (id === null) id = this.insert("recipes", { name });
      else this.get("recipes", id).name = name;
      this.remove("recipe_items", (i) => i.recipe_id === id);
      for (const [food_id, grams] of items) this.insert("recipe_items", { recipe_id: id, food_id, grams });
      return id;
    });
  }
  deleteRecipe(id) {
    this.change(["recipes", "recipe_items", "meal_plan"], () => {
      this.remove("recipes", (r) => r.id === id);
      this.remove("recipe_items", (i) => i.recipe_id === id);
      this.remove("meal_plan", (p) => p.recipe_id === id);
    });
  }

  // ---------------------------------------------------------------- öğünler
  /** items: [[ad, gram, besin değerleri]] */
  addMeals(iso, category, items) {
    this.change(["meal_entries"], () => items.forEach(([name, grams, macros]) => this.insert("meal_entries",
      { date: iso, category, name, grams, ...Object.fromEntries(D.MACROS.map((k) => [k, macros[k] ?? 0])) })));
  }
  mealsOn(iso) { return this.t.meal_entries.filter((m) => m.date === iso).sort(byId); }
  copyMeals(source, target, category = null) {
    const rows = this.mealsOn(source).filter((m) => category === null || m.category === category);
    this.change(["meal_entries"], () => rows.forEach(({ id, ...row }) => this.insert("meal_entries", { ...row, date: target })));
    return rows.length;
  }
  /** Gram değişince kayıttaki besin değerleri de aynı oranda değişir. */
  updateMeal(id, grams, category) {
    this.change(["meal_entries"], () => {
      const row = this.get("meal_entries", id);
      for (const key of D.MACROS) row[key] = row[key] * grams / row.grams;
      Object.assign(row, { grams, category });
    });
  }
  deleteMeal(id) { this.change(["meal_entries"], () => this.remove("meal_entries", (m) => m.id === id)); }
  /** Son günlerde en az iki kez yenenler, sıktan seyreğe: ad -> son yenen gram */
  frequentItems(days = 60) {
    const since = shiftDay(todayIso(), -days), seen = new Map();
    for (const m of [...this.t.meal_entries].sort(byDate)) {
      const old = seen.get(m.name);
      seen.set(m.name, { n: (old?.n ?? 0) + (m.date > since), last: m.date, grams: m.grams });
    }
    return Object.fromEntries([...seen].filter(([, v]) => v.n > 1)
      .sort(([x, a], [y, b]) => b.n - a.n || (a.last < b.last ? 1 : a.last > b.last ? -1 : x < y ? -1 : 1))
      .map(([name, v]) => [name, v.grams]));
  }
  dayTotals(iso) {
    const meals = this.mealsOn(iso);
    return Object.fromEntries(D.MACROS.map((key) => [key, meals.reduce((total, m) => total + m[key], 0)]));
  }
  dailyHistory(start, end) {
    const days = {};
    for (const m of this.t.meal_entries.filter(between(start, end))) {
      const day = days[m.date] ??= { kcal: 0, protein: 0, fiber: 0 };
      for (const key of ["kcal", "protein", "fiber"]) day[key] += m[key];
    }
    for (const { date, water_l, steps } of this.t.daily_log.filter(between(start, end))) {
      days[date] = { ...days[date], water_l, steps };
    }
    return days;
  }

  // ------------------------------------------------------------- yemek planı
  plannedMeals(start, end) {
    const rows = this.t.meal_plan.filter(between(start, end)).sort(byDate);
    const recipes = rows.some((r) => r.recipe_id) ? new Map(this.recipes().map((r) => [r.id, r])) : new Map();
    return rows.map((row) => {
      if (row.food_id) {
        const food = this.get("foods", row.food_id);
        return { ...row, name: food.name, ...scaleFood(food, row.grams), items: [{ ...food, grams: row.grams }] };
      }
      const recipe = recipes.get(row.recipe_id), ratio = row.grams / recipe.grams;
      return { ...row, name: recipe.name, ...itemMacros(recipe, row.grams),
        items: recipe.items.map((i) => ({ ...i, grams: i.grams * ratio })) };
    });
  }
  planMeal(dates, category, grams, item, isRecipe) {
    if (!dates.length) throw new InputError("En az bir gün seç.");
    this.change(["meal_plan"], () => dates.forEach((date) => this.insert("meal_plan", { date, category,
      food_id: isRecipe ? null : item.id, recipe_id: isRecipe ? item.id : null, grams, logged: 0 })));
  }
  deletePlanned(id) { this.change(["meal_plan"], () => this.remove("meal_plan", (p) => p.id === id)); }
  copyPlanWeek(source, target) {
    const rows = this.t.meal_plan.filter(between(source, shiftDay(source, 6))).sort(byDate);
    this.change(["meal_plan"], () => rows.forEach(({ id, ...row }) => this.insert("meal_plan",
      { ...row, date: shiftDay(target, weekday(row.date)), logged: 0 })));
    return rows.length;
  }
  logPlanned(iso) {
    const rows = this.plannedMeals(iso, iso).filter((r) => !r.logged);
    this.change(["meal_plan", "meal_entries"], () => rows.forEach((row) => {
      this.insert("meal_entries", { date: iso, category: row.category, name: row.name, grams: row.grams,
        ...Object.fromEntries(D.MACROS.map((k) => [k, row[k]])) });
      this.get("meal_plan", row.id).logged = 1;
    }));
    return rows.length;
  }

  // ------------------------------------------------- su, adım, takviyeler
  dailyLog(iso) { return this.t.daily_log.find((d) => d.date === iso) ?? { date: iso, water_l: 0, steps: 0 }; }
  setDaily(iso, values) {
    this.change(["daily_log"], () => {
      const row = { ...this.dailyLog(iso), ...values };
      this.remove("daily_log", (d) => d.date === iso);
      this.t.daily_log.push(row);
    });
  }
  supplements() { return this.t.supplements.filter((s) => s.active).sort(byId); }
  addSupplement(name) {
    name = name.trim();
    if (!name) throw new InputError("Takviye adı boş olamaz.");
    this.change(["supplements"], () => {
      const old = this.t.supplements.find((s) => s.name === name);
      if (old) old.active = 1;
      else this.insert("supplements", { name, active: 1 });
    });
  }
  /** Pasifleştirir; geçmiş işaretler silinmez. */
  removeSupplement(id) { this.change(["supplements"], () => { this.get("supplements", id).active = 0; }); }
  supplementsTaken(iso) { return new Set(this.t.supplement_log.filter((r) => r.date === iso).map((r) => r.supplement_id)); }
  setSupplement(iso, id, taken) {
    this.change(["supplement_log"], () => {
      this.remove("supplement_log", (r) => r.date === iso && r.supplement_id === id);
      if (taken) this.t.supplement_log.push({ date: iso, supplement_id: id });
    });
  }

  // ----------------------------------------------------------------- yedek
  exportJson() {
    const now = new Date(Date.now() - new Date().getTimezoneOffset() * 60000);
    return JSON.stringify({ app: "spor", version: D.VERSION, exported_at: now.toISOString().slice(0, 19), tables: this.t }, null, 1);
  }
}

function clean(table, name, [kind, required, fallback], value) {
  if (value === undefined || value === null || (value === "" && kind !== "TEXT")) {
    if (fallback !== null) return fallback;
    if (required) throw new InputError(`Yedek hatalı: ${table}.${name} boş olamaz.`);
    return null;
  }
  if (name === "date") {
    if (!validIso(String(value))) throw new InputError(`Yedek hatalı: ${table}.${name} = ${value}`);
    return String(value);
  }
  if (kind === "TEXT") return String(value);
  const number = Number(value);
  if (!Number.isFinite(number) || (kind === "INTEGER" && !Number.isInteger(number))) {
    throw new InputError(`Yedek hatalı: ${table}.${name} = ${value}`);
  }
  return number;
}

/** Yedek metnini doğrular ve yeni tabloları döndürür. Hata varsa eldeki verilere dokunulmaz. */
export function readBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { data = null; }
  if (data?.app !== "spor" || typeof data.tables !== "object" || !data.tables) {
    throw new InputError("Bu dosya geçerli bir uygulama yedeği değil.");
  }
  if ((data.version ?? 0) > D.VERSION) throw new InputError("Yedek, uygulamanın daha yeni bir sürümüyle alınmış.");
  const missing = D.TABLES.filter((name) => !Array.isArray(data.tables[name]));
  if (missing.length) throw new InputError(`Yedekte eksik bölümler var: ${missing.join(", ")}. Bilgisayardaki uygulamadan yeni bir yedek al.`);
  const tables = {};
  for (const table of D.TABLES) {
    const columns = D.SCHEMA[table];
    tables[table] = data.tables[table].map((row) => {
      const unknown = Object.keys(row ?? {}).filter((name) => !(name in columns));
      if (unknown.length) throw new InputError(`Yedek hatalı: ${table} bölümünde bilinmeyen alan: ${unknown.join(", ")}`);
      return Object.fromEntries(Object.entries(columns).map(([name, rule]) => [name, clean(table, name, rule, row?.[name])]));
    });
    const unique = (columns) => new Set(tables[table].map((row) => JSON.stringify(columns.map((c) => row[c])))).size;
    if (("id" in columns && unique(["id"]) < tables[table].length)
      || (UNIQUE[table] && unique(UNIQUE[table]) < tables[table].length)) {
      throw new InputError(`Yedek hatalı: ${table} bölümünde aynı kayıt iki kez var.`);
    }
  }
  for (const [table, links] of Object.entries(LINKS)) {
    for (const [column, parent] of Object.entries(links)) {
      const known = new Set(tables[parent].map((row) => row.id));
      if (tables[table].some((row) => row[column] !== null && !known.has(row[column]))) {
        throw new InputError(`Yedek hatalı: ${table}.${column} var olmayan bir kayda bağlı.`);
      }
    }
  }
  if (tables.meal_plan.some((p) => (p.food_id === null) === (p.recipe_id === null))) throw new InputError("Yedek hatalı: yemek planı.");
  const goals = new Db(tables).goals();
  if (Object.values(goals).some((value) => Number.isNaN(value))) throw new InputError("Yedek hatalı: hedefler sayı değil.");
  return tables;
}
