import { useState } from "react";
import { ChefHat, ChevronDown, Plus, Trash2, X } from "lucide-react";
import Menu from "../../ui/Menu.jsx";
import Sheet from "../../ui/Sheet.jsx";
import FoodSearch from "./FoodSearch.jsx";
import { formatQty, supplementsFor } from "../../lib/fiber/planDay.js";
import { supplementShop } from "../../lib/fiber/supplementLinks.js";
import { mainOptions, ownComponents, splitNote, variantsOfOption } from "../../lib/fiber/tidyPlan.js";
import NoteText, { linkLabel, noteLinks, noteText } from "../../ui/NoteText.jsx";
import { addAlternative, addGroup, addMeal, addRecipeAlternative, removeGroup, removeMeal, removeOption, setQty } from "../../lib/planEdit.js";
import { componentGrams } from "../../lib/substitution.js";
import SubstitutePanel from "./SubstitutePanel.jsx";
import { isSolo } from "../../lib/soloState.js";

export const WEEKDAY_SHORT = ["lun", "mar", "mer", "gio", "ven", "sab", "dom"];
const MACRO_LABELS = [["carbs", "Carb"], ["protein", "Prot"], ["fat", "Grassi"]];

export function Macros({ values }) {
  if (!values) return null;
  return (
    <span className="muted num" style={{ fontSize: "0.85rem" }}>
      {[`${values.kcal} kcal`, ...MACRO_LABELS.filter(([k]) => values[k] != null).map(([k, l]) => `${l} ${values[k]}`)].join(" · ")}
    </span>
  );
}

// Le note dei piani veri sono lunghe e con un link scritto per esteso (Nave 24/12): qui una riga, il resto si apre.
function PlanNote({ text }) {
  const [open, setOpen] = useState(false);
  const body = noteText(text);
  if (!noteLinks(text).length && text.length <= 60) return <div className="plan-note">{text}</div>;
  return (
    <div className="plan-note">
      <button type="button" className="plan-note-line" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>{open ? "Chiudi la nota" : body || linkLabel(noteLinks(text)[0])}</span><ChevronDown size={15} strokeWidth={2} aria-hidden="true" />
      </button>
      {open && <NoteText text={text} />}
    </div>
  );
}

const optionText = option => option.components.map(c => `${c.name} ${formatQty(c)}`.trim()).join(" + ");

const grammed = c => c.unit === "g" || c.unit === "ml";

// Grammi modificabili al volo (Nave 19/12): si scrive e al blur si salva.
function QtyInput({ c, onSave }) {
  const [v, setV] = useState(String(c.qty ?? "").replace(".", ","));
  const commit = () => { const n = Number(v.replace(",", ".")); if (n > 0 && n !== Number(c.qty)) onSave(n); else setV(String(c.qty ?? "").replace(".", ",")); };
  return (
    <span className="qty-edit">
      <input className="input num" inputMode="decimal" aria-label={`Grammi di ${c.name}`} value={v}
        onChange={e => setV(e.target.value.replace(/[^\d.,]/g, ""))} onBlur={commit} onKeyDown={e => e.key === "Enter" && e.currentTarget.blur()} onFocus={e => e.target.select()} />
      <span className="muted">{c.unit}</span>
    </span>
  );
}

