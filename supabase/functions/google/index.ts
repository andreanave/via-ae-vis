// Google Calendar collegato direttamente: gli appuntamenti finiscono in un calendario "PhysioGraph" dell'utente
// pochi secondi dopo ogni modifica (il link .ics su Google si aggiorna ogni 8-24 ore).
//  - ?azione=info: { configured } per mostrare il pulsante nell'app.
//  - ?azione=avvia&s=CODICE: porta a Google (CODICE = google_oauth_state() chiesto dall'app con l'accesso).
//  - ?azione=ritorno (o senza azione, con code e state): ritorno da Google, salva il permesso e crea il calendario.
//  - ?azione=sync: la chiama solo pg_cron, con il gettone del database nell'intestazione x-avvisi.
// Nei due sensi (6/12): uno spostamento o un annullamento fatto dal coach su Google torna nell'agenda
// (vince l'ultima modifica, regole in _shared/googlePlan.js); gli impegni creati a mano nel calendario restano.
// Un errore temporaneo lascia l'utente in coda e si riprova con attese crescenti.
// Permesso chiesto: calendar.app.created (solo i calendari creati dall'app). Solo orario e titolo degli appuntamenti.
// Segreti (li mette il proprietario nei segreti delle edge functions): GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET.
import { json, rpc } from "../_shared/rpc.ts";
import { planGoogleSync } from "../_shared/googlePlan.js";

const CLIENT_ID = Deno.env.get("GOOGLE_CLIENT_ID") || "";
const CLIENT_SECRET = Deno.env.get("GOOGLE_CLIENT_SECRET") || "";
const APP_URL = Deno.env.get("APP_URL") || "https://andreanave.github.io/via-ae-vis/";
const SELF = `${(Deno.env.get("SUPABASE_URL") || "https://eizgzpfkumigvfzjaudu.supabase.co").replace(/\/$/, "")}/functions/v1/google`;
const SCOPE = "https://www.googleapis.com/auth/calendar.app.created";
const API = "https://www.googleapis.com/calendar/v3";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type" };

const back = (esito: string) => Response.redirect(`${APP_URL}#/collegamenti?google=${esito}`, 302);

async function token(params: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, ...params }),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

async function g(access: string, method: string, path: string, body?: unknown) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${access}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const out = res.status === 204 ? null : await res.json().catch(() => null);
  return { status: res.status, body: out };
}

async function createCalendar(access: string) {
  const r = await g(access, "POST", "/calendars", { summary: "PhysioGraph", timeZone: "Europe/Rome" });
  if (r.status >= 300) throw new Error(`calendario ${r.status}`);
  return r.body.id as string;
}

async function onReturn(url: URL) {
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state") || "";
  if (!code || !/^[0-9a-f]{64}$/.test(state)) return back(url.searchParams.get("error") === "access_denied" ? "annullato" : "errore");
  const user = await rpc<string | null>("google_oauth_consume", { s: state });
  if (!user) return back("scaduto");
  const t = await token({ grant_type: "authorization_code", code, redirect_uri: SELF });
  if (!t.body.refresh_token || !t.body.access_token) {
    console.error("google token", t.status, String(t.body.error || ""));
    return back("errore");
  }
  const cal = await createCalendar(t.body.access_token);
  await rpc("google_account_save", { u: user, tok: t.body.refresh_token, cal });
  return back("ok");
}

type Ev = { id: string; title: string; start: string; end: string; remind: number | null; recurrence: string[] | null;
  upd: string; own: boolean; exc: string[] | null };
type Due = { user_id: string; refresh_token: string; calendar_id: string | null; events: Ev[]; lease: string };
const resource = (e: Ev) => ({
  id: e.id,
  summary: e.title,
  start: { dateTime: e.start, timeZone: "Europe/Rome" },
  end: { dateTime: e.end, timeZone: "Europe/Rome" },
  status: "confirmed",
  ...(e.recurrence ? { recurrence: e.recurrence } : {}),
  reminders: e.remind == null ? { useDefault: false, overrides: [] } : { useDefault: false, overrides: [{ method: "popup", minutes: e.remind }] },
  source: { title: "PhysioGraph", url: APP_URL },
  extendedProperties: { private: { via: "1" } },
});

