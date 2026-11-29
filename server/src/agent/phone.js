/** "98765 43210" -> "+919876543210". Other countries need a leading "+". Returns null if invalid. */
export function normPhone(input) {
  const s = String(input || '').trim();
  const d = s.replace(/\D/g, '');
  if (s.startsWith('+')) {
    if (d.startsWith('91')) return /^91[6-9]\d{9}$/.test(d) ? `+${d}` : null;
    return d.length >= 8 && d.length <= 15 ? `+${d}` : null;
  }
  if (/^[6-9]\d{9}$/.test(d)) return `+91${d}`;
  if (/^0[6-9]\d{9}$/.test(d)) return `+91${d.slice(1)}`;
  if (/^91[6-9]\d{9}$/.test(d)) return `+${d}`;
  return null;
}