function Group({ group, rules, content, onEdit, recipes }) {
  const [adding, setAdding] = useState(null); // "food" | "recipe"
  const base = group.options[0];
  const first = mainOptions(group)[0];
  const several = mainOptions(group).length > 1;
  // Le azioni sull'alimento stanno in un solo menu (Nave 24/12): prima erano tre pulsanti sotto ogni riga.
  const actions = onEdit ? [
    base?.components.length === 1 && componentGrams(base.components[0]) !== null && { label: "Aggiungi un'alternativa", icon: Plus, onSelect: () => setAdding("food") },
    recipes?.length > 0 && { label: "Ricetta come alternativa", icon: ChefHat, onSelect: () => setAdding("recipe") },
    several && { label: `Togli solo ${first.components.map(c => c.name).join(" + ")}`, hint: "Restano le alternative", icon: X, onSelect: () => onEdit(removeOption(content, group.key, first.key)) },
    "-",
    { label: "Togli l'alimento", hint: several ? "Con le sue alternative" : undefined, icon: Trash2, danger: true, onSelect: () => onEdit(removeGroup(content, group.key)) },
  ] : [];
  return (
    <li className={`plan-group${onEdit ? " editing" : ""}`}>
      {mainOptions(group).map((option, i) => {
        const limit = option.maxPerWeek || rules.get(option.key);
        return (
          <div key={option.key} className={`plan-option${i ? " alt" : ""}`} style={{ paddingLeft: i ? "1rem" : 0, marginTop: i && !onEdit ? "0.35rem" : 0 }}>
            {i > 0 && <span className="muted" style={{ fontSize: "0.85rem" }}>oppure </span>}
            {onEdit ? (
              <span className="plan-option-edit" style={{ fontWeight: i ? 400 : 500 }}>
                {option.components.map((c, k) => (
                  <span key={k} className="plan-comp">
                    {k > 0 && " + "}{c.name}{" "}
                    {grammed(c) ? <QtyInput key={`${option.key}-${k}-${c.qty}`} c={c} onSave={n => onEdit(setQty(content, group.key, option.key, k, n))} /> : formatQty(c)}
                  </span>
                ))}
              </span>
            ) : <span style={{ fontWeight: i ? 400 : 500 }}>{optionText(option)}</span>}
            {limit && <span className="badge" style={{ marginLeft: "0.5rem" }}>max {limit} a settimana</span>}
            {option.recipeId && <span className="badge" style={{ marginLeft: "0.5rem" }}>ricetta</span>}
            {variantsOfOption(group, option).length > 0 && (
              <div className="muted" style={{ fontSize: "0.85rem" }}>
                Al posto dell'olio: {variantsOfOption(group, option).slice(1).map(v => ownComponents(v).map(c => `${c.name.toLowerCase()} ${formatQty(c)}`).join("")).join(", ")}
              </div>
            )}
            {option.notes.map(n => <PlanNote key={n} text={n} />)}
            {onEdit && i > 0 && (
              <button type="button" className="icon-btn plan-x" aria-label={`Togli l'alternativa ${optionText(option)}`} title="Togli l'alternativa"
                onClick={() => onEdit(removeOption(content, group.key, option.key))}><X size={16} strokeWidth={1.75} aria-hidden="true" /></button>
            )}
            {onEdit && i === 0 && <Menu items={actions} label={`Azioni su ${optionText(option)}`} buttonClass="icon-btn plan-more" />}
          </div>
        );
      })}
      {adding === "food" && (
        <div style={{ marginTop: "0.5rem" }}>
          <SubstitutePanel noSkip component={base.components[0]} grams={componentGrams(base.components[0])} onClose={() => setAdding(null)}
            onPick={sw => { onEdit(addAlternative(content, group.key, { name: sw.name, grams: sw.grams, foodId: sw.foodId })); setAdding(null); }} />
        </div>
      )}
      <Sheet open={adding === "recipe"} onClose={() => setAdding(null)} title="Ricetta come alternativa">
        <p className="muted hint" style={{ marginTop: 0 }}>{isSolo() ? "La trovi tra le alternative: toccala per aprire la ricetta." : "L'atleta la vede tra le alternative e la tocca per aprire la ricetta."}</p>
        <div className="ios-group">
          {(recipes || []).map(r => (
            <button key={r.id} type="button" className="ios-row" onClick={() => { onEdit(addRecipeAlternative(content, group.key, r)); setAdding(null); }}>
              <ChefHat size={16} strokeWidth={1.75} aria-hidden="true" /><span>{r.title}</span>
            </button>
          ))}
        </div>
      </Sheet>
    </li>
  );
}

