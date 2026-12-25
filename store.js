// Kalıcı kayıt: tablolar telefonun kendi deposunda (IndexedDB) durur, internete gönderilmez.
const NAME = "spor", STORE = "tables";
let opened = null, queue = Promise.resolve();

function open() {
  return opened ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => {
      // iOS arka planda bağlantıyı kapatabilir: sonraki işlemde yeniden açılır
      request.result.onclose = () => { opened = null; };
      resolve(request.result);
    };
    request.onerror = () => { opened = null; reject(request.error); };
  });
}

async function run(mode, work) {
  for (let attempt = 0; ; attempt++) {
    try {
      const db = await open();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, mode), result = work(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(result);
        tx.onabort = tx.onerror = () => reject(tx.error ?? new Error("Kayıt yarıda kesildi"));
      });
    } catch (error) {
      opened = null;
      if (attempt) throw error;
    }
  }
}

/** {ad: değer} çiftlerinin tamamını tek işlemde yazar: ya hepsi yazılır ya hiçbiri. */
export function write(values) {
  const copy = structuredClone(values);
  const job = queue.then(() => run("readwrite", (store) => {
    for (const [name, value] of Object.entries(copy)) store.put(value, name);
  }));
  queue = job.catch(() => {});
  return job;
}

export async function readAll() {
  const found = await run("readonly", (store) => ({ keys: store.getAllKeys(), values: store.getAll() }));
  return Object.fromEntries(found.keys.result.map((key, i) => [key, found.values.result[i]]));
}
