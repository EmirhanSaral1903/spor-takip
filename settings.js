// Ayarlar: hedefler, takviyeler, dinlenme süresi ve yedekleme.
import { InputError, balanceCarbs, daysBetween, fmt, fmtInput, isoToTr, todayIso } from "./calc.js";
import { app, button, check, confirm, field, h, link, round, select, sheet, toast } from "./ui.js";
import { restSeconds, setRest } from "./training.js";

const FIELDS = [["kcal_min", "Kalori alt (kcal)", 500, 10000, "numeric"], ["kcal_max", "Kalori üst (kcal)", 500, 10000, "numeric"],
  ["protein_min", "Protein alt (g)", 0, 500, "numeric"], ["protein_max", "Protein üst (g)", 1, 500, "numeric"],
  ["steps_min", "Adım alt", 0, 100000, "numeric"], ["steps_max", "Adım üst", 1, 100000, "numeric"],
  ["water_l", "Su (L)", 0.1, 15, "decimal"], ["weekly_workouts", "Haftalık antrenman", 1, 7, "numeric"],
  ["fat_g", "Yağ (g)", 1, 400, "numeric"], ["carb_g", "Karbonhidrat (g)", 0, 1200, "numeric"], ["height_cm", "Boy (cm)", 100, 250, "decimal"]];
const BACKUP = "spor-son-yedek", STARTED = "spor-baslangic", REMIND = 14;

export function renderSettings(page) {
  const db = app.db, goals = db.goals(), items = db.supplements(), name = field("Yeni takviye");
  const add = () => { db.addSupplement(name.input.value); app.render(); };
  page.append(h("div", { class: "head" }, h("h1", {}, "Ayarlar")),
    h("section", { class: "card" }, h("h2", {}, "Hedefler"), h("p", { class: "muted", style: "margin-bottom:12px" },
      `${fmt(goals.kcal_min, 0)}–${fmt(goals.kcal_max, 0)} kcal, ${goals.protein_min}–${goals.protein_max} g protein, ${fmt(goals.steps_min, 0)} adım, ${fmtInput(goals.water_l)} L su, haftada ${goals.weekly_workouts} antrenman`),
    button("Hedefleri düzenle", editGoals, "wide")),
    h("section", { class: "card" }, h("h2", {}, "Takviyeler"), items.map((item) => h("div", { class: "item", style: "padding:0" }, h("span", { class: "grow" }, item.name),
      round("close", `${item.name} çıkar`, async () => {
        if (!(await confirm(`“${item.name}” günlük listeden çıkarılsın mı? Geçmiş işaretlerin saklanır.`, "Çıkar"))) return;
        db.removeSupplement(item.id);
        app.render();
      }))), h("div", { class: "row", style: "align-items:flex-end;margin-top:8px" }, h("div", { class: "grow" }, name), button("Ekle", add))),
    h("section", { class: "card" }, h("h2", {}, "Setler arası dinlenme"), select([[0, "Sayaç kapalı"], ...[45, 60, 90, 120, 150, 180].map((n) => [n, `${n} saniye`])], restSeconds(),
      (value) => setRest(value), { "aria-label": "Dinlenme süresi" }), h("p", { class: "muted small", style: "margin-top:8px" },
      "Bir seti “Bitti” diye işaretleyince sayaç başlar. Ses, uygulama ekranda açıkken ve telefon sessizde değilken çalar.")),
    h("section", { class: "card" }, h("h2", {}, "Yedekleme"), h("p", { class: "muted small", style: "margin-bottom:12px" }, backupText()),
      h("div", { class: "grid2" }, button("Yedekle", exportBackup, "primary"), button("Geri yükle", importBackup)),
      app.previous && link("Son geri yüklemeyi geri al", undoRestore),
      h("p", { class: "muted small", style: "margin-top:10px" }, "Kayıtların yalnızca bu telefonda durur. Uygulamayı ana ekrandan silersen onlar da silinir. Yedek dosyası bilgisayardaki uygulamada da açılır.")));
}

