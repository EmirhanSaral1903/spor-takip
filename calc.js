// Arayüzden bağımsız hesaplar. Python sürümündeki utils, strength, report ve diet ile aynı kurallar;
// tests/test_telefon.py iki sürümün aynı sonucu verdiğini denetler.
import * as D from "./data.js";

export class InputError extends Error {}

export const DAYS = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
export const SHORT_DAYS = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
export const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos",
  "Eylül", "Ekim", "Kasım", "Aralık"];

const sum = (list) => list.reduce((a, b) => a + b, 0);
const low = (text) => text.trim().toLowerCase();

// ---------------------------------------------------------------- tarih
const DAY_MS = 86400000;
const pad = (n) => String(n).padStart(2, "0");

export function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
const dayNumber = (iso) => Date.parse(`${iso}T00:00:00Z`) / DAY_MS;
export const ordinal = (iso) => dayNumber(iso) + 719163;           // Python'daki toordinal
export const shiftDay = (iso, days) =>
  new Date((dayNumber(iso) + days) * DAY_MS).toISOString().slice(0, 10);
export const weekday = (iso) => (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7;   // 0 = Pazartesi
export const daysBetween = (a, b) => dayNumber(b) - dayNumber(a);
export function weekBounds(iso) {
  const monday = shiftDay(iso, -weekday(iso));
  return [monday, shiftDay(monday, 6)];
}
export const isoToTr = (iso) => iso.split("-").reverse().join(".");
export const shortDate = (iso) => isoToTr(iso).slice(0, 5);
export function longDate(iso) {
  const [year, month, day] = iso.split("-").map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}
export function validIso(text) {
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(dayNumber(text))
    && shiftDay(text, 0) === text && text >= "1900";
}

// ----------------------------------------------------------------- sayı
/** Python'daki round(): tam ortadaki değer çift olana yuvarlanır. */
export function round(x, n = 0) {
  if (Number.isInteger(x * 2 ** (n + 1))) {
    const y = x * 10 ** n, floor = Math.floor(y);
    if (y - floor === 0.5) return (floor % 2 ? floor + 1 : floor) / 10 ** n;
  }
  return Number(x.toFixed(Math.max(n, 0)));
}

export function fmt(value, decimals = 1, unit = "") {
  if (value === null || value === undefined) return "–";
  let [whole, part = ""] = Math.abs(round(value, decimals)).toFixed(decimals).split(".");
  whole = whole.replace(/\B(?=(\d{3})+$)/g, ".");
  part = part.replace(/0+$/, "");
  const sign = round(value, decimals) < 0 ? "-" : "";
  return `${sign}${whole}${part ? `,${part}` : ""}${unit ? ` ${unit}` : ""}`;
}
export const signed = (value, decimals = 1, unit = "") =>
  (value > 0 ? "+" : "") + fmt(value, decimals, unit);

/** Giriş kutusuna yazılacak biçim (binlik ayraç yok). */
export function fmtInput(value) {
  if (value === null || value === undefined || value === "") return "";
  return String(Number(Number(value).toFixed(2))).replace(".", ",");
}

export function parseNumber(text, label = "Değer", { min = 0, max = null, required = false, whole = false } = {}) {
  text = String(text ?? "").replace(/\s/g, "");
  if (whole && /^-?\d{1,3}(\.\d{3})+$/.test(text)) text = text.replaceAll(".", "");
  if (!text) {
    if (required) throw new InputError(`${label} boş bırakılamaz.`);
    return null;
  }
  if (text.includes(",")) text = text.replaceAll(".", "").replace(",", ".");
  if (!/^-?(\d+(\.\d*)?|\.\d+)$/.test(text)) throw new InputError(`${label}: “${text}” geçerli bir sayı değil.`);
  const value = Number(text);
  if (min !== null && value < min) throw new InputError(`${label} en az ${fmt(min)} olmalı.`);
  if (max !== null && value > max) throw new InputError(`${label} en fazla ${fmt(max)} olabilir.`);
  if (whole && !Number.isInteger(value)) throw new InputError(`${label} tam sayı olmalı.`);
  return value;
}

const FOLD = { ı: "i", İ: "i", ş: "s", Ş: "s", ğ: "g", Ğ: "g", ü: "u", Ü: "u", ö: "o", Ö: "o", ç: "c", Ç: "c", â: "a", Â: "a", î: "i", Î: "i" };
/** Aramada Türkçe karakter ve büyük/küçük harf farkını yok sayar. */
export const fold = (text) => text.replace(/[ıİşŞğĞüÜöÖçÇâÂîÎ]/g, (c) => FOLD[c]).toLowerCase();
/** Python ile aynı sıralama: ekran dilinden bağımsız. */
export const byFold = (key) => (a, b) => {
  const x = fold(key(a)), y = fold(key(b));
  return x < y ? -1 : x > y ? 1 : 0;
};

export function estimate1rm(weight, reps) {
  if (!weight || !reps) return null;
  return reps === 1 ? weight : weight * (1 + reps / 30);
}
export const macroKcal = (protein, carb, fat) => protein * 4 + carb * 4 + fat * 9;

export const scaleFood = (food, grams) =>
  Object.fromEntries(D.MACROS.map((key) => [key, food[key] * grams / 100]));
export function sumItems(items) {
  const total = { grams: 0, kcal: 0, protein: 0, carb: 0, fat: 0, fiber: 0 };
  for (const item of items) {
    total.grams += item.grams;
    for (const [key, value] of Object.entries(scaleFood(item, item.grams))) total[key] += value;
  }
  return total;
}
export function balanceCarbs(goals) {
  const kcal = (goals.kcal_min + goals.kcal_max) / 2;
  const protein = (goals.protein_min + goals.protein_max) / 2;
  return Math.max(0, round((kcal - protein * 4 - goals.fat_g * 9) / 4));
}

// ----------------------------------------------------- hareket kütüphanesi
export const EXERCISES = D.EXERCISES.map(([name, group, kind, sets, reps, how, primary, helpers]) =>
  ({ name, group, kind, sets, reps, how, primary, helpers }));
const BY_NAME = new Map(EXERCISES.map((e) => [low(e.name), e]));
export const findExercise = (name) => BY_NAME.get(low(name)) ?? null;
export function isStrength(name) {
  const exercise = findExercise(name);
  return !exercise || !D.NON_STRENGTH.includes(exercise.kind);
}
export const ROUTINES = D.ROUTINES.map(([name, about, steps, minutes]) => ({ name, about, steps, minutes }));
/** Dün direnç antrenmanı yapıldıysa toparlanma, yoksa günaşırı A/B postür rutini. */
export const suggestMorning = (day, trainedYesterday) => ROUTINES[trainedYesterday ? 2 : day % 2 ? 0 : 1];

// ------------------------------------------------- rekorlar, sıradaki hedef
export const STALL = 4;
const ASSISTED = ["assisted dip machine", "assisted pull-up machine"];
const isAssisted = (name) => ASSISTED.includes(low(name));
export const isTimed = (name) => name.includes("(sn)") || Boolean(findExercise(name)?.reps.includes("sn"));

export function amount(name, weight, reps) {
  const unit = isTimed(name) ? " sn" : "";
  if (!weight) return `${reps}${unit || " tekrar"}`;
  return `${fmt(weight, 2)} kg${isAssisted(name) ? " destek" : ""} × ${reps}${unit}`;
}
function score(name, weight, reps) {
  if (isAssisted(name)) return weight ? [-weight, reps] : null;
  return [weight || 0, reps];
}
const beats = (a, b) => a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);

