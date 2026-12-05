# Preservare i gruppi durante il riordino della scheda

- **Data:** 2026-12-05
- **Commit esaminato:** `ai/review` @ `959372cf5d39f690624d825decf6ac9bb6099fd7`
- **Area:** debug
- **Priorità:** alta

## Problema osservato

[src/lib/programEdit.js:32-64](https://github.com/andreanave/via-ae-vis/blob/959372cf5d39f690624d825decf6ac9bb6099fd7/src/lib/programEdit.js#L32-L64) rinormalizza i gruppi dopo la modifica; [src/features/training/ProgramEditor.jsx:83-86](https://github.com/andreanave/via-ae-vis/blob/959372cf5d39f690624d825decf6ac9bb6099fd7/src/features/training/ProgramEditor.jsx#L83-L86) collega il riordino alla normalizzazione.

## Evidenza

Riprodotto con funzioni isolate: A=A1, B=A2, C singolo; spostare C tra A e B cambia il gruppo in C+B. Invertire A e B con lo stesso meccanismo può scioglierlo.

## Proposta

Spostare di default il gruppo come blocco; un'azione separata e nominata permette di scioglierlo o sostituire un membro. Stesso comportamento per drag, frecce e menu.

## Beneficio atteso

Riordinando si conserva la composizione del superset, anche dopo salvataggio e riapertura.

## Rischi e alternative

Resta possibile cambiare gruppo; non farlo come effetto implicito dello spostamento.
