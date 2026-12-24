# Novità dell'app

Un file per ogni aggiornamento che chi usa l'app può notare. All'apertura dopo l'aggiornamento ognuno vede in una
finestra le novità che non ha ancora visto, solo quelle che lo riguardano; poi restano in Profilo › «Novità dell'app».

**Come si aggiunge**: nella stessa pull request della modifica, un file nuovo `AAAA-MM-GG-argomento.js` (data di
pubblicazione). Non si tocca nessun altro file, così i rami paralleli non vanno in conflitto.

```js
import { Dumbbell } from "lucide-react";

export default {
  date: "2026-12-28", // uguale alla data nel nome del file
  items: [
    { for: ["atleta"], module: "training", icon: Dumbbell, title: "Titolo breve", text: "Cosa puoi fare adesso.", to: "/allenamento" },
  ],
};
```

- `for`: `atleta`, `coach`, `master` (uno o più). Se la stessa cosa cambia in modo diverso, due voci con parole diverse.
- `module` (solo atleta, facoltativo): `training`, `nutrition` o `checkin`. Senza quel modulo la voce non compare.
- `to` (facoltativo): la pagina da aprire. Deve esistere per tutti quelli indicati in `for`.
- Le voci più importanti per prime: la finestra ne mostra tre, le altre si aprono con un tocco.

**Come si scrive**: parole di chi usa l'app, non di chi la sviluppa. Titolo fino a 40 caratteri, testo fino a 120.
Si dice cosa si può fare adesso e dove. Niente numeri di PR, nomi tecnici o elenchi di difetti corretti.
Una correzione si scrive solo se la persona se n'era accorta. Un lavoro interno (database, test, documenti) non ha novità.
Non si cambia il nome di un file già pubblicato: tornerebbe a comparire a tutti.

`tests/novita2412.test.js` controlla formato, lunghezze e pagine.
