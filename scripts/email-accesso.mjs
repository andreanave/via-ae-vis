// Testi delle e-mail automatiche dell'accesso, in un punto solo. Li carica su Supabase scripts/configura-accesso.mjs.
// {{ .RedirectTo }}, {{ .TokenHash }}… li riempie Supabase. I link passano dall'app (src/lib/emailLink.js), non da
// {{ .ConfirmationURL }}: così valgono anche aperti in un altro browser e non li consumano gli antivirus della posta.
// L'invito porta già ?invito=…, quindi lì il codice si aggiunge con &.
const link = (type, join = "?") => `{{ .RedirectTo }}${join}token_hash={{ .TokenHash }}&type=${type}`;

const page = (name, { title, lines, action, href, foot }) => `<!doctype html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0;padding:24px 12px;background:#f8f7f4;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#141413">
<div style="max-width:480px;margin:0 auto;padding:28px 24px;background:#ffffff;border-radius:16px">
<p style="margin:0 0 20px;font-size:15px;font-weight:600">${name}</p>
<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3">${title}</h1>
${lines.map(l => `<p style="margin:0 0 14px;font-size:16px;line-height:1.5">${l}</p>`).join("\n")}
${href ? `<p style="margin:22px 0"><a href="${href}" style="display:inline-block;padding:14px 22px;border-radius:12px;background:#1c3d32;color:#ffffff;font-size:16px;font-weight:600;text-decoration:none">${action}</a></p>
<p style="margin:0 0 14px;font-size:13px;line-height:1.5;color:#5f5e5a">Se il pulsante non si apre, copia questo indirizzo nel browser:<br><span style="word-break:break-all">${href}</span></p>` : ""}
<p style="margin:20px 0 0;font-size:13px;line-height:1.5;color:#5f5e5a">${foot}<br>È un messaggio automatico: non rispondere a questa e-mail.</p>
</div></body></html>`;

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
    out[`mailer_templates_${k}_content`] = page(name, m);
  }
  for (const [k, m] of Object.entries(NOTICES)) {
    out[`mailer_notifications_${k}_enabled`] = notices;
    out[`mailer_subjects_${k}_notification`] = m.subject;
    out[`mailer_templates_${k}_notification_content`] = page(name, m);
  }
  return out;
}