// Aggiunta di un alimento o di uno spuntino intero (Nave 19/12).
function AddFood({ onAdd }) {
  const [open, setOpen] = useState(false);
  const [food, setFood] = useState(null);
  const [grams, setGrams] = useState("");
  const close = () => { setOpen(false); setFood(null); setGrams(""); };
  return (
    <>
      <button type="button" className="btn link" onClick={() => setOpen(true)}><Plus size={16} strokeWidth={1.5} aria-hidden="true" />Aggiungi un alimento</button>
      <Sheet open={open} onClose={close} title={food ? food.name : "Aggiungi un alimento"}>
        {food ? (
          <div className="stack" style={{ gap: "0.75rem" }}>
            <div className="field">
              <label htmlFor="add-food-g">Grammi</label>
              <input id="add-food-g" className="input num" inputMode="decimal" autoFocus value={grams} onChange={e => setGrams(e.target.value.replace(/[^\d.,]/g, ""))} />
            </div>
            <button type="button" className="btn" disabled={!(Number(grams.replace(",", ".")) > 0)}
              onClick={() => { onAdd({ name: food.name, grams: Number(grams.replace(",", ".")), foodId: food.id }); close(); }}>Aggiungi</button>
            <button type="button" className="btn ghost" onClick={() => setFood(null)}>Un altro alimento</button>
          </div>
        ) : <FoodSearch autoFocus onPick={f => setFood(f)} />}
      </Sheet>
    </>
  );
}

