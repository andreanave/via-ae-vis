import { Fragment, createContext, useContext, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { supabase } from "./supabase.js";
import { useActor } from "./assist.jsx";
import { useAuth } from "../features/auth/AuthProvider.jsx";
import { isLinkPage, parseSolo, setSoloState } from "./soloState.js";

// Legge se l'atleta (o la persona assistita) è autonomo e quali aree gestisce. Una copia sul telefono vale senza rete.
const KEY = id => `app.solo.${id}`;
const readCache = id => { try { return JSON.parse(localStorage.getItem(KEY(id))); } catch { return null; } };
const REFRESH_MS = 5 * 60 * 1000;
const Ctx = createContext({ ...parseSolo(null), refresh: async () => {} });

export function SoloProvider({ children }) {
  const actor = useActor();
  const onLink = isLinkPage(useLocation().pathname);
  const { session, profile } = useAuth();
  // Coach e master non sono mai autonomi: per loro non si aspetta niente.
  const athlete = Boolean(session && profile && actor.id && actor.role === "athlete" && !actor.isMaster);
  const [loaded, setLoaded] = useState(null); // { id, raw }
  const load = async () => {
    const { data, error } = await supabase.rpc("solo_for", actor.assisting ? { target: actor.id } : {});
    // Senza rete (o prima della migrazione) resta l'ultima situazione letta.
    const raw = error ? readCache(actor.id) : data;
    if (!error) try { localStorage.setItem(KEY(actor.id), JSON.stringify(data)); } catch { /* spazio pieno */ }
    setLoaded({ id: actor.id, raw });
  };
  useEffect(() => {
    if (!athlete) return undefined;
    let last = Date.now();
    load().catch(() => setLoaded({ id: actor.id, raw: readCache(actor.id) }));
    const visible = () => { if (document.visibilityState === "visible" && Date.now() - last > REFRESH_MS) { last = Date.now(); load().catch(() => {}); } };
    document.addEventListener("visibilitychange", visible);
    return () => document.removeEventListener("visibilitychange", visible);
  }, [athlete, actor.id, actor.assisting]); // eslint-disable-line react-hooks/exhaustive-deps

  const raw = !athlete ? null : loaded?.id === actor.id ? loaded.raw : readCache(actor.id);
  const state = parseSolo(raw);
  setSoloState(state); // prima che le schermate si disegnino
  if (!onLink && athlete && !raw && loaded?.id !== actor.id) return <main className="center muted">Caricamento…</main>;
  // Cambia di rado (arriva o va via un coach): le schermate si ricostruiscono, così nessun testo resta quello di prima.
  const key = onLink ? "link" : `${state.solo}:${state.followed}:${state.modules.join()}`;
  return <Ctx.Provider value={{ ...state, alone: state.solo && !state.followed, refresh: load }}><Fragment key={key}>{children}</Fragment></Ctx.Provider>;
}

export const useSolo = () => useContext(Ctx);
