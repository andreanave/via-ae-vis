import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { X } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { pushState } from "../../lib/push.js";
import { CATEGORY_ICONS, categoryOf } from "../../lib/notificationKinds.js";
import { loadPrefs } from "./prefsApi.js";

const WAIT = 1200;  // la chat aperta segna subito letto: in quel caso niente avviso
const SHOW = 6000;

// Avviso in cima mentre l'app è aperta, per chi qui non ha le notifiche del telefono (che si vedono già da sole).
export default function NotificationBanner({ userId, enabled }) {
  const navigate = useNavigate();
  const [item, setItem] = useState(null);
  const on = useRef(enabled);
  on.current = enabled;
  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    let since = new Date().toISOString();
    const seen = new Set();
    const consider = n => setTimeout(async () => {
      if (!active || !on.current || seen.has(n.id) || document.visibilityState !== "visible") return;
      seen.add(n.id);
      const here = window.location.hash.slice(1).split("?")[0];
      if (here === "/notifiche" || (n.link && n.link !== "/" && here === n.link.split("?")[0])) return;
      const [{ data }, prefs, push] = await Promise.all([
        supabase.from("notifications").select("read_at").eq("id", n.id).maybeSingle(), loadPrefs(userId).catch(() => null), pushState().catch(() => "off")]);
      if (!active || !on.current || !data || data.read_at || push === "on" || prefs?.muted.includes(categoryOf(n))) return;
      setItem(n);
    }, WAIT);
    const channel = supabase.channel(`avviso-${userId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `recipient_id=eq.${userId}` }, p => { since = p.new.created_at; consider(p.new); })
      .subscribe();
    // Tornando nell'app dopo una pausa il tempo reale era fermo: si guarda se è arrivato qualcosa.
    const back = async () => {
      if (document.visibilityState !== "visible") { since = new Date().toISOString(); return; }
      const { data } = await supabase.from("notifications").select("*").eq("recipient_id", userId).is("read_at", null)
        .gt("created_at", since).order("created_at", { ascending: false }).limit(1);
      if (active && data?.[0]) consider(data[0]);
    };
    document.addEventListener("visibilitychange", back);
    return () => { active = false; supabase.removeChannel(channel); document.removeEventListener("visibilitychange", back); };
  }, [userId]);
  useEffect(() => {
    if (!item) return undefined;
    const t = setTimeout(() => setItem(null), SHOW);
    return () => clearTimeout(t);
  }, [item]);
  useEffect(() => { if (!enabled) setItem(null); }, [enabled]);
  if (!item) return null;
  const Icon = CATEGORY_ICONS[categoryOf(item)] || CATEGORY_ICONS.altro;
  const open = () => {
    setItem(null);
    if (item.kind === "notice") { navigate("/notifiche"); return; }
    supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", item.id).then(() => {}, () => {});
    navigate(item.link || "/notifiche");
  };
  return (
    <div className="nt-banner" role="status" key={item.id}>
      <button type="button" className="nt-banner-go" onClick={open}>
        <span className={`nt-icon c-${categoryOf(item)}`} aria-hidden="true"><Icon size={18} strokeWidth={1.75} /></span>
        <span className="nt-label"><strong>{item.title}</strong>{item.body && <small>{item.body}</small>}</span>
      </button>
      <button type="button" className="icon-btn" aria-label="Chiudi l'avviso" onClick={() => setItem(null)}><X size={18} strokeWidth={1.75} aria-hidden="true" /></button>
    </div>
  );
}
