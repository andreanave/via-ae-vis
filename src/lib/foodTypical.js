// Valori tipici per 100 g (o 100 ml) degli alimenti generici che i piani scrivono e che le tabelle (CREA, Ciqual) non hanno
// come voce propria. Nave 24/12: «è tipo un burro di mandorla, abbastanza generico, ma dovresti più o meno riuscire a trovare
// i valori». Sono medie delle etichette in commercio: si usano solo se il catalogo non riconosce il nome, e l'app scrive «circa».
const v = (kcal, carbs_g, protein_g, fat_g) => ({ kcal, carbs_g, protein_g, fat_g });

const TYPICAL = [
  // Creme e burri di sola frutta secca: mandorle, nocciole, arachidi e anacardi stanno fra 600 e 650 kcal.
  [/^(crema|burro) (di |d'|alle |al )?(frutta secca|mandorl|nocciol|anacard|pistacch|noci)(?!.*(cacao|cioccol))/i, "Crema di frutta secca", v(620, 10, 22, 53)],
  [/^(latte|bevanda|drink)( vegetale)?( di| al| a base di)? ?riso.*cocco|^(latte|bevanda|drink)( vegetale)?( di| al)? ?cocco.*riso/i, "Bevanda di riso e cocco", v(50, 9.5, 0.4, 1.2)],
  [/^(latte|bevanda|drink)( vegetale)?( di| al)? ?riso\b/i, "Bevanda di riso", v(55, 11.5, 0.3, 1)],
  [/^(latte|bevanda|drink)( vegetale)?( di| d'| all')? ?avena\b/i, "Bevanda di avena", v(45, 7.5, 0.8, 1.3)],
  [/^(latte|bevanda|drink)( vegetale)?( di| alla| alle)? ?mandorl/i, "Bevanda di mandorla", v(28, 3, 0.6, 1.3)],
  [/^gallette\b/i, "Gallette di riso", v(385, 81, 8, 3)],
  [/^maltodestrin/i, "Maltodestrine", v(380, 95, 0, 0)],
  [/\bwhey\b|proteine (del siero|isolate)/i, "Proteine del siero del latte", v(385, 7, 78, 5)],
  [/^mozzarella (light|leggera)/i, "Mozzarella light", v(165, 1.5, 20, 9)],
  [/^ricotta (light|leggera|magra)/i, "Ricotta light", v(110, 4.5, 9, 6)],
  [/^affettat[oi] (di )?(fesa di )?(tacchino|pollo)/i, "Affettato di tacchino", v(107, 1.5, 21, 1.8)],
  [/^pane\b.*(lievitazione naturale|lievito madre|pasta madre)/i, "Pane a lievitazione naturale", v(260, 52, 8.5, 1.2)],
  [/^pasta (di )?grano saraceno/i, "Pasta di grano saraceno", v(345, 70, 12, 2.5)],
];

export function typicalValues(name) {
  const hit = TYPICAL.find(([re]) => re.test(String(name || "").trim()));
  return hit ? { name: hit[1], per100: hit[2] } : null;
}
