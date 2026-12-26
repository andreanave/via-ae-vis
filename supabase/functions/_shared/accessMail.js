// E-mail automatiche dell'accesso, in un punto solo: testi, grafica e a chi va cosa.
// Le manda la function «posta» a nome dello studio; le stesse stanno anche nei modelli di Supabase
// (scripts/configura-accesso.mjs), che valgono quando la function è spenta.
// {{ .RedirectTo }}, {{ .TokenHash }}… li riempie Supabase nei modelli, fill() nella function. I link passano dall'app
// (src/lib/emailLink.js), non da {{ .ConfirmationURL }}: così valgono anche aperti in un altro browser e non li consumano
// gli antivirus della posta. L'invito porta già ?invito=…, quindi lì il codice si aggiunge con &.
const link = (type, join = "?") => `{{ .RedirectTo }}${join}token_hash={{ .TokenHash }}&type=${type}`;

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Colore del pulsante e del suo testo: con un accento chiaro il bianco non si leggerebbe.
function button(accent) {
  const bg = /^#[0-9a-f]{6}$/i.test(accent || "") ? accent : "#1c3d32";
  const [r, g, b] = [1, 3, 5].map(i => { const c = parseInt(bg.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return { bg, ink: 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18 ? "#141413" : "#ffffff" };
}
// Con il tema scuro Gmail scurisce i colori di sfondo ma non le sfumature: la targhetta bianca sotto il logo resta bianca,
// altrimenti un logo nero sparirebbe. Con il tema chiaro non si nota.
// Gmail e Outlook non mostrano gli SVG. Con le immagini bloccate resta il nome, scritto nell'alternativa.
const header = ({ name, logo }) => (/^https:\/\/[^\s"<>]+\.(png|jpe?g)(\?[^\s"<>]*)?$/i.test(logo || "")
  ? `<span style="display:inline-block;padding:8px;border-radius:10px;background-color:#ffffff;background-image:linear-gradient(#ffffff,#ffffff)"><img src="${esc(logo)}" alt="${esc(name)}" height="68" style="display:block;height:68px;width:auto;max-width:240px;object-fit:contain;font-size:15px;font-weight:600;color:#141413"></span>`
  : esc(name));

const page = (brand, { title, lines, action, href, foot }) => {
  const { bg, ink } = button(brand.accent);
  return `<!doctype html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0;padding:24px 12px;background:#f8f7f4;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#141413">
<div style="max-width:480px;margin:0 auto;padding:28px 24px;background:#ffffff;border-radius:16px">
<div style="margin:0 0 20px;font-size:15px;font-weight:600">${header(brand)}</div>
<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3">${title}</h1>
${lines.map(l => `<p style="margin:0 0 14px;font-size:16px;line-height:1.5">${l}</p>`).join("\n")}
${href ? `<p style="margin:22px 0"><a href="${href}" style="display:inline-block;padding:14px 22px;border-radius:12px;background:${bg};color:${ink};font-size:16px;font-weight:600;text-decoration:none">${action}</a></p>
<p style="margin:0 0 14px;font-size:13px;line-height:1.5;color:#5f5e5a">Se il pulsante non si apre, copia questo indirizzo nel browser:<br><span style="word-break:break-all">${href}</span></p>` : ""}
<p style="margin:20px 0 0;font-size:13px;line-height:1.5;color:#5f5e5a">${foot}<br>È un messaggio automatico: non rispondere a questa e-mail.</p>
</div></body></html>`;
};

const MAILS = {
  confirmation: { subject: "Conferma la tua e-mail", title: "Conferma la tua e-mail", action: "Conferma l'e-mail", href: link("signup", "&"),
    lines: ["Stai creando il tuo account. Conferma che questo indirizzo è tuo, poi accetti l'invito e sei dentro."],
    foot: "Se non hai chiesto tu l'account, ignora questo messaggio." },
  recovery: { subject: "Scegli una nuova password", title: "Scegli una nuova password", action: "Scegli la password", href: link("recovery"),
    lines: ["Hai chiesto di cambiare la password. Il link vale per poco tempo e una volta sola. I tuoi dati non cambiano."],
    foot: "Se non l'hai chiesto tu, ignora questo messaggio: la password resta quella di prima." },
  // Ne partono due, una per indirizzo. Se arrivano nella stessa casella (inoltro) devono distinguersi, anche nell'oggetto:
  // altrimenti la posta le raggruppa e si apre due volte la stessa.
  email_change: { subject: "Conferma il cambio di e-mail per {{ .SendingTo }}", title: "Conferma il cambio di e-mail", action: "Conferma il cambio", href: link("email_change"),
    lines: ["Hai chiesto di entrare con <strong>{{ .NewEmail }}</strong> al posto di {{ .Email }}.", "Questa e-mail conferma l'indirizzo <strong>{{ .SendingTo }}</strong>. Ne abbiamo mandata un'altra all'altro indirizzo: il cambio vale quando le hai confermate tutte e due."],
    foot: "Se non l'hai chiesto tu, non aprire il link e cambia la password dall'app." },
};
const NOTICES = {
  password_changed: { subject: "La tua password è stata cambiata", title: "Password cambiata",
    lines: ["La password del tuo account è stata appena cambiata."], foot: "Se non sei stato tu, apri l'app, tocca «Ho dimenticato la password» e avvisa il tuo coach." },
  email_changed: { subject: "La tua e-mail di accesso è cambiata", title: "E-mail di accesso cambiata",
    lines: ["Da ora si entra con {{ .Email }} e non più con {{ .OldEmail }}. I dati sono rimasti dove erano."], foot: "Se non sei stato tu, avvisa subito il tuo coach." },
};

// Campi della configurazione di Supabase (Management API, /config/auth).
// Gli avvisi partono da soli verso l'indirizzo dell'account, senza passare dall'app: con notices false restano spenti.
export function mailSettings(name, { notices = true } = {}) {
  const out = {};
  for (const [k, m] of Object.entries(MAILS)) {
    out[`mailer_subjects_${k}`] = m.subject;
    out[`mailer_templates_${k}_content`] = page({ name }, m);
  }
  for (const [k, m] of Object.entries(NOTICES)) {
    out[`mailer_notifications_${k}_enabled`] = notices;
    out[`mailer_subjects_${k}_notification`] = m.subject;
    out[`mailer_templates_${k}_notification_content`] = page({ name }, m);
  }
  return out;
}

const fill = (text, values, html) => text.replace(/\{\{ \.(\w+) \}\}/g, (_, k) => {
  if (values[k] == null || values[k] === "") throw new Error(`manca ${k}`);
  return html ? esc(values[k]) : String(values[k]);
});

// Invito aperto da cui arriva chi si iscrive (?invito=CODICE): senza, chi usa un link aperto non avrebbe ancora uno studio.
export const inviteIn = url => /[?&]invito=([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:&|#|$)/i.exec(url || "")?.[1] || null;

// Messaggi da mandare per una richiesta di Supabase Auth (Send Email Hook). Un tipo che l'app non usa dà errore: meglio
// un rifiuto visibile di un'e-mail data per partita.
export function accessMails({ user, email_data: d }, brand) {
  const one = (m, to, values = {}) => {
    const v = { RedirectTo: d.redirect_to || d.site_url, SendingTo: to, Email: user.email, ...values };
    return { to, subject: fill(m.subject, v), html: fill(page(brand, m), v, true) };
  };
  switch (d.email_action_type) {
    case "signup": return [one(MAILS.confirmation, user.email, { TokenHash: d.token_hash })];
    case "recovery": return [one(MAILS.recovery, user.email, { TokenHash: d.token_hash })];
    case "email_change": {
      const v = { NewEmail: user.new_email };
      // I nomi di Supabase sono rovesciati: token_hash_new è il codice per l'indirizzo attuale, token_hash per quello nuovo.
      return [
        ...(d.token_hash_new && user.email ? [one(MAILS.email_change, user.email, { ...v, TokenHash: d.token_hash_new })] : []),
        one(MAILS.email_change, user.new_email, { ...v, TokenHash: d.token_hash }),
      ];
    }
    case "password_changed_notification": return [one(NOTICES.password_changed, user.email)];
    // L'avviso va alla casella di prima: è quella di chi potrebbe aver perso l'account.
    case "email_changed_notification": return [one(NOTICES.email_changed, d.old_email, { OldEmail: d.old_email })];
    default: throw new Error(`tipo non previsto: ${String(d.email_action_type).slice(0, 40)}`);
  }
}
