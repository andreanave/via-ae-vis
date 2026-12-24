// Condividi o salva un'immagine fatta nel telefono. Sul telefono apre il menu Condividi (storie, WhatsApp, Foto);
// dove non c'è, o sul computer, la scarica. Su Android «Salva» la scarica subito. Su iPhone un'app web non può scrivere in Foto
// e nell'app installata il download non funziona: «Salva in Foto» apre il menu di iPhone, dove c'è «Salva immagine».
import { isPhone } from "./install.js";
import { downloadFile } from "./xlsx.js";

const isIos = () => isPhone() && !/Android/.test(navigator.userAgent);
export const canShareImage = () => {
  try { return isPhone() && Boolean(navigator.canShare?.({ files: [new File([""], "x.png", { type: "image/png" })] })); } catch { return false; }
};
export const savesFromMenu = () => canShareImage() && isIos();
export const saveImage = (blob, filename) => downloadFile(blob, filename);
export async function shareImage(blob, filename) {
  try { await navigator.share({ files: [new File([blob], filename, { type: "image/png" })] }); return "shared"; }
  catch (e) { if (e?.name === "AbortError") return "cancelled"; throw e; }
}
