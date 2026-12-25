// Antrenman: kayıt, programlar, hareketler ve esneme.
import * as D from "./data.js";
import { DAYS, EXERCISES, InputError, ROUTINES, STALL, findExercise, fmt, fmtInput, isoToTr, lastWeight, newRecords, nextTarget, parseNumber,
  setsText, shiftDay, shortDate, todayIso, warmup, weekBounds } from "./calc.js";
import { app, button, check, confirm, dateNav, field, guarded, h, icon, link, menu, more, round, segment, select, sheet, toast } from "./ui.js";
import { HELPERS, PRIMARY, addToProgram, bodyMap, exerciseSearch, exerciseSheet, pickExercise, todaysRoutine } from "./shared.js";

// ================================================================== kayıt
// Taslak her tuşta telefona yazılır: antrenman ortasında uygulama kapansa da girilenler durur.
const DRAFT = "spor-antrenman", HINTS = { up: ["▲ ", "good"], keep: ["", ""], down: ["▼ ", "warn"] };
let draft = null;

const keep = () => localStorage.setItem(DRAFT, JSON.stringify(draft));
export function loadDraft() {
  try { draft = JSON.parse(localStorage.getItem(DRAFT)); } catch { draft = null; }
}
export function dropDraft() { draft = null; localStorage.removeItem(DRAFT); stopTimer(); }
export const hasInput = () => Boolean(draft && (draft.id || draft.touched || draft.note.trim()
  || draft.cards.some((c) => c.note.trim() || c.rows.some((r) => r.w.trim() || r.r.trim() || r.done))));

const emptyRow = () => ({ w: "", r: "", done: false });
const newCard = (name, sets, reps) => ({ name, sets, reps, note: "", rows: Array.from({ length: Math.max(sets, 1) }, emptyRow) });
function newDraft(iso, programId, picked = false) {
  const program = app.db.programs().find((p) => p.id === programId);
  draft = { date: iso, program: program?.id ?? null, id: null, original: null, note: "", touched: false, opened: todayIso(), picked,
    cards: program ? app.db.programExercises(program.id).map((e) => newCard(e.name, e.sets, e.reps)) : [] };
  keep();
}
const mayDiscard = async () => !hasInput() || confirm("Kaydedilmemiş antrenman girişlerin silinecek.", "Sil ve devam et", true);

export async function startWorkout(programId) {
  if (draft?.program !== programId || draft.date !== todayIso() || draft.id) {
    if (!(await mayDiscard())) return;
    newDraft(todayIso(), programId, true);
  }
  app.show("Antrenman", "Kayıt");
}

function renderLog(page) {
  const db = app.db, programs = db.programs(), today = todayIso();
  if (!hasInput()) {
    // Dokunulmamış form günün planıyla ve programın son hâliyle açılır
    const planned = db.plannedProgram(draft?.date ?? today)?.id;
    if (!draft || draft.opened !== today) newDraft(today, db.plannedProgram(today)?.id ?? programs[0]?.id ?? null);
    else if (draft.picked && (draft.program === null || programs.some((p) => p.id === draft.program))) newDraft(draft.date, draft.program, true);
    else newDraft(draft.date, planned ?? programs[0]?.id ?? null);
  }
  const note = field("Antrenman notu", draft.note);
  note.input.addEventListener("input", () => { draft.note = note.input.value; keep(); });
  page.append(
    draft.id && h("div", { class: "card row" }, h("span", { class: "grow" }, "Eski bir kaydı düzenliyorsun"),
      button("Vazgeç", async () => { if (await confirm("Düzenlemeden vazgeçilsin mi? Kayıt eski hâliyle kalır.")) { dropDraft(); app.render(); } })),
    dateNav(draft.date, (iso) => { draft.date = iso; draft.picked = true; keep(); app.render(); }, { future: false }),
    h("div", { class: "row", style: "margin-bottom:12px" }, h("div", { class: "grow" },
      select([...programs.map((p) => [p.id, p.name]), ["", draft.original?.name && !programs.some((p) => p.id === draft.program) ? draft.original.name : "Programsız"]],
        draft.program ?? "", async (value) => {
          const id = value ? Number(value) : null;
          if (draft.id) { draft.program = id; keep(); } else if (await mayDiscard()) newDraft(draft.date, id, true);
          app.render();
        }, { "aria-label": "Program" })), more("Seçenekler", () => [["Geçmiş antrenmanlar", openHistory]])),
    ...draft.cards.map(exerciseCard),
    h("div", { class: "stack" }, button("+ Hareket ekle", () => pickExercise("Hareket ekle", (e) => {
      if (draft.cards.some((c) => c.name.toLowerCase() === e.name.toLowerCase())) throw new InputError(`“${e.name}” zaten listede.`);
      draft.cards.push(newCard(e.name, e.sets, e.reps));
      draft.touched = true;
      keep();
      app.render();
      document.querySelector("#page").scrollTop = 1e6;
    }), "wide"), note, button("Antrenmanı kaydet", saveWorkout, "primary wide")));
}

