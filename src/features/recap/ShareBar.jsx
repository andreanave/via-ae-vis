import { useState } from "react";
import { Download, Share } from "lucide-react";
import { canSaveApart, canShareImage, saveImage, shareImage } from "../../lib/shareImage.js";

// Pulsanti sotto un'immagine per le storie. blob = null finché l'immagine non è pronta.
export default function ShareBar({ blob, filename }) {
  const [failed, setFailed] = useState(false);
  const [sharing] = useState(canShareImage);
  const run = async fn => { setFailed(false); try { await fn(blob, filename); } catch { setFailed(true); } };
  return (
    <div className="story-actions">
      {sharing
        ? <button type="button" className="btn lg" disabled={!blob} onClick={() => run(shareImage)}><Share size={18} strokeWidth={1.75} aria-hidden="true" />Condividi</button>
        : <button type="button" className="btn lg" disabled={!blob} onClick={() => run(saveImage)}><Download size={18} strokeWidth={1.75} aria-hidden="true" />Salva immagine</button>}
      {sharing && canSaveApart() && <button type="button" className="btn secondary lg" disabled={!blob} onClick={() => run(saveImage)}><Download size={18} strokeWidth={1.75} aria-hidden="true" />Salva</button>}
      {failed && <p role="alert" className="story-error">Non sono riuscito a condividere l'immagine. Riprova.</p>}
    </div>
  );
}