async function syncUser(u: Due) {
  const done = (err: string | null, cal?: string | null) => rpc("google_sync_result", { u: u.user_id, err, cal: cal ?? null, lease: u.lease });
  const t = await token({ grant_type: "refresh_token", refresh_token: u.refresh_token });
  if (t.body.error === "invalid_grant") return await done("revocato");
  if (!t.body.access_token) return await done(`token ${t.status}`);
  const access = t.body.access_token as string;
  let cal = u.calendar_id;
  // Calendario cancellato dall'utente su Google: se ne crea uno nuovo.
  if (!cal || (await g(access, "GET", `/calendars/${encodeURIComponent(cal)}`)).status === 404) cal = await createCalendar(access);
  const base = `/calendars/${encodeURIComponent(cal)}/events`;

  // Tutti gli eventi, anche quelli cancellati su Google (servono per riportare gli annullamenti).
  const items: unknown[] = [];
  let page = "";
  do {
    const r = await g(access, "GET", `${base}?maxResults=2500&showDeleted=true${page ? `&pageToken=${page}` : ""}`);
    if (r.status >= 300) return await done(`elenco ${r.status}`, cal);
    items.push(...(r.body.items || []));
    page = r.body.nextPageToken || "";
  } while (page);

  const plan = planGoogleSync(u.events, items);
  let err: string | null = null;
  // Prima le modifiche fatte su Google: entrano nell'agenda (che rimette in coda coach e atleta).
  if (plan.changes.length) {
    try { await rpc("google_apply", { u: u.user_id, changes: plan.changes }); } catch (e) {
      console.error("google apply", (e as Error).message.slice(0, 120));
      return await done("agenda", cal);
    }
  }
  for (const e of plan.put as Ev[]) {
    let r = await g(access, "PUT", `${base}/${e.id}`, resource(e));
    // Mai creato: si inserisce con lo stesso id (se era stato cancellato, il PUT sopra lo ripristina).
    if (r.status === 404) r = await g(access, "POST", base, resource(e));
    if (r.status >= 300) err = `evento ${r.status}`;
  }
  for (const id of plan.del) {
    const r = await g(access, "DELETE", `${base}/${id}`);
    if (r.status >= 300 && r.status !== 404 && r.status !== 410) err = `cancella ${r.status}`;
  }
  await done(err, cal);
}

async function sync() {
  const due = await rpc<Due[]>("google_sync_due", { lim: 10 });
  for (const u of due) {
    try { await syncUser(u); } catch (e) {
      console.error("google sync", (e as Error).message.slice(0, 120));
      await rpc("google_sync_result", { u: u.user_id, err: "errore", cal: null, lease: u.lease }).catch(() => {});
    }
  }
  return { users: due.length };
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const url = new URL(req.url);
  const action = url.searchParams.get("azione") || (url.searchParams.has("state") ? "ritorno" : "");
  try {
    if (action === "info") {
      return new Response(JSON.stringify({ configured: Boolean(CLIENT_ID && CLIENT_SECRET) }), { headers: { ...cors, "Content-Type": "application/json" } });
    }
    if (!CLIENT_ID || !CLIENT_SECRET) return action === "sync" ? json({ configured: false }) : back("non-configurato");
    if (action === "avvia") {
      const s = url.searchParams.get("s") || "";
      if (!/^[0-9a-f]{64}$/.test(s)) return back("errore");
      const q = new URLSearchParams({
        client_id: CLIENT_ID, redirect_uri: SELF, response_type: "code", scope: SCOPE,
        access_type: "offline", prompt: "consent", include_granted_scopes: "false", state: s,
      });
      return Response.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${q}`, 302);
    }
    if (action === "ritorno") return await onReturn(url);
    if (action === "sync") {
      const t = req.headers.get("x-avvisi") || "";
      if (!/^[0-9a-f]{64}$/.test(t) || !(await rpc<boolean>("avvisi_token_ok", { t }))) return json({ error: "Non autorizzato" }, 401);
      return json(await sync());
    }
    return json({ error: "Azione sconosciuta" }, 400);
  } catch (e) {
    console.error("google", (e as Error).message.slice(0, 200));
    return action === "sync" ? json({ ok: false }, 500) : back("errore");
  }
});
