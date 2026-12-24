// Lettura dei codici a barre dalla fotocamera.
// Usa il BarcodeDetector del browser dove c'è (Chrome su Android); altrove, iPhone compreso, carica solo al primo
// uso un lettore WebAssembly (barcode-detector / zxing-wasm) servito dall'app stessa, senza CDN esterni.
// Anche Code 39 / Code 128 (Nave 12/12): integratori e prodotti da farmacia hanno il codice ministeriale
// (Code 32, stampato come «A» + 9 cifre) e non l'EAN; prima non si leggevano proprio.
const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_39", "code_128"];

let detectorPromise = null;

async function createDetector() {
  if ("BarcodeDetector" in globalThis) {
    try {
      const supported = await globalThis.BarcodeDetector.getSupportedFormats();
      const formats = FORMATS.filter(f => supported.includes(f));
      if (formats.length) return new globalThis.BarcodeDetector({ formats });
    } catch {
      // si passa al lettore WebAssembly
    }
  }
  const [{ BarcodeDetector, prepareZXingModule }, { default: wasmUrl }] = await Promise.all([
    import("barcode-detector/ponyfill"),
    import("zxing-wasm/reader/zxing_reader.wasm?url"),
  ]);
  prepareZXingModule({
    overrides: { locateFile: (path, prefix) => (path.endsWith(".wasm") ? wasmUrl : prefix + path) },
  });
  return new BarcodeDetector({ formats: FORMATS });
}

export function getDetector() {
  if (!detectorPromise) detectorPromise = createDetector().catch(err => { detectorPromise = null; throw err; });
  return detectorPromise;
}

export const cameraAvailable = () => Boolean(globalThis.navigator?.mediaDevices?.getUserMedia);

// Codice EAN/UPC valido (cifra di controllo corretta): scarta letture parziali.
export function validGtin(code) {
  if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false;
  const digits = code.split("").map(Number);
  const check = digits.pop();
  const sum = digits.reverse().reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

// Codice farmaceutico italiano (Code 32): in Code 39 sono 6 caratteri in base 32, che diventano 9 cifre
// (8 + cifra di controllo). Sulla confezione si stampa «A» + le 9 cifre: è il codice che restituiamo.
const B32 = "0123456789BCDFGHJKLMNPQRSTUVWXYZ";
export function pharmaCheckOk(nine) {
  if (!/^\d{9}$/.test(nine)) return false;
  const d = nine.split("").map(Number);
  let sum = 0;
  for (let i = 0; i < 8; i++) { const v = i % 2 ? d[i] * 2 : d[i]; sum += v > 9 ? v - 9 : v; }
  return sum % 10 === d[8];
}
export function decodeCode32(raw) {
  const s = String(raw || "").trim().toUpperCase();
  if (/^A?\d{9}$/.test(s)) { const n = s.replace(/^A/, ""); return pharmaCheckOk(n) ? `A${n}` : null; }
  if (!/^[0-9BCDFGHJKLMNPQRSTUVWXYZ]{6}$/.test(s)) return null;
  let n = 0;
  for (const c of s) n = n * 32 + B32.indexOf(c);
  const nine = String(n).padStart(9, "0");
  return nine.length === 9 && pharmaCheckOk(nine) ? `A${nine}` : null;
}

// Lo stesso codice con o senza gli zeri davanti: un UPC americano a 12 cifre è un EAN a 13 che comincia per zero.
export const sameCode = (a, b) => {
  const x = String(a || "").trim().toUpperCase().replace(/^0+/, ""), y = String(b || "").trim().toUpperCase().replace(/^0+/, "");
  return x !== "" && x === y;
};
// Etichetta della bilancia del supermercato (banco, ortofrutta): 13 cifre che iniziano per 2, con dentro il peso o il
// prezzo. Cambia a ogni pacchetto, quindi non identifica il prodotto.
export const scaleCode = code => /^2\d{12}$/.test(String(code || "").trim());

// UPC-E: la versione corta (8 cifre) dell'UPC-A. Si riporta alla forma lunga, che è quella degli archivi.
export function expandUpcE(code) {
  if (!/^[01]\d{7}$/.test(code)) return null;
  const [s, a, b, c, d, e, last, check] = code;
  const body = last <= "2" ? `${a}${b}${last}0000${c}${d}${e}` : last === "3" ? `${a}${b}${c}00000${d}${e}` : last === "4" ? `${a}${b}${c}${d}00000${e}` : `${a}${b}${c}${d}${e}0000${last}`;
  const long = `${s}${body}${check}`;
  return validGtin(long) ? long : null;
}

// Il codice letto, se è utilizzabile: EAN/UPC valido oppure codice farmaceutico. Altrimenti null.
export function readableCode(raw, format = "") {
  const v = String(raw || "").trim();
  if (format === "upc_e") return expandUpcE(v) || (validGtin(v) ? v : null);
  if (validGtin(v)) return v;
  if (!format || format === "code_39" || format === "code_32") return decodeCode32(v);
  return null;
}

// Codice letto da una foto (scattata o dalla galleria): utile quando il video non mette a fuoco o la fotocamera è negata.
// Si prova intera e poi ingrandita al centro, dove di solito sta il codice. La foto resta sul telefono.
export async function readCodeFromPhoto(file, detector = null) {
  const reader = detector || await getDetector();
  const image = await createImageBitmap(file);
  try {
    for (const part of [1, 0.6, 0.35]) {
      const w = image.width * part, h = image.height * part;
      const scale = Math.min(1, 1600 / Math.max(w, h));
      const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(w * scale), height: Math.round(h * scale) });
      canvas.getContext("2d").drawImage(image, (image.width - w) / 2, (image.height - h) / 2, w, h, 0, 0, canvas.width, canvas.height);
      const hit = (await reader.detect(canvas)).map(b => readableCode(b.rawValue, b.format)).find(Boolean);
      if (hit) return hit;
    }
    return null;
  } finally { image.close?.(); }
}
