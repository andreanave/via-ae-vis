// Web Push: cifratura con il vettore di prova della RFC 8291 e firma VAPID verificabile.
import { describe, expect, it } from "vitest";
import { b64u, encryptPayload, generateVapidKeys, vapidAuthorization } from "../supabase/functions/_shared/webpush.js";

const ecKey = async (pub, d, usages, alg) => {
  const p = b64u.decode(pub);
  return crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: b64u.encode(p.slice(1, 33)), y: b64u.encode(p.slice(33)), d, ext: true },
    alg, true, usages);
};

describe("web push", () => {
  it("cifra come l'esempio della RFC 8291 (appendice A)", async () => {
    const asPublic = "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
    const privateKey = await ecKey(asPublic, "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", ["deriveBits"], { name: "ECDH", namedCurve: "P-256" });
    const publicKey = await crypto.subtle.importKey("raw", b64u.decode(asPublic), { name: "ECDH", namedCurve: "P-256" }, true, []);
    const body = await encryptPayload(
      { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" },
      "When I grow up, I want to be a watermelon",
      { salt: b64u.decode("DGv6ra1nlYgDCS1FRnbzlw"), serverKeys: { privateKey, publicKey } },
    );
    expect(b64u.encode(body)).toBe("DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
  });

  it("firma VAPID verificabile con la chiave pubblica, per l'origine del servizio push", async () => {
    const keys = await generateVapidKeys();
    expect(b64u.decode(keys.publicKey)).toHaveLength(65);
    const auth = await vapidAuthorization("https://web.push.apple.com/abc", { ...keys, subject: "https://example.com/" }, 1_700_000_000_000);
    const [, jwt, k] = auth.match(/^vapid t=([^,]+), k=(.+)$/);
    expect(k).toBe(keys.publicKey);
    const [h, c, s] = jwt.split(".");
    expect(JSON.parse(new TextDecoder().decode(b64u.decode(c)))).toEqual({ aud: "https://web.push.apple.com", exp: 1_700_000_000 + 43200, sub: "https://example.com/" });
    const verifyKey = await crypto.subtle.importKey("raw", b64u.decode(keys.publicKey), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, verifyKey, b64u.decode(s), new TextEncoder().encode(`${h}.${c}`));
    expect(ok).toBe(true);
  });
});
