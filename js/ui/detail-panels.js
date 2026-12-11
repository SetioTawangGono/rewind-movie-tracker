import { escapeHtml } from '../logic/escape.js';
import { availabilityUpdatedLabel } from '../logic/availability.js';
import {
  hasAnyScore,
  formatDecimalID,
  formatVotesID,
  formatRuntimeID,
} from '../logic/scores.js';

const KIND_LABEL = { subscription: 'Langganan', rent: 'Sewa', buy: 'Beli', free: 'Gratis' };

/* Panel bersama halaman detail arsip dan pratinjau judul belum arsip:
   skor lengkap, skor ringkas hero, ketersediaan legal. */
export function countryName(code) {
  try {
    return new Intl.DisplayNames(['id'], { type: 'region' }).of(code) || code;
  } catch {
    return code;
  }
}

/**
 * @param {HTMLElement} el
 * @param {import('../types.js').Availability|null} availability
 * @param {string} country
 * @param {string|null} updatedAt
 */
export function renderAvailability(el, availability, country, updatedAt) {
  const heading = `<h2>Tersedia di ${escapeHtml(countryName(country))}</h2>`;
  const platforms = availability?.platforms ?? [];
  const body = platforms.length
    ? `<div class="row detail__platforms">${platforms
        .map(
          (p) =>
            `<span class="chip chip--accent">${escapeHtml(p.name)} · ${escapeHtml(
              KIND_LABEL[p.kind] ?? p.kind
            )}</span>`
        )
        .join('')}</div>`
    : '<p class="muted">Belum ada info ketersediaan</p>';
  const label = availabilityUpdatedLabel(updatedAt);
  const updated = label ? `<p class="muted">${escapeHtml(label)}</p>` : '';

  el.innerHTML = heading + body + updated;
}

function scoreRow(source, detail, valueHtml, url) {
  const safeUrl = typeof url === 'string' && /^https:\/\//i.test(url.trim()) ? url.trim() : null;
  const label = safeUrl
    ? `<a class="scores__src" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(source)} ↗</a>`
    : `<span class="scores__src">${escapeHtml(source)}</span>`;
  const det = detail ? `<p class="scores__det">${escapeHtml(detail)}</p>` : '';
  return `<div class="scores__row"><div>${label}${det}</div><p class="scores__value">${valueHtml}</p></div>`;
}

/**
 * Panel Skor Lengkap: baris sumber yang kosong hilang satu-satu,
 * semua kosong berarti panel sembunyi diam-diam.
 * @param {HTMLElement} el
 * @param {import('../types.js').Scores|null} scores
 */
export function renderScores(el, scores) {
  if (!hasAnyScore(scores)) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }

  const rows = [];
  const { imdb, rottenTomatoes: rt, metacritic: mc, letterboxd: lb } = scores;

  if (imdb) {
    const parts = [];
    if (imdb.votes != null) parts.push(`${formatVotesID(imdb.votes)} vote`);
    if (imdb.runtimeMinutes != null) parts.push(formatRuntimeID(imdb.runtimeMinutes));
    rows.push(
      scoreRow('IMDb', parts.filter(Boolean).join(' · '), `${formatDecimalID(imdb.rating)}<small>/10</small>`, imdb.url),
    );
  }

  if (rt) {
    const parts = [];
    if (rt.tomatometer != null && rt.audienceScore != null) {
      parts.push(`Audience Score ${formatDecimalID(rt.audienceScore, 0)}%`);
    }
    if (rt.criticReviewCount != null) parts.push(`${formatVotesID(rt.criticReviewCount)} ulasan kritikus`);
    const value = rt.tomatometer ?? rt.audienceScore;
    const detail = rt.tomatometer == null ? ['Audience Score', ...parts].join(' · ') : parts.join(' · ');
    rows.push(scoreRow('Rotten Tomatoes', detail, `${formatDecimalID(value, 0)}<small>%</small>`, rt.url));
  }

  if (mc) {
    const parts = [];
    if (mc.metascore != null && mc.userScore != null) {
      parts.push(`Skor pengguna ${formatDecimalID(mc.userScore)}/10`);
    }
    if (mc.sentiment) parts.push(mc.sentiment);
    if (mc.metascore != null) {
      rows.push(scoreRow('Metacritic', parts.join(' · '), `${formatDecimalID(mc.metascore, 0)}<small>/100</small>`, mc.url));
    } else if (mc.userScore != null) {
      rows.push(scoreRow('Metacritic', ['Skor pengguna', ...parts].join(' · '), `${formatDecimalID(mc.userScore)}<small>/10</small>`, mc.url));
    }
  }

  if (lb) {
    const detail = lb.ratingCount != null ? `${formatVotesID(lb.ratingCount)} penilaian komunitas` : 'Rating komunitas film';
    rows.push(scoreRow('Letterboxd', detail, `${formatDecimalID(lb.rating)}<small>/5</small>`, lb.url));
  }

  const quote = rt?.consensus
    ? `<blockquote class="scores__quote"><p>“${escapeHtml(rt.consensus)}”</p><cite>— Konsensus kritikus, Rotten Tomatoes</cite></blockquote>`
    : '';

  el.hidden = false;
  el.innerHTML = `<p class="eyebrow">Penilaian dunia luar</p><h2>Skor lengkap</h2>${rows.join('')}${quote}`;
}

/** Baris skor ringkas di hero: rating kamu + dunia luar, yang kosong hilang. */
export function heroScoresHtml(scores, rating, { mine = true } = {}) {
  const items = [];
  if (mine) items.push(`<span class="hero-score hero-score--mine"><small>Rating kamu</small><b id="hero-rating-value">${rating == null ? '–' : rating}<i>/10</i></b></span>`);
  if (scores?.imdb) items.push(`<span class="hero-score"><small>IMDb</small><b>${formatDecimalID(scores.imdb.rating)}<i>/10</i></b></span>`);
  const rt = scores?.rottenTomatoes;
  if (rt && (rt.tomatometer ?? rt.audienceScore) != null) {
    items.push(`<span class="hero-score"><small>Rotten Tomatoes</small><b>${formatDecimalID(rt.tomatometer ?? rt.audienceScore, 0)}<i>%</i></b></span>`);
  }
  if (scores?.metacritic?.metascore != null) items.push(`<span class="hero-score"><small>Metacritic</small><b>${formatDecimalID(scores.metacritic.metascore, 0)}<i>/100</i></b></span>`);
  if (scores?.letterboxd) items.push(`<span class="hero-score"><small>Letterboxd</small><b>${formatDecimalID(scores.letterboxd.rating)}<i>/5</i></b></span>`);
  return items.join('');
}

