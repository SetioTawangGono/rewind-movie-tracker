/** Profil pengguna: baca, buat sendiri bila barisnya belum ada, update jujur. */

function displayNameFromMetadata(user) {
  const meta = user?.user_metadata ?? {};
  for (const key of ['display_name', 'full_name', 'name']) {
    const value = typeof meta[key] === 'string' ? meta[key].trim() : '';
    if (value) return value;
  }
  return null;
}

async function readProfile(client, userId) {
  const { data, error } = await client
    .from('profiles')
    .select('display_name,country')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  return data ?? null;
}

/**
 * Baris profil seharusnya dibuat trigger saat pendaftaran, tapi user lama
 * bisa tidak punya baris (trigger belum ada / gagal). .single() lama melempar
 * error untuk kasus itu dan Pengaturan terkunci. Sekarang: baca dengan
 * maybeSingle, bila kosong buat baris sendiri (policy insert own mengizinkan),
 * dan bila insert balapan dengan trigger (23505) baca ulang baris pemenangnya.
 * @returns {Promise<{display_name: string|null, country: string}>}
 */
export async function getProfileWith(client) {
  const { data: { user }, error: userError } = await client.auth.getUser();
  if (userError) throw userError;
  if (!user) throw new Error('Sesi tidak ditemukan');

  const existing = await readProfile(client, user.id);
  if (existing) return existing;

  const { data, error } = await client
    .from('profiles')
    .insert({ id: user.id, display_name: displayNameFromMetadata(user), country: 'ID' })
    .select('display_name,country')
    .single();
  if (!error) return data;
  if (error.code === '23505') {
    const winner = await readProfile(client, user.id);
    if (winner) return winner;
  }
  throw error;
}

/** @param {{display_name?: string|null, country?: string}} patch */
export async function updateProfileWith(client, patch) {
  const { data: { user } } = await client.auth.getUser();
  if (!user) throw new Error('Sesi tidak ditemukan');
  const { data, error } = await client
    .from('profiles')
    .update(patch)
    .eq('id', user.id)
    .select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('Profil tidak ditemukan, tidak ada yang tersimpan');
}
