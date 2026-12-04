# Applicare il target da 56 px ai campi carico e ripetizioni

- **Data:** 2026-11-29
- **Commit esaminato:** `ai/review` @ `d1de39ba5ee4a710dde89eeb02aacd9216255f91`
- **Area:** UX/UI
- **Priorità:** media

## Problema osservato

I campi in `src/features/training/GymSession.jsx:190–199` usano `.input.gym-input`. `src/styles/base.css:29,328` imposta il minimo di 56 px tramite il token esistente, `:619` lo riduce a 52 px con un selettore più specifico.

## Evidenza

Evidenza da lettura statica. La cascata CSS riduce il minimo. Misurare l’area effettiva sui campi con una scheda sintetica in tema chiaro e scuro.

## Proposta

Applicare `var(--tap-gym)` alla regola dei campi della tabella.

## Beneficio atteso

Su Safari iPhone verificare almeno 56 px di altezza interattiva, focus visibile e assenza di sovrapposizioni con tastiera e barra delle azioni.

## Rischi e alternative

Le righe diventano più alte. Se serve, adeguare la spaziatura tra righe preservando palette, tipografia e dimensione del controllo.
