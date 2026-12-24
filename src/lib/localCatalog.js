// Copia del catalogo alimenti sul telefono (Nave 10/12): la ricerca funziona anche offline e
// ogni tanto si scaricano dal database solo le voci aggiunte o cambiate (catalog_changes).
import { searchExact, searchSmart } from "./catalogSearch.js";
import { sameCode } from "./barcodeScan.js";

export const SYNC_EVERY_MS = 6 * 60 * 60 * 1000;      // aggiornamento leggero ogni 6 ore (o al ritorno online)
export const FULL_EVERY_MS = 7 * 24 * 60 * 60 * 1000; // una volta a settimana si riscarica tutto, per sicurezza

const num = v => (v === null || v === undefined ? null : Number(v));
// Riga leggera tenuta sul telefono: quanto serve per cercare, mostrare i macro e fare i conti dei pasti.
export const slim = r => ({
  id: r.id, kind: r.kind, name: r.name, brand: r.brand, variant: r.variant, category: r.category, state: r.state,
  basis: r.basis, barcode: r.barcode, source: r.source, status: r.status, search_text: r.search_text || "",
  unit_weight_g: num(r.unit_weight_g), portion_g: num(r.portion_g), portion_label: r.portion_label,
  version_id: r.version_id, kcal: num(r.kcal), protein_g: num(r.protein_g), carbs_g: num(r.carbs_g), fat_g: num(r.fat_g),
});

// Archivio in memoria (test, o browser senza IndexedDB).
export function memoryStore() {
  const rows = new Map();
  const meta = new Map();
  return {
    all: async () => [...rows.values()],
    put: async list => { for (const r of list) rows.set(r.id, r); },
    remove: async ids => { for (const id of ids) rows.delete(id); },
    clear: async () => rows.clear(),
    getMeta: async k => meta.get(k),
    setMeta: async (k, v) => { meta.set(k, v); },
    // Tutto o niente, come una transazione IndexedDB: se una scrittura fallisce torna com'era.
    commit: async ({ clear = false, put = [], remove = [], meta: m = {} }, fail = null) => {
      const before = { rows: new Map(rows), meta: new Map(meta) };
      try {
        if (clear) rows.clear();
        for (const r of put) { if (fail) fail(r); rows.set(r.id, r); }
        for (const id of remove) rows.delete(id);
        for (const [k, v] of Object.entries(m)) meta.set(k, v);
      } catch (e) {
        rows.clear(); for (const [k, v] of before.rows) rows.set(k, v);
        meta.clear(); for (const [k, v] of before.meta) meta.set(k, v);
        throw e;
      }
    },
  };
}

// Archivio IndexedDB: due tabelle, "foods" e "meta".
export function idbStore(name = "vav-catalogo") {
  let dbp = null;
  const open = () => (dbp ||= new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("foods", { keyPath: "id" });
      req.result.createObjectStore("meta");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
  const tx = async (store, mode, fn) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const s = t.objectStore(store);
      let out;
      const r = fn(s);
      if (r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => resolve(out);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  };
  return {
    all: () => tx("foods", "readonly", s => s.getAll()),
    put: list => tx("foods", "readwrite", s => { for (const r of list) s.put(r); }),
    remove: ids => tx("foods", "readwrite", s => { for (const id of ids) s.delete(id); }),
    clear: () => tx("foods", "readwrite", s => { s.clear(); }),
    getMeta: k => tx("meta", "readonly", s => s.get(k)),
    setMeta: (k, v) => tx("meta", "readwrite", s => { s.put(v, k); }),
    // Svuota, scrive e aggiorna i metadati in una sola transazione: se si interrompe (spazio pieno,
    // app chiusa) IndexedDB annulla tutto e resta la copia di prima (revisione ChatGPT 12/12).
    commit: async ({ clear = false, put = [], remove = [], meta = {} }) => {
      const db = await open();
      return new Promise((resolve, reject) => {
        const t = db.transaction(["foods", "meta"], "readwrite");
        const f = t.objectStore("foods");
        const m = t.objectStore("meta");
        if (clear) f.clear();
        for (const r of put) f.put(r);
        for (const id of remove) f.delete(id);
        for (const [k, v] of Object.entries(meta)) m.put(v, k);
        t.oncomplete = () => resolve();
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error || new Error("abort"));
      });
    },
  };
}

