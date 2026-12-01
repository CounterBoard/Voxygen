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

export function normalizeVisualCommandText(value) {
  return stripMinecraftFormatting(String(value || ''))
    .normalize('NFKC')
    .replace(/\u00a0/g, ' ')
    .replace(/<\/?(?:b|strong|i|em|u|s|code|pre)>/gi, '')
    .replace(/&x(?:&[0-9a-fA-F]){6}/gi, '')
    .replace(/&(?:#[0-9a-fA-F]{6}|[0-9a-fK-OrR])/gi, '')
    .replace(/(^|\s)(\*\*|__|~~|`)(.+?)\2(?=\s|$)/g, '$1$3')
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('ru-RU');
}
