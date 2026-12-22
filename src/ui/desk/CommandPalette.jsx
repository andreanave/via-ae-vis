import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { CornerDownLeft, Search } from "lucide-react";
import Avatar from "../Avatar.jsx";
import { nameWithNickname } from "../../lib/format.js";
import { confirmLeave } from "../../lib/unsavedGuard.jsx";
import { searchPalette } from "./paletteSearch.js";

export const openPalette = () => window.dispatchEvent(new Event("app:palette"));

// Ricerca rapida della console: Ctrl+K (o ⌘K) da qualsiasi schermata. Trova atleti, sezioni di un atleta e pagine.
// loadPeople() → [{ id, full_name, nickname, avatar_path, modules }], letta la prima volta che si apre.
export default function CommandPalette({ pages, loadPeople, placeholder = "Cerca un atleta o una pagina", hint = "Scrivi anche la sezione, per esempio «giulia chat»." }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [people, setPeople] = useState([]);
  const [at, setAt] = useState(0);
  const input = useRef(null);
  const list = useRef(null);
  const before = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    const show = () => {
      if (document.querySelector(".sheet-layer")) return; // un foglio aperto si chiude prima
      before.current = document.activeElement;
      setQ(""); setAt(0); setOpen(true);
    };
    const key = e => { if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") { e.preventDefault(); show(); } };
    window.addEventListener("app:palette", show);
    document.addEventListener("keydown", key);
    return () => { window.removeEventListener("app:palette", show); document.removeEventListener("keydown", key); };
  }, []);
  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    input.current?.focus();
    loadPeople?.().then(p => active && setPeople(p || [])).catch(() => {});
    return () => { active = false; };
  }, [open, loadPeople]);

  const found = useMemo(() => searchPalette(q, { people, pages }), [q, people, pages]);
  const items = q.trim() ? found : pages.map(p => ({ type: "page", id: p.to, page: p, label: p.label, to: p.to }));
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" }); }, [at]);
  if (!open) return null;

  const close = () => { setOpen(false); before.current?.focus?.(); };
  const go = async it => { setOpen(false); if (await confirmLeave()) navigate(it.to); };
  const onKeyDown = e => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); setAt(i => Math.min(items.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setAt(i => Math.max(0, i - 1)); }
    else if (e.key === "Enter" && items[at]) { e.preventDefault(); go(items[at]); }
    else if (e.key === "Tab") e.preventDefault();
  };
  return createPortal(
    <div className="palette-layer" onPointerDown={e => { if (e.target === e.currentTarget) close(); }}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Ricerca rapida" onKeyDown={onKeyDown}>
        <label className="palette-field">
          <Search size={19} strokeWidth={1.75} aria-hidden="true" />
          <input ref={input} value={q} onChange={e => { setQ(e.target.value); setAt(0); }} placeholder={placeholder}
            role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={items[at] ? `pl-${at}` : undefined} autoComplete="off" spellCheck="false" />
          <button type="button" className="palette-esc" onClick={close}>Chiudi</button>
        </label>
        <ul id="palette-list" ref={list} role="listbox" className="palette-list">
          {items.map((it, i) => {
            const Icon = it.page?.icon;
            const name = it.person && (nameWithNickname(it.person.full_name, it.person.nickname) || "Atleta");
            return (
              <li key={it.id} id={`pl-${i}`} role="option" aria-selected={i === at} onPointerMove={() => i !== at && setAt(i)} onClick={() => go(it)}>
                {it.person ? <Avatar id={it.person.id} path={it.person.avatar_path ?? undefined} name={it.person.full_name} className="avatar xs" /> : Icon && <Icon size={18} strokeWidth={1.6} aria-hidden="true" />}
                <span>{it.type === "part" ? <><b>{it.label}</b> <small>{name}</small></> : it.type === "person" ? name : it.label}</span>
                {i === at && <CornerDownLeft size={15} strokeWidth={1.75} aria-hidden="true" />}
              </li>
            );
          })}
          {q.trim() && !items.length && <li className="palette-none">Nessun risultato per «{q.trim()}».</li>}
        </ul>
        <p className="palette-hint">{hint}</p>
      </div>
    </div>,
    document.body,
  );
}
