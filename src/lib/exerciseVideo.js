// Video delle esecuzioni (Nave 24/12): l'app non carica file, il coach incolla un link di YouTube o di un altro sito.
// Qui si capisce da dove viene il link e se si può guardare dentro l'app, senza uscire dalla seduta.

// Dal testo incollato (anche «Guarda questo video https://…» o un link senza https://) al link pulito; "" se vuoto, null se non è un link.
export function cleanVideoUrl(text) {
  const t = String(text || "").trim();
  if (!t) return "";
  const found = t.match(/https?:\/\/\S+/i)?.[0] || (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(t) ? `https://${t}` : null);
  if (!found) return null;
  try {
    const u = new URL(found);
    return u.hostname.includes(".") ? u.href : null;
  } catch { return null; }
}

const YT_ID = /^[\w-]{11}$/;
// "90", "90s", "1m30s" → secondi.
const seconds = t => {
  if (/^\d+s?$/.test(t || "")) return parseInt(t, 10);
  const m = String(t || "").match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  return m ? (Number(m[1]) || 0) * 3600 + (Number(m[2]) || 0) * 60 + (Number(m[3]) || 0) : 0;
};

// { url, site, embed, file, thumb, vertical }: embed = lettore del sito dentro l'app, file = video diretto.
// Senza embed né file il video si apre nel suo sito (Instagram, TikTok e gli altri).
// Un lettore nuovo va aggiunto anche in frame-src nella CSP di vite.config.js.
export function videoInfo(link) {
  const url = cleanVideoUrl(link);
  if (!url) return null;
  const u = new URL(url);
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  const parts = u.pathname.split("/").filter(Boolean);
  const base = { url, site: host, embed: null, file: false, thumb: null, vertical: false };

  if (["youtu.be", "youtube.com", "youtube-nocookie.com"].includes(host)) {
    const short = parts[0] === "shorts";
    const id = host === "youtu.be" ? parts[0] : ["shorts", "live", "embed", "v"].includes(parts[0]) ? parts[1] : u.searchParams.get("v");
    if (!YT_ID.test(id || "")) return { ...base, site: "YouTube" };
    const start = seconds(u.searchParams.get("t") || u.searchParams.get("start"));
    return { ...base, site: "YouTube", vertical: short, thumb: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      embed: `https://www.youtube-nocookie.com/embed/${id}?playsinline=1&rel=0${start ? `&start=${start}` : ""}` };
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const at = parts.findIndex(p => /^\d+$/.test(p));
    if (at < 0) return { ...base, site: "Vimeo" };
    // I video «non in elenco» hanno un codice in più, dopo il numero o in ?h=.
    const hash = u.searchParams.get("h") || (/^[0-9a-f]{6,}$/i.test(parts[at + 1] || "") ? parts[at + 1] : "");
    return { ...base, site: "Vimeo", embed: `https://player.vimeo.com/video/${parts[at]}?dnt=1&playsinline=1${hash ? `&h=${hash}` : ""}` };
  }
  if (host === "drive.google.com") {
    const id = parts[0] === "file" && parts[1] === "d" ? parts[2] : u.searchParams.get("id");
    return { ...base, site: "Google Drive", embed: /^[\w-]{20,}$/.test(id || "") ? `https://drive.google.com/file/d/${id}/preview` : null };
  }
  if (u.protocol === "https:" && /\.(mp4|m4v|mov|webm)$/i.test(u.pathname)) return { ...base, file: true };
  if (host === "instagram.com") return { ...base, site: "Instagram" };
  if (host.endsWith("tiktok.com")) return { ...base, site: "TikTok" };
  if (host === "facebook.com" || host === "fb.watch") return { ...base, site: "Facebook" };
  return base;
}

// Cosa dire al coach sotto il link che ha incollato.
export function videoHint(link) {
  if (!String(link || "").trim()) return "";
  const v = videoInfo(link);
  if (!v) return "Non sembra un link. Copialo dal pulsante Condividi del video.";
  if (v.site === "YouTube") return v.embed ? "Si guarda dentro l'app. Su YouTube va bene «Non in elenco», non «Privato»." : "Non è il link di un video: apri il video su YouTube e tocca Condividi.";
  if (v.site === "Google Drive") return v.embed ? "Si guarda dentro l'app, se su Drive è condiviso con «Chiunque abbia il link»." : "Non è il link di un video: su Drive apri il file e tocca Condividi.";
  if (v.embed || v.file) return "Si guarda dentro l'app.";
  return `Si apre su ${v.site}, fuori dall'app. Con YouTube resta dentro l'esercizio.`;
}
