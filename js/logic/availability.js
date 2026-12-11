const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Cache dianggap usang bila kosong, beda negara, atau lebih tua dari 24 jam.
 * @param {import('../types.js').Title} t
 * @param {Date} now
 * @param {string} country
 * @returns {boolean}
 */
export function isAvailabilityStale(t, now, country) {
  if (!t.availability || t.availability.country !== country) return true;
  if (!t.availability_updated_at) return true;
  const updated = new Date(t.availability_updated_at).getTime();
  if (Number.isNaN(updated)) return true;
  // Kosong hanya segar 30 menit (samakan backend), ada platform 24 jam.
  const empty = !Array.isArray(t.availability.platforms) || t.availability.platforms.length === 0;
  return now.getTime() - updated > (empty ? 30 * 60 * 1000 : DAY_MS);
}

/**
 * Label tanggal ketersediaan yang jujur dari timestamp cache sebenarnya.
 * @param {string|null|undefined} updatedAt
 * @param {Date} [now]
 * @returns {string|null}
 */
export function availabilityUpdatedLabel(updatedAt, now = new Date()) {
  if (!updatedAt) return null;
  const at = new Date(updatedAt);
  if (Number.isNaN(at.getTime())) return null;
  const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((day(now) - day(at)) / DAY_MS);
  if (diffDays <= 0) return 'Diperbarui hari ini';
  if (diffDays === 1) return 'Diperbarui kemarin';
  const label = at.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  return `Diperbarui ${label}`;
}
