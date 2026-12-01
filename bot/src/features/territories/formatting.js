import { parseRequestCoords } from '../../shared/validation.js';

export function formatTerritoryCoords(raw) {
  const value=String(raw??'').trim().replace(/−/g,'-');
  const parsed=parseRequestCoords(value);
  if(parsed)return `${parsed.x} / ${parsed.z}`;
  return value||'Координаты не указаны';
}

export function formatCoordinatePair(x, z) {
  const fmt = (value) => Number.isInteger(value) ? String(value) : String(Number(value.toFixed(6)));
  return `${fmt(x)} ${fmt(z)}`;
}