/** Isınma satırı: aynı kas grubunu daha önce çalıştıran bir hareket varsa gerekmez. */
function warmupText(card, sessions) {
  const group = (c) => findExercise(c.name)?.group ?? c.name, before = draft.cards.slice(0, draft.cards.indexOf(card));
  if (draft.id || card.rows.some((r) => r.done) || before.some((c) => group(c) === group(card))) return "";
  let typed = null;
  try { typed = parseNumber(card.rows[0].w, "Ağırlık", { max: 1000 }); } catch { /* yarım yazılmış sayı */ }
  const sets = warmup(card.name, typed || lastWeight(card.name, sessions));
  return sets.length ? `Isınma: ${sets.map(([kilos, reps]) => `${fmt(kilos, 1)} kg × ${reps}`).join(", ")}` : "";
}

function exerciseCard(card) {
  const box = h("section", { class: "card" });
  const draw = () => {
    const sessions = app.db.performances(card.name, draft.date, draft.id, STALL), last = sessions[0];
    const target = nextTarget(card.name, sessions, card.sets, card.reps);
    const inputs = [], warm = h("div", { class: "muted small" });
    const showWarmup = () => { warm.textContent = warmupText(card, sessions); warm.hidden = !warm.textContent; };
    showWarmup();
    const hintOf = (i) => { const [reps, weight] = last?.sets[i] ?? []; return { w: fmtInput(weight), r: reps === undefined ? "" : String(reps) }; };
    const rows = card.rows.map((row, i) => {
      const box = (key, label, mode) => {
        const input = h("input", { inputmode: mode, autocomplete: "off", value: row[key], placeholder: hintOf(i)[key], "aria-label": `${card.name}, ${i + 1}. set ${label}`,
          oninput: () => { row[key] = input.value; keep(); showWarmup(); }, onfocus: () => input.select() });
        return input;
      };
      const w = box("w", "ağırlık", "decimal"), r = box("r", "tekrar", "numeric");
      inputs.push([w, r]);
      const tick = h("button", { type: "button", class: "tick", "aria-label": `${i + 1}. set bitti`, "aria-pressed": String(row.done), onclick: guarded(() => {
        if (!row.done) {
          // Boş kutular soluk yazan geçen seferki değerle, o da yoksa bir üstteki setle dolar
          const above = card.rows[i - 1] ?? emptyRow(), hint = hintOf(i), blank = !row.r.trim() && !row.w.trim();
          if (blank) { row.w = hint.r ? hint.w : above.w; row.r = hint.r || above.r; } else if (!row.r.trim()) row.r = hint.r || above.r;
          if (!row.r.trim()) { row.w = w.value; throw new InputError("Önce tekrarı yaz."); }
          w.value = row.w;
          r.value = row.r;
          readSet(card, row, i);
          startTimer();
        }
        row.done = !row.done;
        tick.setAttribute("aria-pressed", String(row.done));
        keep();
        showWarmup();
      }) }, icon("check"));
      return h("div", { class: "set" }, h("span", { class: "muted num" }, String(i + 1)), w, r, tick);
    });
    const library = findExercise(card.name);
    const noteField = (card.note || card.showNote) && field("Not", card.note);
    noteField?.input.addEventListener("input", () => { card.note = noteField.input.value; keep(); });
    box.replaceChildren(...[h("div", { class: "row" }, h("h2", { class: "grow" }, card.name, card.reps && h("span", { class: "muted small", style: "font-weight:400" }, `  ${card.sets} × ${card.reps}`)),
      more(card.name, () => [library && ["Nasıl yapılır?", () => exerciseSheet(library)],
        ["Not ekle", () => { card.showNote = true; draw(); }],
        card.rows.length > 1 && ["Son seti çıkar", () => { card.rows.pop(); draft.touched = true; keep(); draw(); }],
        ["Hareketi kaldır", async () => {
          if (card.rows.some((r) => r.w || r.r) && !(await confirm(`${card.name} ve yazdığın setler kaldırılsın mı?`, "Kaldır", true))) return;
          draft.cards.splice(draft.cards.indexOf(card), 1);
          draft.touched = true;
          keep();
          app.render();
        }, "danger"]])),
    h("div", { class: "muted small" }, last ? `Geçen sefer (${shortDate(last.date)}): ${setsText(last.sets)}${last.note ? ` (${last.note})` : ""}` : "Önceki kayıt yok"),
    target && h("div", { class: `hint ${HINTS[target[0]][1]}` }, HINTS[target[0]][0] + target[1]),
    warm,
    h("div", { class: "set titles" }, h("span"), h("span", {}, "Ağırlık (kg)"), h("span", {}, "Tekrar / sn"), h("span", {}, "Bitti")),
    ...rows, noteField && h("div", { style: "margin-top:10px" }, noteField),
    button("+ Set", () => { card.rows.push(emptyRow()); draft.touched = true; keep(); draw(); }, "", { style: "margin-top:10px" })].filter(Boolean));
  };
  draw();
  return box;
}

