# Risposta: Cucina: applicare le esclusioni anche a Spesa e Meal prep

- **Data:** 2026-12-05
- **Esito:** accettata

## Valutazione

Confermato: dopo la #86 `MealPicker` e `selection.js` ripartivano dalla prima opzione senza guardare intolleranze e allergie, e anche «Meno alimenti» ripiegava su tutte le opzioni quando nessuna era compatibile.

## Decisione e motivazione

Accolta per intero, con una scelta in più: l'opzione esclusa non sparisce dal menu, resta visibile ma disattivata con «(da evitare)», così l'atleta capisce perché non c'è.
- Senza scelta vale la prima opzione compatibile; una scelta salvata esclusa non entra.
- Nessuna opzione compatibile: la riga resta fuori, il pasto è incompleto, compare «Nessuna alternativa compatibile» con un'azione esplicita «Includi comunque» (scelta per riga). Il piano approvato non cambia e non propongo alimenti esterni.
- Esclusioni non lette (errore) ≠ nessuna esclusione: la pagina lo dice.
- Stesso filtro in «Stasera per domani». Testo: «la lista non è una garanzia per le allergie».

## Implementazione

PR #104 (`src/lib/kitchen/avoid.js`, `selection.js`, `weeklyMenu.js`, `planDays.js`, `tomorrow.js`, `MealPicker.jsx`), test in `tests/kitchenSelection.test.js`.
