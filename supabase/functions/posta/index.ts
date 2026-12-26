// E-mail di accesso a nome dello studio: la chiama Supabase Auth (Send Email Hook) al posto del suo SMTP, che ha un solo
// nome di mittente per tutti. Accetta solo chiamate firmate. Supabase aspetta 5 secondi: oltre, chi ha chiesto vede un errore.
// Segreti (li mette scripts/configura-accesso.mjs): MAIL_HOOK_SECRET, SMTP_USER, SMTP_PASS, MAIL_FROM, MAIL_NAME, SMTP_HOST.
import { accessMails, inviteIn } from "../_shared/accessMail.js";
import { json, rpc } from "../_shared/rpc.ts";
import { sendAll } from "../_shared/smtp.js";
import { verify } from "../_shared/webhook.js";

const env = (k: string, fallback = "") => Deno.env.get(k) || fallback;
const after = (ms: number, why: string) => new Promise<never>((_, no) => setTimeout(() => no(new Error(why)), ms));

type Brand = { brand_name: string; accent: string | null; logo_url: string | null };

// Se il marchio non si legge l'e-mail parte lo stesso, a nome dell'app: meglio di una persona che non entra.
async function brandOf(userId: string, redirect: string) {
  try {
    const [b] = await Promise.race([rpc<Brand[]>("mail_brand", { p_user: userId, p_invite: inviteIn(redirect) }), after(1500, "mail_brand: troppo lento")]);
    if (b?.brand_name) return { name: b.brand_name, accent: b.accent, logo: b.logo_url };
  } catch (e) {
    console.error((e as Error).message);
  }
  return { name: env("MAIL_NAME", "PhysioGraph"), accent: null, logo: null };
}

async function deliver(messages: { to: string; subject: string; html: string; from: string; name: string }[]) {
  const conn = await Deno.connectTls({ hostname: env("SMTP_HOST", "smtp-relay.brevo.com"), port: Number(env("SMTP_TLS_PORT", "465")) });
  try {
    await sendAll(conn, { user: env("SMTP_USER"), pass: env("SMTP_PASS") }, messages);
  } finally {
    try { conn.close(); } catch { /* già chiusa */ }
  }
}

Deno.serve(async req => {
  const body = await req.text();
  if (req.method !== "POST" || !await verify(env("MAIL_HOOK_SECRET"), req.headers, body)) return json({ error: { http_code: 401, message: "non autorizzato" } }, 401);
  let type = "";
  try {
    const event = JSON.parse(body);
    // Prova prima di accendere il gancio: entra nella posta senza mandare niente.
    if (event.prova === true) {
      await Promise.race([deliver([]), after(8000, "posta: troppo lenta")]);
      return json({ ok: true });
    }
    type = String(event.email_data?.email_action_type || "");
    const brand = await brandOf(event.user.id, event.email_data.redirect_to);
    const messages = accessMails(event, brand).map(m => ({ ...m, from: env("MAIL_FROM", "noreply@navelab.it"), name: brand.name }));
    await Promise.race([deliver(messages), after(4300, "posta: troppo lenta")]);
    return json({});
  } catch (e) {
    // Mai indirizzi o codici nei log: solo il tipo di e-mail e il passaggio che non ha funzionato.
    console.error(`${type || "prova"}: ${(e as Error).message}`);
    return json({ error: { http_code: 500, message: "e-mail non inviata" } }, 500);
  }
});