function readSet(card, row, i) {
  const place = `${card.name}, ${i + 1}. set`;
  const weight = parseNumber(row.w, `${place} ağırlık`, { max: 1000 }), reps = parseNumber(row.r, `${place} tekrar`, { min: 1, max: 1000, whole: true });
  if (reps === null && weight !== null) throw new InputError(`${place}: ağırlık var ama tekrar girilmemiş.`);
  return reps === null ? null : [reps, weight || null];
}

function saveWorkout() {
  const db = app.db;
  if (draft.date > todayIso()) throw new InputError("Antrenman tarihi gelecekte olamaz.");
  const exercises = draft.cards.map((card) => {
    const sets = card.rows.map((row, i) => readSet(card, row, i)).filter(Boolean);
    if (!sets.length && card.note.trim()) throw new InputError(`${card.name}: not var ama set girilmemiş.`);
    return { name: card.name, note: card.note, sets };
  }).filter((e) => e.sets.length);
  const program = db.programs().find((p) => p.id === draft.program);
  const [id, name] = program ? [program.id, program.name] : [null, draft.id ? draft.original?.name ?? "" : ""];
  const beaten = draft.id ? [] : newRecords(db.setLog(), exercises);       // düzeltme yeni rekor sayılmaz
  db.saveWorkout(draft.date, id, name, draft.note, exercises, draft.id);
  dropDraft();
  app.show("Bugün");
  if (beaten.length) toast(`Yeni rekor: ${beaten.slice(0, 2).join(", ")}${beaten.length > 2 ? ` ve ${beaten.length - 2} hareket daha` : ""}`, { seconds: 7 });
  else toast("Antrenman kaydedildi");
}

