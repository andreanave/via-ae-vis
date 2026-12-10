// "Compila da link o testo" (Nave 10/12): link di un blog o di YouTube, oppure la didascalia copiata da TikTok e Instagram.
// Nessuna IA: regole fisse leggono ingredienti, dosi e passaggi; il risultato va nell'editor come bozza da controllare.
import { useEffect, useRef, useState } from "react";
import { ClipboardPaste, Link2 } from "lucide-react";
import { matchIngredients, parseRecipeText, readLink, SOURCE_LABELS, splitInput } from "../../lib/recipeImport.js";

export default function RecipeImport({ initialText = "", onDraft }) {
  const [text, setText] = useState(initialText);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const link = useRef(null); // ultimo link letto: resta come fonte quando poi si incolla la didascalia
  const auto = useRef(Boolean(initialText));

  const canPaste = typeof navigator !== "undefined" && Boolean(navigator.clipboard?.readText);
  const paste = async () => {
    try { const t = await navigator.clipboard.readText(); if (t) setText(prev => (prev.trim() ? `${prev.trim()}\n${t}` : t)); } catch { setError("Il telefono non ha dato il permesso di incollare: tieni premuto nel riquadro e scegli Incolla."); }
  };

  const read = async () => {
    setBusy(true); setError(""); setNote("");
    try {
      const { url, text: rest } = splitInput(text);
      // Solo un link: lo legge la funzione. Link più didascalia: basta il testo, il link resta come fonte.
      if (url && rest.length < 40) {
        const res = await readLink(url);
        link.current = { url, ...res };
        if (!res.draft || !res.draft.ingredients.length) {
          setNote([res.author && `${SOURCE_LABELS[res.source] || "Link"} di ${res.author}.`, res.hint || "Non ho trovato ingredienti: incolla qui il testo della ricetta."].filter(Boolean).join(" "));
          setText("");
          if (res.title || res.author) onDraft({ partial: true, title: res.title, source_url: url });
          return;
        }
        await finish(res.draft, url, res);
        return;
      }
      const draft = parseRecipeText(rest || text, { title: link.current?.title || "" });
      if (!draft.ingredients.length) {
        // Succede quando la ricetta è nelle foto del carosello: si tengono nome e link, il resto si scrive a mano.
        setNote("Nel testo non trovo ingredienti con le dosi: forse sono nelle foto del post. Ho tenuto il link, aggiungi ingredienti e passaggi a mano guardando il post.");
        onDraft({ partial: true, title: link.current?.title || draft.title, source_url: url || link.current?.url || "" });
        return;
      }
      await finish(draft, url || link.current?.url || "", link.current);
    } catch (e) {
      setError(e.message || "Non sono riuscito a leggere la ricetta.");
    } finally { setBusy(false); }
  };

  const finish = async (draft, url, res) => {
    const matched = await matchIngredients(draft.ingredients);
    onDraft({ ...draft, ingredients: matched, source_url: url, from: res ? SOURCE_LABELS[res.source] || "" : "" });
    setNote(""); setText("");
  };

  useEffect(() => {
    if (auto.current) { auto.current = false; read(); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="stack recipe-import">
      <label className="field"><span>Link o testo della ricetta</span>
        <textarea className="input ios-area" rows={4} value={text} placeholder={"https://… oppure la didascalia copiata da TikTok o Instagram"}
          onChange={e => setText(e.target.value)} /></label>
      {note && <p className="muted hint" style={{ margin: 0 }}>{note}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="import-actions">
        {canPaste && <button type="button" className="btn secondary" onClick={paste}><ClipboardPaste size={16} strokeWidth={2} aria-hidden="true" />Incolla</button>}
        <button type="button" className="btn" disabled={!text.trim() || busy} onClick={read}><Link2 size={16} strokeWidth={2} aria-hidden="true" />{busy ? "Leggo…" : "Leggi la ricetta"}</button>
      </div>
      <p className="muted hint" style={{ margin: 0 }}>Leggo ingredienti, dosi e passaggi con regole fisse, senza intelligenza artificiale: controlla la bozza prima di salvarla.</p>
    </div>
  );
}
