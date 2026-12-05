// Calendario in abbonamento: GET /functions/v1/calendario?t=LINK_SEGRETO restituisce il file .ics.
// Google Calendar ("Aggiungi da URL"), Apple Calendario e Outlook lo rileggono da soli (Google ogni qualche ora).
import { rpc } from "../_shared/rpc.ts";

Deno.serve(async req => {
  const token = new URL(req.url).searchParams.get("t")?.replace(/\.ics$/, "") || "";
  if (!/^[0-9a-f]{64}$/.test(token)) return new Response("Link non valido", { status: 404 });
  try {
    const ics = await rpc<string | null>("calendar_feed", { tok: token });
    if (!ics) return new Response("Link non più valido: creane uno nuovo dall'app", { status: 404 });
    return new Response(ics, {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'inline; filename="agenda.ics"',
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (e) {
    console.error("calendario", (e as Error).message);
    return new Response("Errore temporaneo", { status: 500 });
  }
});