function openHistory() {
  sheet("Geçmiş antrenmanlar", (body, close) => {
    const rows = app.db.workouts();
    body.append(rows.length ? h("div", {}, rows.map((w) => h("button", { type: "button", class: "item", onclick: () => openWorkout(w.id, close) },
      h("div", { class: "grow" }, h("div", {}, w.program_name || "Programsız"), h("div", { class: "muted small" }, isoToTr(w.date) + (w.note ? `, ${w.note}` : ""))),
      h("div", { class: "right muted small" }, `${w.set_count} set`, w.volume > 0 && h("div", {}, `${fmt(w.volume, 0)} kg`)))))
      : h("p", { class: "muted" }, "Henüz antrenman kaydı yok."));
  }, { tall: true });
}
function openWorkout(id, closeList) {
  const w = app.db.workoutDetail(id);
  sheet(`${isoToTr(w.date)}, ${w.program_name || "Programsız"}`, (body, close) => body.append(h("div", { class: "stack" },
    w.note && h("p", { class: "muted" }, w.note),
    h("div", {}, w.exercises.map((e) => h("div", { class: "item" }, h("div", { class: "grow" }, h("div", {}, e.name),
      h("div", { class: "muted small" }, setsText(e.sets) + (e.note ? ` (${e.note})` : "")))))),
    h("div", { class: "row" }, button("Sil", async () => {
      if (!(await confirm("Bu antrenman silinsin mi? Geri alınamaz.", "Sil", true))) return;
      app.db.deleteWorkout(id);
      if (draft?.id === id) dropDraft();
      close(); closeList(); app.render();
      toast("Antrenman silindi");
    }, "danger"), button("Düzenle", async () => {
      if (!(await mayDiscard())) return;
      draft = { date: w.date, program: w.program_id, id, original: { name: w.program_name }, note: w.note, touched: false,
        cards: w.exercises.map((e) => ({ name: e.name, sets: e.sets.length, reps: "", note: e.note,
          rows: e.sets.map(([reps, weight]) => ({ w: fmtInput(weight), r: String(reps), done: true })) })) };
      keep(); close(); closeList();
      app.show("Antrenman", "Kayıt");
    }, "primary grow")))));
}

// ======================================================= dinlenme sayacı
const TIMER = "spor-sayac", REST = "spor-dinlenme";
let clock = null, audio = null, lock = null;
export const restSeconds = () => Number(localStorage.getItem(REST) ?? 90);
export const setRest = (seconds) => localStorage.setItem(REST, seconds);

