// Açılış, menü ve sayfa geçişleri.
import { todayIso } from "./calc.js";
import { Db } from "./db.js";
import { readAll, write } from "./store.js";
import { app, button, closeAll, container, guarded, h, icon, link, toast } from "./ui.js";
import { renderToday } from "./today.js";
import { dropDraft, loadDraft, resetTraining, runTimer, training } from "./training.js";
import { nutrition, resetFood } from "./food.js";
import { progress, resetProgress } from "./progress.js";
import { importBackup, renderSettings, startBackupClock } from "./settings.js";

const PAGES = [["Bugün", "home", renderToday], ["Antrenman", "barbell", training], ["Beslenme", "food", nutrition],
  ["İlerleme", "chart", progress], ["Ayarlar", "settings", renderSettings]];
const page = document.getElementById("page"), tabs = document.getElementById("tabs");
const chosen = { Antrenman: "Kayıt", Beslenme: "Öğünler", İlerleme: "Vücut" };
let tab = "Bugün", day = todayIso(), scrolls = {};

app.show = (name, section = null) => {
  scrolls[place()] = page.scrollTop;
  const before = place();
  tab = name;
  if (section) chosen[name] = section;
  app.render();
  page.scrollTop = place() === before ? scrolls[before] ?? 0 : 0;
};
const place = () => `${tab}/${chosen[tab] ?? ""}`;

app.render = () => {
  if (!app.db) return;
  const [, , view] = PAGES.find(([name]) => name === tab), top = page.scrollTop;
  // Önce yeni içerik kurulur: kurulurken hata olursa ekran boş kalmaz
  const content = container({});
  if (typeof view === "function") view(content);
  else {
    content.append(h("div", { class: "head", style: "margin-bottom:0" }, h("h1", {}, tab)), h("div", { class: "subtabs" }, Object.keys(view).map((name) =>
      h("button", { type: "button", "aria-current": name === chosen[tab] ? "page" : null, onclick: guarded(() => app.show(tab, name)) }, name))));
    view[chosen[tab]](content);
  }
  page.replaceChildren(content);
  page.scrollTop = top;
  content.querySelector(".subtabs [aria-current]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  tabs.hidden = false;
  tabs.replaceChildren(...PAGES.map(([name, picture]) => h("button", { type: "button", "aria-current": name === tab ? "page" : null,
    onclick: guarded(() => (name === tab ? page.scrollTo({ top: 0, behavior: "smooth" }) : app.show(name))) }, icon(picture), name)));
};

// ------------------------------------------------------------------ kayıt
const save = (names) => write(Object.fromEntries(names.map((name) => [name, app.db.t[name]]))).catch((error) => {
  console.error(error);
  toast("Kayıt telefona yazılamadı. Uygulamayı kapatmadan Ayarlar'dan yedek al.", { bad: true, seconds: 0 });
});
/** Bütün kayıtları değiştirir; öncekiler "geri al" için bir kopya olarak saklanır. */
app.replaceData = async (tables) => {
  const previous = app.db ? structuredClone(app.db.t) : null;
  await write({ ...tables, ready: true, previous });
  app.previous = previous;
  app.db = new Db(structuredClone(tables), save);
  startBackupClock();
  dropDraft();
  closeAll();
  resetDay();
  navigator.storage?.persist?.();
  tab = "Bugün";
  app.render();
};

function resetDay() { day = todayIso(); resetFood(); resetProgress(); resetTraining(); }

// ----------------------------------------------------------------- karşılama
const isPhone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const installed = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;

function welcome(force = false) {
  const logo = h("img", { src: "icon-192.png", alt: "" });
  if (isPhone && !installed && !force) {
    page.replaceChildren(h("div", { class: "stack welcome" }, logo, h("h1", {}, "Önce ana ekrana ekle"),
      h("p", {}, "Kayıtların kalıcı olması ve internetsiz açılması için uygulamayı ana ekrandan kullan."),
      h("ol", { class: "steps" }, h("li", {}, "Safari'de Paylaş düğmesine bas (kare içinden çıkan ok)."), h("li", {}, "Listede “Ana Ekrana Ekle”yi seç, sonra “Ekle”ye bas."),
        h("li", {}, "Ana ekrandaki Spor Takip simgesinden aç ve kayıtlarını orada yükle.")),
      link("Yine de tarayıcıda dene", () => welcome(true))));
    return;
  }
  page.replaceChildren(h("div", { class: "stack welcome" }, logo, h("h1", {}, "Spor Takip"),
    h("p", {}, "Bilgisayardaki kayıtlarını getirmek için oradaki Ayarlar > Yedekle ile aldığın .json dosyasını seç."),
    button("Yedeğimi yükle", (e) => importBackup(e, true), "primary wide"), button("Boş başla", () => app.replaceData(Db.fresh().t), "wide"),
    h("p", { class: "muted small" }, "Kayıtların yalnızca bu telefonda durur, internete gönderilmez.")));
}

// ------------------------------------------------------------------- açılış
document.addEventListener("visibilitychange", () => {
  if (document.hidden || !app.db) return;
  runTimer();
  if (day !== todayIso()) { resetDay(); app.render(); }
});

async function start() {
  try {
    const { ready, previous, ...tables } = await readAll();
    loadDraft();
    if (ready) {
      app.previous = previous;
      app.db = new Db(tables, save);
      app.render();
      runTimer();
    } else welcome();
  } catch (error) {
    console.error(error);
    page.replaceChildren(h("div", { class: "stack welcome" }, h("h1", {}, "Kayıtlar açılamadı"), h("p", {}, "Uygulamayı tamamen kapatıp yeniden aç. Kayıtlarına dokunulmadı."),
      h("p", { class: "muted small" }, String(error?.message ?? error)), button("Yeniden dene", () => location.reload(), "primary wide")));
  }
}
start();

if ("serviceWorker" in navigator) {
  const updating = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.register("sw.js").catch((error) => console.warn("Çevrimdışı kayıt yapılamadı", error));
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (updating) toast("Yeni sürüm hazır. Geçmek için buraya dokun.", { seconds: 0, action: () => location.reload() });
  });
}
