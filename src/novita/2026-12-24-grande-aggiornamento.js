import { Apple, Bell, Camera, ClipboardList, Images, KeyRound, Link2, MonitorSmartphone, Palette, ShieldCheck, Smartphone, UserPlus, Video } from "lucide-react";

export default {
  date: "2026-12-24",
  items: [
    { for: ["atleta"], icon: Smartphone, title: "Una grafica più chiara", text: "I nomi sotto le icone in basso, la giornata in cima a Oggi e grafici che si leggono meglio.", to: "/" },
    { for: ["atleta"], icon: Camera, title: "Foto in chat", text: "Manda le foto al coach. Tieni premuto un messaggio per rispondere, modificarlo o eliminarlo.", to: "/messaggi" },
    { for: ["atleta"], module: "checkin", icon: ClipboardList, title: "Diario più veloce", text: "Un tasto per ogni voto e l'ultimo valore sempre in vista. Se torni indietro non perdi niente.", to: "/report" },
    { for: ["atleta"], module: "nutrition", icon: Apple, title: "Trovi più alimenti", text: "Migliaia di prodotti in più, per nome, marca o codice a barre. Anche senza rete.", to: "/catalogo" },
    { for: ["atleta"], icon: Bell, title: "Notifiche su misura", text: "Scegli cosa ti avvisa e in quali ore il telefono resta in silenzio.", to: "/notifiche/impostazioni" },

    { for: ["coach"], icon: MonitorSmartphone, title: "Più spazio sul computer", text: "Le schermate usano tutta la larghezza: esercizi in tabella e pasti uno accanto all'altro.", to: "/" },
    { for: ["coach"], icon: Images, title: "Chat e bacheca nuove", text: "Foto, post programmati e risposte ai commenti. Un messaggio sbagliato si corregge entro 15 minuti.", to: "/messaggi" },
    { for: ["coach"], icon: ClipboardList, title: "Diario su misura", text: "Nel report di un atleta apri «Cosa chiedere»: cambi le voci e aggiungi domande tue. Le risposte vecchie restano." },
    { for: ["coach"], icon: Palette, title: "I colori del tuo studio", text: "Scegli la tinta e carica i loghi, con l'anteprima in chiaro e in scuro.", to: "/metodo" },
    { for: ["coach"], icon: Video, title: "Video da Telegram", text: "Con il gruppo collegato, il video dell'atleta arriva in chat con il nome dell'esercizio.", to: "/collegamenti" },
    { for: ["coach"], icon: Apple, title: "Frutta fuori elenco", text: "L'atleta può chiederti l'ok per un frutto che non è nel piano. Tu rispondi e, se serve, cambi i grammi." },
    { for: ["coach"], icon: Bell, title: "Notifiche su misura", text: "Scegli cosa ti avvisa e in quali ore il telefono resta in silenzio.", to: "/notifiche/impostazioni" },

    { for: ["master"], icon: ShieldCheck, title: "Controlli", text: "L'app cerca da sola le anomalie su persone e studi e propone la correzione.", to: "/gestione/controlli" },
    { for: ["master"], icon: Link2, title: "Link di attivazione", text: "Chi usa già l'app passa alla sua e-mail vera senza perdere niente. Lo trovi in Persone, tra le azioni.", to: "/gestione/persone" },
    { for: ["master"], icon: UserPlus, title: "Studio nuovo dall'invito", text: "Quando inviti un coach puoi creare subito anche il suo studio.", to: "/gestione/inviti" },
    { for: ["coach", "master"], icon: KeyRound, title: "Accesso più sicuro", text: "Oltre alla password puoi chiedere un codice dal telefono a ogni accesso.", to: "/accesso" },
  ],
};
