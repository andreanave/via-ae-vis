import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ListFilter, X } from "lucide-react";
import FilterMenu from "../FilterMenu.jsx";
import { useDesk } from "./useDesk.js";

// I filtri di un elenco (Nave 24/12: «pieni di pulsanti e menu»). Su computer e tablet stanno tutti in un pulsante
// «Filtri», con accanto solo quelli accesi, da togliere con un clic; sul telefono restano menu a pillola in fila.
// items: le stesse proprietà di FilterMenu (label, icon, anyLabel, value, onChange, options), oppure
// { label, toggle: true, value, onChange, count, icon } per un sì/no. Una voce di options con action: true non è un
// filtro ma un comando («Gestisci le palestre…»). rest: valore che non conta come filtro acceso, se non è vuoto.
// panel: per decidere da fuori se raccoglierli (il ricettario dell'atleta resta com'è anche su computer).
export default function Filters({ items, onReset, panel }) {
  const list = items.filter(Boolean);
  const wide = useDesk() !== "phone";
  if (panel ?? wide) return <FiltersPanel items={list} onReset={onReset} />;
  return list.map(it => (it.toggle ? <Toggle key={it.label} it={it} /> : <FilterMenu key={it.label} {...it} />));
}

function Toggle({ it: { label, icon: Icon, value, onChange, count } }) {
  return (
    <button type="button" className={`fm-btn${value ? " on" : ""}`} aria-pressed={value} onClick={() => onChange(!value)}>
      {Icon && <Icon size={16} strokeWidth={1.75} aria-hidden="true" />}<span>{label}{count != null && <> <span className="num">{count}</span></>}</span>
    </button>
  );
}

const flat = options => (options || []).flatMap(o => (o && o !== "-" ? o.children || [o] : []));
const isOn = it => (it.toggle ? Boolean(it.value) : Boolean(it.value) && it.value !== it.rest);
const clear = it => it.onChange(it.toggle ? false : it.rest || "");
const nameOf = it => (it.toggle ? it.label : flat(it.options).find(o => o.value === it.value)?.label || it.label);

function FiltersPanel({ items, onReset }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const btn = useRef(null);
  const pop = useRef(null);
  const id = useId();
  const active = items.filter(isOn);
  const reset = () => { if (onReset) onReset(); else active.forEach(clear); };

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const width = Math.min(340, window.innerWidth - 16);
    const top = r.bottom + 8;
    setPos({ width, top, left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)), maxHeight: Math.max(200, window.innerHeight - top - 12) });
  }, [open, active.length]);
  useEffect(() => {
    if (!open) return undefined;
    const shut = () => setOpen(false);
    const outside = e => { if (!pop.current?.contains(e.target) && !btn.current?.contains(e.target)) shut(); };
    const key = e => { if (e.key === "Escape") { shut(); btn.current?.focus(); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    window.addEventListener("resize", shut);
    pop.current?.querySelector("select, input")?.focus({ preventScroll: true });
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", key); window.removeEventListener("resize", shut); };
  }, [open]);

  const option = o => <option key={o.value} value={o.value}>{o.label}{o.count != null ? ` (${o.count})` : ""}</option>;
  return (
    <>
      <button ref={btn} type="button" className={`fm-btn${active.length ? " on" : ""}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <ListFilter size={16} strokeWidth={1.75} aria-hidden="true" /><span>Filtri</span>{active.length > 0 && <span className="num">{active.length}</span>}
      </button>
      {active.map(it => (
        <button key={it.label} type="button" className="filter-chip" onClick={() => clear(it)} aria-label={`Togli il filtro ${nameOf(it)}`} title="Togli il filtro">
          <span>{nameOf(it)}</span><X size={14} strokeWidth={2} aria-hidden="true" />
        </button>
      ))}
      {open && createPortal(
        <div ref={pop} className="menu-pop filters-pop" role="dialog" aria-label="Filtri" style={pos || { visibility: "hidden" }}>
          {items.map((it, i) => (it.toggle ? (
            <label key={it.label} className="filters-row toggle">
              <span>{it.label}{it.count != null && <> <span className="muted num">{it.count}</span></>}</span>
              <input type="checkbox" role="switch" className="ios-switch" checked={Boolean(it.value)} onChange={e => it.onChange(e.target.checked)} />
            </label>
          ) : (
            <Fragment key={it.label}>
              <div className="filters-row">
                <label htmlFor={`${id}-${i}`}>{it.label}</label>
                <select id={`${id}-${i}`} className="input" value={it.value} onChange={e => it.onChange(e.target.value)}>
                  {it.anyLabel && <option value="">{it.anyLabel}</option>}
                  {it.options.filter(o => o && o !== "-" && !o.action).map(o => (o.children
                    ? <optgroup key={o.label} label={o.label}>{o.children.map(option)}</optgroup> : option(o)))}
                </select>
              </div>
              {flat(it.options).filter(o => o.action).map(o => (
                <button key={o.value} type="button" className="btn link filters-action" onClick={() => { setOpen(false); it.onChange(o.value); }}>{o.label}</button>
              ))}
            </Fragment>
          )))}
          <div className="filters-foot">
            <button type="button" className="btn ghost sm" disabled={!active.length} onClick={reset}>Togli tutti</button>
            <button type="button" className="btn sm" onClick={() => { setOpen(false); btn.current?.focus(); }}>Fatto</button>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
