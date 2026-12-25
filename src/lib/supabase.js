import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "../config/supabase.js";

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" },
});

// Modalità assistenza del master ("Vedi come"): nessuna scrittura deve partire, qualunque schermata la chieda.
// Il blocco sta qui, nel client, così vale anche per le schermate che non controllano actor.assisting.
let readOnly = false;
export const setReadOnly = value => { readOnly = Boolean(value); };
// Chi sta guardando il master in assistenza: serve alle poche RPC che dipendono da auth.uid() (es. le community),
// che il client ricostruisce dalle tabelle che il master legge.
let viewAsId = null;
export const setAssistTarget = id => { viewAsId = id || null; };
export const assistTarget = () => viewAsId;
export const isReadOnly = () => readOnly;

// Funzioni del database che leggono soltanto: restano permesse anche in assistenza.
export const READ_RPCS = new Set([
  "search_foods", "catalog_changes", "brand_for", "practice_for", "solo_for", "nutrition_only", "invite_brand", "studio_by_address", "moved_address", "invite_preview", "claim_preview",
  "master_people", "master_connections", "master_system_status",
  "community_members", "my_communities", "exercise_usage",
]);

export const READ_ONLY_ERROR = { code: "read_only", message: "Modalità assistenza: sola lettura." };

// Risposta finta e concatenabile: .eq().select().single() ecc. restituiscono sempre lei, e alla fine dà l'errore.
export function blockedQuery() {
  const result = { data: null, error: READ_ONLY_ERROR, count: null, status: 403, statusText: "read_only" };
  const proxy = new Proxy(function () {}, {
    get(_, prop) {
      if (prop === "then") return (ok, ko) => Promise.resolve(result).then(ok, ko);
      if (prop === "catch") return fn => Promise.resolve(result).catch(fn);
      if (prop === "finally") return fn => Promise.resolve(result).finally(fn);
      return () => proxy;
    },
    apply: () => proxy,
  });
  return proxy;
}

const WRITES = ["insert", "update", "upsert", "delete"];
export function guardClient(client) {
  const from = client.from.bind(client);
  client.from = table => {
    const builder = from(table);
    if (!readOnly) return builder;
    for (const m of WRITES) builder[m] = () => blockedQuery();
    return builder;
  };
  const rpc = client.rpc.bind(client);
  client.rpc = (fn, ...args) => (readOnly && !READ_RPCS.has(fn) ? blockedQuery() : rpc(fn, ...args));
  const storageFrom = client.storage.from.bind(client.storage);
  client.storage.from = bucket => {
    const api = storageFrom(bucket);
    if (!readOnly) return api;
    for (const m of ["upload", "update", "remove", "move", "copy"]) api[m] = async () => ({ data: null, error: READ_ONLY_ERROR });
    return api;
  };
  if (client.functions) {
    const invoke = client.functions.invoke.bind(client.functions);
    client.functions.invoke = (...args) => (readOnly ? Promise.resolve({ data: null, error: READ_ONLY_ERROR }) : invoke(...args));
  }
  return client;
}
guardClient(supabase);
