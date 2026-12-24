// Condividi o salva un'immagine fatta nel telefono. Sul telefono apre il menu Condividi (storie, WhatsApp, Foto);
// dove non c'è, o sul computer, la scarica. «Salva» a parte serve solo ad Android: su iPhone «Salva immagine»
// sta già nel menu Condividi, e nell'app installata il download non funziona.
import { isPhone } from "./install.js";
import { saveFile } from "./xlsx.js";

const isIos = () => isPhone() && !/Android/.test(navigator.userAgent);
export const canShareImage = () => {
  try { return isPhone() && Boolean(navigator.canShare?.({ files: [new File([""], "x.png", { type: "image/png" })] })); } catch { return false; }
};
export const canSaveApart = () => canShareImage() && !isIos();
export const saveImage = (blob, filename) => saveFile(blob, filename, "image/png");
export async function shareImage(blob, filename) {
  try { await navigator.share({ files: [new File([blob], filename, { type: "image/png" })] }); return "shared"; }
  catch (e) { if (e?.name === "AbortError") return "cancelled"; throw e; }
}
