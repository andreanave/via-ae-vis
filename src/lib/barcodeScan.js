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

// Il codice letto, se è utilizzabile: EAN/UPC valido oppure codice farmaceutico. Altrimenti null.
export function readableCode(raw, format = "") {
  const v = String(raw || "").trim();
  if (validGtin(v)) return v;
  if (!format || format === "code_39" || format === "code_32") return decodeCode32(v);
  return null;
}
