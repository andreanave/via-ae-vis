import { ListFilter, PanelLeft, Salad } from "lucide-react";

export default {
  date: "2026-12-24",
  items: [
    { for: ["coach"], icon: PanelLeft, title: "Menu più corto sul computer", text: "Sei voci invece di quattordici. Settimana, Riepilogo e le altre pagine sono linguette in alto.", to: "/" },
    { for: ["coach"], icon: Salad, title: "Dieta e scheda più ordinate", text: "Le azioni di ogni alimento sono nel menu «…». Le impostazioni della scheda si aprono solo quando servono." },
    { for: ["coach"], icon: ListFilter, title: "Filtri in un solo pulsante", text: "In Atleti, Esercizi e Ricette trovi tutto in «Filtri». Quelli accesi restano accanto e si tolgono con un clic.", to: "/esercizi" },
  ],
};
