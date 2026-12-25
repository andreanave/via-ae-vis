// Configura l'accesso su Supabase: indirizzi ammessi, posta in uscita ed e-mail automatiche in italiano.
// Lo lancia .github/workflows/accesso.yml, solo a mano. Senza --applica dice cosa cambierebbe e non tocca nulla.
// Non stampa mai i valori segreti e non toglie mai un indirizzo già ammesso: il vecchio serve finché qualcuno lo usa.
import { pathToFileURL } from "node:url";
import { PLATFORM } from "../src/config/brand.js";
import { mailSettings } from "./email-accesso.mjs";

const list = text => (text || "").split(",").map(s => s.trim()).filter(Boolean);
// Tiene anche la cartella: l'indirizzo di GitHub Pages è https://…github.io/via-ae-vis/ e serve per tornare indietro.
const base = url => { const u = new URL(url); if (u.protocol !== "https:") throw new Error(`Serve un indirizzo https: ${url}`); return `${u.origin}${u.pathname.replace(/\/*$/, "/")}`; };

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
  }
  return out;
}

const SECRET = new Set(["smtp_pass", "smtp_user"]);
export const changes = (next, now) => Object.keys(next).filter(k => k === "smtp_pass" || String(next[k]) !== String(now[k] ?? ""));
export const describe = (k, next, now) => (SECRET.has(k) || k.startsWith("mailer_templates_") ? `${k}: da aggiornare` : `${k}: ${now[k] ?? "(vuoto)"} → ${next[k]}`);

async function main() {
  const { SUPABASE_ACCESS_TOKEN: token, PROJECT_REF: ref } = process.env;
  if (!token || !ref) throw new Error("Mancano SUPABASE_ACCESS_TOKEN o PROJECT_REF");
  const call = async (method, body, path = "config/auth") => {
    const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/${path}`, {
      method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
    // Il corpo dell'errore può ripetere quello che si è mandato: si stampa solo il codice.
    if (!r.ok) throw new Error(`Supabase ha risposto ${r.status} a ${method}`);
    return r.json();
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
  await call("PATCH", Object.fromEntries(keys.map(k => [k, next[k]])));
  const left = changes(next, await call("GET")).filter(k => k !== "smtp_pass");
  if (left.length) throw new Error(`Non risultano salvati: ${left.join(", ")}`);
  console.log("Salvato e ricontrollato.");
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) main().catch(e => { console.error(`::error::${e.message}`); process.exit(1); });
