// Chiamate alla Bot API di Telegram (le usano le functions "telegram" e "avvisi"). Mai testo o id nei log.
export const TG_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") || "";

export type TgResult = { ok: boolean; result?: any; error_code?: number; description?: string; parameters?: { retry_after?: number; migrate_to_chat_id?: number } };

export async function tg(method: string, body: Record<string, unknown>): Promise<TgResult> {
  if (!TG_TOKEN) return { ok: false };
  try {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`https://api.telegram.org/bot${TG_TOKEN}/${method}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const out = await res.json() as TgResult;
      const wait = out.parameters?.retry_after;
      // Troppi messaggi in poco tempo: una sola attesa, e solo se breve.
      if (!out.ok && wait && wait <= 5 && attempt === 0) { await new Promise(r => setTimeout(r, wait * 1000)); continue; }
      if (!out.ok) console.error("telegram", method, out.error_code, String(out.description || "").slice(0, 80));
      return out;
    }
  } catch (e) {
    // Il messaggio d'errore di fetch può contenere l'indirizzo, quindi il token: si scrive solo il tipo.
    console.error("telegram", method, (e as Error).name);
    return { ok: false };
  }
}

export const say = (chat: number, message: { text: string; reply_markup?: unknown }, extra: Record<string, unknown> = {}) =>
  tg("sendMessage", { chat_id: chat, parse_mode: "HTML", link_preview_options: { is_disabled: true }, ...message, ...extra });
