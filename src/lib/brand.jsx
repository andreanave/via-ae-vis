import { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "./supabase.js";
import { useActor } from "./assist.jsx";
import { NEUTRAL_BRAND } from "../config/brand.js";
import { isAlone } from "./soloState.js";
import { studioAddress } from "./address.js";

// Marchio dello studio dell'utente (o dell'utente assistito dal master).
// null = marchio della piattaforma (src/config/brand.js). Una copia locale lo mostra subito e offline.
const BrandContext = createContext(null);
const KEY = id => `app.brand.${id}`;
const readCache = id => { try { return JSON.parse(localStorage.getItem(KEY(id))); } catch { return null; } };

export const loadBrand = async actor => {
  const { data, error } = await supabase.rpc("brand_for", actor.assisting ? { target: actor.id } : {});
  if (error) throw error;
  return data?.[0] || null;
};

export const loadInviteBrand = async token => {
  const { data } = await supabase.rpc("invite_brand", { invite_token: token });
  return data?.[0] || null;
};

// Marchio della pagina di accesso, quando l'app è aperta dall'indirizzo di uno studio. La copia locale evita che per un
// attimo si veda il marchio della piattaforma, e vale anche senza rete.
export function useAddressBrand() {
  const address = studioAddress(window.location.hostname);
  const [brand, setBrand] = useState(() => (address ? readCache(`@${address}`) : null));
  useEffect(() => {
    if (!address) return undefined;
    let active = true;
    supabase.rpc("studio_by_address", { host: address }).then(({ data, error }) => {
      if (!active || error) return;
      setBrand(data?.[0] || null);
      try { localStorage.setItem(KEY(`@${address}`), JSON.stringify(data?.[0] || null)); } catch { /* */ }
    });
    return () => { active = false; };
  }, [address]);
  return brand;
}

export function BrandProvider({ children }) {
  const actor = useActor();
  const [brand, setBrand] = useState(() => (actor.id ? readCache(actor.id) : null));
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!actor.id) { setBrand(null); return undefined; }
    let active = true;
    setBrand(readCache(actor.id));
    loadBrand(actor).then(row => {
      if (!active) return;
      setBrand(row);
      try { localStorage.setItem(KEY(actor.id), JSON.stringify(row)); } catch { /* */ }
    }).catch(() => {});
    return () => { active = false; };
  }, [actor.id, actor.assisting, version]);

  // La Gestione è della piattaforma: il master vede il marchio di uno studio solo quando ne apre la console.
  return <BrandContext.Provider value={{ brand: isAlone() ? NEUTRAL_BRAND : actor.isMaster ? null : brand, refresh: () => setVersion(v => v + 1) }}>{children}</BrandContext.Provider>;
}

export const useBrand = () => useContext(BrandContext) || { brand: null, refresh: () => {} };
