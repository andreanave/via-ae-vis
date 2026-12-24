import { linkParts } from "../lib/chatTools.js";

// Testo scritto da una persona: a capo rispettati e indirizzi web toccabili.
export default function RichText({ text }) {
  return linkParts(text).map((p, i) => (p.url
    ? <a key={i} className="rich-link" href={p.url} target="_blank" rel="noreferrer noopener" onClick={e => e.stopPropagation()}>{p.text}</a>
    : p.text));
}
