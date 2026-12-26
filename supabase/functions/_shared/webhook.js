// Firma delle chiamate di Supabase Auth (standardwebhooks.com), solo WebCrypto. Il segreto ha la forma v1,whsec_<base64>.
const enc = new TextEncoder();

export async function sign(secret, id, time, body) {
  const raw = Uint8Array.from(atob(secret.replace(/^(v1,)?whsec_/, "")), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${id}.${time}.${body}`)));
  return `v1,${btoa(String.fromCharCode(...mac))}`;
}

// headers: qualunque cosa con get(). Vale 5 minuti, così una chiamata copiata non si può rifare più tardi.
export async function verify(secret, headers, body, now = Date.now()) {
  const id = headers.get("webhook-id"), time = headers.get("webhook-timestamp"), given = headers.get("webhook-signature");
  if (!secret || !id || !given || !/^\d+$/.test(time || "") || Math.abs(now / 1000 - Number(time)) > 300) return false;
  const good = enc.encode(await sign(secret, id, time, body));
  return given.split(" ").some(g => {
    const b = enc.encode(g);
    if (b.length !== good.length) return false;
    let diff = 0;
    for (let i = 0; i < b.length; i++) diff |= b[i] ^ good[i];
    return diff === 0;
  });
}
