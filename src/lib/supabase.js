import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "../config/supabase.js";

// «Modifica al suo posto» del master: ogni richiesta al database porta la persona, e il database applica i permessi di lei
// (20261226100000_master_interviene.sql). Solo dati: accesso, file e funzioni esterne restano del master.
let actId = null;
export const setActAs = id => { actId = id || null; };
export const actingFor = () => actId;
export const AS_SELF = "x-as-self"; // da mettere sulle richieste che riguardano sempre chi è entrato davvero
export function actHeaders(url, headers) {
  const h = new Headers(headers);
  const self = h.has(AS_SELF);
  h.delete(AS_SELF);
  if (actId && !self && String(url).startsWith(`${SUPABASE_URL}/rest/v1/`)) h.set("x-act-as", actId);
  return h;
}
const actFetch = (input, init = {}) => fetch(input, { ...init, headers: actHeaders(input?.url || input, init.headers) });

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  global: { fetch: actFetch },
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
  "search_foods", "catalog_changes", "brand_for", "practice_for", "solo_for", "nutrition_only", "invite_brand", "studio_by_address", "moved_address", "invite_preview", "claim_preview", "privacy_state", "invite_privacy", "my_studio_coaches",
  "master_view_as", // scrive solo la riga del registro: serve passando da una console all'altra
  "master_people", "master_connections", "master_system_status",
  "community_members", "my_communities", "exercise_usage",
]);

export const ACT_ERROR = { code: "act_personal", message: "act_personal" };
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
    if (!readOnly && !actId) return api;
    for (const m of ["upload", "update", "remove", "move", "copy"]) api[m] = async () => ({ data: null, error: readOnly ? READ_ONLY_ERROR : ACT_ERROR });
    return api;
  };
  if (client.functions) {
    const invoke = client.functions.invoke.bind(client.functions);
    client.functions.invoke = (...args) => (readOnly || actId ? Promise.resolve({ data: null, error: readOnly ? READ_ONLY_ERROR : ACT_ERROR }) : invoke(...args));
  }
  return client;
}
guardClient(supabase);
