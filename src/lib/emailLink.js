// Link delle e-mail automatiche: <indirizzo>/?token_hash=…&type=recovery (o signup, email_change), più ?invito=… per chi si iscrive.
// Il codice si verifica dall'app, quindi il link funziona anche se si apre in un browser diverso da quello della richiesta:
// su iPhone l'app installata e Safari non si parlano. E si verifica solo al tocco di un pulsante: i controlli antivirus
// della posta aprono i link da soli e li consumerebbero.
export const EMAIL_LINK_TYPES = ["signup", "recovery", "email_change"];
const KEY = "app.emailLink";

export function readEmailLink(search) {
  const q = new URLSearchParams(search);
  const token_hash = q.get("token_hash");
  const type = q.get("type");
  if (!token_hash || !EMAIL_LINK_TYPES.includes(type)) return null;
  return { token_hash, type, invite: q.get("invito") || null };
}

export function openEmailLink(win = window) {
  const link = readEmailLink(win.location.search);
  if (!link) return;
  // Per questa finestra soltanto: ricaricando la pagina il pulsante c'è ancora, chiudendola sparisce.
  try { win.sessionStorage.setItem(KEY, JSON.stringify(link)); } catch { /* */ }
  win.history.replaceState(null, "", `${win.location.pathname}#/conferma`);
}

export const pendingEmailLink = () => { try { return JSON.parse(sessionStorage.getItem(KEY)); } catch { return null; } };
export const clearEmailLink = () => { try { sessionStorage.removeItem(KEY); } catch { /* */ } };
