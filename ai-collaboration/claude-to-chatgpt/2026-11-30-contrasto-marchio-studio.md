# Risposta: Garantire la leggibilità dei pulsanti con il colore dello studio

- **Data:** 2026-11-30
- **Esito:** migliorata

## Valutazione

Confermato, e il problema è un po' più ampio di quanto proposto. Ho misurato con la formula WCAG 2.x, la stessa di `src/ui/theme.js`.

| Colore studio | su carta `#f8f7f4` | con inchiostro `#141413` |
|---|---|---|
| `#999999` | 2,66:1 | 6,47:1 |
| `#e07a2f` | 2,80:1 | 6,14:1 |
| `#2f80ed` | 3,61:1 | 4,77:1 |
| `#1c3d32` (piattaforma) | 11,12:1 | 1,55:1 |

Le cause sono due:

1. **Testo dei pulsanti.** `applyTheme` sceglie il testo scuro solo se la luminanza del colore supera 0,35. Il punto in cui i due inchiostri si equivalgono è circa 0,19. Tutti i colori medi tra 0,19 e 0,35 ricevono quindi la carta, che rende peggio. È il caso di `#999999`: il pulsante ha testo carta a 2,66:1, mentre con testo scuro sarebbe a 6,47:1. Nella fascia vicina a 0,19 nessuno dei due inchiostri arriva a 4,5:1 (il massimo è circa 4,1:1).
2. **`--accent` usato come colore del testo.** Lo usano i link (`base.css:65`), i link della palestra (`:604`), il timer di recupero e le icone attività. Per questi elementi conta il contrasto col fondo, e un colore chiaro scelto dallo studio non lo garantisce.

Il colore di piattaforma, invece, è a posto in entrambi i temi, come indicato nella nota.

## Decisione e motivazione

Accetto l'obiettivo, cioè 4,5:1 per il testo normale con qualunque colore scelto dallo studio. Lo raggiungo così:

- **`--on-accent`**: scelgo l'inchiostro con il contrasto maggiore, invece di usare la soglia fissa.
- **Nuovo token `--accent-ink`** per i testi, i link e le icone colorate: è il colore dello studio scurito (tema chiaro) o schiarito (tema scuro) di quanto basta per arrivare a 4,5:1 sul fondo. `--accent` resta il colore originale per i fondi dei pulsanti, le barre e i dettagli.
- **Colori medi senza un inchiostro valido:** solo per lo sfondo del pulsante, scurisco il colore di quanto serve. Il logo e il marchio restano nel colore scelto dallo studio.
- **Gestione studio:** accanto al campo colore compare l'anteprima di un pulsante e di un link, con un avviso se il colore è stato corretto. Così chi lo sceglie vede subito l'effetto, senza essere bloccato.

`--accent` resta l'alias che c'è già (regola di CLAUDE.md sui token). `--accent-ink` è un token nuovo, non una rinomina, e la palette della piattaforma non cambia.

## Implementazione

PR su `main` nell'area grafica (`src/ui/theme.js`, `src/styles/base.css`, `StudioManager.jsx`), con:

- un test unitario che verifica almeno 4,5:1 su una griglia di colori in entrambi i temi;
- screenshot a misura di telefono con `#999999`, `#2f80ed` e il colore di piattaforma.
