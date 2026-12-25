import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, Camera, CircleAlert, ImagePlus, PenLine, Plus, RefreshCw, Search, Sparkles, Trash2, X } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { searchFoods } from "../../lib/foodApi.js";
import { searchOffWithValues } from "../../lib/openFoodFacts.js";
import { sameCode } from "../../lib/barcodeScan.js";
import { loadItProducts, mergeHits, searchItProducts } from "../../lib/itProducts.js";
import { preparePhoto } from "../../lib/mealPhoto.js";
import {
  CONFIDENCE_LABEL, EXTRA_VALUES, SOURCE_LABEL, chosenItems, fromCatalog, fromOff, itemMacros, kcalRange, localParse, manualItem, missingValues, openQuestions, overallConfidence,
  requestId as newRequestId, resolveItems, toChoices, toComposed, totals,
} from "../../lib/offPlan.js";
import { NUTRIENTS } from "../../lib/foodMath.js";
import { aiStatus, estimateMeal, reasonText } from "./offPlanApi.js";
import NumberField from "../../ui/NumberField.jsx";
import { isAlone } from "../../lib/soloState.js";

const MACROS = [["carbs", "carbo g"], ["protein", "prot g"], ["fat", "grassi g"], ["kcal", "kcal"]];
const fmt = n => new Intl.NumberFormat("it-IT").format(Math.round(n || 0));
const search = q => searchFoods(q, 10);
const fmt1 = n => new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1 }).format(n || 0);
// «di cui zuccheri 12 g · saturi 3,5 g · fibre 2 g · sale 0,4 g», solo i valori che ci sono.
const extrasText = m => EXTRA_VALUES.filter(([, , k]) => typeof m?.[k] === "number").map(([, l, k]) => `${l} ${fmt1(m[k])} g`).join(" · ");
const EMPTY_MANUAL = { name: "", basis: "100", grams: "", values: {} };

// «Hai mangiato» oppure, per il pasto di domani deciso prima, «mangerai».
const AteText = createContext("hai mangiato");

