import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useDesk } from "./useDesk.js";
import { nextSort, sortRows } from "./sortRows.js";

// Tabella per computer e tablet: intestazione ferma, ordinamento toccando la colonna, scelta di più righe,
// frecce su/giù per spostarsi, Invio per aprire, Spazio per scegliere. Sul telefono diventa un elenco (renderCard).
//
// columns: [{ key, label, render(row), sort(row) → valore, first: "desc", align: "right", width, from: "desk" }]
//   title: spiegazione al passaggio del mouse. from "desk": colonna nascosta sul tablet. Nella cella si possono mettere pulsanti e link: non aprono la riga.
// href(row) apre la pagina della riga (Ctrl+clic in una scheda nuova); onOpen(row) è l'alternativa per un pannello.
export default function DataTable({
  columns, rows, rowKey = r => r.id, label, href, onOpen, activeKey,
  sort: controlled, onSort, defaultSort = null,
  selected, onSelect, renderCard, empty = "Niente da mostrare.", rowClass,
}) {
  const size = useDesk();
  const navigate = useNavigate();
  const body = useRef(null);
  const [own, setOwn] = useState(defaultSort);
  const sort = controlled === undefined ? own : controlled;
  const setSort = s => { setOwn(s); onSort?.(s); };
  const sorted = useMemo(() => sortRows(rows || [], columns, sort), [rows, columns, sort]);
  const shown = columns.filter(c => size === "desk" || c.from !== "desk");
  const picked = new Set(selected || []);
  const canPick = Boolean(onSelect);
  const keys = sorted.map(rowKey);
  const allPicked = keys.length > 0 && keys.every(k => picked.has(k));

  const toggle = k => onSelect(picked.has(k) ? selected.filter(x => x !== k) : [...(selected || []), k]);
  const toggleAll = () => onSelect(allPicked ? (selected || []).filter(k => !keys.includes(k)) : [...new Set([...(selected || []), ...keys])]);
  const open = (row, e) => {
    if (href) {
      if (e && (e.ctrlKey || e.metaKey || e.button === 1)) { window.open(`#${href(row)}`, "_blank", "noopener"); return; }
      navigate(href(row));
    } else onOpen?.(row);
  };

  if (!rows?.length) return <p className="muted dt-empty">{empty}</p>;
  if (size === "phone" && renderCard) return <ul className="dt-cards" aria-label={label}>{sorted.map(r => <li key={rowKey(r)}>{renderCard(r)}</li>)}</ul>;

  const inControl = e => e.target.closest("a, button, input, select, textarea, label");
  const onKeyDown = (e, row) => {
    if (e.target !== e.currentTarget) return;
    const all = [...body.current.querySelectorAll("tr")];
    const i = all.indexOf(e.currentTarget);
    if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
      e.preventDefault();
      const n = e.key === "Home" ? 0 : e.key === "End" ? all.length - 1 : Math.max(0, Math.min(all.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)));
      all[n].focus();
    } else if (e.key === "Enter") { e.preventDefault(); open(row, e); }
    else if (e.key === " " && canPick) { e.preventDefault(); toggle(rowKey(row)); }
  };

  return (
    <div className="dt-wrap">
      <table className="dt" aria-label={label}>
        <thead>
          <tr>
            {canPick && <th scope="col" className="dt-pick"><input type="checkbox" aria-label="Scegli tutte le righe" checked={allPicked} onChange={toggleAll} /></th>}
            {shown.map(c => {
              const on = sort?.key === c.key;
              return (
                <th key={c.key} scope="col" title={c.title} className={c.align === "right" ? "right" : undefined} style={c.width ? { width: c.width } : undefined}
                  aria-sort={on ? (sort.dir === "desc" ? "descending" : "ascending") : undefined}>
                  {c.sort ? (
                    <button type="button" className={`dt-sort${on ? " on" : ""}`} onClick={() => setSort(nextSort(sort, c))}>
                      {c.label}{sort?.dir === "desc" && on ? <ArrowDown size={13} strokeWidth={2} aria-hidden="true" /> : <ArrowUp size={13} strokeWidth={2} aria-hidden="true" />}
                    </button>
                  ) : c.label}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody ref={body}>
          {sorted.map((r, i) => {
            const k = rowKey(r);
            const active = activeKey !== undefined && activeKey === k;
            return (
              <tr key={k} tabIndex={active || (activeKey === undefined && i === 0) || (activeKey !== undefined && !keys.includes(activeKey) && i === 0) ? 0 : -1}
                className={[active && "active", picked.has(k) && "picked", (href || onOpen) && "can-open", rowClass?.(r)].filter(Boolean).join(" ") || undefined}
                aria-selected={canPick ? picked.has(k) : active || undefined}
                onKeyDown={e => onKeyDown(e, r)}
                onClick={e => { if (!inControl(e) && !window.getSelection()?.toString()) open(r, e); }}
                onAuxClick={e => { if (href && !inControl(e)) open(r, e); }}>
                {canPick && <td className="dt-pick"><label><input type="checkbox" checked={picked.has(k)} onChange={() => toggle(k)} aria-label="Scegli la riga" /></label></td>}
                {shown.map(c => <td key={c.key} className={c.align === "right" ? "right num" : undefined}>{c.render ? c.render(r) : r[c.key]}</td>)}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