function editGoals() {
  const db = app.db, saved = db.settings(), fields = {};
  sheet("Hedefler", (body, close) => {
    for (const [key, label, , , kind] of FIELDS) fields[key] = field(label, fmtInput(saved[key]), kind);
    const text = field("Hedefim", saved.goal_text), carb = fields.carb_g.input;
    let auto = saved.carb_auto === "1";
    const update = () => {
      carb.disabled = auto;
      if (!auto) return;
      try { carb.value = balanceCarbs(Object.fromEntries(["kcal_min", "kcal_max", "protein_min", "protein_max", "fat_g"].map((k) => [k, fields[k].number(0, null, true)]))); } catch { /* yarım yazılmış sayı */ }
    };
    update();
    body.addEventListener("input", update);
    body.append(h("div", { class: "stack" }, h("div", { class: "grid2" }, Object.values(fields)),
      check("Karbonhidratı kalan kaloriden hesapla", auto, (on) => { auto = on; update(); }), text, button("Kaydet", () => {
        const values = Object.fromEntries(FIELDS.map(([key, , min, max]) => [key, fields[key].number(min, max, true)]));
        for (const [key, label] of [["kcal", "Kalori"], ["protein", "Protein"], ["steps", "Adım"]]) {
          if (values[`${key}_min`] > values[`${key}_max`]) throw new InputError(`${label} alt hedefi üst hedeften büyük olamaz.`);
        }
        db.saveSettings({ ...values, goal_text: text.input.value.trim(), carb_auto: auto ? "1" : "0" });
        close(); app.render(); toast("Hedefler kaydedildi");
      }, "primary wide")));
  }, { tall: true });
}

// ------------------------------------------------------------- yedekleme
/** Kayıtlar bu telefonda başladığında (boş başlangıç veya geri yükleme) hatırlatma süresi de başlar. */
export const startBackupClock = () => localStorage.setItem(STARTED, todayIso());
/** İki haftadır yedek alınmadıysa Bugün sayfasında gösterilecek metin, yoksa null. */
export function backupReminder() {
  if (!localStorage.getItem(STARTED)) startBackupClock();
  const last = localStorage.getItem(BACKUP), started = localStorage.getItem(STARTED), since = last > started ? last : started;
  if (daysBetween(since, todayIso()) < REMIND) return null;
  return last ? `Son yedeğin ${daysBetween(last, todayIso())} gün önce` : "Bu telefonda henüz yedek almadın";
}
function backupText() {
  const last = localStorage.getItem(BACKUP);
  if (!last) return "Bu telefonda henüz yedek almadın.";
  return `Son yedek: ${isoToTr(last)}.${daysBetween(last, todayIso()) >= REMIND ? " İki haftadan eski, yenisini almanı öneririm." : ""}`;
}

export async function exportBackup() {
  const file = new File([app.db.exportJson()], `spor_yedek_${todayIso().replaceAll("-", "")}.json`, { type: "application/json" });
  if (navigator.canShare?.({ files: [file] }) && navigator.maxTouchPoints > 0) {
    try { await navigator.share({ files: [file] }); } catch (error) {
      if (error.name === "AbortError") return;             // kullanıcı paylaşmaktan vazgeçti
      throw error;
    }
  } else {
    const url = URL.createObjectURL(file);
    h("a", { href: url, download: file.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  localStorage.setItem(BACKUP, todayIso());
  app.render();
  toast("Yedek hazırlandı");
}

/** Dosya seçtirir, doğrular ve kayıtların yerine koyar. first: ilk açılışta onay sorulmaz. */
export function importBackup(_event, first = false) {
  const input = h("input", { type: "file", accept: ".json,application/json", hidden: true });
  document.body.append(input);
  input.addEventListener("cancel", () => input.remove());
  input.addEventListener("change", async () => {
    const file = input.files[0];
    input.remove();
    if (!file) return;
    try {
      const { readBackup } = await import("./db.js"), tables = readBackup(await file.text());
      const count = `${tables.workouts.length} antrenman, ${tables.meal_entries.length} öğün kaydı ve ${tables.measurements.length} ölçüm`;
      if (!first && !(await confirm(`Telefondaki bütün kayıtlar yedektekilerle değiştirilecek.\nYedekte ${count} var.`, "Değiştir", true))) return;
      await app.replaceData(tables);
      toast(`Yüklendi: ${count}`, { seconds: 5 });
    } catch (error) {
      if (!(error instanceof InputError)) console.error(error);
      toast(error instanceof InputError ? error.message : `Yedek yüklenemedi: ${error.message}`, { bad: true, seconds: 8 });
    }
  });
  input.click();
}
async function undoRestore() {
  if (!(await confirm("Son geri yüklemeden önceki kayıtlarına dönülsün mü? Şimdikilerin yerine geçer."))) return;
  await app.replaceData(app.previous);
  toast("Önceki kayıtlarına dönüldü");
}
