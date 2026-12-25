import { AtSign, Link2 } from "lucide-react";

export default {
  date: "2026-12-25",
  items: [
    { for: ["atleta", "coach"], icon: AtSign, title: "Cambi l'e-mail da solo", text: "In E-mail e password scegli un nuovo indirizzo. L'account e tutto lo storico restano gli stessi.", to: "/accesso" },
    { for: ["master"], icon: Link2, title: "Un indirizzo per ogni studio", text: "In Studi scegli l'indirizzo: chi lo apre trova nome, logo e colore dello studio già dall'accesso.", to: "/gestione/studi" },
  ],
};
