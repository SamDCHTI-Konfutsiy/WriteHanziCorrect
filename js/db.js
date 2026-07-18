/* db.js — storage layer.
   Primary: IndexedDB. Fallback: LocalStorage (same async API).
   Every mutation persists immediately => app-wide auto-save. */

const DB_NAME = 'hanzi-studio';
const DB_VER = 1;
const STORES = ['quizzes', 'collections', 'charStats', 'history', 'trash', 'kv'];
const KEYPATH = { quizzes: 'id', collections: 'id', charStats: 'char', history: 'id', trash: 'id', kv: 'key' };

let idb = null;
let useLS = false;

function openIDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('no idb'));
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = () => {
      const d = req.result;
      for (const s of STORES) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: KEYPATH[s] });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('blocked'));
  });
}

export async function initDB() {
  try {
    idb = await openIDB();
    idb.onversionchange = () => idb.close();
  } catch {
    useLS = true; // graceful fallback
  }
  return { engine: useLS ? 'localStorage' : 'indexedDB' };
}

/* ---- LocalStorage fallback (stores each record as prefixed key) ---- */
const lsKey = (store, key) => `hs:${store}:${key}`;
const ls = {
  get(store, key) {
    const raw = localStorage.getItem(lsKey(store, key));
    return raw ? JSON.parse(raw) : undefined;
  },
  put(store, val) {
    localStorage.setItem(lsKey(store, val[KEYPATH[store]]), JSON.stringify(val));
  },
  del(store, key) { localStorage.removeItem(lsKey(store, key)); },
  all(store) {
    const out = [], pre = `hs:${store}:`;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(pre)) out.push(JSON.parse(localStorage.getItem(k)));
    }
    return out;
  },
  clear(store) {
    const pre = `hs:${store}:`, kill = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(pre)) kill.push(k);
    }
    kill.forEach(k => localStorage.removeItem(k));
  },
};

/* ---- unified async API ---- */
function tx(store, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = idb.transaction(store, mode);
    const os = t.objectStore(store);
    const req = fn(os);
    if (req && 'onsuccess' in req) {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    } else {
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
    }
  });
}

export const db = {
  async get(store, key) {
    if (useLS) return ls.get(store, key);
    return tx(store, 'readonly', os => os.get(key));
  },
  async put(store, value) {
    if (useLS) { ls.put(store, value); return value; }
    await tx(store, 'readwrite', os => os.put(value));
    return value;
  },
  async del(store, key) {
    if (useLS) { ls.del(store, key); return; }
    await tx(store, 'readwrite', os => os.delete(key));
  },
  async all(store) {
    if (useLS) return ls.all(store);
    return tx(store, 'readonly', os => os.getAll());
  },
  async clear(store) {
    if (useLS) { ls.clear(store); return; }
    await tx(store, 'readwrite', os => os.clear());
  },
  async bulkPut(store, values) {
    if (useLS) { values.forEach(v => ls.put(store, v)); return; }
    await new Promise((resolve, reject) => {
      const t = idb.transaction(store, 'readwrite');
      const os = t.objectStore(store);
      values.forEach(v => os.put(v));
      t.oncomplete = resolve;
      t.onerror = () => reject(t.error);
    });
  },
};

/* ---- kv convenience (settings, session, wrongSet, streak…) ---- */
export const kv = {
  async get(key, fallback = null) {
    const row = await db.get('kv', key);
    return row ? row.value : fallback;
  },
  async set(key, value) { await db.put('kv', { key, value }); return value; },
  async del(key) { await db.del('kv', key); },
};

/* ---- trash / recycle bin ---- */
export async function toTrash(type, payload) {
  const item = { id: `tr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, type, payload, deletedAt: Date.now() };
  await db.put('trash', item);
  return item;
}
export async function restoreTrash(id) {
  const item = await db.get('trash', id);
  if (!item) return null;
  const target = { quiz: 'quizzes', collection: 'collections' }[item.type];
  if (target) await db.put(target, item.payload);
  await db.del('trash', id);
  return item;
}

/* ---- request durable storage so the browser won't evict data ---- */
export async function requestPersistence() {
  try {
    if (navigator.storage?.persist) return await navigator.storage.persist();
  } catch { /* ignore */ }
  return false;
}

export function storageEngine() { return useLS ? 'LocalStorage (fallback)' : 'IndexedDB'; }
