import { createHash } from 'node:crypto';

export const iso = () => new Date().toISOString();
export const pairKey = (user, app) => user + '/' + app;
export const keyOf = item => pairKey(item.user, item.app);
export function hash(value) {
  function canonical(item) {
    if (Array.isArray(item)) return item.map(canonical);
    if (item && typeof item === 'object') {
      return Object.fromEntries(Object.keys(item).sort().map(key => [key, canonical(item[key])]));
    }
    return item;
  }
  return createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
}
export const TTL = 15 * 60_000;
export const sorted = (arr, key) => [...arr].sort((a, b) => String(a[key]).localeCompare(String(b[key])));
export const fields = (obj, keys) => Object.fromEntries(keys.filter(k => obj?.[k] !== undefined).map(k => [k, obj[k]]));
export const safeCode = e => Number.isInteger(e?.status) ? String(e.status) : (/\b(401|403|404|500|503)\b/.exec(e?.message ?? '')?.[1] || 'unavailable');
