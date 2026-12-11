/**
 * Tipe data bersama. Semua nilai mengikuti kolom tabel `titles` (Task 1).
 *
 * @typedef {'film'|'series'} TitleType
 * @typedef {'mau_ditonton'|'sedang_ditonton'|'selesai'|'dihentikan'} Status
 *
 * @typedef {Object} Platform
 * @property {string} name
 * @property {'subscription'|'rent'|'buy'|'free'} kind
 * @property {string|null} link
 *
 * @typedef {Object} Availability
 * @property {string} country
 * @property {Platform[]} platforms
 *
 * @typedef {Object} Scores
 * @property {{rating: number, votes: number|null, runtimeMinutes: number|null, url: string|null}|null} imdb
 * @property {{tomatometer: number|null, audienceScore: number|null, consensus: string|null, criticReviewCount: number|null, audienceReviewCount: number|null, url: string|null}|null} rottenTomatoes
 * @property {{metascore: number|null, userScore: number|null, sentiment: string|null, criticReviewCount: number|null, url: string|null}|null} metacritic
 * @property {{rating: number, ratingCount: number|null, url: string|null}|null} letterboxd
 *
 * @typedef {Object} Title
 * @property {string} id
 * @property {string} user_id
 * @property {TitleType} type
 * @property {string} title
 * @property {number|null} year
 * @property {string|null} poster_url
 * @property {string|null} overview
 * @property {string[]} genres
 * @property {number|null} tmdb_id
 * @property {Status} status
 * @property {number|null} rating
 * @property {string|null} notes
 * @property {string|null} finished_on
 * @property {number|null} current_season
 * @property {number|null} current_episode
 * @property {number|null} total_seasons
 * @property {number|null} total_episodes
 * @property {Availability|null} availability
 * @property {string|null} availability_updated_at
 * @property {Scores|null} [scores]
 * @property {string|null} [scores_updated_at]
 * @property {string} created_at
 * @property {string|null} [updated_at] ada setelah migrasi 0004
 *
 * @typedef {Omit<Title, 'id'|'user_id'|'created_at'|'availability'|'availability_updated_at'|'scores'|'scores_updated_at'>} NewTitle
 *
 * @typedef {Object} Filters
 * @property {TitleType} [type]
 * @property {Status} [status]
 * @property {string} [genre]
 * @property {number} [year]
 * @property {number} [minRating]
 * @property {string} [query]
 */

export {};
