// Alimenti del ricettario con i valori medi per 100 g (crudi, salvo dove scritto), da tabelle CREA ed etichette tipiche.
// Servono a ricalibrare le ricette sul pasto del piano anche offline; il catalogo resta la fonte per le sostituzioni.
// role: ruolo nel pasto (come in foodRules), piece: grammi di un pezzo (per scrivere "2 uova"), qb: senza valori (spezie),
// keep: liquidi che restano alla quantità della ricetta (latte, bevande vegetali).

const F = (kcal, carbs_g, protein_g, fat_g, role, extra = {}) => ({ per100: { kcal, carbs_g, protein_g, fat_g }, role, ...extra });

export const FOODS = {
  // Proteine
  "albume d'uovo": F(43, 0.8, 10.7, 0.2, "protein"),
  "uova": F(128, 0.8, 12.4, 8.7, "protein", { piece: 55, pieceName: ["uovo", "uova"] }),
  "petto di pollo": F(100, 0, 23.3, 0.8, "protein"),
  "fesa di tacchino": F(107, 0, 24, 1.2, "protein"),
  "macinato magro di manzo": F(130, 0, 21, 5, "protein"),
  "fesa di manzo": F(110, 0, 21.5, 2.6, "protein"),
  "merluzzo": F(71, 0, 17, 0.3, "protein"),
  "branzino": F(82, 0, 16.5, 1.5, "protein"),
  "salmone fresco": F(185, 0, 18.4, 12, "protein"),
  "salmone affumicato": F(147, 0, 25.4, 4.5, "protein"),
  "gamberi": F(71, 2.9, 13.6, 0.6, "protein"),
  "tonno al naturale": F(103, 0, 25, 0.3, "protein"),
  "sgombro": F(170, 0, 17, 11, "protein"),
  "bresaola": F(151, 0, 32, 2.6, "protein"),
  "tofu": F(125, 1.5, 13, 7.5, "protein"),
  "yogurt greco 0%": F(57, 4, 10, 0, "protein"),
  "skyr": F(63, 4, 11, 0.2, "protein"),
  "fiocchi di latte": F(98, 3.3, 11, 4.3, "protein"),
  "ricotta vaccina": F(146, 3.5, 8.8, 10.9, "protein"),
  "proteine whey": F(380, 6, 78, 5, "protein"),
  "feta": F(250, 1.5, 15.6, 20.2, "fat"),
  "parmigiano": F(392, 0, 33.5, 28.1, "fat"),
  "mozzarella light": F(160, 1, 19, 9, "protein"),
  "fesa di vitello": F(92, 0, 20.7, 1, "protein"),
  "filetto di manzo": F(127, 0, 20.5, 5, "protein"),
  "gorgonzola": F(330, 0, 19, 27, "fat"),
  "formaggio spalmabile light": F(150, 4, 8, 11, "fat"),
  "latte parzialmente scremato": F(46, 5, 3.5, 1.6, "protein", { keep: true }),
  "bevanda di mandorla": F(13, 0, 0.5, 1.1, "sweet", { keep: true }),
  // Carboidrati
  "fiocchi d'avena": F(372, 66, 13, 7, "carbs"),
  "farina d'avena": F(372, 66, 13, 7, "carbs"),
  "pane integrale": F(230, 41, 9, 2.5, "carbs"),
  "pane per hamburger integrale": F(260, 45, 10, 4, "carbs", { piece: 70, pieceName: ["panino", "panini"] }),
  "piadina integrale": F(300, 48, 9, 7, "carbs", { piece: 60, pieceName: ["piadina", "piadine"] }),
  "tortilla di mais": F(220, 45, 5.7, 2.8, "carbs", { piece: 30, pieceName: ["tortilla", "tortillas"] }),
  "gallette di riso": F(380, 80, 8, 3, "carbs", { piece: 8, pieceName: ["galletta", "gallette"] }),
  "pasta di semola": F(355, 72, 13, 1.5, "carbs"),
  "pasta integrale": F(350, 66, 13, 2.5, "carbs"),
  "riso basmati": F(350, 78, 8, 0.6, "carbs"),
  "riso venere": F(350, 72, 8, 2.7, "carbs"),
  "quinoa": F(368, 64, 14, 6, "carbs"),
  "cous cous": F(360, 72, 12.6, 1.5, "carbs"),
  "farro": F(335, 67, 15, 2.5, "carbs"),
  "farina di mais per polenta": F(362, 77, 8.7, 2.7, "carbs"),
  "patate": F(85, 18, 2.1, 1, "carbs"),
  "patate dolci": F(86, 20, 1.6, 0.1, "carbs"),
  "pangrattato": F(351, 72, 11, 4, "carbs"),
  "farina di farro integrale": F(335, 64, 14, 2.5, "carbs"),
  "lenticchie cotte": F(100, 15, 7, 0.5, "carbs"),
  "ceci cotti": F(120, 17, 7, 2.4, "carbs"),
  "fagioli neri cotti": F(110, 16, 7.5, 0.5, "carbs"),
  // Frutta
  "banana": F(65, 15.4, 1.2, 0.3, "fruit", { piece: 120, pieceName: ["banana", "banane"] }),
  "mela": F(53, 12, 0.3, 0.2, "fruit", { piece: 150, pieceName: ["mela", "mele"] }),
  "frutti di bosco": F(40, 7, 1, 0.3, "fruit"),
  "fragole": F(27, 5.3, 0.9, 0.4, "fruit"),
  "mirtilli": F(25, 5.1, 0.9, 0.2, "fruit"),
  "limone (succo)": F(6, 1.4, 0.2, 0, "veg"),
  // Dolce
  "miele": F(304, 80.3, 0.6, 0, "sweet"),
  "cacao amaro": F(355, 11.5, 20.4, 25.6, "sweet"),
  "cioccolato fondente 85%": F(590, 20, 11, 52, "sweet"),
  "marmellata senza zuccheri aggiunti": F(150, 37, 0.5, 0.1, "sweet"),
  // Grassi
  "olio extravergine d'oliva": F(899, 0, 0, 99.9, "fat"),
  "avocado": F(238, 1.8, 4.4, 23, "fat"),
  "burro d'arachidi 100%": F(600, 12, 26, 50, "fat"),
  "crema di nocciole 100%": F(650, 9, 14, 61, "fat"),
  "mandorle": F(603, 4.6, 22, 55.3, "fat"),
  "noci": F(689, 5.1, 14.3, 68.1, "fat"),
  "semi di chia": F(490, 8, 17, 31, "fat"),
  // Verdure (restano alla loro porzione)
  "zucchine": F(11, 1.4, 1.3, 0.1, "veg"),
  "spinaci": F(31, 2.9, 3.4, 0.7, "veg"),
  "peperoni": F(26, 4.2, 0.9, 0.3, "veg"),
  "pomodorini": F(17, 3, 1, 0.2, "veg"),
  "passata di pomodoro": F(24, 4, 1.3, 0.2, "veg"),
  "rucola": F(28, 3.9, 2.6, 0.3, "veg"),
  "insalata mista": F(19, 2.2, 1.8, 0.4, "veg"),
  "lattuga romana": F(17, 3.3, 1.2, 0.3, "veg"),
  "cavolo nero": F(38, 4.5, 3, 0.7, "veg"),
  "broccoli": F(27, 3.1, 3, 0.4, "veg"),
  "asparagi": F(29, 3.3, 3.6, 0.2, "veg"),
  "cipolla": F(26, 5.7, 1, 0.1, "veg"),
  "carote": F(39, 7.6, 1.1, 0.2, "veg"),
  "funghi champignon": F(22, 0.8, 3.5, 0.3, "veg"),
  "melanzane": F(20, 2.6, 1.1, 0.4, "veg"),
  "cetrioli": F(14, 1.8, 0.7, 0.1, "veg"),
  "mais dolce": F(98, 17, 3, 1.2, "veg"),
  "fiori di zucca": F(15, 2.5, 1.5, 0.1, "veg"),
  "cavolfiore": F(25, 2.7, 3.2, 0.2, "veg"),
  // Senza valori significativi: a piacere
  "spezie": { qb: true }, "sale e pepe": { qb: true }, "erbe aromatiche": { qb: true }, "aglio": { qb: true },
  "cannella": { qb: true }, "paprika": { qb: true }, "lievito per dolci": { qb: true }, "dolcificante": { qb: true },
  "caffè": { qb: true }, "aceto balsamico": { qb: true }, "salsa di soia": { qb: true }, "senape": { qb: true },
  "zenzero": { qb: true }, "peperoncino": { qb: true }, "basilico": { qb: true }, "succo di lime": { qb: true },
};

export const foodOf = name => FOODS[name] || null;

// "110 g (2 uova)" per gli alimenti che si contano a pezzi.
export function pieceHint(name, grams) {
  const f = FOODS[name];
  if (!f?.piece || !grams) return "";
  const n = Math.round((grams / f.piece) * 2) / 2;
  if (n < 0.5) return "";
  const label = n === 1 ? f.pieceName[0] : f.pieceName[1];
  return `${String(n).replace(".", ",")} ${label}`;
}