/**
 * Catalogo locale. fetchPage({ since, after }) → righe di catalog_changes in ordine (updated_at, id).
 * Il cursore è l'ultima riga vista: le pagine successive riprendono esattamente da lì.
 */
export function createCatalog({ store, fetchPage, now = () => Date.now(), online = () => true }) {
  let foods = null;          // Map id → riga
  let list = [];
  let loading = null;
  let syncing = null;
  const listeners = new Set();
  const state = { ready: false, syncedAt: null, count: 0, error: null };
  const emit = () => { list = foods ? [...foods.values()] : []; state.count = list.length; for (const l of listeners) l({ ...state }); };

  const load = () => (loading ||= (async () => {
    try {
      const rows = await store.all();
      foods = new Map(rows.map(r => [r.id, r]));
      state.syncedAt = (await store.getMeta("syncedAt")) || null;
    } catch {
      foods = new Map();
    }
    state.ready = foods.size > 0;
    emit();
  })());

  const sync = ({ force = false } = {}) => {
    if (syncing) return syncing;
    syncing = (async () => {
      await load();
      if (!online()) return false;
      const last = state.syncedAt;
      if (!force && last && now() - last < SYNC_EVERY_MS && foods.size > 0) return false;
      const fullAt = await store.getMeta("fullAt");
      const full = !fullAt || now() - fullAt > FULL_EVERY_MS || foods.size === 0;
      let cursor = full ? { since: null, after: null } : ((await store.getMeta("cursor")) || { since: null, after: null });
      // Le pagine si raccolgono prima in memoria; il telefono si aggiorna in una sola scrittura alla fine,
      // e la mappa usata dalla ricerca cambia solo dopo che quella scrittura è riuscita.
      const put = new Map(), remove = new Set();
      for (;;) {
        const page = await fetchPage(cursor);
        if (!page?.length) break;
        for (const r of page) {
          if (r.merged_into) { put.delete(r.id); remove.add(r.id); }
          else { remove.delete(r.id); put.set(r.id, slim(r)); }
        }
        const tail = page[page.length - 1];
        cursor = { since: tail.updated_at, after: tail.id };
        if (page.length < 1000) break;
      }
      const syncedAt = now();
      const meta = { cursor, syncedAt, ...(full ? { fullAt: syncedAt } : {}) };
      await store.commit({ clear: full, put: [...put.values()], remove: full ? [] : [...remove], meta });
      if (full) foods = put;
      else {
        for (const [id, r] of put) foods.set(id, r);
        for (const id of remove) foods.delete(id);
      }
      state.syncedAt = syncedAt;
      state.ready = foods.size > 0;
      state.error = null;
      emit();
      return true;
    })().catch(e => { state.error = e?.message || "sync"; emit(); return false; })
      .finally(() => { syncing = null; });
    return syncing;
  };

  return {
    load,
    sync,
    state: () => ({ ...state }),
    subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    ready: () => state.ready,
    get: id => foods?.get(id) || null,
    byBarcode: code => list.find(f => f.barcode && sameCode(f.barcode, code)) || null,
    list: () => list,
    search: (q, maxRows) => searchExact(list, q, maxRows),
    searchSmart: (q, opts) => searchSmart(list, q, opts),
    // Dopo un inserimento: la voce è subito cercabile anche prima del prossimo aggiornamento.
    remember: async row => { const r = slim(row); foods?.set(r.id, r); emit(); try { await store.put([r]); } catch { /* */ } },
  };
}
