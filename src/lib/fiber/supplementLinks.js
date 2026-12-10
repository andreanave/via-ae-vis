// Link dei prodotti e codici sconto degli integratori (Nave 10/12): nel PDF di Fiber il nome del prodotto
// è un link al negozio e nelle note c'è il codice sconto ("Codice "RF25" per il 25% di sconto ... sul sito Nutraff").
// L'atleta tocca l'integratore, apre il prodotto e ritrova il codice.

const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

// Toglie i parametri di ricerca e tracciamento (_pos, _sid, _psq, utm_...): resta l'indirizzo del prodotto.
export function cleanUrl(url) {
  try {
    const u = new URL(url);
    for (const k of [...u.searchParams.keys()]) if (/^(_|utm_)/i.test(k)) u.searchParams.delete(k);
    return u.toString().replace(/\?$/, "");
  } catch { return url || null; }
}

const DISCOUNT = /\bcodice\s*:?\s*["“”«'‘’]?([A-Za-z0-9][A-Za-z0-9_-]{2,})["“”»'‘’]?/i;
const PERCENT = /(\d{1,2})\s*%/;
const SHOP = /\bsito\s+(?:di\s+)?([A-Za-zÀ-ÿ0-9][\wÀ-ÿ.-]*(?:\s+[A-Z][\wÀ-ÿ.-]*)*)/;

// "Codice "RF25" per il 25% di sconto al checkout sul sito Nutraff." -> { code, percent, shop, text }
export function parseDiscount(line) {
  const m = String(line || "").match(DISCOUNT);
  if (!m || !/sconto/i.test(line)) return null;
  const percent = String(line).match(PERCENT);
  const shop = String(line).match(SHOP);
  return { code: m[1], percent: percent ? Number(percent[1]) : null, shop: shop ? shop[1].replace(/\.$/, "") : null, text: String(line).trim() };
}

export const planDiscounts = content => content?.discounts?.length
  ? content.discounts
  : (content?.notes || []).map(parseDiscount).filter(Boolean);

const hostOf = url => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };

// Il codice vale per l'integratore se il negozio coincide con la marca o col sito del link.
export function discountFor(content, supplement) {
  const list = planDiscounts(content);
  const brand = norm(supplement?.brand);
  const host = norm(hostOf(supplement?.url));
  return list.find(d => {
    const shop = norm(d.shop);
    if (!shop) return list.length === 1;
    return (brand && (brand.includes(shop) || shop.includes(brand))) || (host && host.includes(shop.replace(/ /g, "")));
  }) || null;
}

// Il link del prodotto letto dal PDF: quello il cui testo contiene il nome del prodotto.
export function linkFor(links, supplement) {
  const product = norm(supplement?.product);
  if (!product) return null;
  const hit = (links || []).find(l => norm(l.text).includes(product));
  return hit ? cleanUrl(hit.url) : null;
}

// Cosa mostrare sull'integratore: link e codice (null se non c'è niente).
export function supplementShop(content, supplement) {
  const url = supplement?.url || null;
  const discount = discountFor(content, supplement);
  return url || discount ? { url, discount } : null;
}