// Piano di un tipo di giorno: pasti, alimenti con alternative, integratori e tabelle porzioni.
// Con onEdit (solo sulle bozze) il coach aggiunge o toglie alternative: onEdit riceve il contenuto aggiornato.
export default function PlanView({ content, initialDay, date = null, onEdit = null, recipes = null }) {
  const [newMeal, setNewMeal] = useState("");
  const days = content?.dayTypes || [];
  const [dayKey, setDayKey] = useState(initialDay || days[0]?.key);
  const day = days.find(d => d.key === dayKey) || days[0];
  if (!day) return <p className="muted">Il piano non contiene giorni.</p>;
  const rules = new Map((content.frequencyRules || []).flatMap(r => r.appliesTo.map(k => [k, r.maxPerWeek])));
  const supplements = supplementsFor(content, date || new Date());

  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      {/* Giorni e valori su una riga. La differenza di arrotondamento si legge fermandosi sui valori. */}
      <div className="plan-days">
        {days.length > 1 && (
          <div role="tablist" className="seg" aria-label="Tipo di giorno">
            {days.map(d => (
              <button key={d.key} type="button" role="tab" aria-selected={d.key === day.key} className="seg-btn" onClick={() => setDayKey(d.key)}>
                {d.key} · {d.label}
              </button>
            ))}
          </div>
        )}
        <span title={day.totalsCheck === "arrotondamento" && day.delta?.kcal !== 0 ? `Somma dei pasti ${day.mealsSum.kcal} kcal: la differenza viene dagli arrotondamenti di Fiber.` : undefined}>
          <Macros values={day.printed} />
        </span>
      </div>
      {day.meals.map(meal => (
        <div key={meal.key} className="card">
          <div className="section-head" style={{ alignItems: "baseline" }}>
            <h3 style={{ margin: 0 }}>{meal.name}</h3>
            <Macros values={meal.printed} />
            {(meal.notes || []).map(n => <p key={n} className="muted" style={{ fontSize: "0.85rem", margin: "0.25rem 0 0" }}>{n}</p>)}
            {meal.swapWith && day.meals.some(m => m.key === meal.swapWith) && <p className="muted" style={{ fontSize: "0.85rem", margin: "0.25rem 0 0" }}>Si può scambiare con {day.meals.find(m => m.key === meal.swapWith).name.toLowerCase()}.</p>}
          </div>
          <ul className="list" style={{ gap: 0, marginTop: "0.5rem" }}>
            {meal.groups.map(g => <Group key={g.key} group={g} rules={rules} content={content} onEdit={onEdit} recipes={recipes} />)}
          </ul>
          {onEdit && (
            <div className="plan-group-tools">
              <AddFood onAdd={food => onEdit(addGroup(content, day.key, meal.key, food))} />
              <Menu label={`Azioni su ${meal.name.toLowerCase()}`} buttonClass="icon-btn plan-more" items={[
                { label: `Togli ${meal.name.toLowerCase()}`, hint: "Tutto il pasto", icon: Trash2, danger: true, onSelect: () => onEdit(removeMeal(content, day.key, meal.key)) },
              ]} />
            </div>
          )}
        </div>
      ))}
      {onEdit && (
        <form className="plan-add-meal" onSubmit={e => { e.preventDefault(); if (newMeal.trim()) { onEdit(addMeal(content, day.key, newMeal)); setNewMeal(""); } }}>
          <input className="input" placeholder="Nuovo pasto o spuntino, es. Spuntino pomeriggio" value={newMeal} maxLength={60}
            aria-label={`Nuovo pasto nel giorno ${day.key}`} onChange={e => setNewMeal(e.target.value)} />
          <button type="submit" className="btn secondary" disabled={!newMeal.trim()}><Plus size={16} strokeWidth={1.75} aria-hidden="true" />Aggiungi</button>
        </form>
      )}
      {supplements.length > 0 && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Integrazione</h3>
          <ul className="list">
            {supplements.map(s => (
              <li key={s.raw} style={{ opacity: date && !s.today ? 0.55 : 1 }}>
                <strong>{s.name}</strong> {s.dose ? `· ${formatQty(s.dose)}` : ""} {s.moment ? `· ${s.moment.toLowerCase()}` : ""}
                <div className="muted" style={{ fontSize: "0.85rem" }}>
                  {[s.product, s.brand].filter(Boolean).join(" – ")}
                  {s.instructions ? ` · ${s.instructions}` : ""}
                  {(s.alternatives || []).map(a => ` · oppure ${[a.product, a.brand].filter(Boolean).join(" – ")}${a.dose ? ` ${formatQty(a.dose)}` : ""}${a.instructions ? ` ${a.instructions}` : ""}`).join("")}
                  {s.schedule === "alternate" ? (date ? (s.today ? " · oggi sì" : " · oggi no") : " · a giorni alterni") : ""}
                  {s.schedule === "weekdays" && s.weekdays?.length ? ` · ${s.weekdays.map(n => WEEKDAY_SHORT[n - 1]).join(", ")}` : ""}
                </div>
                {(() => { const shop = supplementShop(content, s); return shop ? (
                  <div className="muted" style={{ fontSize: "0.85rem" }}>
                    {shop.url && <a href={shop.url} target="_blank" rel="noreferrer noopener">{linkLabel(shop.url)}</a>}
                    {shop.url && shop.discount ? " · " : ""}
                    {shop.discount && <>codice <strong className="num">{shop.discount.code}</strong>{shop.discount.percent ? ` (${shop.discount.percent}%)` : ""}</>}
                  </div>
                ) : null; })()}
              </li>
            ))}
          </ul>
        </div>
      )}
      {(content.portionTables || []).map(t => (
        <details key={t.key} className="card">
          <summary style={{ cursor: "pointer", fontWeight: 500, minHeight: 48, display: "flex", alignItems: "center" }}>{t.title}</summary>
          {t.rule && <p className="muted" style={{ fontSize: "0.9rem" }}>{t.rule}</p>}
          <ul className="list">
            {t.entries.map(e => (
              <li key={e.name}>{e.name}: <span className="num">{e.qty} {e.unit}</span>{e.household ? ` · ${e.household.raw}` : ""}</li>
            ))}
          </ul>
        </details>
      ))}
      {(content.notes || []).map(n => {
        const { title, text } = splitNote(n);
        return <p key={n} className="muted" style={{ fontSize: "0.9rem", margin: 0 }}>{title && <strong>{title}. </strong>}{text}</p>;
      })}
    </div>
  );
}
