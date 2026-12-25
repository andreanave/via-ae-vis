import { useMemo, useState } from "react";
import { ChevronRight, X } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { RECIPES } from "../../lib/recipeBook/recipes.js";
import { hiddenReason } from "../../lib/recipeBook/limits.js";
import { isChanged, resolvePractice } from "../../lib/practice.js";
import { allProduce } from "../../lib/seasons.js";
import { Block, ChoiceRow, NumberRow, SwitchRow } from "./fields.jsx";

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
  const [fruit, setFruit] = useState({ name: "", grams: "" });
  const addFruit = event => {
    event.preventDefault();
    const name = fruit.name.trim(), grams = Math.round(Number(fruit.grams));
    if (name.length < 2 || !(grams >= 1)) return;
    put({ extraFruits: [...n.extraFruits.filter(x => x.name.toLowerCase() !== name.toLowerCase()), { name, grams }] });
    setFruit({ name: "", grams: "" });
  };
  const toggleRecipe = key => put({ hiddenRecipes: n.hiddenRecipes.includes(key) ? n.hiddenRecipes.filter(k => k !== key) : [...n.hiddenRecipes, key] });

  return (
    <div className="pm-cols">
      <div>
        <Block title="Sostituzioni" {...block(["swaps", "mealRule"])}>
          <ul className="ios-group">
            <ChoiceRow wide label="Cosa può scegliere l'atleta" value={n.swaps} disabled={readOnly} onChange={v => put({ swaps: v })} options={[["free", "Libere"], ["agreed", "Solo le mie"]]}
              hint={n.swaps === "agreed" ? "Solo le opzioni del piano e le alternative che aggiungi tu" : "Cerca nel catalogo: l'app calcola i grammi e avvisa se i valori non tornano"} />
            <SwitchRow label="Rispetta il momento del pasto" hint="Niente tonno a colazione o cereali a cena, se il piano non li prevede" checked={n.mealRule} disabled={readOnly} onChange={v => put({ mealRule: v })} />
          </ul>
        </Block>
        <Block title="Quanto può scostarsi un pasto" foot="Vale per sostituzioni e ricette. Con 0 quel valore non si controlla." {...block(["tolCarbs", "tolProtein", "tolFat", "tolKcal"])}>
          <ul className="ios-group">
            <NumberRow label="Carboidrati" prefix="±" unit="g" value={n.tolCarbs} disabled={readOnly} onChange={v => put({ tolCarbs: v })} />
            <NumberRow label="Proteine" prefix="±" unit="g" value={n.tolProtein} disabled={readOnly} onChange={v => put({ tolProtein: v })} />
            <NumberRow label="Grassi" prefix="±" unit="g" value={n.tolFat} disabled={readOnly} onChange={v => put({ tolFat: v })} />
            <NumberRow label="Calorie" prefix="±" unit="kcal" value={n.tolKcal} disabled={readOnly} onChange={v => put({ tolKcal: v })} />
          </ul>
        </Block>
        <Block title="Frutta fuori dall'elenco del piano" {...block(["offListFruit", "extraFruits"])}>
          <ul className="ios-group">
            <ChoiceRow wide label="Se un frutto non è nella tabella" value={n.offListFruit} disabled={readOnly} onChange={v => put({ offListFruit: v })} options={[["estimate", "Stima e avvisa"], ["list", "Solo l'elenco"]]}
              hint={n.offListFruit === "list" ? "L'atleta sceglie solo tra i frutti del piano e quelli che aggiungi qui" : "L'app stima i grammi, dice che non è tra la frutta consigliata e l'atleta può chiederti di aggiungerlo"} />
            {n.extraFruits.length > 0 && (
              <li className="ios-row"><div className="ios-chips pm-wrap">
                {n.extraFruits.map(x => (
                  <button key={x.name} type="button" className="chip" disabled={readOnly} aria-label={`Togli ${x.name}`} onClick={() => put({ extraFruits: n.extraFruits.filter(y => y !== x) })}><span>{x.name} <span className="num">{x.grams} g</span></span><X size={14} strokeWidth={2} aria-hidden="true" /></button>
                ))}
              </div></li>
            )}
            {!readOnly && (
              <li><form className="ios-row pm-add" onSubmit={addFruit}>
                <input className="ios-input" list="pm-fruits" aria-label="Frutto da aggiungere" placeholder="Frutto" value={fruit.name}
                  onChange={e => setFruit(f => ({ ...f, name: e.target.value }))} />
                <datalist id="pm-fruits">{allProduce("fruit").map(x => <option key={x} value={x} />)}</datalist>
                <span className="pm-num"><input className="ios-input num" inputMode="numeric" aria-label="Grammi di una porzione" placeholder="0" value={fruit.grams}
                  onChange={e => setFruit(f => ({ ...f, grams: e.target.value.replace(/\D/g, "").slice(0, 4) }))} /><span className="muted">g</span></span>
                <button type="submit" className="btn link" disabled={fruit.name.trim().length < 2 || !Number(fruit.grams)}>Aggiungi</button>
              </form></li>
            )}
          </ul>
        </Block>
      </div>

      <div>
        <Block title="Ricette" foot="Regole per il ricettario di base: le ricette tue e quelle che approvi si vedono sempre."
          {...block(["baseRecipes", "hiddenRecipes", "recipesFitOnly", "athleteRecipes"])}>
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
        </Block>
        {n.baseRecipes && (
          <Block title="Limiti per porzione" foot="Facoltativi: tolgono le ricette di base fuori misura." {...block(["recipeMaxKcal", "recipeMaxCarbs", "recipeMaxFat", "recipeMinProtein"])}>
            <ul className="ios-group">
              <NumberRow label="Calorie, al massimo" unit="kcal" placeholder="Nessuno" value={n.recipeMaxKcal} disabled={readOnly} onChange={v => put({ recipeMaxKcal: v || null })} />
              <NumberRow label="Carboidrati, al massimo" unit="g" placeholder="Nessuno" value={n.recipeMaxCarbs} disabled={readOnly} onChange={v => put({ recipeMaxCarbs: v || null })} />
              <NumberRow label="Grassi, al massimo" unit="g" placeholder="Nessuno" value={n.recipeMaxFat} disabled={readOnly} onChange={v => put({ recipeMaxFat: v || null })} />
              <NumberRow label="Proteine, almeno" unit="g" placeholder="Nessuno" value={n.recipeMinProtein} disabled={readOnly} onChange={v => put({ recipeMinProtein: v || null })} />
            </ul>
          </Block>
        )}
        <Block title="Alimenti da non proporre" foot="Restano fuori da sostituzioni e ricette di base. Il piano che scrivi tu comanda sempre." {...block(["excluded"])}>
          <ul className="ios-group">
            {n.excluded.length > 0 && (
              <li className="ios-row"><div className="ios-chips pm-wrap">
                {n.excluded.map(w => (
                  <button key={w} type="button" className="chip" disabled={readOnly} aria-label={`Togli ${w}`} onClick={() => put({ excluded: n.excluded.filter(x => x !== w) })}>{w}<X size={14} strokeWidth={2} aria-hidden="true" /></button>
                ))}
              </div></li>
            )}
            {!readOnly && (
              <li><form className="ios-row pm-add" onSubmit={addWord}>
                <input className="ios-input" aria-label="Alimento da non proporre" placeholder="Per esempio salame" value={word} onChange={e => setWord(e.target.value)} />
                <button type="submit" className="btn link" disabled={word.trim().length < 3}>Aggiungi</button>
              </form></li>
            )}
            {readOnly && !n.excluded.length && <li className="ios-row muted">Nessuno</li>}
          </ul>
        </Block>
      </div>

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
