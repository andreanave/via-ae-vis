// "Compila da link o testo" (Nave 10/12): link di un blog o di YouTube, oppure la didascalia copiata da TikTok e Instagram.
// Regole fisse leggono ingredienti, dosi e passaggi; il risultato va nell'editor come bozza da controllare.
// Da uno screenshot (Nave 13/12): l'IA trascrive la ricetta dalle immagini, solo se attiva per l'account (ai_access.recipe).
import { useEffect, useRef, useState } from "react";
import { ChevronRight, ClipboardPaste, FileText, ImageIcon, Link2, Video } from "lucide-react";
import { SoonAiRow } from "../../ui/SoonAi.jsx";
import { aiReadReason, aiToolsStatus, readVideoWithAi, readWithAi } from "../../lib/aiRead.js";
import { matchIngredients, parseRecipeText, readLink, recipesFromPdf, SOURCE_LABELS, splitInput } from "../../lib/recipeImport.js";

const shownBook = (book, q) => {
  const n = q.trim().toLowerCase();
  return n ? book.recipes.filter(r => r.title.toLowerCase().includes(n)) : book.recipes;
};

export default function RecipeImport({ initialText = "", onDraft }) {
  const [text, setText] = useState(initialText);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [book, setBook] = useState(null); // ricette trovate in un PDF: { name, recipes }
  const [bookQ, setBookQ] = useState("");
  const fileInput = useRef(null);
  const shotInput = useRef(null);
  const videoInput = useRef(null);
  const [ai, setAi] = useState(null);
  useEffect(() => { aiToolsStatus().then(setAi); }, []);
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
      if (!draft.ingredients.length && ai?.recipe_ok && (rest || text).trim().length >= 40) {
        // Le regole fisse non trovano le dosi (testo discorsivo o in un'altra lingua): ci prova l'IA (Nave 21/12).
        const res = await readWithAi("recipe", [], { text: rest || text });
        if (res?.recipe?.readable && res.recipe.ingredients.length) {
          await finishAi(res.recipe, url || link.current?.url || "", "ia");
          return;
        }
      }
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

  // Ricettario in PDF: letto nel telefono, il file non viene caricato da nessuna parte.
  const readPdf = async file => {
    if (!file) return;
    setBusy(true); setError(""); setNote(""); setBook(null);
    try {
      const { recipes } = await recipesFromPdf(file);
      if (!recipes.length) { setError("Nel PDF non trovo ricette con «Ingredienti» e dosi. Copia il testo di una ricetta e incollalo qui."); return; }
      if (recipes.length === 1) { await finish(recipes[0].draft, "", { source: "pdf" }); return; }
      setBook({ name: file.name || "PDF", recipes });
    } catch (e) {
      setError(e.message || "Non riesco a leggere il PDF.");
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };
  const choose = async r => {
    setBusy(true);
    try { await finish(r.draft, "", { source: "pdf" }); setBook(null); } finally { setBusy(false); }
  };

  // Screenshot del post (fino a 4): l'IA trascrive, la didascalia nel riquadro (se c'è) l'aiuta. Le immagini non si salvano.
  const readShots = async files => {
    if (!files?.length) return;
    setBusy(true); setError(""); setNote("");
    try {
      const { url, text: rest } = splitInput(text);
      const res = await readWithAi("recipe", files, { text: rest });
      if (res?.error) { setError(res.message || aiReadReason(res.reason)); return; }
      const r = res.recipe;
      if (!r?.readable || !r.ingredients.length) { setError("Negli screenshot non trovo una ricetta con gli ingredienti. Prova con le immagini dove si leggono le dosi."); return; }
      await finishAi(r, url || link.current?.url || "", "screenshot");
    } finally {
      setBusy(false);
      if (shotInput.current) shotInput.current.value = "";
    }
  };

  // Video della ricetta (Nave 21/12): dal telefono parte solo l'audio, al massimo 3 minuti.
  const readVideo = async file => {
    if (!file) return;
    setBusy(true); setError(""); setNote("Ascolto il video: ci vuole fino a un minuto.");
    try {
      const { url, text: rest } = splitInput(text);
      const res = await readVideoWithAi(file, { text: rest });
      if (res?.error) { setNote(""); setError(res.reason === "no_speech" ? "Nel video non sento parole: se le dosi sono scritte, usa gli screenshot." : res.message || aiReadReason(res.reason)); return; }
      const r = res.recipe;
      if (!r?.readable || !r.ingredients.length) { setNote(""); setError("Nel video non sento ingredienti. Se sono scritti sullo schermo, usa gli screenshot."); return; }
      await finishAi(r, url || link.current?.url || "", "video", res.cut);
    } finally {
      setBusy(false);
      if (videoInput.current) videoInput.current.value = "";
    }
  };

  const finishAi = async (r, url, source, cut = false) => {
    await finish({ ...r, title: r.title || link.current?.title || "" }, url, { source });
    const notes = [r.ingredients.some(i => i.estimated) && "Alcune dosi erano a pezzi o cucchiai: ho messo grammi tipici, controllali.",
      cut && "Il video era lungo: ho ascoltato i primi 3 minuti."].filter(Boolean);
    if (notes.length) setNote(notes.join(" "));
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
        <button type="button" className="btn" disabled={!text.trim() || busy} onClick={read}><Link2 size={16} strokeWidth={2} aria-hidden="true" />{busy ? "Leggo…" : "Leggi"}</button>
      </div>
      <input ref={fileInput} type="file" accept="application/pdf,.pdf" hidden onChange={e => readPdf(e.target.files?.[0])} />
      <input ref={shotInput} type="file" accept="image/*" multiple hidden onChange={e => readShots([...(e.target.files || [])].slice(0, 4))} />
      <input ref={videoInput} type="file" accept="video/*,audio/*" hidden onChange={e => readVideo(e.target.files?.[0])} />
      <div className="ios-group import-more">
        <button type="button" className="ios-row" disabled={busy} onClick={() => fileInput.current?.click()}>
          <FileText size={18} strokeWidth={2} aria-hidden="true" />
          <span className="ios-label">Da un PDF di ricette<small className="muted">Ricettari e schede con il testo selezionabile</small></span>
          <ChevronRight size={18} strokeWidth={2} aria-hidden="true" className="ios-chevron" />
        </button>
        {ai?.recipe_ok ? (
          <button type="button" className="ios-row" disabled={busy} onClick={() => shotInput.current?.click()}>
            <ImageIcon size={18} strokeWidth={2} aria-hidden="true" />
            <span className="ios-label">Da uno screenshot<small className="muted">Fino a 4 immagini dello stesso post · letto con l'IA</small></span>
            <ChevronRight size={18} strokeWidth={2} aria-hidden="true" className="ios-chevron" />
          </button>
        ) : <SoonAiRow icon={ImageIcon} title="Da uno screenshot" hint="Ricetta scritta nelle foto del post" />}
        {ai?.recipe_ok ? (
          <button type="button" className="ios-row" disabled={busy} onClick={() => videoInput.current?.click()}>
            <Video size={18} strokeWidth={2} aria-hidden="true" />
            <span className="ios-label">Da un video<small className="muted">Per le ricette raccontate a voce, primi 3 minuti · letto con l'IA</small></span>
            <ChevronRight size={18} strokeWidth={2} aria-hidden="true" className="ios-chevron" />
          </button>
        ) : <SoonAiRow icon={Video} title="Da un video" hint="Per le ricette solo parlate: trascrizione e dosi" />}
      </div>
      {book && (
        <div className="stack book-pick">
          <p className="muted hint" style={{ margin: 0 }}>In {book.name} ho trovato {book.recipes.length} ricette: scegli quella da aggiungere.</p>
          {book.recipes.length > 8 && <input className="input ios-search-input" type="search" placeholder="Cerca nel PDF" aria-label="Cerca nel PDF" value={bookQ} onChange={e => setBookQ(e.target.value)} />}
          <div className="ios-group" role="list">
            {shownBook(book, bookQ).slice(0, 60).map((r, i) => (
              <button key={`${r.page}-${i}`} type="button" role="listitem" className="ios-row" disabled={busy} onClick={() => choose(r)}>
                <span className="ios-label">{r.title || "Senza titolo"}<small className="muted">Pagina {r.page} · {r.draft.ingredients.length} ingredienti</small></span>
                <ChevronRight size={18} strokeWidth={2} aria-hidden="true" className="ios-chevron" />
              </button>
            ))}
          </div>
        </div>
      )}
      <p className="muted hint" style={{ margin: 0 }}>{ai?.recipe_ok
        ? "Link e PDF li leggo con regole fisse; screenshot, video e testi più liberi con l'IA. Controlla sempre la bozza prima di salvarla."
        : "Leggo ingredienti, dosi e passaggi con regole fisse, senza intelligenza artificiale: controlla la bozza prima di salvarla."}</p>
    </div>
  );
}
