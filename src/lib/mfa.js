// Codice dal telefono (verifica in due passaggi) per master e coach. Il controllo vero lo fa il database
// (aal_ok e check_request, migrazione 20261224032000): qui si decide solo quale schermata mostrare.
export function sessionAal(session) {
  try {
    const part = session.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(part)).aal || "aal1";
  } catch { return "aal1"; }
}
export const activeFactors = user => (user?.factors || []).filter(f => f.status === "verified" && f.factor_type === "totp");
// Ha attivato il codice ma in questa sessione non l'ha ancora scritto.
export const needsCode = session => Boolean(session) && activeFactors(session.user).length > 0 && sessionAal(session) !== "aal2";
export const cleanCode = text => String(text || "").replace(/\D/g, "").slice(0, 6);

export async function verifyCode(client, code) {
  const { data, error } = await client.auth.mfa.listFactors();
  if (error) return error;
  let last = new Error("no_factor");
  for (const f of data.totp || []) {
    const res = await client.auth.mfa.challengeAndVerify({ factorId: f.id, code });
    if (!res.error) return null;
    last = res.error;
  }
  return last;
}
