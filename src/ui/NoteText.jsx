import { ExternalLink } from "lucide-react";

// Note del nutrizionista: spesso sono testi lunghi con dentro un link al prodotto da comprare.
// Qui li trattiamo come dati: il testo si legge, il link si tocca.

const URL_RE = /https?:\/\/[^\s<>()[\]{}"']+[^\s<>()[\]{}"'.,;:!?]/gi;

// Il link scritto per esteso occupa righe e non si legge: mostriamo il sito (e il prodotto, se si capisce).
export function linkLabel(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    const last = u.pathname.split("/").filter(Boolean).pop() || "";
    const slug = last.replace(/\.(html?|php|aspx)$/i, "").replace(/[-_]+/g, " ").trim();
    const nice = slug && !/^\d+$/.test(slug) && slug.length <= 46 ? slug : "";
    return nice ? `${host} · ${nice}` : host;
  } catch { return url; }
}

export function noteLinks(text) {
  return [...new Set(String(text || "").match(URL_RE) || [])];
}

// Il testo senza i link: dove stava il link resta un punto, non un trattino appeso
// ("…da acquistare: https://… - Gli ingredienti…" diventa "…da acquistare. Gli ingredienti…").
const trim = s => s.replace(/^[\s\-–·:;,/]+/, "").replace(/[\s\-–·:;,/]+$/, "").trim();

export function noteText(text) {
  const parts = String(text || "").split(URL_RE).map(p => trim(p.replace(/\s{2,}/g, " "))).filter(Boolean);
  const clean = parts.map(p => (/[.!?)]$/.test(p) ? p : `${p}.`)).join(" ");
  return /[a-zàèéìòù]{3}/i.test(clean) ? clean : "";
}

export function hasNote(text) {
  return Boolean(noteText(text) || noteLinks(text).length);
}

// Una nota per esteso: il testo, e sotto i link come righe da toccare.
export default function NoteText({ text, className = "" }) {
  const body = noteText(text);
  const links = noteLinks(text);
  return (
    <div className={`note-text ${className}`.trim()}>
      {body && <p>{body}</p>}
      {links.map(url => (
        <a key={url} className="note-link" href={url} target="_blank" rel="noreferrer noopener">
          <ExternalLink size={15} strokeWidth={2} aria-hidden="true" />
          <span>{linkLabel(url)}</span>
        </a>
      ))}
    </div>
  );
}