function startTimer(seconds = restSeconds()) {
  if (!seconds) return;
  localStorage.setItem(TIMER, Date.now() + seconds * 1000);
  // iPhone sesi yalnızca bir dokunuşun içinde açtırır, bu yüzden burada hazırlanır
  try { audio ??= new AudioContext(); audio.resume(); } catch { audio = null; }
  navigator.wakeLock?.request("screen").then((l) => { lock?.release(); lock = l; }, () => {});
  runTimer();
}
export function runTimer() {
  clearInterval(clock);
  const box = document.getElementById("timer");
  if (!Number(localStorage.getItem(TIMER))) return;
  let rang = Number(localStorage.getItem(TIMER)) <= Date.now();
  const time = h("b", { role: "timer" });
  box.replaceChildren(time, button("+30 sn", () => {
    localStorage.setItem(TIMER, Math.max(Number(localStorage.getItem(TIMER)), Date.now()) + 30000);
    rang = false;
    tick();
  }), button("Bitir", stopTimer));
  const tick = () => {
    const left = Math.ceil((Number(localStorage.getItem(TIMER)) - Date.now()) / 1000);
    if (left < -20) { stopTimer(); return; }
    box.hidden = false;
    box.className = left <= 0 ? "over" : "";
    time.textContent = left > 0 ? `Dinlen ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "Sıradaki set";
    if (left <= 0 && !rang) { rang = true; beep(); }
  };
  tick();
  clock = setInterval(tick, 250);
}
export function stopTimer() {
  clearInterval(clock);
  localStorage.removeItem(TIMER);
  document.getElementById("timer").hidden = true;
  lock?.release();
  lock = null;
}
function beep() {
  navigator.vibrate?.([200, 100, 200]);
  if (!audio) return;
  for (const delay of [0, 0.25, 0.5]) {
    const tone = audio.createOscillator(), volume = audio.createGain(), start = audio.currentTime + delay;
    tone.frequency.value = 880;
    volume.gain.setValueAtTime(0.35, start);
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
    tone.connect(volume).connect(audio.destination);
    tone.start(start);
    tone.stop(start + 0.2);
  }
}

// ============================================================= programlar
function renderPrograms(page) {
  const db = app.db, programs = db.programs(), plan = db.plan(), today = todayIso(), [monday, sunday] = weekBounds(today);
  const done = db.workoutDates(monday, sunday), names = programs.map((p) => [p.id, p.name]);
  const days = DAYS.map((name, i) => {
    const iso = shiftDay(monday, i);
    return h("div", { class: "row", style: "margin-bottom:8px" },
      h("span", { style: `width:92px;flex:none${iso === today ? ";font-weight:700" : ""}` }, name, done.has(iso) && h("span", { class: "good" }, " ✓")),
      h("div", { class: "grow" }, select([["", "Dinlenme"], ...names], plan.days[i] ?? "", (value) => { db.saveSettings({ [`plan_${i}`]: value }); app.render(); }, { "aria-label": name })));
  });
  page.append(h("section", { class: "card" }, h("h2", {}, "Programların"), programs.map((p) => h("button", { type: "button", class: "item", onclick: () => editProgram(p) },
    h("div", { class: "grow" }, h("div", {}, p.name), h("div", { class: "muted small" }, `${db.programExercises(p.id).length} hareket`)), icon("right"))),
  button("Yeni program", () => editProgram(null), "wide", { style: "margin-top:8px" })),
  h("section", { class: "card" }, h("h2", {}, "Haftalık plan"), days,
    check("Bu hafta sınav haftam", plan.exam_on, (on) => {
      db.saveSettings({ exam_week: on ? monday : "" });
      app.render();
      toast(on ? "Bu hafta kısa programa geçildi" : "Normal plana dönüldü");
    }),
    plan.exam_on && h("label", { class: "field" }, h("span", {}, "Kısa program"), select([["", "Program seç"], ...names], plan.exam_program ?? "", (value) => { db.saveSettings({ exam_program: value }); app.render(); }))));
}

function editProgram(program) {
  const db = app.db, items = program ? db.programExercises(program.id) : [];
  const name = field("Program adı", program?.name ?? ""), about = field("Açıklama", program?.description ?? "");
  const state = () => JSON.stringify([name.input.value, about.input.value, items]), clean = state();
  sheet(program?.name ?? "Yeni program", (body, close) => {
    const list = h("div", {}), summary = h("p", { class: "muted small" });
    const draw = () => {
      const groups = {};
      for (const item of items) { const g = findExercise(item.name)?.group ?? "Diğer"; groups[g] = (groups[g] ?? 0) + (Number(item.sets) || 0); }
      summary.textContent = items.length ? `Set sayısı: ${Object.entries(groups).sort((a, b) => b[1] - a[1]).map(([g, n]) => `${g} ${n}`).join(", ")}` : "Henüz hareket yok.";
      list.replaceChildren(...items.map((item, i) => {
        const sets = field("Set", item.sets, "numeric"), reps = field("Tekrar / süre", item.reps);
        sets.input.addEventListener("input", () => { item.sets = sets.input.value; });
        reps.input.addEventListener("input", () => { item.reps = reps.input.value; });
        const move = (to) => { items.splice(to, 0, items.splice(i, 1)[0]); draw(); };
        return h("div", { class: "card", style: "padding:10px 12px" }, h("div", { class: "row" }, h("b", { class: "grow" }, item.name),
          round("up", "Yukarı taşı", () => move(i - 1), { disabled: i === 0 }), round("down", "Aşağı taşı", () => move(i + 1), { disabled: i === items.length - 1 }),
          round("close", "Çıkar", () => { items.splice(i, 1); draw(); })), h("div", { class: "grid2" }, sets, reps));
      }));
    };
    draw();
    body.append(h("div", { class: "stack" }, name, about, list, summary, button("+ Hareket ekle", () => pickExercise("Hareket ekle", (e) => {
      if (items.some((i) => i.name.toLowerCase() === e.name.toLowerCase())) throw new InputError(`“${e.name}” bu programda zaten var.`);
      items.push({ name: e.name, sets: e.sets, reps: e.reps });
      draw();
    }), "wide"), button("Kaydet", () => {
      if (!items.length) throw new InputError("Programa en az bir hareket ekle.");
      db.saveProgram(program?.id ?? null, name.input.value, about.input.value, items.map((i) =>
        [i.name, parseNumber(i.sets, `${i.name} set`, { min: 1, max: 20, required: true, whole: true }), i.reps.trim()]));
      close(); app.render(); toast("Program kaydedildi");
    }, "primary wide"), program && button("Bugün bu programı yap", async () => {
      if (state() !== clean && !(await confirm("Programdaki kaydedilmemiş değişiklikler silinsin mi?"))) return;
      close(); await startWorkout(program.id);
    }, "wide"), program && button("Programı sil", async () => {
      if (!(await confirm(`“${program.name}” programı silinsin mi? Kayıtlı antrenmanların geçmişte kalır.`, "Sil", true))) return;
      db.deleteProgram(program.id);
      if (draft?.program === program.id) { draft.program = null; keep(); }
      close(); app.render(); toast("Program silindi");
    }, "danger wide")));
  }, { tall: true, beforeClose: () => state() === clean || confirm("Programdaki kaydedilmemiş değişiklikler silinsin mi?") });
}

// ============================================================= hareketler
let region = null, helpers = false;
function renderExercises(page) {
  const open = (e) => exerciseSheet(e, (close) => h("div", { class: "stack" },
    button("Programa ekle", () => { close(); addToProgram(e); }, "primary wide")));
  page.append(h("section", { class: "card" }, bodyMap(region ? [region] : [], [], (picked) => { region = picked; app.render(); }),
    h("div", { class: "row", style: "margin-top:8px" }, h("div", { class: "grow" }, select([["", "Tüm hareketler"], ...D.REGIONS], region ?? "", (value) => { region = value || null; app.render(); }, { "aria-label": "Bölge" }))),
    region && h("div", { style: "margin-top:10px" }, segment([PRIMARY, HELPERS], helpers ? HELPERS : PRIMARY, (value) => { helpers = value === HELPERS; app.render(); }))),
  exerciseSearch(EXERCISES, open, { region, withHelpers: helpers, detail: false }));
}

// ================================================================= esneme
let routineName = null;
function renderStretch(page) {
  const suggested = todaysRoutine(), routine = ROUTINES.find((r) => r.name === routineName) ?? suggested;
  const steps = ([, sets, reps]) => {
    if (/sn|dk/.test(reps)) return `${sets} × ${reps}`;
    const [count, ...note] = reps.split(" (");
    return `${sets} × ${count} tekrar${note.length ? ` (${note.join(" (")}` : ""}`;
  };
  page.append(h("div", { class: "row", style: "margin-bottom:10px" }, h("div", { class: "grow" }, select(ROUTINES.map((r) => [r.name, `${r.name}, ${r.minutes} dk`]), routine.name,
    (value) => { routineName = value; app.render(); }, { "aria-label": "Rutin" })), more("Seçenekler", () => [
    ["Programlarıma ekle", () => { app.db.saveProgram(null, routine.name, "Hazır rutinden eklendi", routine.steps); toast("Programlarına eklendi"); }],
    ["Tüm esneme hareketleri", () => sheet("Tüm esneme hareketleri", (body) => body.append(exerciseSearch(
      EXERCISES.filter((e) => ["Esneme", "Mobilite", "Vücut ağırlığı"].includes(e.kind)), (e) => exerciseSheet(e, (close) =>
        button("Programa ekle", () => { close(); addToProgram(e); }, "primary wide")), { detail: false, kinds: ["Tüm ekipman", "Esneme", "Mobilite", "Vücut ağırlığı"] })), { tall: true })]])),
  h("p", { class: "muted small", style: "margin-bottom:12px" }, routine === suggested ? "Bugünün önerisi. " : "", routine.about),
  h("section", { class: "card" }, routine.steps.map((step, i) => h("div", { class: "item" }, h("div", { class: "grow" },
    h("div", { class: "row" }, h("b", { class: "grow" }, `${i + 1}. ${step[0]}`), h("span", { class: "muted small" }, steps(step))),
    h("div", { class: "muted small" }, findExercise(step[0]).how))))),
  h("p", { class: "muted small" }, "Keskin ağrı, uyuşma veya baş dönmesinde bırak. Süren ağrıda fizyoterapiste danış."));
}
export const training = { Kayıt: renderLog, Programlar: renderPrograms, Hareketler: renderExercises, Esneme: renderStretch };
export function resetTraining() { routineName = null; region = null; }
