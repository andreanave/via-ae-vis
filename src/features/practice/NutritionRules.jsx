import { useMemo, useState } from "react";
import { ChevronRight, X } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { RECIPES } from "../../lib/recipeBook/recipes.js";
import { hiddenReason } from "../../lib/recipeBook/limits.js";
import { isChanged, resolvePractice } from "../../lib/practice.js";
import { Block, Choice, NumberRow, SwitchRow } from "./fields.jsx";

export default function NutritionRules({ rules, parent, set, reset, readOnly }) {
  const n = rules.nutrition;
  const put = patch => set("nutrition", patch);
  const block = keys => ({ changed: !readOnly && isChanged(rules, parent, "nutrition", keys), onReset: () => reset("nutrition", keys) });
  const [word, setWord] = useState("");
  const [picking, setPicking] = useState(false);
  const clean = useMemo(() => resolvePractice(parent, rules).nutrition, [rules, parent]);
  const visible = useMemo(() => RECIPES.filter(r => !hiddenReason(r, { rules: clean })).length, [clean]);
  const addWord = event => {
    event.preventDefault();
    const w = word.trim().toLowerCase();
    if (w.length < 3) return;
    if (!n.excluded.includes(w)) put({ excluded: [...n.excluded, w] });
    setWord("");
  };
  const toggleRecipe = key => put({ hiddenRecipes: n.hiddenRecipes.includes(key) ? n.hiddenRecipes.filter(k => k !== key) : [...n.hiddenRecipes, key] });

  return (
    <div className="pm-cols">
      <div>
        <Block title="Sostituzioni" foot={n.swaps === "agreed"
          ? "L'atleta sceglie solo tra le opzioni del piano e le alternative che aggiungi tu. Niente ricerca nel catalogo."
          : "L'atleta può cercare un alimento nel catalogo: l'app calcola la grammatura e avvisa se i valori non tornano."} {...block(["swaps", "mealRule"])}>
          <Choice label="Sostituzioni dell'atleta" value={n.swaps} disabled={readOnly} onChange={v => put({ swaps: v })} options={[["free", "Libere"], ["agreed", "Solo le mie"]]} />
          <ul className="ios-group">
            <SwitchRow label="Rispetta il momento del pasto" hint="Niente tonno a colazione o cereali a cena, se il piano non li prevede" checked={n.mealRule} disabled={readOnly} onChange={v => put({ mealRule: v })} />
          </ul>
        </Block>
        <Block title="Quanto può scostarsi un pasto" foot="Vale per sostituzioni, pasto ricalcolato e ricette. Con 0 quel valore non si controlla." {...block(["tolCarbs", "tolProtein", "tolFat", "tolKcal"])}>
          <ul className="ios-group">
            <NumberRow label="Carboidrati" unit="± g" value={n.tolCarbs} disabled={readOnly} onChange={v => put({ tolCarbs: v })} />
            <NumberRow label="Proteine" unit="± g" value={n.tolProtein} disabled={readOnly} onChange={v => put({ tolProtein: v })} />
            <NumberRow label="Grassi" unit="± g" value={n.tolFat} disabled={readOnly} onChange={v => put({ tolFat: v })} />
            <NumberRow label="Calorie" unit="± kcal" value={n.tolKcal} disabled={readOnly} onChange={v => put({ tolKcal: v })} />
          </ul>
        </Block>
        <Block title="Alimenti da non proporre" foot="Una parola per volta, per esempio «salame». L'app non li propone nelle sostituzioni e toglie le ricette di base che li usano. Il piano che scrivi tu comanda sempre." {...block(["excluded"])}>
          {n.excluded.length > 0 && (
            <div className="ios-chips pm-wrap">
              {n.excluded.map(w => (
                <button key={w} type="button" className="chip" disabled={readOnly} aria-label={`Togli ${w}`} onClick={() => put({ excluded: n.excluded.filter(x => x !== w) })}>{w}<X size={14} strokeWidth={2} aria-hidden="true" /></button>
              ))}
            </div>
          )}
          {!readOnly && (
            <form className="pm-add" onSubmit={addWord}>
              <input className="input" aria-label="Alimento da non proporre" placeholder="Aggiungi un alimento" value={word} onChange={e => setWord(e.target.value)} />
              <button type="submit" className="btn secondary" disabled={word.trim().length < 3}>Aggiungi</button>
            </form>
          )}
        </Block>
      </div>

      <Block title="Ricette" foot="Le regole valgono per il ricettario di base dell'app. Le ricette tue e quelle che approvi restano sempre visibili."
        {...block(["baseRecipes", "hiddenRecipes", "recipesFitOnly", "recipeMaxKcal", "recipeMaxCarbs", "recipeMaxFat", "recipeMinProtein", "athleteRecipes"])}>
        <ul className="ios-group">
          <SwitchRow label="Ricettario di base" hint={n.baseRecipes ? `L'atleta ne vede ${visible} su ${RECIPES.length}` : "Spento: l'atleta vede solo le tue"} checked={n.baseRecipes} disabled={readOnly} onChange={v => put({ baseRecipes: v })} />
          {n.baseRecipes && (
            <>
              <li><button type="button" className="ios-row" onClick={() => setPicking(true)}>
                <span className="ios-label">Scegli una per una<small>{n.hiddenRecipes.length ? `${n.hiddenRecipes.length} tolte da te` : "Nessuna tolta"}</small></span>
                <ChevronRight className="ios-chevron" size={18} strokeWidth={1.75} aria-hidden="true" />
              </button></li>
              <SwitchRow label="Solo se centrano il pasto" hint="Nasconde quelle che escono dallo scostamento scelto" checked={n.recipesFitOnly} disabled={readOnly} onChange={v => put({ recipesFitOnly: v })} />
            </>
          )}
          <SwitchRow label="L'atleta può aggiungere ricette sue" checked={n.athleteRecipes} disabled={readOnly} onChange={v => put({ athleteRecipes: v })} />
        </ul>
        {n.baseRecipes && (
          <>
            <p className="ios-foot">Limiti per porzione, facoltativi:</p>
            <ul className="ios-group">
              <NumberRow label="Calorie, al massimo" unit="kcal" placeholder="Nessuno" value={n.recipeMaxKcal} disabled={readOnly} onChange={v => put({ recipeMaxKcal: v || null })} />
              <NumberRow label="Carboidrati, al massimo" unit="g" placeholder="Nessuno" value={n.recipeMaxCarbs} disabled={readOnly} onChange={v => put({ recipeMaxCarbs: v || null })} />
              <NumberRow label="Grassi, al massimo" unit="g" placeholder="Nessuno" value={n.recipeMaxFat} disabled={readOnly} onChange={v => put({ recipeMaxFat: v || null })} />
              <NumberRow label="Proteine, almeno" unit="g" placeholder="Nessuno" value={n.recipeMinProtein} disabled={readOnly} onChange={v => put({ recipeMinProtein: v || null })} />
            </ul>
          </>
        )}
      </Block>

      <Sheet open={picking} onClose={() => setPicking(false)} title="Ricette di base" wide>
        <div className="ios-form">
          <ul className="ios-group">
            {RECIPES.map(r => {
              const off = n.hiddenRecipes.includes(r.key);
              const why = !off && hiddenReason(r, { rules: clean });
              return <SwitchRow key={r.key} label={r.title} hint={why ? `Nascosta dalle altre regole: ${why}` : undefined} checked={!off} disabled={readOnly} onChange={() => toggleRecipe(r.key)} />;
            })}
          </ul>
          <button type="button" className="btn block" onClick={() => setPicking(false)}>Fatto</button>
        </div>
      </Sheet>
    </div>
  );
}
