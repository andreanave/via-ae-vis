// Riceve i dati delle app salute del telefono e li salva per l'atleta della chiave.
// POST /functions/v1/salute con la chiave in "Authorization: Bearer CHIAVE" (o ?t=CHIAVE per le app senza intestazioni).
// Formati: vedi _shared/health.js (Comandi rapidi, Health Auto Export, Health Connect Webhook).
import { normalizeHealth } from "../_shared/health.js";
import { json, rpc } from "../_shared/rpc.ts";

Deno.serve(async req => {
  if (req.method === "GET") return json({ ok: true, info: "Manda i dati con POST. Le istruzioni sono nell'app, in Collegamenti." });
  if (req.method !== "POST") return json({ error: "Metodo non ammesso" }, 405);
  const url = new URL(req.url);
  const auth = req.headers.get("authorization") || "";
  const token = (auth.match(/^Bearer\s+(\S+)$/i)?.[1] || req.headers.get("x-chiave") || url.searchParams.get("t") || "").trim();
  if (!/^[0-9a-f]{64}$/.test(token)) return json({ error: "Chiave mancante o non valida" }, 401);
  if (Number(req.headers.get("content-length") || 0) > 5_000_000) return json({ error: "Dati troppo grandi" }, 413);

  let payload: unknown;
  try { payload = await req.json(); } catch { return json({ error: "Il corpo deve essere JSON" }, 400); }
  const samples = normalizeHealth(payload);
  if (!samples.length) return json({ ok: true, saved: 0, info: "Nessun dato riconosciuto" });
  try {
    let saved = 0;
    for (let i = 0; i < samples.length; i += 5000) {
      const n = await rpc<number | null>("health_ingest", { tok: token, samples: samples.slice(i, i + 5000) });
      if (n === null) return json({ error: "Chiave non più valida: creane una nuova dall'app" }, 401);
      saved += n;
    }
    return json({ ok: true, saved });
  } catch (e) {
    // Nel log solo l'errore, mai i dati.
    console.error("salute", (e as Error).message.slice(0, 200));
    return json({ error: "Errore temporaneo, riprova" }, 500);
  }
});
