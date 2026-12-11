import { isAvailabilityStale } from './logic/availability.js';

/**
 * Kembalikan cache ketersediaan bila masih segar; bila usang panggil fungsi
 * `get-availability` lalu simpan hasilnya lewat `save` (bila diberikan).
 * @param {import('./types.js').Title} t
 * @param {string} country
 * @param {(name: string, body: object) => Promise<{data?: any, error?: any}>} invoke
 * @param {Date} [now]
 * @param {((id: string, patch: object) => Promise<any>)|undefined} [save]
 * @returns {Promise<import('./types.js').Availability|null>}
 */
export async function ensureAvailability(t, country, invoke, now = new Date(), save) {
  if (!isAvailabilityStale(t, now, country)) return t.availability;
  if (t.tmdb_id == null) return null;

  let availability;
  try {
    const { data, error } = await invoke('get-availability', {
      tmdb_id: t.tmdb_id,
      type: t.type,
      country,
    });
    if (error || !data?.availability) return t.availability;
    availability = data.availability;
  } catch {
    return t.availability;
  }

  if (save) {
    try {
      await save(t.id, {
        availability,
        availability_updated_at: availability.updated_at ?? now.toISOString(),
      });
    } catch {
      // Gagal menyimpan cache tidak boleh menghilangkan hasil yang sudah didapat.
    }
  }

  return availability;
}
