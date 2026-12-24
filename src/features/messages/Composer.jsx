import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUp, Check, ClipboardCheck, Clock, CornerUpLeft, ImagePlus, MessageSquareText, MessagesSquare, Mic, Pencil, Plus, Trash2, X } from "lucide-react";
import Menu from "../../ui/Menu.jsx";
import { PhotoTray, usePhotoPicks } from "../../ui/Photos.jsx";
import { useDraft } from "../../lib/useDraft.js";
import { MAX_PHOTOS, captionOf, mergeReply } from "../../lib/chatTools.js";
import { VOICE_MAX_SECONDS, canRecord, clock } from "../../lib/voice.js";
import SavedReplies from "./SavedReplies.jsx";
import RecurringMessages, { RecurringIcon } from "./RecurringMessages.jsx";
import { useVoiceRecorder } from "./Voice.jsx";
import { futureIso, localInput, tomorrowAt8 } from "./chatDates.js";

// Casella di scrittura: testo, foto (scelte, incollate o trascinate), vocale, programmazione, richiesta e risposte salvate.
// dropRef: riceve la funzione che aggiunge le foto trascinate sulla conversazione.
export default function Composer({ linkId, iAmCoach, athleteName, replyTo, replyName, onClearReply, editing, onEditDone, onSend, onEdit, onVoice, onTyping, onNewPost, onError, dropRef }) {
  const [text, setText] = useDraft(`chat.${linkId}`);
  const [editText, setEditText] = useState("");
  const [schedule, setSchedule] = useState(null); // valore datetime-local, o null per inviare subito
  const [asRequest, setAsRequest] = useState(false); // richiesta con «Fatto» (solo il coach)
  const [savedOpen, setSavedOpen] = useState(false);
  const [recurringOpen, setRecurringOpen] = useState(false);
  const [failedVoice, setFailedVoice] = useState(null);
  const [saving, setSaving] = useState(false);
  const photos = usePhotoPicks(MAX_PHOTOS);
  const recorder = useVoiceRecorder();
  const field = useRef(null);
  const file = useRef(null);
  const value = editing ? editText : text;
  const ready = Boolean(editing ? value.trim() || editing.photo_paths?.length : value.trim() || photos.picks.length);

  const addPhotos = files => {
    const n = photos.add(files);
    if (n && photos.picks.length + n > MAX_PHOTOS) onError(`Al massimo ${MAX_PHOTOS} foto per messaggio.`);
    return n;
  };
  useEffect(() => { dropRef.current = editing ? null : addPhotos; });
  useEffect(() => { if (editing) setEditText(captionOf(editing)); }, [editing]);
  useEffect(() => { if (editing || replyTo) field.current?.focus(); }, [editing, replyTo]);
  // Il campo cresce con il testo, fino a circa sei righe.
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 150)}px`;
  }, [value, recorder.state]);

  const submit = async e => {
    e?.preventDefault();
    if (!ready || saving) return;
    if (editing) {
      setSaving(true);
      if (await onEdit(editing, editText)) onEditDone();
      setSaving(false);
      return;
    }
    const at = schedule ? futureIso(schedule) : null;
    if (schedule && !at) { onError("Scegli un'ora futura per programmare il messaggio."); return; }
    const before = { text, picks: photos.picks, schedule, asRequest };
    setText(""); photos.clear(); setSchedule(null); setAsRequest(false);
    if (await onSend({ body: before.text, files: before.picks.map(p => p.file), at, request: before.asRequest })) return;
    // Non partito: tutto torna nella casella (senza coprire quello che nel frattempo è stato scritto).
    setText(cur => (cur?.trim() ? cur : before.text));
    photos.restore(cur => (cur.length ? cur : before.picks));
    setSchedule(before.schedule); setAsRequest(before.asRequest);
  };
  const sendVoice = async voice => {
    if (!voice) return;
    setFailedVoice(null);
    if (!await onVoice(voice)) setFailedVoice(voice);
  };
  const startVoice = async () => {
    onError("");
    try { await recorder.start(); } catch (e) {
      onError(e?.name === "NotAllowedError" ? "Per i vocali consenti l'uso del microfono (Impostazioni › Safari › Microfono)." : "Non riesco ad accendere il microfono su questo dispositivo.");
    }
  };

  if (recorder.state === "recording") {
    return (
      // Registrazione in corso: cestino, tempo che scorre, invio.
      <div className="chat-composer" role="group" aria-label="Registrazione del vocale">
        <button type="button" className="cc-round" aria-label="Elimina il vocale" onClick={recorder.cancel}><Trash2 size={20} strokeWidth={1.75} aria-hidden="true" /></button>
        <div className="cc-box cc-live" role="timer" aria-live="off">
          <span className="rec-dot" aria-hidden="true" />
          <span className="num">{clock(recorder.elapsed)}</span>
          <span className="muted">{recorder.limitReached ? `Massimo ${clock(VOICE_MAX_SECONDS)}: invialo` : "Registrazione…"}</span>
        </div>
        <button type="button" className="cc-round send" aria-label="Invia il vocale" onClick={async () => sendVoice(await recorder.stop())}>
          <ArrowUp size={20} strokeWidth={2.25} aria-hidden="true" />
        </button>
      </div>
    );
  }
  return (
    <>
      {failedVoice && (
        <div className="notice cc-retry">
          <span>Il vocale non è partito.</span>
          <button type="button" className="btn sm" onClick={() => sendVoice(failedVoice)}>Riprova</button>
          <button type="button" className="btn ghost sm" onClick={() => { setFailedVoice(null); onError(""); }}>Elimina</button>
        </div>
      )}
      <form onSubmit={submit} className="chat-composer">
        {editing ? (
          <div className="cc-row">
            <Pencil size={16} strokeWidth={1.75} aria-hidden="true" />
            <span><strong>Modifica il messaggio</strong><small>{editing.body}</small></span>
            <button type="button" className="cc-x" aria-label="Annulla la modifica" onClick={onEditDone}><X size={18} strokeWidth={1.75} aria-hidden="true" /></button>
          </div>
        ) : replyTo && (
          <div className="cc-row">
            <CornerUpLeft size={16} strokeWidth={1.75} aria-hidden="true" />
            <span><strong>Rispondi a {replyName}</strong><small>{replyTo.body}</small></span>
            <button type="button" className="cc-x" aria-label="Annulla la risposta" onClick={onClearReply}><X size={18} strokeWidth={1.75} aria-hidden="true" /></button>
          </div>
        )}
        {asRequest && !editing && (
          <div className="cc-row">
            <ClipboardCheck size={16} strokeWidth={1.75} aria-hidden="true" />
            <span><strong>Richiesta</strong><small>L'atleta la conferma con «Fatto» e tu vedi quando</small></span>
            <button type="button" className="cc-x" aria-label="Messaggio normale" onClick={() => setAsRequest(false)}><X size={18} strokeWidth={1.75} aria-hidden="true" /></button>
          </div>
        )}
        {schedule !== null && !editing && (
          <div className="schedule-row">
            <label htmlFor="chat-when">Invia il</label>
            <input id="chat-when" className="input" type="datetime-local" value={schedule} min={localInput(new Date())} onChange={e => setSchedule(e.target.value)} />
            <button type="button" className="btn ghost sm" onClick={() => setSchedule(null)}>Subito</button>
          </div>
        )}
        {!editing && <PhotoTray picks={photos.picks} onRemove={photos.remove} />}
        <input ref={file} type="file" accept="image/*" multiple hidden onChange={e => { addPhotos(e.target.files); e.target.value = ""; }} />
        {!editing && (
          <Menu label="Allega e altre azioni" icon={Plus} buttonClass={`cc-round${schedule !== null || asRequest ? " on" : ""}`} items={[
            { label: "Foto", hint: `Fino a ${MAX_PHOTOS} per messaggio`, icon: ImagePlus, onSelect: () => file.current?.click() },
            { label: schedule === null ? "Programma l'invio" : "Invia subito", hint: schedule === null ? "Parte all'ora che scegli" : null, icon: Clock, onSelect: () => setSchedule(schedule === null ? tomorrowAt8() : null) },
            { label: "Nuovo post", hint: "Un argomento con il suo filo di risposte", icon: MessagesSquare, onSelect: onNewPost },
            ...(iAmCoach ? [
              "-",
              { label: asRequest ? "Messaggio normale" : "Richiesta con «Fatto»", hint: asRequest ? null : "Foto, misure, video, report: vedi chi ha risposto", icon: ClipboardCheck, onSelect: () => setAsRequest(!asRequest) },
              { label: "Risposte salvate", hint: "I testi che scrivi più spesso", icon: MessageSquareText, onSelect: () => setSavedOpen(true) },
              { label: "Messaggi ricorrenti", hint: "Es. richiesta del report ogni lunedì", icon: RecurringIcon, onSelect: () => setRecurringOpen(true) },
            ] : []),
          ]} />
        )}
        <div className="cc-box">
          <textarea ref={field} id={`composer-${linkId}`} aria-label={editing ? "Correggi il messaggio" : "Scrivi un messaggio"} rows={1} value={value}
            placeholder={photos.picks.length ? "Aggiungi una didascalia" : schedule !== null ? "Da programmare" : "Messaggio"}
            onChange={e => { if (editing) setEditText(e.target.value); else { setText(e.target.value); onTyping(); } }}
            onPaste={e => { const files = [...e.clipboardData.files]; if (!editing && files.length && addPhotos(files)) e.preventDefault(); }}
            onKeyDown={e => {
              if (e.key === "Escape" && (editing || replyTo)) { e.stopPropagation(); if (editing) onEditDone(); else onClearReply(); }
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) submit(e);
            }} />
          {iAmCoach && !editing && !text && !photos.picks.length && (
            <button type="button" className="cc-saved" aria-label="Risposte salvate" title="Risposte salvate" onClick={() => setSavedOpen(true)}><MessageSquareText size={20} strokeWidth={1.75} aria-hidden="true" /></button>
          )}
        </div>
        {/* Campo vuoto: al posto dell'invio c'è il microfono. */}
        {!ready && !editing && schedule === null && canRecord() ? (
          <button type="button" className="cc-round send" aria-label="Registra un vocale" onClick={startVoice}><Mic size={20} strokeWidth={2} aria-hidden="true" /></button>
        ) : (
          <button className="cc-round send" type="submit" disabled={!ready || saving} aria-label={editing ? "Salva la modifica" : schedule !== null ? "Programma" : "Invia"}>
            {editing ? <Check size={20} strokeWidth={2.25} aria-hidden="true" /> : schedule !== null ? <Clock size={20} strokeWidth={2} aria-hidden="true" /> : <ArrowUp size={20} strokeWidth={2.25} aria-hidden="true" />}
          </button>
        )}
      </form>
      {iAmCoach && <RecurringMessages open={recurringOpen} onClose={() => setRecurringOpen(false)} linkId={linkId} athleteName={athleteName} />}
      {iAmCoach && (
        <SavedReplies open={savedOpen} onClose={() => setSavedOpen(false)} draft={text} athleteName={athleteName}
          onPick={t => { setText(mergeReply(text, t)); setSavedOpen(false); setTimeout(() => field.current?.focus(), 0); }} />
      )}
    </>
  );
}
