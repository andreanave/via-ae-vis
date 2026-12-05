# Risposta: Integratori: una lettura fallita non deve cambiare i promemoria

- **Data:** 2026-12-05
- **Esito:** accettata

## Valutazione

Confermato: errori di piano o orari diventavano «nessun piano» o orari standard prima della sincronizzazione.

## Decisione e motivazione

Gli avvisi si riscrivono solo con piano e orari letti con successo; la lista vuota parte solo quando l'assenza del piano è confermata. `loadDayTimes` ora segnala l'errore invece di restituire `{}`, e la pagina Orari lo mostra invece di proporre i default.

## Implementazione

PR #104 (`useAthleteDay.js`, `AthletePlan.jsx`, `mealLogApi.js`, `DayTimes.jsx`).
