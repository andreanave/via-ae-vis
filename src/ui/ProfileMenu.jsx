import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { BellDot, Camera, ChevronRight, LogOut, RefreshCw, Trash2 } from "lucide-react";
import { SETTINGS_PAGES } from "../app/sections.js";
import { useAuth } from "../features/auth/AuthProvider.jsx";
import { useActor } from "../lib/assist.jsx";
import { removeAvatar, uploadAvatar } from "../lib/avatar.js";
import { badgeEnabled, setBadgeEnabled } from "../lib/appBadge.js";
import { supabase } from "../lib/supabase.js";
import Avatar from "./Avatar.jsx";
import ThemePicker from "./ThemePicker.jsx";
import Sheet from "./Sheet.jsx";
import "../styles/menu-1212.css";

/* global __BUILD_TIME__ */
const BUILD = typeof __BUILD_TIME__ === "string" ? __BUILD_TIME__ : null;
export const buildLabel = () => (BUILD
  ? new Date(BUILD).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
  : "sviluppo");

// Cerchio con la foto (o le iniziali): solo profilo e impostazioni (Nave 12/12: "rimanga più la parte di
// configurazione, non un menu di scorrimento tra le pagine"). Le sezioni stanno nel titolo in alto a sinistra,
// nella barra in basso e, su computer, nella colonna di sinistra.
// variant "side": riga con foto e nome in fondo alla colonna di sinistra (computer) o nel pannello del coach.
// training: l'atleta ha l'allenamento (mostra "Giorni di allenamento").
export default function ProfileMenu({ variant = "circle", athlete = true, training = false }) {
  const { signOut, refreshProfile } = useAuth();
  const actor = useActor();
  const [open, setOpen] = useState(false);
  // Numero dei non letti sull'icona (Nave 12/12): acceso di serie, si spegne qui. Solo dove il telefono lo sa fare.
  const canBadge = typeof navigator !== "undefined" && "setAppBadge" in navigator;
  const [badgeOn, setBadgeOn] = useState(badgeEnabled);
  // Soprannome: il nome con cui l'app ti saluta («Nave» al posto di Andrea). Vuoto = il primo nome.
  const [nick, setNick] = useState(actor.nickname || "");
  const [nickState, setNickState] = useState("");
  useEffect(() => { if (open) { setNick(actor.nickname || ""); setNickState(""); } }, [open, actor.nickname]);
  const saveNick = async e => {
    e.preventDefault();
    const value = nick.trim().slice(0, 30) || null;
    if ((value || "") === (actor.nickname || "")) return;
    setNickState("saving");
    const { error } = await supabase.from("profiles").update({ nickname: value }).eq("id", actor.id);
    setNickState(error ? "error" : "saved");
    if (!error) refreshProfile();
  };
  // Foto profilo: scelta dalla libreria o scattata, ritagliata quadrata sul telefono prima di caricarla.
  const fileRef = useRef(null);
  const [photoState, setPhotoState] = useState("");
  const pickPhoto = async e => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPhotoState("saving");
    try { await uploadAvatar(actor.id, file, actor.avatarPath); setPhotoState(""); refreshProfile(); }
    catch (err) { setPhotoState(err?.message === "not_image" ? "not_image" : "error"); }
  };
  const dropPhoto = async () => {
    setPhotoState("saving");
    try { await removeAvatar(actor.id, actor.avatarPath); setPhotoState(""); refreshProfile(); }
    catch { setPhotoState("error"); }
  };
  // Aggiornamento sicuro: se il telefono resta sulla versione vecchia (service worker bloccato),
  // tolgo il service worker e la sua cache e ricarico dalla rete. Il login resta (sta nel localStorage).
  const [updating, setUpdating] = useState(false);
  const reload = async () => {
    setUpdating(true);
    try {
      const regs = (await navigator.serviceWorker?.getRegistrations?.()) || [];
      await Promise.all(regs.map(r => r.unregister().catch(() => false)));
      if (window.caches) await Promise.all((await caches.keys()).map(k => caches.delete(k).catch(() => false)));
    } catch { /* si ricarica comunque */ }
    const url = new URL(window.location.href);
    url.searchParams.set("v", Date.now().toString(36));
    window.location.replace(url.toString());
  };
  const close = () => setOpen(false);
  const settings = SETTINGS_PAGES.filter(pg => (athlete || !pg.athleteOnly) && (pg.module !== "training" || training));
  const firstName = (actor.fullName || "").split(" ")[0];

  return (
    <div className={`profile-menu${variant === "side" ? " side" : ""}`}>
      {variant === "side" ? (
        <button type="button" className="side-user side-user-btn" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
          <Avatar path={actor.avatarPath ?? undefined} id={actor.id} name={actor.fullName} className="avatar sm" />
          <span><span className="side-user-name">{actor.fullName || "Profilo"}</span><small>Profilo e impostazioni</small></span>
          <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      ) : (
        <button type="button" className="avatar-btn" aria-haspopup="dialog" aria-expanded={open} aria-label="Profilo e impostazioni"
          onClick={() => setOpen(true)}>
          <Avatar path={actor.avatarPath ?? undefined} id={actor.id} name={actor.fullName} className="avatar-in" />
        </button>
      )}
      <Sheet open={open} onClose={close} title="Profilo e impostazioni">
        <section className="profile-head">
          <Avatar path={actor.avatarPath ?? undefined} id={actor.id} name={actor.fullName} className="avatar profile-photo" decorative={false} />
          <div className="profile-head-text">
            <strong>{actor.fullName || "Profilo"}</strong>
            {!actor.assisting && (
              <div className="profile-photo-actions">
                <button type="button" className="btn secondary sm" onClick={() => fileRef.current?.click()} disabled={photoState === "saving"}>
                  <Camera size={16} strokeWidth={1.75} aria-hidden="true" />{photoState === "saving" ? "Salvo…" : actor.avatarPath ? "Cambia foto" : "Aggiungi foto"}
                </button>
                {actor.avatarPath && (
                  <button type="button" className="btn link sm" onClick={dropPhoto} disabled={photoState === "saving"}>
                    <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />Togli
                  </button>
                )}
                <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickPhoto} />
              </div>
            )}
            <small className="muted">{athlete ? "La vede anche il tuo coach." : "La vedono i tuoi atleti."}</small>
            {photoState === "error" && <p className="error" role="alert">Foto non salvata. Riprova.</p>}
            {photoState === "not_image" && <p className="error" role="alert">Scegli un'immagine (foto o JPG/PNG).</p>}
          </div>
        </section>
        {!actor.assisting && (
          <form className="nickname-form" onSubmit={saveNick}>
            <label className="field">
              <span>Soprannome<small className="muted">Come ti chiama l'app. Vuoto: il tuo nome.</small></span>
              <input className="input" value={nick} maxLength={30} autoComplete="nickname" placeholder={firstName}
                onChange={e => { setNick(e.target.value); setNickState(""); }} />
            </label>
            <button type="submit" className="btn secondary sm" disabled={nickState === "saving" || nick.trim() === (actor.nickname || "")}>
              {nickState === "saving" ? "Salvo…" : "Salva"}</button>
            {nickState === "saved" && <p className="muted" role="status">Soprannome salvato.</p>}
            {nickState === "error" && <p className="error" role="alert">Non sono riuscito a salvarlo. Riprova.</p>}
          </form>
        )}
        <section className="menu-section">
          <h3>Impostazioni</h3>
          <ul className="menu-list">
            {settings.map(pg => (
              <li key={pg.to}><Link to={pg.to} onClick={close}><pg.icon strokeWidth={1.5} aria-hidden="true" /><span>{pg.label}{pg.hint && <small>{pg.hint}</small>}</span></Link></li>
            ))}
            <li><ThemePicker /></li>
            {canBadge && !actor.assisting && (
              <li>
                <label className="menu-switch">
                  <BellDot strokeWidth={1.5} aria-hidden="true" />
                  <span>Numero sull'icona<small>Messaggi e avvisi da leggere</small></span>
                  <input type="checkbox" role="switch" className="ios-switch" checked={badgeOn}
                    onChange={e => { setBadgeOn(e.target.checked); setBadgeEnabled(e.target.checked); }} />
                </label>
              </li>
            )}
          </ul>
        </section>
        <section className="menu-section">
          <h3>App</h3>
          <ul className="menu-list">
            <li><button type="button" onClick={reload}><RefreshCw strokeWidth={1.5} aria-hidden="true" /><span>{updating ? "Aggiorno…" : "Cerca aggiornamenti"}<small>Versione del {buildLabel()}</small></span></button></li>
            <li><button type="button" onClick={signOut}><LogOut strokeWidth={1.5} aria-hidden="true" /><span>Esci</span></button></li>
          </ul>
        </section>
      </Sheet>
    </div>
  );
}
