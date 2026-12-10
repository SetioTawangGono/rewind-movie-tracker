/** @typedef {import('../js/types.js').Title} Title */

/**
 * Judul lengkap dengan nilai bawaan, agar tes cukup menimpa kolom yang diuji.
 * @param {Partial<Title>} [overrides]
 * @returns {Title}
 */
export function makeTitle(overrides = {}) {
  return {
    id: 'title-1',
    user_id: 'user-1',
    type: 'film',
    title: 'Contoh',
    year: 2020,
    poster_url: null,
    overview: null,
    genres: [],
    tmdb_id: null,
    status: 'mau_ditonton',
    rating: null,
    notes: null,
    finished_on: null,
    current_season: null,
    current_episode: null,
    total_seasons: null,
    total_episodes: null,
    availability: null,
    availability_updated_at: null,
    scores: null,
    scores_updated_at: null,
    created_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}
