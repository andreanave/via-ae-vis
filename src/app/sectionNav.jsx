import { createContext, useContext } from "react";

// Sezioni dell'atleta date da AppShell alle schermate: il titolo grande di ogni scheda diventa un menu
// con le altre schermate della stessa scheda (Nave 11/12: "menu all'interno di ogni scheda"). Il coach non lo usa.
export const SectionNavContext = createContext(null);
export const useSectionNav = () => useContext(SectionNavContext);
