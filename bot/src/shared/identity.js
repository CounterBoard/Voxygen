export function normalizeUsername(username) {
  const value = String(username || "").trim().replace(/^@+/, "");
  return value ? `@${value}` : "";
}

export function normalizeMcNickname(value) {
  return String(value || '').trim().replace(/^@+/, '');
}
