export function normalizeUserTimezone(value) {
  const raw = String(value ?? '').replace(/[\u0000-\u001F\u007F]/g, '').trim().toUpperCase();
  const offset = raw.startsWith('UTC') ? raw.slice(3).trim() : raw;
  const match = offset.match(/^([+-])(\d{1,2})(?::(\d{2}))?$/);
  if (!match) return 'UTC+3';

  const sign = match[1];
  const hours = Number(match[2]);
  const minutes = Number(match[3] || 0);
  const maxHours = sign === '-' ? 12 : 14;
  if (hours > maxHours || minutes % 15 !== 0 || minutes >= 60) return 'UTC+3';
  if ((hours === 14 && (sign !== '+' || minutes !== 0)) || (sign === '-' && hours === 12 && minutes !== 0)) return 'UTC+3';

  return `UTC${sign}${hours}${minutes ? `:${String(minutes).padStart(2, '0')}` : ''}`;
}

export function formatEventTimeForUser(timestamp, timezoneOffset) {
  const normalized = normalizeUserTimezone(timezoneOffset || 'UTC+3');
  const match = normalized.match(/^UTC([+-])(\d{1,2})(?::(\d{2}))?$/);
  const sign = match?.[1] === '-' ? -1 : 1;
  const minutes = sign * (Number(match?.[2] || 3) * 60 + Number(match?.[3] || 0));
  const shifted = new Date(Number(timestamp) + minutes * 60000);
  if (Number.isNaN(shifted.getTime())) return 'Дата не указана';
  return shifted.toLocaleString('ru-RU', {
    timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  });
}
