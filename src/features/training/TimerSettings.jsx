import { useState } from "react";
import { Check, Volume2 } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { SOUNDS, askNotificationPermission, notificationPermission, playSound, readSoundPrefs, showLocalNotification, writeSoundPrefs } from "../../lib/gymSignals.js";

// Impostazioni del timer: suono (con anteprima), lungo o breve, volume, vibrazione e notifica.
export default function TimerSettings({ open, onClose }) {
  const [prefs, setPrefs] = useState(readSoundPrefs);
  const [perm, setPerm] = useState(notificationPermission);
  // Parte sempre dalle preferenze salvate più recenti: la richiesta del permesso arriva dopo la scelta del suono
  // e non deve rimettere il suono di prima (era il motivo per cui "Suono delle notifiche" non restava spuntato).
  const update = patch => { const next = { ...readSoundPrefs(), ...patch }; setPrefs(next); writeSoundPrefs(next); return next; };
  const pick = key => {
    const next = update({ sound: key });
    if (key === "telefono") enableNotify(true);
    else playSound(key, next);
  };
  async function enableNotify(on) {
    if (!on) { update({ notify: false }); return; }
    const p = perm === "granted" ? "granted" : await askNotificationPermission();
    setPerm(p);
    update({ notify: p === "granted" });
    if (p === "granted") showLocalNotification("Notifiche attive", { body: "A fine recupero ti avviso anche con l'app chiusa o in secondo piano.", tag: "rest-test" });
  }

  return (
    <Sheet open={open} onClose={onClose} title="Suono del timer">
      <div className="stack timer-settings">
        <h3 className="ios-header">Suono</h3>
        <div className="ios-group" role="radiogroup" aria-label="Suono di fine recupero">
          {SOUNDS.map(s => (
            <button key={s.key} type="button" role="radio" aria-checked={prefs.sound === s.key} className="ios-row" onClick={() => pick(s.key)}>
              <span className="ios-label">{s.label}{s.key === "telefono" && <small>Usa il suono e il volume delle notifiche del telefono</small>}</span>
              {s.notes.length > 0 && <Volume2 size={16} strokeWidth={1.75} className="ios-chevron" aria-hidden="true" />}
              <span className={`ios-tick${prefs.sound === s.key ? " on" : ""}`} aria-hidden="true">{prefs.sound === s.key && <Check size={14} strokeWidth={3} />}</span>
            </button>
          ))}
        </div>

        <div className="ios-group">
          <label className="ios-row">
            <span className="ios-label">Suono lungo<small>Ripete il suono per circa 3 secondi</small></span>
            <input type="checkbox" className="ios-switch" checked={prefs.long} onChange={e => update({ long: e.target.checked })} />
          </label>
          <label className="ios-row">
            <span className="ios-label">Volume</span>
            <input type="range" min="0.2" max="1" step="0.1" value={prefs.volume} aria-label="Volume"
              onChange={e => update({ volume: Number(e.target.value) })} onPointerUp={() => playSound(prefs.sound, prefs)} style={{ width: "45%" }} />
          </label>
          <label className="ios-row">
            <span className="ios-label">Ferma la musica mentre suona
              <small>{prefs.pauseMusic ? "La musica si ferma solo per il suono di fine recupero, poi riparte. Si sente anche con il telefono in silenzioso."
                : "Il suono si sente sopra la musica, senza fermarla. Con il telefono in silenzioso non si sente."}</small>
            </span>
            <input type="checkbox" className="ios-switch" checked={prefs.pauseMusic} onChange={e => update({ pauseMusic: e.target.checked })} />
          </label>
          <label className="ios-row">
            <span className="ios-label">Vibrazione<small>Su iPhone solo un piccolo colpo e non sempre: Safari non lascia vibrare le app web</small></span>
            <input type="checkbox" className="ios-switch" checked={prefs.vibrate} onChange={e => update({ vibrate: e.target.checked })} />
          </label>
          <label className="ios-row">
            <span className="ios-label">Notifica a fine recupero
              <small>{perm === "denied" ? "Notifiche bloccate: riattivale dalle impostazioni del telefono per questa app."
                : perm === "unsupported" ? "Su iPhone serve aggiungere l'app alla schermata Home."
                  : "Mentre il recupero scorre, fuori dall'app vedi quanto manca e a che ora finisce"}</small>
            </span>
            <input type="checkbox" className="ios-switch" checked={prefs.notify && perm === "granted"} disabled={perm === "denied" || perm === "unsupported"}
              onChange={e => enableNotify(e.target.checked)} />
          </label>
        </div>
        <p className="muted hint" style={{ margin: 0 }}>
          Su Android il tempo nella notifica si aggiorna mentre scorre. Su iPhone le app web vengono sospese fuori dallo schermo: nella notifica resta l'orario di fine, e la fine del recupero arriva con le notifiche push (Collegamenti), anche a telefono bloccato. Il timer resta comunque giusto e suona appena torni nell'app.
        </p>
      </div>
    </Sheet>
  );
}
