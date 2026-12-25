import { CalendarDays, ChartLine, Search, ShoppingCart } from "lucide-react";

export default {
  date: "2026-12-25",
  items: [
    { for: ["atleta"], module: "checkin", icon: CalendarDays, title: "La settimana in un colpo d'occhio", text: "In Valori della settimana le voci sono raccolte per argomento, con i sette giorni in fila.", to: "/settimana" },
    { for: ["atleta"], module: "training", icon: ChartLine, title: "Un confronto più giusto", text: "Il Report del mese confronta il mese in corso con il precedente fino allo stesso giorno.", to: "/allenamento/mese" },
    { for: ["atleta"], module: "nutrition", icon: ShoppingCart, title: "Spesa più rapida", text: "Scegli i pasti e crea la lista. Giorni e alimenti si aprono solo se vuoi cambiarli.", to: "/cucina/spesa" },
    { for: ["atleta"], module: "nutrition", icon: Search, title: "Cerca dagli alimenti del piano", text: "In Alimenti trovi già pronti quelli del tuo piano: toccane uno e vedi dove usarlo.", to: "/catalogo" },
  ],
};
