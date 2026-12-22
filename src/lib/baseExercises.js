// Esercizi comuni per partire (Nave 21/12): un coach nuovo ha il catalogo vuoto e può caricarli con un tocco,
// poi li cambia o li elimina come i suoi. Niente video né istruzioni: sono scelte del coach.
const LIST = {
  Quadricipiti: [["Squat con bilanciere", "Bilanciere"], ["Front squat", "Bilanciere"], ["Hack squat", "Macchina"], ["Pressa 45°", "Macchina"], ["Leg extension", "Macchina"], ["Affondi con manubri", "Manubri"], ["Bulgarian split squat", "Manubri"], ["Goblet squat", "Kettlebell"], ["Squat al multipower", "Multipower"]],
  Ischiocrurali: [["Stacco rumeno con bilanciere", "Bilanciere"], ["Stacco rumeno con manubri", "Manubri"], ["Leg curl sdraiato", "Macchina"], ["Leg curl seduto", "Macchina"], ["Good morning", "Bilanciere"]],
  Glutei: [["Hip thrust con bilanciere", "Bilanciere"], ["Ponte glutei", "Corpo libero"], ["Slancio posteriore al cavo", "Cavi"], ["Step up con manubri", "Manubri"]],
  "Adduttori coscia": [["Adductor machine", "Macchina"]],
  "Abduttori coscia": [["Abductor machine", "Macchina"], ["Abduzioni al cavo", "Cavi"]],
  Polpacci: [["Calf in piedi", "Macchina"], ["Calf seduto", "Macchina"], ["Calf alla pressa", "Macchina"]],
  Tibiali: [["Tibialis raise", "Corpo libero"]],
  Pettorali: [["Panca piana con bilanciere", "Bilanciere"], ["Panca inclinata con bilanciere", "Bilanciere"], ["Panca piana con manubri", "Manubri"], ["Panca inclinata con manubri", "Manubri"], ["Chest press", "Macchina"], ["Croci ai cavi", "Cavi"], ["Pectoral machine", "Macchina"], ["Piegamenti sulle braccia", "Corpo libero"], ["Dip alle parallele", "Corpo libero"]],
  "Deltoide frontale": [["Military press con bilanciere", "Bilanciere"], ["Lento avanti con manubri", "Manubri"], ["Shoulder press", "Macchina"]],
  "Deltoide laterale": [["Alzate laterali con manubri", "Manubri"], ["Alzate laterali al cavo", "Cavi"], ["Tirate al mento", "Bilanciere"]],
  "Deltoide posteriore": [["Alzate a 90° con manubri", "Manubri"], ["Reverse fly", "Macchina"], ["Face pull", "Cavi"]],
  Dorsali: [["Trazioni alla sbarra", "Corpo libero"], ["Lat machine presa larga", "Macchina"], ["Lat machine presa neutra", "Macchina"], ["Pull down al cavo", "Cavi"], ["Rematore con manubrio", "Manubri"], ["Pulley basso", "Cavi"]],
  "Upper-back": [["Rematore con bilanciere", "Bilanciere"], ["Row machine", "Macchina"], ["T-bar row", "Bilanciere"], ["Scrollate con manubri", "Manubri"]],
  "Erettori spinali": [["Stacco da terra", "Bilanciere"], ["Hyperextension", "Corpo libero"]],
  Bicipiti: [["Curl con bilanciere", "Bilanciere"], ["Curl con manubri", "Manubri"], ["Curl a martello", "Manubri"], ["Curl al cavo", "Cavi"], ["Curl alla panca Scott", "Bilanciere"]],
  Tricipiti: [["Pushdown al cavo", "Cavi"], ["Estensioni sopra la testa al cavo", "Cavi"], ["French press", "Bilanciere"], ["Panca presa stretta", "Bilanciere"]],
  Avambracci: [["Wrist curl", "Manubri"]],
  Addominali: [["Plank", "Corpo libero"], ["Crunch al cavo", "Cavi"], ["Crunch a terra", "Corpo libero"], ["Leg raise alla sbarra", "Corpo libero"], ["Ab roller", "Altro"]],
};
const WEIGHTED = new Set(["Trazioni alla sbarra", "Dip alle parallele", "Piegamenti sulle braccia", "Hyperextension", "Leg raise alla sbarra", "Ponte glutei", "Tibialis raise", "Crunch a terra", "Plank"]);

export const BASE_EXERCISES = Object.entries(LIST).flatMap(([muscle_group, rows]) =>
  rows.map(([name, equipment]) => ({ name, muscle_group, equipment, bodyweight: WEIGHTED.has(name) })));
