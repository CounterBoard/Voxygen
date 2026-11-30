export function stripMinecraftFormatting(value) {
  return String(value ?? '')
    .replace(/§x(?:§[0-9a-fA-F]){6}/gi, '')
    .replace(/§(?:#[0-9a-fA-F]{6}|[0-9a-fA-Fk-oK-OrR])/g, '');
}

export function escapeTelegramHtml(value) {
  return stripMinecraftFormatting(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[char]));
}

export function formatTelegramNickname(value, fallback = "Ник не указан") {
  const nickname = String(value ?? "").trim() || fallback;
  return `<code>${escapeTelegramHtml(nickname)}</code>`;
}
