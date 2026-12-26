// Chiamata alle funzioni "solo servizio" del database con la chiave di servizio (mai nel browser).
// Supabase la mette da sé tra le variabili delle edge functions.
const URL_BASE = Deno.env.get("SUPABASE_URL")!;

function serviceKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
    return Object.values(keys)[0] as string;
  } catch {
    return "";
  }
}

function serviceHeaders(): Record<string, string> {
  const key = serviceKey();
  const headers: Record<string, string> = { apikey: key, "Content-Type": "application/json" };
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;
  return headers;
}

// Lettura di una tabella con la chiave di servizio; null se non riesce.
export async function rows<T = unknown>(query: string): Promise<T[] | null> {
  const res = await fetch(`${URL_BASE}/rest/v1/${query}`, { headers: serviceHeaders() });
  if (!res.ok) { await res.body?.cancel(); return null; }
  return await res.json() as T[];
}

export async function rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${URL_BASE}/rest/v1/rpc/${fn}`, { method: "POST", headers: serviceHeaders(), body: JSON.stringify(args) });
  // Nel messaggio d'errore solo funzione, stato e codice: il corpo può contenere dati (mai nei log).
  if (!res.ok) {
    let code = "";
    try { code = String((await res.json())?.code || ""); } catch { /* */ }
    throw new Error(`${fn}: ${res.status}${code ? ` ${code}` : ""}`);
  }
  // Le funzioni che non restituiscono nulla rispondono con il corpo vuoto (prima: "Unexpected end of JSON input").
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });
