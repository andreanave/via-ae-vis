import { MessageSquareReply, MessagesSquare } from "lucide-react";

export default {
  date: "2026-12-24",
  items: [
    { for: ["coach"], icon: MessagesSquare, title: "Chat a tutto schermo", text: "Sul telefono la chat occupa tutto lo schermo. Tocca il nome per vedere dati e scheda dell'atleta.", to: "/messaggi" },
    { for: ["coach"], icon: MessageSquareReply, title: "Da rispondere", text: "Accanto alla chat trovi le note dell'atleta su pasti e sedute, e rispondi da lì.", to: "/messaggi" },
  ],
};
