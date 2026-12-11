import { supabase } from './supabase.js';
import { sanitizeTitlePayload } from './logic/title-payload.js';

/** @returns {Promise<import('./types.js').Title[]>} */
export async function listTitles() {
  const { data, error } = await supabase
    .from('titles')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data;
}

/** @returns {Promise<import('./types.js').Title|null>} */
export async function getTitle(id) {
  const { data, error } = await supabase.from('titles').select('*').eq('id', id).single();
  if (error) {
    if (error.code === 'PGRST116') return null;
    throw error;
  }
  return data;
}

/** @returns {Promise<{title: import('./types.js').Title|null, error: null|'duplicate'|'unknown'}>} */
export async function addTitle(m) {
  // Metadata TMDB membawa backdrop_url dkk yang tidak punya kolom di
  // titles; saring ke whitelist supaya insert tidak ditolak PostgREST.
  const { data, error } = await supabase
    .from('titles')
    .insert(sanitizeTitlePayload(m))
    .select()
    .single();
  if (error) return { title: null, error: error.code === '23505' ? 'duplicate' : 'unknown' };
  return { title: data, error: null };
}

/** @returns {Promise<import('./types.js').Title>} */
export async function updateTitle(id, patch, signal) {
  let query = supabase.from('titles').update(patch).eq('id', id);
  if (signal && typeof query.abortSignal === 'function') query = query.abortSignal(signal);
  const { data, error } = await query.select().single();
  if (error) throw error;
  return data;
}

/** @returns {Promise<void>} */
export async function deleteTitle(id, signal) {
  let query = supabase.from('titles').delete().eq('id', id);
  if (signal && typeof query.abortSignal === 'function') query = query.abortSignal(signal);
  const { error } = await query;
  if (error) throw error;
}
