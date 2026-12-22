import { createContext, useContext, useState } from "react";
import { BookOpen, ChevronLeft, ChevronRight } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { METHOD_GROUPS, guideMethods, methodById, methodsIn } from "../../lib/trainingMethods.js";
import { usePractice } from "../../lib/practice.js";

// Spiegazione delle metodiche (Nave 10/12): si tocca il nome dell'approccio, il RIR, il TUT o il recupero e si apre
// un pannello con il testo del suo documento "Istruzioni diario allenamento". Dal pannello si sfoglia tutta la guida.
const Ctx = createContext(() => {});
export const useMethodInfo = () => useContext(Ctx);

export function MethodInfoProvider({ children }) {
  const [view, setView] = useState(null); // null chiuso, "" elenco, id metodica
  return (
    <Ctx.Provider value={setView}>
      {children}
      {view != null && <MethodSheet view={view} setView={setView} />}
    </Ctx.Provider>
  );
}

function MethodBody({ m }) {
  return (
    <>
      {m.text.split("\n").map((p, i) => <p key={i} className="method-p">{p}</p>)}
      {m.example && (
        <div className="method-example">
          <span className="method-example-label">Esempio · <span className="num">{m.example.label}</span></span>
          <p>{m.example.text}</p>
        </div>
      )}
      {m.group === "secondari" && <p className="muted hint">Per quando aumentare il carico vale l'approccio primario dell'esercizio.</p>}
    </>
  );
}

// view: "" l'elenco, un id una metodica, un elenco di id più metodiche una sotto l'altra (es. "Carico fisso + drop meccanico").
function MethodSheet({ view, setView }) {
  usePractice();
  const guide = guideMethods();
  const list = (Array.isArray(view) ? view : [view]).map(methodById).filter(Boolean);
  const title = list.length ? list.map(m => m.name).join(" + ") : "Guida alle metodiche";
  return (
    <Sheet open onClose={() => setView(null)} title={title}>
      <div className="stack method-sheet">
        {list.length ? (
          <>
            {list.map(m => list.length > 1
              ? <section key={m.id} className="method-part"><h3 className="ios-header">{m.name}</h3><MethodBody m={m} /></section>
              : <MethodBody key={m.id} m={m} />)}
            <button type="button" className="btn link" onClick={() => setView("")}>
              <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />Tutte le metodiche
            </button>
          </>
        ) : (
          METHOD_GROUPS.filter(g => guide.some(x => x.group === g.id)).map(g => (
            <section key={g.id} aria-labelledby={`mg-${g.id}`}>
              <h3 id={`mg-${g.id}`} className="ios-header">{g.title}</h3>
              <p className="muted hint method-intro">{g.intro}</p>
              <ul className="ios-group">
                {guide.filter(x => x.group === g.id).map(x => (
                  <li key={x.id}>
                    <button type="button" className="ios-row" onClick={() => setView(x.id)}>
                      <span className="ios-label">{x.name}</span>
                      <ChevronRight size={18} strokeWidth={1.75} className="ios-chevron" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </Sheet>
  );
}

// Un pezzo di testo toccabile che apre una metodica.
export function MethodLink({ id, children, className = "" }) {
  const open = useMethodInfo();
  if (!methodById(id)) return children;
  return (
    <button type="button" className={`method-link ${className}`} onClick={() => open(id)} aria-label={`${typeof children === "string" ? children : methodById(id).name}: cos'è`}>
      {children}
    </button>
  );
}

// Il testo dell'approccio toccabile: apre le metodiche riconosciute. Se non riconosce niente, resta testo.
export function ApproachText({ text }) {
  const open = useMethodInfo();
  usePractice();
  const ids = methodsIn(text);
  if (!text) return "—";
  if (!ids.length) return text;
  return (
    <button type="button" className="method-link" onClick={() => open(ids.length === 1 ? ids[0] : ids)}
      aria-label={`${text}. Tocca per sapere cos'è`}>
      {text}
    </button>
  );
}

// Le metodiche di un approccio come chip ("Carico fisso", "Drop meccanico"), per la scheda.
export function ApproachChips({ text }) {
  const open = useMethodInfo();
  usePractice();
  const ids = methodsIn(text);
  if (!ids.length) return null;
  return (
    <span className="method-chips">
      {ids.map(id => (
        <button key={id} type="button" className="method-chip" onClick={() => open(id)}>{methodById(id).name}<span className="sr-only">: cos'è</span></button>
      ))}
    </span>
  );
}

export function MethodGuideButton() {
  const open = useMethodInfo();
  return (
    <button type="button" className="ios-row" onClick={() => open("")}>
      <BookOpen size={18} strokeWidth={1.75} aria-hidden="true" />
      <span className="day-field-label">Guida alle metodiche<small>Carico fisso, jump set, RIR, TUT…</small></span>
      <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className="ios-chev" />
    </button>
  );
}
