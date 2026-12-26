import { LayoutDashboard, Palette } from "lucide-react";

export default {
  date: "2026-12-29",
  items: [
    { for: ["master"], icon: LayoutDashboard, title: "Le console di tutti gli studi", text: "Dalla Panoramica apri la console di ogni studio senza un altro accesso. Con «Cambia studio» passi da una all'altra.", to: "/gestione" },
    { for: ["master"], icon: Palette, title: "PhysioGraph in nero e grigio", text: "Accesso e Gestione hanno i colori del logo, pulsanti compresi. Gli studi tengono i loro.", to: "/gestione" },
  ],
};
