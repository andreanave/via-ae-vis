// Invio con SMTP, senza librerie. Riceve una connessione già cifrata (Deno.connectTls sulla porta 465: Supabase blocca 25 e 587)
// con read() e write(), così i test la sostituiscono con una finta.
const enc = new TextEncoder();
const b64 = text => { let s = ""; for (const b of enc.encode(text)) s += String.fromCharCode(b); return btoa(s); };

// Oggetto e nome del mittente con accenti (RFC 2047): pezzi corti, senza spezzare un carattere.
export function encodeHeader(text) {
  const clean = String(text).replace(/[\r\n]+/g, " ");
  if (/^[\x20-\x7e]*$/.test(clean) && clean.length < 60) return clean;
  const parts = [""];
  for (const ch of clean) {
    if (enc.encode(parts.at(-1) + ch).length > 42) parts.push("");
    parts[parts.length - 1] += ch;
  }
  return parts.map(p => `=?UTF-8?B?${b64(p)}?=`).join("\r\n ");
}
const fromName = name => { const h = encodeHeader(name); return h.startsWith("=?") ? h : `"${h.replace(/["\\]/g, "\\$&")}"`; };

// Un indirizzo con a capo o <> cambierebbe i comandi mandati al server.
const address = a => { if (!/^[^\s<>"(),;:\\]+@[^\s<>"(),;:\\]+$/.test(a || "")) throw new Error("indirizzo non valido"); return a; };

export function buildMessage({ from, name, to, subject, html }, { id, date }) {
  return [
    `From: ${fromName(name)} <${address(from)}>`,
    `To: <${address(to)}>`,
    `Subject: ${encodeHeader(subject)}`,
    `Date: ${date.toUTCString().replace("GMT", "+0000")}`,
    `Message-ID: <${id}@${from.split("@")[1]}>`,
    "MIME-Version: 1.0",
    "Content-Type: text/html; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "Auto-Submitted: auto-generated",
    "",
    b64(html).replace(/.{76}(?=.)/g, "$&\r\n"),
  ].join("\r\n");
}

// Una sola connessione per tutti i messaggi. Senza messaggi controlla solo che il servizio accetti le credenziali.
// Negli errori resta il passaggio e il codice: la risposta del server può ripetere l'indirizzo.
export async function sendAll(conn, { user, pass }, messages, { uuid = () => crypto.randomUUID(), now = () => new Date() } = {}) {
  const dec = new TextDecoder(), buf = new Uint8Array(4096);
  let text = "";
  const reply = async (step, want) => {
    for (;;) {
      // Una risposta può stare su più righe: finisce con «250 », le altre hanno «250-».
      const done = /^(?:\d{3}-[^\n]*\n)*(\d{3})(?: [^\n]*)?\r?\n/.exec(text);
      if (done) {
        text = text.slice(done[0].length);
        if (!done[1].startsWith(want)) throw new Error(`posta: ${step} ${done[1]}`);
        return;
      }
      const n = await conn.read(buf);
      if (!n) throw new Error(`posta: ${step}, connessione chiusa`);
      text += dec.decode(buf.subarray(0, n), { stream: true });
    }
  };
  const write = async line => { let bytes = enc.encode(`${line}\r\n`); while (bytes.length) bytes = bytes.subarray(await conn.write(bytes)); };
  const say = async (line, step, want) => { await write(line); await reply(step, want); };

  await reply("saluto", "2");
  await say("EHLO navelab.it", "EHLO", "2");
  await say("AUTH LOGIN", "accesso", "3");
  await say(b64(user), "accesso", "3");
  await say(b64(pass), "accesso", "2");
  for (const m of messages) {
    const body = buildMessage(m, { id: uuid(), date: now() });
    await say(`MAIL FROM:<${address(m.from)}>`, "mittente", "2");
    await say(`RCPT TO:<${address(m.to)}>`, "destinatario", "2");
    await say("DATA", "testo", "3");
    // Il corpo è in base64 e nessuna intestazione comincia con un punto: non serve raddoppiarlo.
    await say(`${body}\r\n.`, "invio", "2");
  }
  await write("QUIT").catch(() => {});
}