/** Hareket başına en iyi set, en yeni rekor başta. log: tarihe göre sıralı {name, date, reps, weight} */
export function records(log) {
  const best = new Map();
  for (const row of log) {
    const points = score(row.name, row.weight, row.reps);
    if (!points || !isStrength(row.name)) continue;
    const current = best.get(row.name);
    if (current && !beats(points, current.score)) continue;
    const previous = !current ? null
      : current.date === row.date ? current.previous : [current.weight, current.reps];
    best.set(row.name, { ...row, score: points, previous });
  }
  return [...best.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** Kaydedilecek antrenmanda kırılan rekorlar. İlk kez yapılan hareket rekor sayılmaz. */
export function newRecords(log, exercises) {
  const best = new Map(records(log).map((r) => [r.name.toLowerCase(), r.score]));
  const found = [];
  for (const { name, sets } of exercises) {
    const old = best.get(name.toLowerCase());
    let top = null;
    for (const [reps, weight] of sets) {
      const points = score(name, weight, reps);
      if (points && (!top || beats(points, top.points))) top = { points, weight, reps };
    }
    if (old && top && beats(top.points, old)) found.push(`${name} ${amount(name, top.weight, top.reps)}`);
  }
  return found;
}

export function repRange(target) {
  const match = /(\d+)(?:\s*[-–]\s*(\d+))?/.exec(target || "");
  if (!match) return null;
  return [Number(match[1]), Math.max(Number(match[2] || match[1]), Number(match[1]))];
}
function weightStep(name, weight) {
  if (weight < 10) return 1;
  if (["Bacak", "Kalça"].includes(findExercise(name)?.group) && weight >= 60 && weight % 5 === 0) return 5;
  return weight % 2.5 === 0 ? 2.5 : 2;
}
function working(sets, assisted) {
  const weights = sets.filter(([, w]) => w).map(([, w]) => w);
  if (!weights.length) return [0, sets.map(([reps]) => reps)];
  const top = assisted ? Math.min(...weights) : Math.max(...weights);
  return [top, sets.filter(([, w]) => w === top).map(([reps]) => reps)];
}
/** Bugün denenecek ağırlık ve tekrar: [yön, metin] veya null. sessions: yeniden eskiye {date, sets} */
export function nextTarget(name, sessions, targetSets, targetReps) {
  const limits = repRange(targetReps);
  if (!sessions.length || !limits || !isStrength(name)) return null;
  const [least, top] = limits, assisted = isAssisted(name);
  const [weight, reps] = working(sessions[0].sets, assisted);
  const worst = Math.min(...reps), done = reps.length >= targetSets && worst >= top;
  if (!weight) {
    if (done) return ["up", "Tekrar hedefini tamamladın. Zorlaştır: ağırlık, sert bant ya da yavaş tempo."];
    return ["keep", `Bugünkü hedef: ${amount(name, null, Math.min(worst + (isTimed(name) ? 5 : 1), top))}`];
  }
  const step = weightStep(name, weight), sign = assisted ? -1 : 1;
  if (done) {
    const harder = weight + sign * step;
    return ["up", harder <= 0 ? "Bugün desteksiz dene." : `Bugünkü hedef: ${amount(name, harder, least)}`];
  }
  const recent = sessions.slice(0, STALL).map((s) => working(s.sets, assisted));
  if (recent.length === STALL && recent.every(([w]) => w === weight)) {
    const average = recent.map(([, r]) => sum(r) / r.length);
    if (Math.max(...average.slice(0, -1)) <= average.at(-1)) {
      const easier = weight - sign * Math.max(round(weight * 0.1 / step), 1) * step;
      if (easier > 0) {
        return ["down", `Son ${STALL} antrenmandır ilerleme yok. Bugün ${amount(name, easier, top)} ile toparlan.`];
      }
    }
  }
  return ["keep", `Bugünkü hedef: ${amount(name, weight, Math.min(worst + 1, top))}`];
}

/** Çalışma ağırlığından önceki ısınma setleri: [[ağırlık, tekrar], …]. Hafif ağırlıkta ve küçük kaslarda boş döner. */
const WARM_GROUPS = ["Göğüs", "Sırt", "Omuz", "Bacak", "Kalça", "Tüm vücut"], BAR = 20;
export function warmup(name, weight) {
  const exercise = findExercise(name);
  if (!weight || weight < BAR || isAssisted(name) || isTimed(name) || !isStrength(name)
    || (exercise && !WARM_GROUPS.includes(exercise.group))) return [];
  const plan = weight >= 60 ? [[0.35, 8], [0.6, 5], [0.8, 3]] : weight >= 40 ? [[0.5, 8], [0.75, 4]] : [[0.6, 8]];
  const step = weight % 2.5 ? 2 : weight >= 40 ? 5 : 2.5, sets = [];
  for (const [share, reps] of plan) {
    let kilos = round(weight * share / step) * step;
    if (exercise?.kind === "Halter") kilos = Math.max(kilos, BAR);      // boş bardan hafifi olmaz
    if (kilos < weight * 0.9 && kilos > (sets.at(-1)?.[0] ?? 0)) sets.push([kilos, reps]);
  }
  return sets;
}
export const lastWeight = (name, sessions) => (sessions.length ? working(sessions[0].sets, isAssisted(name))[0] : 0);

/** [[10, 40], [9, 40], [8, 42.5]] -> '40 kg × 10, 9 | 42,5 kg × 8' */
export function setsText(sets) {
  const groups = [];
  for (const [reps, weight] of sets) {
    if (groups.length && groups.at(-1).weight === weight) groups.at(-1).reps.push(reps);
    else groups.push({ weight, reps: [reps] });
  }
  return groups.map((g) => (g.weight ? `${fmt(g.weight, 2)} kg` : "ağırlıksız") + ` × ${g.reps.join(", ")}`).join("  |  ");
}

// ---------------------------------------------------------------- rapor
const MAIN_REGIONS = ["Göğüs", "Sırt", "Omuz", "Ön bacak", "Arka bacak", "Kalça", "Karın"];
const MIN_DAYS = 3;

function trend(points) {
  const meanX = sum(points.map((p) => p[0])) / points.length;
  const meanY = sum(points.map((p) => p[1])) / points.length;
  const spread = sum(points.map(([x]) => (x - meanX) ** 2));
  return { spread, slope: spread ? sum(points.map(([x, y]) => (x - meanX) * (y - meanY))) / spread : 0 };
}

export function weightRate(measurements, end) {
  for (const weeks of [4, 8, 12]) {
    const start = shiftDay(end, -7 * weeks);
    const points = measurements.filter((m) => start <= m.date && m.date <= end)
      .map((m) => [ordinal(m.date), m.weight]);
    if (points.length > 1 && points.at(-1)[0] - points[0][0] >= 10) return trend(points).slope * 7;
  }
  return null;
}

export function weightForecast(measurements, goal, start, today) {
  const last = measurements.filter((m) => m.date <= today).at(-1);
  if (!last) return { left: null, reached: false, date: null, reason: "Önce kilonu kaydet." };
  const left = last.weight - goal, losing = (start ?? last.weight) >= goal;
  const result = { left: Math.abs(left), reached: losing ? left <= 0 : left >= 0, date: null, reason: "" };
  if (result.reached) return result;
  const age = daysBetween(last.date, today), rate = weightRate(measurements, today);
  if (age > 14) result.reason = `Son tartın ${age} gün önce. Tarih için yeni bir ölçüm ekle.`;
  else if (rate === null) result.reason = "Tarih için en az 10 gün arayla iki tartı gerekiyor.";
  else if (Math.abs(rate) < 0.05 || (rate < 0) !== (left > 0)) {
    result.reason = "Son haftalarda kilon hedefe yaklaşmıyor, bu yüzden tarih verilemiyor.";
  } else if (Math.abs(left / rate) > 104) result.reason = "Bu hızla iki yıldan uzun sürer.";
  else result.date = shiftDay(last.date, Math.ceil(Math.abs(left / rate) * 7));
  return result;
}

export function regionSets(counts) {
  const totals = {};
  const add = (region, value) => { totals[region] = (totals[region] || 0) + value; };
  for (const [name, count] of Object.entries(counts)) {
    if (!isStrength(name)) continue;
    const exercise = findExercise(name);
    if (!exercise) { add("Diğer", count); continue; }
    exercise.primary.forEach((region) => add(region, count));
    exercise.helpers.forEach((region) => add(region, count * 0.5));
  }
  return totals;
}

function averages(db, start, end) {
  const days = Object.values(db.dailyHistory(start, end)), result = {};
  for (const key of ["kcal", "protein", "steps", "water_l"]) {
    const values = days.map((d) => d[key]).filter(Boolean);
    result[key] = values.length ? sum(values) / values.length : null;
    result[`${key}_days`] = values.length;
  }
  return result;
}

export function buildReport(db, iso) {
  const [monday, sunday] = weekBounds(iso), today = todayIso();
  const yesterday = shiftDay(today, -1), measurements = db.measurements();
  const report = {
    monday, sunday, finished: sunday < today,
    average: averages(db, monday, sunday < yesterday ? sunday : yesterday),
    previous: averages(db, shiftDay(monday, -7), shiftDay(monday, -1)),
    workouts: db.workoutDaysInWeek(iso),
    sets: regionSets(db.setsByExercise(monday, sunday)),
    history: db.dailyHistory(monday, sunday),
    rate: weightRate(measurements, sunday < today ? sunday : today),
    weight: measurements.filter((m) => m.date <= sunday).at(-1)?.weight ?? null,
  };
  report.insights = insights(db, report, measurements);
  return report;
}

function insights(db, report, measurements) {
  const goals = db.goals(), average = report.average, notes = [];
  const { rate, weight } = report;
  if (rate === null || !weight) notes.push(["note", "Kilo hızı için en az 10 gün arayla iki ölçüm gerekiyor."]);
  else {
    const percent = -rate / weight * 100, speed = `haftada ${fmt(Math.abs(rate), 2)} kg`;
    if (percent > 1) notes.push(["warn", `Kilo hızlı düşüyor (${speed}, vücut ağırlığının %1'inden fazla). Kas kaybını önlemek için kalori açığını biraz azalt.`]);
    else if (percent >= 0.4) notes.push(["good", `Kilo verme hızın iyi aralıkta: ${speed}.`]);
    else if (percent > 0.05) notes.push(["note", `Kilo yavaş düşüyor: ${speed}. Yön doğru, acelen yoksa sürdür.`]);
    else notes.push(["warn", "Kilo düşmüyor. Önce öğün kayıtlarının eksiksiz olduğuna, sonra kalori ve adım hedefine bak."]);
  }
  const muscle = measurements.filter((m) => m.muscle_mass !== null && m.date <= report.sunday)
    .map((m) => m.muscle_mass).slice(-2);
  if (muscle.length === 2 && muscle[1] < muscle[0] - 0.5) {
    notes.push(["warn", `Kas kütlen son iki ölçüm arasında ${fmt(muscle[0] - muscle[1])} kg azaldı. Cihaz su durumuna göre oynar; sürerse protein ve kaloriyi artır.`]);
  }
  if (average.kcal_days < MIN_DAYS) {
    notes.push(["note", `Beslenme yorumu için en az ${MIN_DAYS} tam gün kayıt gerekiyor (şu an ${average.kcal_days}).`]);
  } else {
    const kcal = average.kcal, protein = average.protein || 0;
    if (kcal > goals.kcal_max) notes.push(["warn", `Ortalama kalorin üst hedefin ${fmt(kcal - goals.kcal_max, 0)} kcal üzerinde.`]);
    else if (kcal < goals.kcal_min) notes.push(["warn", `Ortalama kalorin alt hedefin ${fmt(goals.kcal_min - kcal, 0)} kcal altında. Kayıt eksik değilse biraz artır.`]);
    else notes.push(["good", "Ortalama kalorin hedef aralığında."]);
    if (protein < goals.protein_min) notes.push(["warn", `Protein günde ortalama ${fmt(goals.protein_min - protein, 0)} g eksik kaldı.`]);
    else notes.push(["good", "Protein hedefini tutturdun."]);
  }
  if (average.steps_days >= MIN_DAYS && average.steps < goals.steps_min) {
    notes.push(["warn", `Günlük adım ortalaman hedefin ${fmt(goals.steps_min - average.steps, 0)} altında.`]);
  }
  const done = report.workouts, goal = Math.trunc(goals.weekly_workouts);
  if (done >= goal) notes.push(["good", `Haftalık antrenman hedefi tamam (${done}/${goal}).`]);
  else if (report.finished) notes.push(["warn", `Haftalık antrenman hedefinin altında kaldın (${done}/${goal}).`]);
  else notes.push(["note", `Bu hafta ${goal - done} antrenman kaldı.`]);
  if (done) {
    const idle = MAIN_REGIONS.filter((region) => !report.sets[region]);
    if (idle.length) {
      notes.push([report.finished ? "warn" : "note", (report.finished ? "Bu hafta çalışmayan bölgeler: "
        : "Bu hafta henüz çalışmayan bölgeler: ") + idle.join(", ") + "."]);
    }
  }
  return notes;
}

/** Rapor grafiğinin satırları: ana bölgeler hep görünür, çoktan aza. */
export function regionRows(sets) {
  const others = Object.keys(sets).filter((r) => !MAIN_REGIONS.includes(r));
  return [...MAIN_REGIONS, ...others].map((r) => [r, sets[r] || 0]).sort((a, b) => b[1] - a[1]);
}

export function compareMeasurements(old, now) {
  return D.MEASURES.map(([column, label, unit, direction]) => {
    const a = old[column] ?? null, b = now[column] ?? null;
    if (a === null && b === null) return null;
    const diff = a === null || b === null ? null : round(b - a, 2);
    return { label, unit, old: a, new: b, diff, pct: diff !== null && a ? diff / a * 100 : null,
      verdict: diff ? direction * (diff > 0 ? 1 : -1) : 0 };
  }).filter(Boolean);
}

// ---------------------------------------------------------- öğün önerisi
const COUNTED = new Set(D.COUNTED), SUGGESTED = new Set(D.SUGGESTED);
const SWEET = new Set(D.SWEET_CARBS), BREADS = new Set(D.BREADS), NAMES = new Set(D.FOODS.map((f) => f[0]));
const MORNING = new Set(D.MORNING), MORNING_GREENS = new Set(D.MORNING_GREENS), SNACK_KCAL = 300, OFF_MEAL = 1, EGG_BREAKFAST = 0.25;
const unitOf = (food) => food.portion_name.replace(/^1 /, "");

export function foodAmount(food, grams) {
  const count = grams / food.portion_g;
  if (COUNTED.has(unitOf(food)) && count >= 0.5 && Math.abs(count * 2 - round(count * 2)) < 0.02) {
    return `${fmt(count)} ${unitOf(food)}`;
  }
  return `${fmt(grams, 0)} g`;
}

function role(food) {
  const kcal = Math.max(food.kcal, 1), protein = food.protein * 4 / kcal, carb = food.carb * 4 / kcal;
  switch (food.kind) {
    case "Et ve tavuk": case "Balık": return protein >= 0.3 ? "et" : null;
    case "Yumurta ve peynir": return "yumurta";
    case "Süt ve yoğurt": return protein >= 0.2 ? "süt" : null;
    case "Tahıl ve ekmek": return SWEET.has(food.name) ? "tatlı karb" : BREADS.has(food.name) ? "ekmek" : "karb";
    case "Baklagil": return carb >= 0.5 ? "karb" : null;
    case "Sebze": return food.carb >= 15 ? "karb" : "sebze";
    case "Meyve": return carb >= 0.7 ? "tatlı karb" : null;
    case "Çorba ve ev yemeği": case "Dışarıda yemek": return protein >= 0.4 ? "et" : "yemek";
    case "Diğer": return protein >= 0.3 ? "et" : carb >= 0.6 ? "karb" : "yemek";
    default: return null;
  }
}

const isCheese = (food) => low(food.name).includes("peynir");
/** Tabak bu öğünde yenecek türden mi? Öğle ve akşam için içinde yemek olması gerekir. */
function fits(plate, meal) {
  const foods = plate.flatMap(([item]) => item.items ?? [item]);
  if (meal === "Kahvaltı") return foods.every((f) => D.MORNING_KINDS.includes(f.kind) || MORNING.has(f.name));
  if (meal === "Ara Öğün") return foods.every((f) => D.SNACK_KINDS.includes(f.kind) || SWEET.has(f.name));
  return foods.some((f) => ["et", "karb", "yemek"].includes(role(f)));
}

function roundGrams(food, grams) {
  const portion = food.portion_g;
  if (COUNTED.has(unitOf(food))) {
    const most = food.name.includes("Whey") ? 2 : portion <= 60 ? 4 : 2;
    return portion * Math.min(Math.max(round(grams / portion), 1), most);
  }
  const step = portion >= 100 ? 25 : 10;
  return Math.min(Math.max(round(grams / step) * step, step * 2), portion * 2);
}

function pair(first, second, kcal, protein) {
  const a1 = first.kcal / 100, a2 = second.kcal / 100, b1 = first.protein / 100, b2 = second.protein / 100;
  const determinant = a1 * b2 - a2 * b1;
  const grams = roundGrams(first, Math.abs(determinant) > 1e-6 ? (kcal * b2 - a2 * protein) / determinant : 0);
  return [[first, grams], [second, roundGrams(second, (kcal - a1 * grams) / a2)]];
}

export function remaining(goals, eaten, meals = 1) {
  const left = {
    kcal: (goals.kcal_min + goals.kcal_max) / 2 - eaten.kcal,
    kcal_most: goals.kcal_max - eaten.kcal,
    protein: (goals.protein_min + goals.protein_max) / 2 - eaten.protein,
    fat: goals.fat_g - eaten.fat,
    fiber: goals.fiber_g - eaten.fiber,
  };
  return Object.fromEntries(Object.entries(left).map(([k, v]) => [k, Math.max(v, 0) / meals]));
}

/** Kalana ve öğüne uyan tabaklar, en uygundan başlayarak: {items, text, kcal, protein, …}. query: "elimde ne var" */
export function suggest(left, foods, recipes, frequent, meal, query = "") {
  if (meal === "Ara Öğün" && left.kcal_most > SNACK_KCAL) {
    left = Object.fromEntries(Object.entries(left).map(([k, v]) => [k, v * SNACK_KCAL / left.kcal_most]));
  }
  const target = Math.min(Math.max(left.kcal, left.kcal_most * 0.6), left.kcal_most);
  if (target < 60) return [];
  const terms = query.split(",").map((t) => fold(t.trim())).filter(Boolean);
  const has = (name, term) => ` ${fold(name.split("(")[0])}`.includes(` ${term}`);
  const asked = (name) => terms.some((term) => has(name, term));
  foods = foods.filter((f) => f.kcal > 0);
  const group = {};
  for (const food of foods) {
    if (!(SUGGESTED.has(food.name) || !NAMES.has(food.name) || food.name in frequent || asked(food.name))) continue;
    (group[role(food)] ??= []).push(food);
  }
  const [meats, eggs, dairy, carbs, breads, sweets, greens, dishes] =
    ["et", "yumurta", "süt", "karb", "ekmek", "tatlı karb", "sebze", "yemek"].map((r) => group[r] ?? []);
  const matches = new Map(terms.map((term) => {
    const found = foods.filter((f) => has(f.name, term));
    return [term, found.find((f) => SUGGESTED.has(f.name)) ?? found[0] ?? null];
  }));
  const allLoose = [...matches.values()].every((food) => !food || role(food) === null);
  const askedGreens = greens.filter((f) => asked(f.name));
  const wantedGreens = askedGreens.length ? askedGreens : meal === "Kahvaltı" ? greens.filter((f) => MORNING_GREENS.has(f.name)) : greens;
  const plates = [];

  const missing = (names) => {
    const absent = terms.filter((term) => !names.some((name) => has(name, term)));
    if (absent.some((term) => !matches.get(term))
      || (terms.length && absent.length === terms.length && !allLoose)) return null;
    return absent.map((term) => [matches.get(term), matches.get(term).portion_g]);
  };
  const plate = (protein, other, ...sides) => {
    const extras = missing([protein, other, ...sides].filter(Boolean).map((f) => f.name));
    if (!extras) return;
    const fixed = [...extras, ...sides.map((side) => [side, side.portion_g])];
    const kcal = target - sum(fixed.map(([f, g]) => f.kcal * g / 100));
    const need = left.protein - sum(fixed.map(([f, g]) => f.protein * g / 100));
    if (kcal < 40) return;
    let main;
    if (!other) {
      const grams = role(protein) === "yemek" ? kcal / protein.kcal * 100
        : Math.min(kcal / protein.kcal, Math.max(need, 10) / Math.max(protein.protein, 0.1)) * 100;
      main = [[protein, roundGrams(protein, grams)]];
    } else main = pair(protein, other, kcal, Math.max(need, 0));
    plates.push([...main, ...fixed]);
  };

  let turn = 0;
  const nextGreen = () => wantedGreens[turn++ % wantedGreens.length];
  for (const [proteins, others, withGreen] of [[meats, [...carbs, ...breads, ...dishes], true],
    [eggs, breads, true], [dairy, sweets, false]]) {
    for (const protein of proteins) {
      for (const other of others) {
        const sides = withGreen && wantedGreens.length && target >= 300 && role(other) !== "yemek" ? [nextGreen()] : [];
        plate(protein, other, ...sides);
        if (meal === "Kahvaltı" && eggs.includes(protein) && !isCheese(protein)) {
          for (const cheese of eggs.filter(isCheese)) plate(protein, other, cheese, ...sides);
        }
      }
    }
  }
  for (const food of [...meats, ...eggs, ...dairy, ...dishes]) {
    plate(food, null);
    if (wantedGreens.length && meats.includes(food) && target >= 200) plate(food, null, nextGreen());
  }
  for (const recipe of recipes) {
    const share = Math.min(Math.max(round(target / Math.max(recipe.kcal, 1) * 4) / 4, 0.5), 2);
    const extras = missing([recipe.name, ...recipe.items.map((i) => i.name)]);
    if (extras) plates.push([[recipe, recipe.grams * share], ...extras]);
  }
  return varied(plates.map((items) => idea(items, left, target, frequent, meal)));
}

/** Besinde 100 g, tarifte tarifin toplamı üzerinden değerler. */
export const itemMacros = (item, grams) => (item.items
  ? Object.fromEntries(D.MACROS.map((key) => [key, item[key] * grams / item.grams])) : scaleFood(item, grams));

function idea(plate, left, target, frequent, meal) {
  const macros = plate.map(([item, grams]) => itemMacros(item, grams));
  const result = Object.fromEntries(D.MACROS.map((key) => [key, sum(macros.map((m) => m[key]))]));
  const need = left.protein;
  result.cost = 1.5 * Math.abs(result.kcal - target) / target
    + 3 * Math.max(0, result.kcal - left.kcal_most) / target
    + Math.max(0, need - result.protein) / Math.max(need, 20)
    + 0.4 * Math.max(0, result.protein - need - 10) / Math.max(need, 20)
    + 0.5 * Math.max(0, result.fat - left.fat) / Math.max(left.fat, 15)
    - 0.06 * Math.min(result.fiber, 10) / 10
    + (fits(plate, meal) ? 0 : OFF_MEAL)
    - (meal === "Kahvaltı" && plate.length > 2 && plate[0][0].kind === "Yumurta ve peynir" ? EGG_BREAKFAST : 0)
    - 0.05 * plate.filter(([item]) => item.name in frequent || item.items).length;
  result.text = plate.map(([item, grams]) => (item.items
    ? (grams !== item.grams ? `${fmt(grams / item.grams, 2)} × ${item.name}` : item.name)
    : `${foodAmount(item, grams)} ${item.name}`)).join(" + ");
  result.items = plate.map(([item, grams], i) => [item.name, grams, macros[i]]);
  return result;
}

function varied(ideas) {
  if (!ideas.length) return [];
  ideas.sort((a, b) => a.cost - b.cost);
  const limit = Math.max(ideas[0].cost + 0.5, 0.35), seen = {}, rounds = [];
  for (const item of ideas) {
    if (item.cost > limit) continue;
    const main = item.items[0][0];
    seen[main] = (seen[main] || 0) + 1;
    (rounds[seen[main]] ??= []).push(item);
  }
  return rounds.flat();
}

// --------------------------------------------------------- kalori ihtiyacı
export const KCAL_PER_KG = 7700, WINDOW = 28;
const MIN_LOGGED = 14, SCALE_NOISE = 0.6, MAX_MARGIN = 400;
export const ENERGY_GOALS = { "Yağ yak": -0.6, "Kilomu koru": 0, "Kas kazan": 0.2 };

export function energyNeed(history, measurements, goals, today) {
  let start = shiftDay(today, -WINDOW);
  const end = shiftDay(today, -1);
  const logged = Object.entries(history).filter(([day, row]) =>
    start <= day && day <= end && (row.kcal || 0) >= goals.kcal_min / 2);
  if (logged.length) start = logged.map(([day]) => day).sort()[0];
  const points = measurements.filter((m) => start <= m.date && m.date <= today).map((m) => [ordinal(m.date), m.weight]);
  const result = { start, end, days: logged.length, weights: points.length,
    average: logged.length ? sum(logged.map(([, row]) => row.kcal)) / logged.length : null,
    need: null, margin: null, weekly: null, missing: [] };
  if (logged.length < MIN_LOGGED) {
    result.missing.push(`Eksiksiz öğün kaydı: ${logged.length}/${MIN_LOGGED} gün. Bugün bitince sayılır.`);
  } else {
    const span = daysBetween(start, end) + 1;
    if (logged.length < span * 0.7) result.missing.push(`Son ${span} günün ${logged.length} günü kayıtlı. Günlerin en az %70'i dolu olmalı.`);
  }
  const { spread, slope } = points.length > 1 ? trend(points) : { spread: 0, slope: 0 };
  if (spread) {
    result.weekly = slope * 7;
    result.margin = KCAL_PER_KG * SCALE_NOISE / Math.sqrt(spread);
  }
  if (points.length < 3 || !spread || result.margin > MAX_MARGIN) {
    result.missing.push(`Tartı kaydı: bu dönemde ${points.length} tane var ve yetmiyor. Haftada 2–3 sabah, aç karnına tartıl.`);
  }
  if (!result.missing.length) result.need = result.average - result.weekly / 7 * KCAL_PER_KG;
  return result;
}

export function calorieTarget(need, weight, goal) {
  const change = weight * ENERGY_GOALS[goal] / 100 * KCAL_PER_KG / 7;
  const middle = Math.max(need + Math.max(change, -need * 0.25), 1600);
  const least = round((middle - 100) / 50) * 50;
  return [least, least + 200];
}

// --------------------------------------------------------------- alışveriş
export function shoppingList(planned) {
  const totals = new Map();
  for (const item of planned.flatMap((row) => row.items)) {
    const [name, factor] = D.SHOPPING[item.name] ?? [item.name, 1];
    if (!totals.has(name)) totals.set(name, { name, kind: item.kind, grams: 0, food: item, factor });
    totals.get(name).grams += item.grams * factor;
  }
  const order = (kind) => (D.KINDS.includes(kind) ? D.KINDS.indexOf(kind) : 99);
  const names = byFold((e) => e.name);
  return [...totals.values()].sort((a, b) => order(a.kind) - order(b.kind) || names(a, b)).map((entry) => {
    const step = entry.grams >= 500 ? 50 : 10, food = entry.food;
    const grams = Math.ceil(round(entry.grams / step, 3)) * step;
    let text = grams >= 1000 ? `${fmt(grams / 1000, 2)} kg` : `${fmt(grams, 0)} g`;
    if (entry.factor === 1 && COUNTED.has(unitOf(food))) {
      text = `${Math.ceil(round(entry.grams / food.portion_g, 2))} ${unitOf(food)} (${text})`;
    }
    return { name: entry.name, kind: entry.kind, amount: text };
  });
}
