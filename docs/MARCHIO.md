# Marchio PhysioGraph

Ufficiale dal 26/12/2026 (Nave). Frase: «I dati al coach, la strada all'atleta.»
Logo «Due linee, un punto»: due linee da grafico, il professionista e l'atleta, formano la P e si incontrano in un punto.

| Parte | Su fondo chiaro | Su fondo scuro |
|---|---|---|
| Fondo | `#F5F5F3` | `#141413` |
| Linea del professionista e nome | `#141413` | `#F5F5F3` |
| Linea dell'atleta | `#85837D` | `#9B9993` |
| Punto | `#CF1030` | `#FF4560` |

- Dal 26/12 (Nave) sono anche i colori dell'interfaccia di PhysioGraph, pulsanti compresi: accesso, Gestione e chi non ha uno studio (`PLATFORM.accent` e
  `tints` in `src/config/brand.js`). Il rosso resta solo nel logo: nell'app vuol dire errore. Ogni studio tiene il suo colore, e il suo indirizzo anche.
- Sotto i 30 px si usa la versione piccola, più spessa e senza pallino iniziale (`icona.svg`). Non si ruota, non si ricolora, niente ombre.
- Nel logo il nome è disegnato (Instrument Sans SemiBold): non serve installare il carattere.

## Dove sta

- `public/brand/physiograph/`: logo per i due temi, icone dell'app (anche ritagliabile per Android), sagoma delle notifiche, anteprima dei link.
- `src/features/showcase/`: la vetrina di `physiograph.navelab.it`, l'unica pagina con Instrument Sans (licenza OFL accanto al file).
  Le schermate in `public/brand/physiograph/vetrina/` hanno solo nomi e dati inventati, in versione chiara e scura: si rifanno quando l'app cambia aspetto.
- `src/config/brand.js`: `PLATFORM` (PhysioGraph), `STUDIO` (Vis Æ Vis) e `brandFor()`, che sceglie dall'indirizzo aperto.
- `index.html`: nome, icone e anteprima dei link di PhysioGraph. `src/main.jsx` li cambia sull'indirizzo di Vis Æ Vis.
- `vite.config.js`: due manifest, `manifest.webmanifest` e `manifest-visaevis.webmanifest`.
- `public/sw-notifiche.js`: icona delle notifiche, con la stessa regola di `brandFor()`.
- E-mail di accesso: il nome viene da `PLATFORM.name`. Vale dopo aver rilanciato «Configura l'accesso» con «Salva le modifiche».

L'anteprima di un link la legge un server senza eseguire l'app: è quella di PhysioGraph per tutti gli indirizzi, anche degli studi.
