import { normalizeTimezoneOffset } from '../../../../shared/timezone.js';

export const normalizeUserTimezone = normalizeTimezoneOffset;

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
