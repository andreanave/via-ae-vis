import { useEffect, useRef, useState } from "react";
import { ChartBarBig, Clock, ImagePlus, Plus, Trophy, X } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { PhotoTray, usePhotoPicks } from "../../ui/Photos.jsx";
import { cleanOptions } from "../../lib/poll.js";
import { MAX_PHOTOS } from "../../lib/chatTools.js";
import { useDraft } from "../../lib/useDraft.js";
import { futureIso, localInput, tomorrowAt8 } from "../messages/chatDates.js";

const HINTS = {
  post: "Cosa vuoi raccontare?",
  result: "Il risultato da festeggiare: un record, un obiettivo raggiunto…",
  poll: "La domanda, per esempio: che orario preferite domenica?",
};

// Foglio per scrivere un post: testo, foto, e in bacheca anche risultato o sondaggio. Si può programmare.
// onPublish({ body, kind, files, at, options, multi }) torna false se non è andato: il foglio resta com'è.
export default function PostComposer({ open, onClose, draftKey, title = "Nuovo post", hint, kinds = ["post"], placeholder, onPublish, start = "post", error }) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {open && <PostForm {...{ onClose, draftKey, hint, kinds, placeholder, onPublish, start, error }} />}
    </Sheet>
  );
}

function PostForm({ onClose, draftKey, hint, kinds, placeholder, onPublish, start, error }) {
  const [text, setText] = useDraft(draftKey);
  const [kind, setKind] = useState(start);
  const [schedule, setSchedule] = useState(null);
  const [options, setOptions] = useState(["", ""]);
  const [multi, setMulti] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const photos = usePhotoPicks(MAX_PHOTOS);
  const file = useRef(null);
  const field = useRef(null);
  useEffect(() => { field.current?.focus(); }, []);
  const isPoll = kind === "poll";
  const list = cleanOptions(options);
  const ready = isPoll ? text.trim() && list.length >= 2 : text.trim() || photos.picks.length;
  const add = files => {
    const n = photos.add(files);
    setProblem(n && photos.picks.length + n > MAX_PHOTOS ? `Al massimo ${MAX_PHOTOS} foto per post.` : "");
    return n;
  };
  const submit = async e => {
    e.preventDefault();
    if (!ready || busy) return;
    const at = schedule ? futureIso(schedule) : null;
    if (schedule && !at) { setProblem("Scegli un'ora futura."); return; }
    setBusy(true); setProblem("");
    const ok = await onPublish({ body: text.trim(), kind, files: isPoll ? [] : photos.picks.map(p => p.file), at, options: list, multi });
    setBusy(false);
    if (ok === false) return;
    setText(""); onClose();
  };
  return (
    <form className="pf" onSubmit={submit}>
      {hint && <p className="muted pf-hint">{hint}</p>}
      {kinds.length > 1 && (
        <div className="pf-kinds" role="radiogroup" aria-label="Tipo di post">
          {[["post", "Post", null], ["result", "Risultato", Trophy], ["poll", "Sondaggio", ChartBarBig]].filter(([k]) => kinds.includes(k)).map(([k, label, Icon]) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}>{Icon && <Icon size={16} strokeWidth={1.75} aria-hidden="true" />}{label}</button>
          ))}
        </div>
      )}
      <textarea ref={field} className="input pf-text" rows={5} aria-label={isPoll ? "Domanda del sondaggio" : "Testo del post"} maxLength={4000} value={text}
        placeholder={kind === "post" ? placeholder || HINTS.post : HINTS[kind]} onChange={e => setText(e.target.value)}
        onPaste={e => { const files = [...e.clipboardData.files]; if (!isPoll && files.length && add(files)) e.preventDefault(); }} />
      {isPoll && (
        <div className="poll-compose">
          {options.map((o, i) => (
            <div key={i} className="poll-compose-row">
              <input className="input" aria-label={`Risposta ${i + 1}`} placeholder={`Risposta ${i + 1}`} maxLength={120} value={o}
                onChange={e => setOptions(cur => cur.map((x, j) => (j === i ? e.target.value : x)))} />
              {options.length > 2 && (
                <button type="button" className="icon-btn" aria-label={`Togli la risposta ${i + 1}`} onClick={() => setOptions(cur => cur.filter((_, j) => j !== i))}><X size={18} strokeWidth={1.75} /></button>
              )}
            </div>
          ))}
          <div className="poll-compose-row">
            {options.length < 6 && <button type="button" className="btn ghost sm" onClick={() => setOptions(cur => [...cur, ""])}><Plus size={16} aria-hidden="true" />Risposta</button>}
            <label className="poll-multi"><input type="checkbox" role="switch" className="ios-switch" checked={multi} onChange={e => setMulti(e.target.checked)} />Più risposte</label>
          </div>
        </div>
      )}
      {!isPoll && <PhotoTray picks={photos.picks} onRemove={photos.remove} />}
      <input ref={file} type="file" accept="image/*" multiple hidden onChange={e => { add(e.target.files); e.target.value = ""; }} />
      <div className="pf-tools">
        {!isPoll && <button type="button" className="btn ghost" disabled={photos.full} onClick={() => file.current?.click()}><ImagePlus size={20} strokeWidth={1.5} aria-hidden="true" />Foto</button>}
        <button type="button" className="btn ghost" aria-pressed={schedule !== null} onClick={() => setSchedule(schedule === null ? tomorrowAt8() : null)}><Clock size={20} strokeWidth={1.5} aria-hidden="true" />{schedule === null ? "Programma" : "Pubblica subito"}</button>
      </div>
      {schedule !== null && (
        <label className="pf-when">Esce il<input className="input" type="datetime-local" value={schedule} min={localInput(new Date())} onChange={e => setSchedule(e.target.value)} /></label>
      )}
      {(problem || error) && <div className="notice error" role="alert">{problem || error}</div>}
      <div className="sheet-cta"><button type="submit" className="btn" disabled={busy || !ready}>{busy ? "Un attimo…" : schedule !== null ? "Programma il post" : "Pubblica"}</button></div>
    </form>
  );
}

// Correggere il testo di un post o di un commento già scritto.
export function EditTextSheet({ open, title, value, allowEmpty = false, onSave, onClose, error }) {
  return <Sheet open={open} onClose={onClose} title={title}>{open && <EditForm {...{ value, allowEmpty, onSave, onClose, error }} />}</Sheet>;
}
function EditForm({ value, allowEmpty, onSave, onClose, error }) {
  const [text, setText] = useState(value);
  const [busy, setBusy] = useState(false);
  const submit = async e => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const ok = await onSave(text.trim());
    setBusy(false);
    if (ok !== false) onClose();
  };
  return (
    <form className="pf" onSubmit={submit}>
      <textarea className="input pf-text" rows={5} aria-label="Testo" value={text} onChange={e => setText(e.target.value)} />
      {error && <div className="notice error" role="alert">{error}</div>}
      <div className="sheet-cta"><button type="submit" className="btn" disabled={busy || (!allowEmpty && !text.trim())}>{busy ? "Salvo…" : "Salva"}</button></div>
    </form>
  );
}
