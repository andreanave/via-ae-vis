// Icona dello studio o, se manca, la sua iniziale sul suo colore.
export default function StudioMark({ studio }) {
  return studio.icon_url || studio.logo_light_url
    ? <img className="gx-mark" src={studio.icon_url || studio.logo_light_url} alt="" />
    : <span className="gx-mark" style={studio.accent ? { background: studio.accent, color: "#fff" } : undefined} aria-hidden="true">{(studio.brand_name || studio.name || "?")[0]}</span>;
}
