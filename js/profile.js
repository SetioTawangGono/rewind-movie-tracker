import { supabase } from './supabase.js';
import { getProfileWith, updateProfileWith } from './logic/profile.js';

/** @returns {Promise<{display_name: string|null, country: string}>} */
export function getProfile() {
  return getProfileWith(supabase);
}

/** @param {{display_name?: string|null, country?: string}} patch */
export function updateProfile(patch) {
  return updateProfileWith(supabase, patch);
}
