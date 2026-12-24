/** Mesaje catre Telegram-ul lui Sabin (botul din TELEGRAM_BOT_TOKEN, conversatia TELEGRAM_CHAT_ID). */
export function telegramConfigured() {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);
}

export async function sendTelegram(text: string) {
  if (!telegramConfigured()) throw new Error("TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID are missing");
  // Erorile de retea pot contine URL-ul (deci token-ul): nu le trimitem mai departe.
  const res = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN!.trim()}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: process.env.TELEGRAM_CHAT_ID!.trim(), text: text.slice(0, 4000), disable_web_page_preview: true }),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  if (!res) throw new Error("Telegram did not answer");
  const body = (await res.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
  if (!body?.ok) throw new Error(`Telegram refused the message: ${body?.description ?? res.status}`);
}
