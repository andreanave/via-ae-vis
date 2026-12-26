// Configura l'accesso su Supabase: indirizzi ammessi, posta in uscita ed e-mail automatiche in italiano.
// Lo lancia .github/workflows/accesso.yml, solo a mano. Senza --applica dice cosa cambierebbe e non tocca nulla.
// Non stampa mai i valori segreti e non toglie mai un indirizzo già ammesso: il vecchio serve finché qualcuno lo usa.
import { createHmac, randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { PLATFORM } from "../src/config/brand.js";
import { mailSettings } from "../supabase/functions/_shared/accessMail.js";
import { sign } from "../supabase/functions/_shared/webhook.js";

const list = text => (text || "").split(",").map(s => s.trim()).filter(Boolean);
// Tiene anche la cartella: l'indirizzo di GitHub Pages è https://…github.io/via-ae-vis/ e serve per tornare indietro.
const base = url => { const u = new URL(url); if (u.protocol !== "https:") throw new Error(`Serve un indirizzo https: ${url}`); return `${u.origin}${u.pathname.replace(/\/*$/, "/")}`; };

// E-mail a nome dello studio: le manda la function «posta», chiamata da Supabase al posto del suo SMTP (docs/ARCHITETTURA.md).
// Il segreto della firma si ricava dalla chiave della posta: resta uguale a ogni giro e cambia insieme a lei.
export const hookSecret = pass => `v1,whsec_${createHmac("sha256", pass).update("firma delle e-mail di accesso").digest("base64")}`;
export const hookUri = ref => `https://${ref}.supabase.co/functions/v1/posta`;
const byStudio = env => env.EMAIL_STUDI !== "false";

// Segreti della function, dalle stesse variabili dell'SMTP di Supabase.
export const functionSecrets = env => Object.entries({
  MAIL_HOOK_SECRET: hookSecret(env.SMTP_PASS), SMTP_USER: env.SMTP_USER, SMTP_PASS: env.SMTP_PASS,
  SMTP_HOST: env.SMTP_HOST || "smtp-relay.brevo.com", MAIL_FROM: env.MAIL_FROM || "noreply@navelab.it", MAIL_NAME: env.MAIL_NAME || PLATFORM.name,
}).map(([name, value]) => ({ name, value }));

// testAccounts: quanti account hanno ancora un indirizzo @test.it, dominio di altri.
export function wanted(env, now, testAccounts = 0) {
  const out = {};
  const main = env.APP_URL ? base(env.APP_URL) : null;
  const studios = env.STUDIO_DOMAIN ? list(env.STUDIO_ADDRESSES).map(a => base(`https://${a}.${env.STUDIO_DOMAIN}`)) : [];
  const allowed = list(now.uri_allow_list);
  const added = [main, ...studios].filter(Boolean).map(u => `${u}**`).filter(u => !allowed.includes(u));
  if (added.length) out.uri_allow_list = [...allowed, ...added].join(",");
  // L'indirizzo principale si cambia solo su richiesta, dopo le prove sul nuovo.
  if (env.PRINCIPALE === "true") {
    if (!main) throw new Error("Manca APP_URL");
    out.site_url = main;
  }
  if (env.SMTP_PASS) {
    if (!env.SMTP_USER) throw new Error("Manca SMTP_USER");
    Object.assign(out, {
      external_email_enabled: true,
      mailer_autoconfirm: false,
      // Il cambio di e-mail vale solo confermato da tutti e due gli indirizzi.
      mailer_secure_email_change_enabled: true,
      smtp_admin_email: env.MAIL_FROM || "noreply@navelab.it",
      smtp_sender_name: env.MAIL_NAME || PLATFORM.name,
      smtp_host: env.SMTP_HOST || "smtp-relay.brevo.com",
      smtp_port: String(env.SMTP_PORT || 587),
      smtp_user: env.SMTP_USER,
      smtp_pass: env.SMTP_PASS,
      rate_limit_email_sent: 60,
    }, mailSettings(env.MAIL_NAME || PLATFORM.name, { notices: !testAccounts }));
    // Spento, le e-mail tornano a partire dall'SMTP di Supabase con il nome unico: è il ritorno indietro.
    out.hook_send_email_enabled = byStudio(env);
    if (byStudio(env)) Object.assign(out, { hook_send_email_uri: hookUri(env.PROJECT_REF), hook_send_email_secrets: hookSecret(env.SMTP_PASS) });
  }
  return out;
}

const SECRET = new Set(["smtp_pass", "smtp_user", "hook_send_email_secrets"]);
// Supabase non ridà il valore di questi: si salvano sempre e non si possono ricontrollare.
const HIDDEN = ["smtp_pass", "hook_send_email_secrets"];
export const changes = (next, now) => Object.keys(next).filter(k => HIDDEN.includes(k) || String(next[k]) !== String(now[k] ?? ""));
export const describe = (k, next, now) => (SECRET.has(k) || k.startsWith("mailer_templates_") ? `${k}: da aggiornare` : `${k}: ${now[k] ?? "(vuoto)"} → ${next[k]}`);

// Acceso il gancio, l'SMTP di Supabase non si usa più: se la function non funzionasse nessuno riceverebbe niente.
// Quindi prima si provano function, firma e posta, senza mandare e-mail. I segreti nuovi arrivano dopo qualche secondo.
async function prepareMail(call, ref) {
  await call("POST", functionSecrets(process.env), "secrets");
  const body = JSON.stringify({ prova: true });
  for (let i = 0, status; ; i++) {
    const id = randomUUID(), time = String(Math.floor(Date.now() / 1000));
    status = await fetch(hookUri(ref), { method: "POST", body, headers: { "Content-Type": "application/json",
      "webhook-id": id, "webhook-timestamp": time, "webhook-signature": await sign(hookSecret(process.env.SMTP_PASS), id, time, body) } })
      .then(r => r.status, () => 0);
    if (status === 200) { console.log("La function «posta» entra nel servizio di posta."); return; }
    if (i === 5) throw new Error(`La function «posta» non riesce a usare la posta (${status}): non ho cambiato niente, le e-mail partono come prima.`);
    await new Promise(ok => setTimeout(ok, 5000));
  }
}

async function main() {
  const { SUPABASE_ACCESS_TOKEN: token, PROJECT_REF: ref } = process.env;
  if (!token || !ref) throw new Error("Mancano SUPABASE_ACCESS_TOKEN o PROJECT_REF");
  const call = async (method, body, path = "config/auth") => {
    const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/${path}`, {
      method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
    // Il corpo dell'errore può ripetere quello che si è mandato: si stampa solo il codice.
    if (!r.ok) throw new Error(`Supabase ha risposto ${r.status} a ${method}`);
    const text = await r.text();
    return text ? JSON.parse(text) : null;
  };
  const now = await call("GET");
  const [{ n: testAccounts }] = await call("POST", { query: "select count(*)::int as n from auth.users where email ilike '%@test.it'" }, "database/query");
  if (testAccounts) console.log(`Account ancora su test.it: ${testAccounts}. Gli avvisi «password cambiata» ed «e-mail cambiata» restano spenti: test.it è di altri.`);
  const next = wanted(process.env, now, testAccounts);
  const keys = changes(next, now);
  if (!process.env.SMTP_PASS) console.log("SMTP_PASS manca: posta ed e-mail in italiano restano come sono.");
  console.log(keys.length ? keys.map(k => describe(k, next, now)).join("\n") : "Niente da cambiare.");
  if (!process.argv.includes("--applica")) { console.log("Solo controllo: non ho cambiato niente."); return; }
  if (!keys.length) return;
  if (next.hook_send_email_enabled) await prepareMail(call, ref);
  await call("PATCH", Object.fromEntries(keys.map(k => [k, next[k]])));
  const left = changes(next, await call("GET")).filter(k => !HIDDEN.includes(k));
  if (left.length) throw new Error(`Non risultano salvati: ${left.join(", ")}`);
  console.log("Salvato e ricontrollato.");
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) main().catch(e => { console.error(`::error::${e.message}`); process.exit(1); });
