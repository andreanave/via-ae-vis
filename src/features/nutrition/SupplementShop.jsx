import { useState } from "react";
import { Check, Copy, ExternalLink, Info, TicketPercent } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { linkLabel } from "../../ui/NoteText.jsx";
import { formatQty } from "../../lib/fiber/planDay.js";
import { supplementShop } from "../../lib/fiber/supplementLinks.js";

// La ⓘ accanto all'integratore (come per le note degli alimenti): apre il prodotto nel negozio
// e ricorda il codice sconto del piano (Nave 10/12).
export default function SupplementShop({ content, supplement }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const shop = supplementShop(content, supplement);
  if (!shop) return null;
  const product = [supplement.product, supplement.brand].filter(Boolean).join(" – ") || supplement.name;
  const copy = async () => {
    try { await navigator.clipboard.writeText(shop.discount.code); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* il codice resta visibile */ }
  };
  return (
    <>
      <button type="button" className="alt-info" aria-label={`Prodotto e codice sconto di ${supplement.name}`} onClick={() => setOpen(true)}>
        <Info size={18} strokeWidth={1.75} aria-hidden="true" />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={supplement.name}>
        <div className="stack supp-shop">
          <p style={{ margin: 0 }}><strong>{product}</strong>{supplement.dose ? <span className="muted"> · {formatQty(supplement.dose)}</span> : null}</p>
          {supplement.instructions && <p className="muted" style={{ margin: 0 }}>{supplement.instructions}</p>}
          {shop.url && (
            <a className="note-link" href={shop.url} target="_blank" rel="noreferrer noopener">
              <ExternalLink size={15} strokeWidth={2} aria-hidden="true" /><span>Apri il prodotto · {linkLabel(shop.url).split(" · ")[0]}</span>
            </a>
          )}
          {(supplement.alternatives || []).map(a => (
            <div key={`${a.product}-${a.brand}`} className="stack" style={{ gap: 4 }}>
              <p style={{ margin: 0 }}><span className="muted">oppure </span><strong>{[a.product, a.brand].filter(Boolean).join(" – ")}</strong>{a.dose ? <span className="muted"> · {formatQty(a.dose)}</span> : null}</p>
              {a.instructions && <p className="muted" style={{ margin: 0 }}>{a.instructions}</p>}
              {a.url && (
                <a className="note-link" href={a.url} target="_blank" rel="noreferrer noopener">
                  <ExternalLink size={15} strokeWidth={2} aria-hidden="true" /><span>Apri il prodotto · {linkLabel(a.url).split(" · ")[0]}</span>
                </a>
              )}
            </div>
          ))}
          {shop.discount && (
            <div className="supp-code">
              <TicketPercent size={20} strokeWidth={1.75} aria-hidden="true" />
              <span className="supp-code-text">
                <small>Codice sconto{shop.discount.percent ? ` ${shop.discount.percent}%` : ""}{shop.discount.shop ? ` su ${shop.discount.shop}` : ""}</small>
                <strong className="num">{shop.discount.code}</strong>
              </span>
              <button type="button" className="btn secondary sm" onClick={copy}>
                {copied ? <Check size={16} strokeWidth={2.25} aria-hidden="true" /> : <Copy size={16} strokeWidth={2} aria-hidden="true" />}
                {copied ? "Copiato" : "Copia"}
              </button>
            </div>
          )}
          {shop.discount && <small className="muted">Inseriscilo al pagamento sul sito.</small>}
        </div>
      </Sheet>
    </>
  );
}