// Pasto fuori piano (Nave 13/12): foto, galleria, descrizione o valori a mano → alimenti da controllare → conferma.
// Niente si registra prima di «Conferma e registra». onConfirm({ mode: "replace" | "extra", composed }).
// planned: valori del pasto del piano (per lo scostamento). allowReplace: false quando si parte da «Pasto extra».
// meals (solo con allowReplace false, Nave 20/12): i pasti di oggi [{ key, name, planned }]: l'extra può anche
// prendere il posto di uno di questi. defaultMeal: quello proposto. onConfirm riceve allora anche mealKey.
export default function OffPlanSheet({ open, onClose, mealName, subtitle = "", planned = null, allowReplace = true, defaultMode = "replace", initial = null, meals = null, defaultMeal = null, initialMode = "extra", future = false, onConfirm }) {
  const ate = future ? "mangerai" : "hai mangiato";
  const [step, setStep] = useState("start"); // start | loading | ask | review | manual
  const [status, setStatus] = useState(null);
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState(null);
  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({ via: "text", aiUsed: false, modelConfidence: null, readableNote: "" });
  const [clarifications, setClarifications] = useState([]);
  const [answers, setAnswers] = useState({});
  const [choices, setChoices] = useState([]); // con una foto: cosa è mio e quanto pesa, prima dei valori
  const [mode, setMode] = useState(allowReplace ? defaultMode : "extra");
  const pickMeal = !allowReplace && meals?.length > 0;
  const [mealKey, setMealKey] = useState(defaultMeal);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(null); // null | "new" | key dell'alimento da sostituire
  const [manual, setManual] = useState(EMPTY_MANUAL);
  // Valori a mano: per tutto il pasto (dalla schermata iniziale), per un alimento da aggiungere ("new") o da sostituire (key).
  const [manualFor, setManualFor] = useState(null);
  const [corrected, setCorrected] = useState(false);
  const request = useRef(null);
  const first = useRef(null); // prima analisi, in attesa delle risposte: { estimate, used, meta }
  const confirming = useRef(false);
  const camera = useRef(null);
  const gallery = useRef(null);

  useEffect(() => {
    if (!open) return;
    aiStatus().then(setStatus).catch(() => setStatus({ enabled: false }));
    setError(""); setBusy(false); confirming.current = false; setAdding(null); setManual(EMPTY_MANUAL); setManualFor(null);
    setMode(allowReplace ? (initial?.offPlan?.mode || defaultMode) : pickMeal ? initialMode : "extra");
    setMealKey(meals?.some(m => m.key === defaultMeal) ? defaultMeal : meals?.[0]?.key || null);
    if (initial?.items?.length) {
      // Correzione di un pasto già registrato: si riparte dalla lista confermata.
      setItems(initial.items.map((i, n) => ({ ...i, key: `${i.name}-${n}`, quantityLabel: "", alternatives: [] })));
      setMeta({ via: initial.offPlan?.via || "text", aiUsed: Boolean(initial.offPlan?.aiUsed), modelConfidence: initial.offPlan?.confidence || null, readableNote: "" });
      setCorrected(true);
      setStep("review");
    } else {
      setItems([]); setText(""); setPhoto(null); setClarifications([]); setAnswers({}); setChoices([]); setCorrected(false); setStep("start");
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const aiText = Boolean(status?.text_ok);
  const aiPhoto = Boolean(status?.photo_ok);
  const left = status?.daily_limit ? Math.max(0, status.daily_limit - (status.used || 0)) : 0;
  const sum = useMemo(() => totals(items), [items]);
  const confidence = useMemo(() => overallConfidence(items, meta.modelConfidence), [items, meta.modelConfidence]);
  const range = kcalRange(sum.kcal, confidence);
  const missing = missingValues(items);
  const questions = openQuestions(clarifications, choices);
  const pickChoice = (n, patch) => setChoices(list => list.map((i, at) => (at === n ? { ...i, ...patch } : i)));
  const target = pickMeal && mode === "replace" ? meals.find(m => m.key === mealKey) || null : null;
  const plannedNow = pickMeal ? target?.planned || null : planned;

  async function pickPhoto(file) {
    setError("");
    if (!file) return;
    try { setPhoto(await preparePhoto(file)); } catch (e) { setError(e.message); }
  }

  // Con l'IA: testo e/o foto. Senza: lettura locale del testo e ricerca nel catalogo (funziona offline).
  async function analyze({ withAi = aiText || (photo && aiPhoto) } = {}) {
    setError("");
    const said = text.trim();
    if (!said && !photo) { setError(`Scrivi cosa ${ate} o scatta una foto.`); return; }
    setStep("loading");
    try {
      if (withAi) {
        // Lo stesso tentativo (doppio tocco) riusa l'id; un'analisi nuova ne prende uno nuovo.
        request.current = newRequestId();
        const r = await estimateMeal({ requestId: request.current, text: said, images: photo ? [photo] : [], answers: [] });
        if (r?.error) {
          // Niente IA (quota, rete, servizio): si prosegue con la ricerca locale se c'è un testo.
          if (said) {
            const local = await resolveItems(localParse(said), search);
            setItems(local); setMeta({ via: "text", aiUsed: false, modelConfidence: null, readableNote: "" }); setClarifications([]);
            setError(`${reasonText(r.reason)} Ho cercato gli alimenti nel catalogo: controlla le quantità.`);
            setStep("review");
          } else { setError(reasonText(r.reason)); setStep("start"); }
          if (typeof r.used === "number") setStatus(s => ({ ...s, used: r.used }));
          return;
        }
        setStatus(s => ({ ...s, used: r.used ?? s?.used }));
        const est = r.estimate;
        if (!est.readable || !est.items.length) {
          setError(photo ? "Dalla foto non riesco a capire il pasto. Descrivilo a parole qui sotto." : "Non ho riconosciuto alimenti nel testo. Prova a scriverli separati da virgole.");
          setStep("start");
          return;
        }
        // Le risposte costano un'altra analisi: se oggi non ne restano, niente domande.
        const again = typeof r.used !== "number" || typeof r.limit !== "number" || r.used < r.limit;
        const questions = again ? est.clarifications || [] : [];
        setClarifications(questions); setAnswers({}); setCorrected(false);
        setMeta({ via: photo ? "photo" : "text", aiUsed: true, modelConfidence: est.overall_confidence, readableNote: r.simulated ? "Risposta simulata (collaudo)." : "" });
        // Prima le domande, tutte insieme, e i valori solo alla fine (Nave 25/12). Con una foto si conferma sempre cosa è mio e il peso.
        first.current = est;
        setChoices(photo ? toChoices(est.items) : []);
        if (photo || questions.length) { setStep("ask"); return; }
        setItems(await resolveItems(est.items, search));
      } else {
        const parsed = localParse(said);
        if (!parsed.length) { setError("Scrivi gli alimenti separati da virgole, per esempio: pizza margherita, coca cola, tiramisù."); setStep("start"); return; }
        setItems(await resolveItems(parsed, search));
        setClarifications([]);
        setMeta({ via: "text", aiUsed: false, modelConfidence: null, readableNote: "" });
      }
      setCorrected(false);
      setStep("review");
    } catch {
      setError("Qualcosa non ha funzionato. Riprova, oppure scrivi i valori a mano.");
      setStep("start");
    }
  }

  // Fine delle domande: con almeno una risposta l'IA ritocca una volta sola gli alimenti interessati, altrimenti vale la prima analisi.
  async function finish() {
    const mine = choices.length ? chosenItems(choices) : first.current.items;
    if (!mine.length) { setError(`Scegli almeno una cosa che ${ate}, con il suo peso.`); return; }
    const list = questions.filter(c => answers[c.question]).map(c => ({ question: c.question, answer: answers[c.question] }));
    setError(""); setStep("loading");
    let found = mine;
    if (list.length) {
      request.current = newRequestId();
      const r = await estimateMeal({ requestId: request.current, text: text.trim(), answers: list, items: mine }).catch(() => ({ error: true }));
      if (typeof r?.used === "number") setStatus(s => ({ ...s, used: r.used }));
      if (r?.estimate?.items?.length) {
        found = r.estimate.items;
        setMeta(m => ({ ...m, modelConfidence: r.estimate.overall_confidence }));
      } else setError("Non sono riuscito a tenere conto delle risposte: controlla tu alimenti e quantità.");
    }
    try { setItems(await resolveItems(found, search)); setStep("review"); }
    catch { setError("Qualcosa non ha funzionato. Riprova, oppure scrivi i valori a mano."); setStep("start"); }
  }

  const update = (key, patch) => { setItems(list => list.map(i => (i.key === key ? { ...i, ...patch } : i))); setCorrected(true); };
  const remove = key => { setItems(list => list.filter(i => i.key !== key)); setCorrected(true); };
  // grams: quelli scritti dall'atleta nel foglio «Quanti grammi?» (Nave 21/12: prima si aggiungeva sempre a 100 g).
  const choose = (food, off = false, grams = null) => {
    const make = off ? fromOff : fromCatalog;
    if (adding === "new") setItems(list => [...list, make(food, grams || 100)]);
    else setItems(list => list.map(i => (i.key === adding ? make(food, i.grams, i) : i)));
    setCorrected(true); setAdding(null);
  };
  // Dal foglio di ricerca: «Non lo trovi? Scrivi i valori dell'etichetta».
  const manualFromPicker = text => {
    const target = adding;
    setAdding(null); setError("");
    setManual({ ...EMPTY_MANUAL, name: text || (target !== "new" ? items.find(i => i.key === target)?.name || "" : "") });
    setManualFor(target); setStep("manual");
  };

  function saveManual() {
    const item = manualItem(manual);
    if (item.error) { setError(item.error); return; }
    if (manualFor === "new") setItems(list => [...list, item]);
    else if (manualFor) setItems(list => list.map(i => (i.key === manualFor ? { ...item, key: i.key } : i)));
    else {
      setItems([item]);
      setMeta({ via: "manual", aiUsed: false, modelConfidence: "high", readableNote: "" });
      setClarifications([]);
    }
    if (manualFor) setCorrected(true);
    setManualFor(null); setManual(EMPTY_MANUAL); setError(""); setStep("review");
  }

  async function confirm() {
    if (confirming.current || !items.length) return;
    if (missing.length) { setError(`Mancano i valori di: ${missing.map(i => i.name).join(", ")}. Scegli la voce del catalogo o toglilo.`); return; }
    confirming.current = true; setBusy(true); setError("");
    try {
      if (pickMeal && mode === "replace" && !target) { setError("Scegli quale pasto del piano ha sostituito."); confirming.current = false; setBusy(false); return; }
      const composed = toComposed(items, { mode, via: meta.via, confidence, aiUsed: meta.aiUsed, corrected, planned: mode === "replace" ? plannedNow : null });
      await onConfirm({ mode, composed, mealKey: target?.key || null });
    } catch {
      setError("Non sono riuscito a registrare il pasto. Controlla la connessione e riprova.");
      confirming.current = false;
    }
    setBusy(false);
  }

  const title = step === "review" ? "Stima del pasto" : step === "ask" ? "Prima di calcolare" : step === "manual" ? "Valori a mano" : !allowReplace ? "Pasto extra" : future ? "Domani mangio altro" : "Pasto fuori piano";
  return (
    <AteText.Provider value={ate}>
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="stack offplan">
        {subtitle && <p className="eyebrow offplan-sub">{subtitle}</p>}
        {error && <div className="notice error" role="alert">{error}</div>}

        {step === "start" && (
          <>
            <p className="muted" style={{ margin: 0 }}>Scrivi cosa {ate}{aiPhoto ? " o scatta una foto" : ""}: prima di registrare controlli tu alimenti e quantità.</p>
            {aiPhoto && (
              photo ? (
                <div className="offplan-photo">
                  <img src={photo} alt="Foto del pasto da analizzare" />
                  <button type="button" className="icon-btn" aria-label="Togli la foto" onClick={() => setPhoto(null)}><X size={18} strokeWidth={2} /></button>
                  <small className="muted">La foto serve solo per l'analisi e non viene salvata.</small>
                </div>
              ) : (
                <div className="offplan-photo-btns">
                  <button type="button" className="btn secondary" onClick={() => camera.current?.click()}><Camera size={20} strokeWidth={1.75} aria-hidden="true" />Scatta una foto</button>
                  <button type="button" className="btn secondary" onClick={() => gallery.current?.click()}><ImagePlus size={20} strokeWidth={1.75} aria-hidden="true" />Dalla galleria</button>
                  <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={e => { pickPhoto(e.target.files?.[0]); e.target.value = ""; }} />
                  <input ref={gallery} type="file" accept="image/*" hidden onChange={e => { pickPhoto(e.target.files?.[0]); e.target.value = ""; }} />
                </div>
              )
            )}
            {aiPhoto && !photo && <small className="muted hint">Inquadra da vicino solo ciò che {ate}, con tutto il piatto visibile.</small>}
            {aiPhoto && !photo && <div className="offplan-or" aria-hidden="true"><span>oppure</span></div>}
            <label className="offplan-text">
              <span className="sr-only">Descrivi il pasto</span>
              <textarea className="input ios-area big" rows={4} maxLength={600} value={text} onChange={e => setText(e.target.value)}
                placeholder={photo ? "Aggiungi ciò che non si vede: marca, peso, condimenti" : "Es. una pizza margherita, una Coca-Cola e una porzione di tiramisù"} />
            </label>
            <small className="muted hint">Scrivi le quantità se le sai («riso 80 g crudo», «birra media»). Puoi anche dettare con il microfono della tastiera.</small>
            {/* In fondo resta fermo solo il pulsante principale: le altre strade stanno nella pagina (Nave 23/12). */}
            <div className="ios-group offplan-other">
              {(aiText || (photo && aiPhoto)) && !photo && (
                <button type="button" className="ios-row" disabled={!text.trim()} onClick={() => analyze({ withAi: false })}>
                  <Search size={18} strokeWidth={1.75} aria-hidden="true" /><span className="ios-label">Cerca negli alimenti, senza IA</span></button>
              )}
              <button type="button" className="ios-row" onClick={() => { setError(""); setManual(EMPTY_MANUAL); setManualFor(null); setStep("manual"); }}>
                <PenLine size={18} strokeWidth={1.75} aria-hidden="true" /><span className="ios-label">Inserisci i valori a mano</span></button>
            </div>
            <div className="sheet-cta">
              {aiText || (photo && aiPhoto) ? (
                <>
                  <button type="button" className="btn" disabled={busy || (!text.trim() && !photo) || left === 0} onClick={() => analyze()}>
                    <Sparkles size={18} strokeWidth={2} aria-hidden="true" />Analizza il pasto
                  </button>
                  <small className="muted offplan-quota num">{left > 0 ? `Analisi con l'IA rimaste oggi: ${left} di ${status.daily_limit}` : "Analisi con l'IA finite per oggi: usa la ricerca qui sopra."}</small>
                </>
              ) : (
                <button type="button" className="btn" disabled={!text.trim()} onClick={() => analyze({ withAi: false })}><Search size={18} strokeWidth={2} aria-hidden="true" />Cerca negli alimenti</button>
              )}
            </div>
          </>
        )}

        {step === "loading" && (
          <div className="offplan-loading" role="status" aria-live="polite">
            <Sparkles size={28} strokeWidth={1.5} aria-hidden="true" />
            <strong>Analizzo il pasto…</strong>
            <small className="muted">Riconosco gli alimenti e cerco i valori nel catalogo.</small>
          </div>
        )}

        {step === "ask" && (
          <>
            {choices.length === 0 && <p className="muted" style={{ margin: 0 }}>Ho riconosciuto: {first.current.items.map(i => i.name).join(", ")}.</p>}
            {choices.length > 0 && (
              <section aria-label={`Cosa ${ate} tu`}>
                <h3 className="ios-header">Cosa {ate} tu?</h3>
                <div className="ios-group">
                  {choices.map((i, n) => (
                    <div key={n} className="ios-row offplan-mine">
                      <label>
                        <input type="checkbox" className="check" checked={i.mine} onChange={e => pickChoice(n, { mine: e.target.checked })} />
                        <span className="meal-food"><strong>{i.name}</strong>{i.nearby && <small className="muted">Vicino al piatto: è tuo?</small>}</span>
                      </label>
                      {i.mine && (
                        <span className="offplan-num">
                          <NumberField className="input grams-input num" max={3000} aria-label={`Grammi di ${i.name}`} value={i.grams} onChange={v => pickChoice(n, { grams: v || 0 })} />
                          <small>g</small>
                        </span>
                      )}
                    </div>
                  ))}
                </div>
                <small className="muted hint offplan-mine-hint">Il peso è una stima dalla foto. Se lo sai, correggilo: è ciò che conta di più.</small>
              </section>
            )}
            {questions.length > 0 && <section className="offplan-ask" aria-label="Domande prima del calcolo">
              {questions.map(c => (
                <div key={c.question} className="offplan-q">
                  <span>{c.question}</span>
                  <div className="chips" role="group" aria-label={c.question}>
                    {c.options.map(o => (
                      <button key={o} type="button" className="chip" aria-pressed={answers[c.question] === o}
                        onClick={() => setAnswers(a => ({ ...a, [c.question]: a[c.question] === o ? undefined : o }))}>{o}</button>
                    ))}
                  </div>
                </div>
              ))}
              <small className="muted">Se non sai rispondere a una domanda, lasciala vuota.</small>
            </section>}
            <div className="sheet-cta">
              <button type="button" className="btn" onClick={finish}>{!questions.length || questions.some(q => answers[q.question]) ? "Calcola i valori" : "Calcola senza rispondere"}</button>
              <button type="button" className="btn link" onClick={() => { setError(""); setStep("start"); }}>Indietro</button>
            </div>
          </>
        )}

        {step === "manual" && (
          <ManualValues value={manual} onChange={setManual} single={Boolean(manualFor)} onSave={saveManual}
            onBack={() => { setError(""); setStep(manualFor ? "review" : "start"); setManualFor(null); }} />
        )}

        {step === "review" && (
          <>
            <section className="hf-card offplan-total" aria-label="Totale del pasto">
              <small className="muted">Quello che {ate}</small>
              <div className="offplan-kcal">
                <span className="num">≈ {fmt(sum.kcal)}</span><small>kcal</small>
                <span className={`offplan-conf ${confidence}`}>Attendibilità {CONFIDENCE_LABEL[confidence]}</span>
              </div>
              {range && <small className="muted num">Probabilmente tra {fmt(range[0])} e {fmt(range[1])} kcal</small>}
              <div className="day-macros">
                {MACROS.slice(0, 3).map(([k, l]) => <div key={k}><span className="num">{fmt(sum[k])}</span><small>{l}</small></div>)}
              </div>
              {extrasText(sum) && <small className="muted num offplan-extras">Di cui {extrasText(sum)}</small>}
              {plannedNow?.kcal > 0 && mode === "replace" && (
                <small className="muted num">{fmt(Math.abs(sum.kcal - plannedNow.kcal))} kcal {sum.kcal >= plannedNow.kcal ? "in più" : "in meno"} rispetto a {target ? `«${target.name}»` : "quel pasto"} del piano, che ne prevede {fmt(plannedNow.kcal)}</small>
              )}
              {meta.readableNote && <small className="muted">{meta.readableNote}</small>}
            </section>

            <section aria-label="Alimenti del pasto">
              <h3 className="ios-header">Alimenti<span className="meal-check-hint">Tocca i grammi per correggerli</span></h3>
              <div className="ios-group" role="list">
                {items.map(i => {
                  const m = itemMacros(i);
                  return (
                    <div key={i.key} role="listitem" className="ios-row offplan-item">
                      <span className="meal-food">
                        <strong>{i.name}</strong>
                        <small className="muted">
                          {i.source ? SOURCE_LABEL[i.source] || i.source : "Valori mancanti"}
                          {i.catalogName && i.catalogName.toLowerCase() !== i.name.toLowerCase() ? ` · ${i.catalogName}` : ""}
                          {m ? <> · <span className="num">{fmt(m.kcal)} kcal</span></> : null}
                        </small>
                        {m && extrasText(m) && <small className="muted num">{extrasText(m)}</small>}
                        {(i.quantitySource === "standard" || i.uncertainties?.length > 0) && (
                          <small className="freq-warn">
                            {[i.quantityLabel, i.quantitySource === "standard" ? "Porzione standard" : i.quantitySource === "estimated" ? "Quantità stimata" : "", ...(i.uncertainties || [])].filter(Boolean).join(" · ")}
                          </small>
                        )}
                        {!i.per100 && !i.total && (
                          <button type="button" className="btn link offplan-fix" onClick={() => setAdding(i.key)}><CircleAlert size={14} strokeWidth={2} aria-hidden="true" />Scegli la voce del catalogo</button>
                        )}
                      </span>
                      {i.total ? <span className="qty num">{fmt(i.total.kcal)} kcal</span> : (
                        <span className="offplan-num">
                          <NumberField className="input grams-input num" max={3000} aria-label={`Grammi di ${i.name}`}
                            value={i.grams} onChange={v => update(i.key, { grams: v || 0, quantitySource: "stated" })} />
                          <small>g</small>
                        </span>
                      )}
                      <span className="offplan-acts">
                        {!i.total && <button type="button" className="icon-btn" aria-label={`Sostituisci ${i.name}`} onClick={() => setAdding(i.key)}><ArrowLeftRight size={18} strokeWidth={1.75} /></button>}
                        <button type="button" className="icon-btn" aria-label={`Togli ${i.name}`} onClick={() => remove(i.key)}><Trash2 size={18} strokeWidth={1.75} /></button>
                      </span>
                    </div>
                  );
                })}
                <button type="button" className="ios-row meal-other" onClick={() => setAdding("new")}>
                  <Plus size={16} strokeWidth={2} aria-hidden="true" /><span>Aggiungi un alimento</span>
                </button>
              </div>
            </section>

            {allowReplace && (
              <fieldset className="offplan-mode">
                <legend className="ios-header">Come vuoi registrarlo?</legend>
                <div className="ios-group">
                  <label className="ios-row"><input type="radio" name="offplan-mode" checked={mode === "replace"} onChange={() => setMode("replace")} />
                    <span className="meal-food"><strong>Al posto di «{mealName}»</strong><small className="muted">Il pasto del piano non conta più {future ? "per domani" : "per oggi"}</small></span></label>
                  <label className="ios-row"><input type="radio" name="offplan-mode" checked={mode === "extra"} onChange={() => setMode("extra")} />
                    <span className="meal-food"><strong>Come pasto extra</strong><small className="muted">Si aggiunge ai pasti del piano</small></span></label>
                </div>
              </fieldset>
            )}

            {pickMeal && (
              <fieldset className="offplan-mode">
                <legend className="ios-header">È in più o al posto di un pasto?</legend>
                <div className="ios-group">
                  <label className="ios-row"><input type="radio" name="offplan-extra-mode" checked={mode === "extra"} onChange={() => setMode("extra")} />
                    <span className="meal-food"><strong>In più</strong><small className="muted">Si aggiunge ai pasti del piano di oggi</small></span></label>
                  <label className="ios-row"><input type="radio" name="offplan-extra-mode" checked={mode === "replace"} onChange={() => setMode("replace")} />
                    <span className="meal-food"><strong>Al posto di un pasto del piano</strong><small className="muted">Quel pasto non conta più per oggi: valgono questi valori</small></span></label>
                </div>
                {mode === "replace" && (
                  <div className="chips offplan-meals" role="radiogroup" aria-label="Pasto sostituito">
                    {meals.map(m => (
                      <button key={m.key} type="button" role="radio" className="chip" aria-checked={mealKey === m.key}
                        onClick={() => setMealKey(m.key)}>{m.name}{m.time ? <small className="num"> {m.time}</small> : null}</button>
                    ))}
                  </div>
                )}
              </fieldset>
            )}

            <p className="muted hint" style={{ margin: 0 }}>
              {pickMeal && !isAlone() ? "Il coach riceve la stima come nota del pasto. " : ""}{meta.via === "photo" ? "Stima indicativa dalla foto. " : meta.aiUsed ? "Stima indicativa. " : ""}Puoi correggere le quantità prima di confermare. I valori stimati restano nel tuo diario e non entrano nel catalogo.
            </p>
            <div className="sheet-cta">
              <button type="button" className="btn" disabled={busy || !items.length} onClick={confirm}>{busy ? "Registro…" : future ? "Conferma per domani" : "Conferma e registra"}</button>
              <div className="offplan-row">
                {!initial && <button type="button" className="btn secondary" disabled={busy} onClick={() => { setStep("start"); setError(""); }}><RefreshCw size={16} strokeWidth={2} aria-hidden="true" />Analizza di nuovo</button>}
                <button type="button" className="btn secondary" disabled={busy} onClick={onClose}>Annulla</button>
              </div>
            </div>
          </>
        )}
      </div>

      <Sheet open={adding !== null} onClose={() => setAdding(null)} title={adding === "new" ? "Aggiungi un alimento" : "Scegli la voce giusta"}>
        {adding !== null && <CatalogPicker start={adding === "new" ? "" : items.find(i => i.key === adding)?.name || ""}
          alternatives={adding === "new" ? [] : items.find(i => i.key === adding)?.alternatives || []} askGrams={adding === "new"}
          onPick={(f, g) => choose(f, false, g)} onPickOff={(f, g) => choose(f, true, g)} onManual={manualFromPicker} />}
      </Sheet>
    </Sheet>
    </AteText.Provider>
  );
}

// Ricerca nel catalogo (anche offline) per aggiungere o sostituire un alimento.
function CatalogPicker({ start, alternatives, askGrams = false, onPick, onPickOff, onManual }) {
  const [q, setQ] = useState(start);
  // Alimento nuovo: prima di aggiungerlo si chiede quanto se n'è mangiato (Nave 21/12).
  const [asking, setAsking] = useState(null); // { food, off, per100 }
  const [results, setResults] = useState(null);
  const [off, setOff] = useState({ state: "", items: [] });
  useEffect(() => {
    if (q.trim().length < 2) { setResults(null); return undefined; }
    let active = true;
    const t = setTimeout(() => searchFoods(q.trim(), 12).then(r => active && setResults((r || []).filter(f => f.kcal !== null))).catch(() => active && setResults([])), 250);
    return () => { active = false; clearTimeout(t); };
  }, [q]);
  // Prodotti di marca che il catalogo non ha (es. biscotti Misura Protein): Open Food Facts, con i valori dell'etichetta.
  useEffect(() => {
    const text = q.trim();
    if (text.length < 3) { setOff({ state: "", items: [] }); return undefined; }
    let active = true;
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    // Prima l'elenco sul telefono (anche offline), poi la ricerca in rete si aggiunge sotto.
    setOff({ state: offline ? "" : "loading", items: searchItProducts(text) });
    loadItProducts().then(() => active && setOff(o => ({ ...o, items: mergeHits(searchItProducts(text), o.items) })));
    if (offline) return () => { active = false; };
    const t = setTimeout(() => searchOffWithValues(text)
      .then(r => active && setOff({ state: "", items: mergeHits(searchItProducts(text), r.items || []) }))
      .catch(() => active && setOff(o => ({ ...o, state: "error" }))), 700);
    return () => { active = false; clearTimeout(t); };
  }, [q]);
  const list = results || alternatives;
  const offItems = off.items.filter(h => !(list || []).some(f => f.barcode && sameCode(f.barcode, h.code)));
  const pickCatalog = f => (askGrams ? setAsking({ food: f, off: false, name: [f.name, f.brand].filter(Boolean).join(" · "), per100: f }) : onPick(f));
  const pickOff = h => (askGrams ? setAsking({ food: h, off: true, name: [h.name, h.brand].filter(Boolean).join(" · "), per100: h.prefill.values }) : onPickOff(h));
  if (asking) {
    return <AskGrams name={asking.name} per100={asking.per100} portion={asking.off ? asking.food.prefill?.food?.portion_g : asking.food.portion_g}
      onBack={() => setAsking(null)} onDone={g => (asking.off ? onPickOff(asking.food, g) : onPick(asking.food, g))} />;
  }
  return (
    <div className="stack">
      <input className="input ios-search-input" type="search" placeholder="Cerca un alimento o una marca" aria-label="Cerca un alimento" value={q} onChange={e => setQ(e.target.value)} />
      {(list?.length > 0 || offItems.length > 0) && (
        <ul className="sub-list" aria-label="Risultati">
          {(list || []).map(f => (
            <li key={f.id}><button type="button" onClick={() => pickCatalog(f)}>
              <span className="line"><span>{[f.name, f.brand].filter(Boolean).join(" · ")}</span><span className="qty num">{Math.round(f.kcal)} kcal/100 g</span></span>
            </button></li>
          ))}
          {offItems.map(h => (
            <li key={`off-${h.code}`}><button type="button" onClick={() => pickOff(h)}>
              <span className="line"><span>{[h.name, h.brand].filter(Boolean).join(" · ")}<small className="muted"> · Open Food Facts</small></span>
                <span className="qty num">{Math.round(h.prefill.values.kcal)} kcal/100 g</span></span>
            </button></li>
          ))}
        </ul>
      )}
      {off.state === "loading" && <p className="muted">Cerco anche tra i prodotti di marca…</p>}
      {results && !list?.length && !offItems.length && off.state !== "loading" && <p className="muted">Nessun risultato: prova un altro nome o la marca.</p>}
      {onManual && (
        <button type="button" className="btn secondary" onClick={() => onManual(q.trim())}>
          <PenLine size={16} strokeWidth={2} aria-hidden="true" />Non lo trovi? Scrivi i valori dell'etichetta
        </button>
      )}
    </div>
  );
}

const toNum = t => { const v = Number(String(t ?? "").trim().replace(",", ".")); return String(t ?? "").trim() === "" || !Number.isFinite(v) ? null : v; };
const preview = (per100, grams) => {
  const g = toNum(grams);
  if (!(g > 0)) return null;
  const k = key => ((Number(per100?.[key]) || 0) * g) / 100;
  return `≈ ${fmt(k("kcal"))} kcal · ${fmt(k("carbs_g"))} carbo · ${fmt(k("protein_g"))} prot · ${fmt(k("fat_g"))} grassi`;
};

// «Quanti grammi hai mangiato?» con i valori che ne vengono, prima di aggiungere l'alimento.
function AskGrams({ name, per100, portion, onBack, onDone }) {
  const ate = useContext(AteText);
  const [grams, setGrams] = useState("");
  const g = toNum(grams);
  const p = toNum(portion);
  return (
    <div className="stack offplan-ask-grams">
      <p style={{ margin: 0 }}><strong>{name}</strong><br /><small className="muted num">{fmt(per100?.kcal)} kcal per 100 g</small></p>
      <label className="ios-group"><span className="ios-row"><span className="ios-label">Quanti grammi {ate}?</span>
        <span className="offplan-num"><NumberField className="input grams-input num" decimal max={3000} autoFocus
          value={grams} onChange={v => setGrams(v === null ? "" : String(v))} aria-label={`Grammi di ${name}`} /><small>g</small></span></span></label>
      {p > 0 && !grams && <button type="button" className="chip" onClick={() => setGrams(String(p))}>Una porzione: {fmt(p)} g</button>}
      {preview(per100, grams) && <small className="muted num">{preview(per100, grams)}</small>}
      <div className="sheet-cta">
        <button type="button" className="btn" disabled={!(g > 0)} onClick={() => onDone(Math.round(Math.min(g, 3000)))}>Aggiungi</button>
        <button type="button" className="btn link" onClick={onBack}>Indietro</button>
      </div>
    </div>
  );
}

// Valori a mano come in etichetta (Nave 21/12): tutti i valori, per 100 g con i grammi mangiati, oppure già totali.
function ManualValues({ value, onChange, single, onSave, onBack }) {
  const ate = useContext(AteText);
  const set = patch => onChange({ ...value, ...patch });
  const per100 = value.basis === "100";
  const values = value.values || {};
  const asNumbers = Object.fromEntries(NUTRIENTS.map(({ key }) => [key, toNum(values[key])]));
  if (asNumbers.kcal === null) asNumbers.kcal = (asNumbers.carbs_g || 0) * 4 + (asNumbers.protein_g || 0) * 4 + (asNumbers.fat_g || 0) * 9;
  return (
    <>
      <p className="muted" style={{ margin: 0 }}>
        {per100 ? `Copia la tabella dell'etichetta (valori per 100 g) e scrivi quanti grammi ${ate}: il conto lo faccio io.`
          : `Scrivi i valori di quello che ${ate} (app del ristorante, confezione intera). Bastano le calorie.`}
      </p>
      <div className="seg" role="group" aria-label="I valori sono">
        <button type="button" className="seg-btn" aria-pressed={per100} aria-selected={per100} onClick={() => set({ basis: "100" })}>Per 100 g</button>
        <button type="button" className="seg-btn" aria-pressed={!per100} aria-selected={!per100} onClick={() => set({ basis: "total" })}>Totali</button>
      </div>
      <div className="ios-group">
        <label className="ios-row"><span className="ios-label offplan-name-label">{single ? "Alimento" : "Nome"}</span>
          <input className="input" value={value.name} maxLength={80} placeholder={single ? "Es. Panettoncino proteico" : "Pasto fuori piano"} onChange={e => set({ name: e.target.value })} /></label>
      </div>
      <h3 className="ios-header">{per100 ? "Valori per 100 g" : `Valori di quello che ${ate}`}</h3>
      <div className="ios-group offplan-values">
        {NUTRIENTS.map(({ key, label, unit, sub }) => (
          <label key={key} className={`ios-row${sub ? " sub" : ""}`}><span className="ios-label">{label}</span>
            <span className="offplan-num"><input className="input grams-input num" type="text" inputMode="decimal" autoComplete="off"
              value={values[key] ?? ""} onChange={e => set({ values: { ...values, [key]: e.target.value } })} aria-label={label} /><small>{unit}</small></span></label>
        ))}
      </div>
      {per100 && (
        <div className="ios-group">
          <label className="ios-row"><span className="ios-label"><strong>Quanti grammi {ate}?</strong></span>
            <span className="offplan-num"><NumberField className="input grams-input num" decimal max={3000}
              value={value.grams} onChange={v => set({ grams: v === null ? "" : String(v) })} aria-label="Grammi mangiati" /><small>g</small></span></label>
        </div>
      )}
      {per100 && preview(asNumbers, value.grams) && <small className="muted num">{ate === "mangerai" ? "Mangerai" : "Hai mangiato"} {preview(asNumbers, value.grams)}</small>}
      <div className="sheet-cta">
        <button type="button" className="btn" onClick={onSave}>{single ? "Aggiungi" : "Continua"}</button>
        <button type="button" className="btn link" onClick={onBack}>Indietro</button>
      </div>
    </>
  );
}
