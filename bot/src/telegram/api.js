export const TELEGRAM_API = "https://api.telegram.org";

const TELEGRAM_REQUEST_TIMEOUT_MS = 10_000;
const TELEGRAM_TRANSFER_TIMEOUT_MS = 30_000;

export async function telegram(env, method, payload) {
  const token = String(env.BOT_TOKEN || "").trim();
  if (!token) throw new Error("BOT_TOKEN is not configured");
  const response = await fetch(`${TELEGRAM_API}/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(TELEGRAM_REQUEST_TIMEOUT_MS),
  });
  const data = await response.json();
  return { response, data };
}

 
// Multipart Bot API requests must let fetch set the FormData boundary itself.
export async function telegramMultipart(env, method, formData) {
  const token = String(env.BOT_TOKEN || "").trim();
  if (!token) throw new Error("BOT_TOKEN is not configured");
  if (!(formData instanceof FormData)) throw new TypeError("Telegram multipart payload must be FormData");
  const response = await fetch(`${TELEGRAM_API}/bot${token}/${method}`, {
    method: "POST",
    body: formData,
    signal: AbortSignal.timeout(TELEGRAM_TRANSFER_TIMEOUT_MS),
  });
  const data = await response.json();
  return { response, data };
}

// Telegram file paths come from getFile. Keep token-bearing download URLs in
// this module and reject path traversal or URL delimiter characters.
export async function telegramFile(env, filePath) {
  const token = String(env.BOT_TOKEN || "").trim();
  if (!token) throw new Error("BOT_TOKEN is not configured");
  const path = String(filePath || "").trim();
  const segments = path.split("/");
  if (!path || path.startsWith("/") || /[?#\\]/.test(path) ||
      segments.some(segment => !segment || segment === "." || segment === "..")) {
    throw new Error("Invalid Telegram file path");
  }
  const encodedPath = segments.map(segment => encodeURIComponent(segment)).join("/");
  return fetch(`${TELEGRAM_API}/file/bot${token}/${encodedPath}`, {
    signal: AbortSignal.timeout(TELEGRAM_TRANSFER_TIMEOUT_MS),
  });
}
