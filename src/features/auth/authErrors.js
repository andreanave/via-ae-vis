// Messaggi in italiano per gli errori più comuni di Supabase Auth.
export const authErrorMessage = error => {
  const msg = (error?.message || "").toLowerCase();
  if (msg.includes("invalid login")) return "E-mail o password non corrette.";
  if (error?.code === "mfa_verification_failed" || msg.includes("invalid totp")) return "Codice non corretto o scaduto. Scrivi quello che vedi adesso.";
  if (error?.code === "mfa_totp_enroll_not_enabled" || error?.code === "mfa_totp_verify_not_enabled") return "Il codice dal telefono non è acceso su questo progetto.";
  if (error?.code === "user_banned" || msg.includes("banned")) return "Questo account è sospeso. Scrivi al tuo coach o a chi gestisce l'app.";
  if (msg.includes("email not confirmed")) return "Conferma prima la tua e-mail: trovi il link nella posta.";
  if (error?.code === "same_password" || msg.includes("different from the old")) return "Scegli una password diversa da quella attuale.";
  if (msg.includes("password should be")) return "La password deve avere almeno 8 caratteri.";
  if (error?.code === "over_email_send_rate_limit" || msg.includes("email rate limit")) {
    return "In questo momento non riusciamo a mandare altre e-mail di conferma. Riprova tra un'ora o chiedi al tuo coach.";
  }
  if (error?.code === "email_address_not_authorized" || msg.includes("not authorized")) {
    return "Non riusciamo a mandare e-mail a questo indirizzo. Scrivi al tuo coach o a chi gestisce l'app.";
  }
  if (error?.code === "email_address_invalid" || msg.includes("validate email") || /email address .*invalid/.test(msg)) {
    return "Questo indirizzo non è valido. Controlla come l'hai scritto.";
  }
  if (msg.includes("rate limit") || msg.includes("security purposes")) return "Troppi tentativi. Riprova tra qualche minuto.";
  if (msg.includes("network") || msg.includes("fetch")) return "Connessione assente. Riprova quando torni online.";
  return "Qualcosa non è andato a buon fine. Riprova.";
};
