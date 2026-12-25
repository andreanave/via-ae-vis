import { Nut, Search } from "lucide-react";

export default {
  date: "2026-12-25",
  items: [
    { for: ["atleta"], module: "nutrition", icon: Search, title: "Alimenti più ordinati", text: "Gli alimenti del tuo piano sono divisi per gruppo, con i pasti in cui li trovi. Niente più sale e spezie.", to: "/catalogo" },
    { for: ["atleta"], module: "nutrition", icon: Nut, title: "Crema di frutta secca, quella che vuoi", text: "Mandorle, nocciole, arachidi, anacardi o pistacchi: scegli il tipo e vedi quanta usarne.", to: "/catalogo" },
  ],
};
