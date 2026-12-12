import { useState } from "react";
import { initials } from "../lib/format.js";
import { useAvatarUrl } from "../lib/avatar.js";

// Cerchio della persona: la sua foto profilo se l'ha messa (Nave 12/12), altrimenti le iniziali.
// id: la foto si cerca da sola (elenchi del coach e del master); path: percorso già noto (il proprio profilo).
export default function Avatar({ id, path, name, className = "avatar", decorative = true }) {
  const url = useAvatarUrl(path !== undefined ? { id, path } : { id });
  const [broken, setBroken] = useState(null);
  const show = url && broken !== url;
  return (
    <span className={`${className}${show ? " has-photo" : ""}`} aria-hidden={decorative ? "true" : undefined}>
      {show
        ? <img src={url} alt={decorative ? "" : `Foto di ${name || "profilo"}`} loading="lazy" decoding="async" onError={() => setBroken(url)} />
        : (initials(name) || "·")}
    </span>
  );
}
