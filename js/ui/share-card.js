import { shareCardModel } from '../logic/polish2.js';
import { posterSrc } from '../logic/poster.js';
import { createShareCardSession } from '../logic/share-preview.js';

/**
 * Kartu arsip yang bisa dibagikan: PNG 1080x1350 via canvas.
 * Hitam, poster, judul serif, rating kamu + skor dunia luar, catatan,
 * logo Rewind. Poster CORS gagal = kartu tanpa poster tetap jadi.
 */

const W = 1080;
const H = 1350;
const GOLD = '#E4C063';
const WARM = '#F3EFE8';
const MUTED = '#A8A29E';
const BG = '#0A0A0C';

function loadPoster(src) {
  return new Promise((resolve) => {
    if (!src) { resolve(null); return; }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapText(ctx, text, maxWidth, maxLines) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length === maxLines) break;
    } else {
      line = trial;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

/**
 * Gambar kartu ke canvas baru.
 * @param {import('../types.js').Title} t
 * @param {import('../types.js').Scores|null} [scores]
 * @returns {Promise<HTMLCanvasElement>}
 */
export async function drawShareCard(t, scores, { includeNotes = false } = {}) {
  const model = shareCardModel(includeNotes ? t : { ...t, notes: '' }, scores);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);

  const poster = await loadPoster(posterSrc(t));
  const pad = 72;
  let y = pad;

  if (poster) {
    const pw = 340;
    const ph = 510;
    const px = (W - pw) / 2;
    ctx.save();
    ctx.shadowColor = 'rgba(228,192,99,0.35)';
    ctx.shadowBlur = 60;
    ctx.drawImage(poster, px, y, pw, ph);
    ctx.restore();
    ctx.strokeStyle = 'rgba(228,192,99,0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(px, y, pw, ph);
    y += ph + 44;
  } else {
    y += 120;
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = GOLD;
  ctx.font = '600 26px "IBM Plex Mono", monospace';
  ctx.fillText(model.meta.toUpperCase(), W / 2, y);
  y += 26;

  ctx.fillStyle = WARM;
  ctx.font = '700 72px Newsreader, Georgia, serif';
  const titleLines = wrapText(ctx, model.title, W - pad * 2, 2);
  for (const line of titleLines) {
    y += 76;
    ctx.fillText(line, W / 2, y);
  }
  y += 34;

  // Baris skor: label mono kiri, nilai serif emas kanan.
  const rowX = pad + 60;
  const rowW = W - (pad + 60) * 2;
  for (const row of model.rows) {
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(rowX, y);
    ctx.lineTo(rowX + rowW, y);
    ctx.stroke();
    y += 46;
    ctx.textAlign = 'left';
    ctx.fillStyle = MUTED;
    ctx.font = '600 24px "IBM Plex Mono", monospace';
    ctx.fillText(row.label.toUpperCase(), rowX, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = GOLD;
    ctx.font = '600 47px Newsreader, Georgia, serif';
    ctx.fillText(row.value, rowX + rowW, y + 6);
    y += 20;
  }

  if (model.notes) {
    y += 28;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#D6D0C4';
    ctx.font = 'italic 500 36px Newsreader, Georgia, serif';
    for (const line of wrapText(ctx, `“${model.notes}”`, W - pad * 2 - 80, 3)) {
      y += 46;
      ctx.fillText(line, W / 2, y);
    }
  }

  // Logo bawah.
  ctx.textAlign = 'center';
  ctx.fillStyle = WARM;
  ctx.font = '600 47px Newsreader, Georgia, serif';
  const logo = 'Rewind';
  const logoW = ctx.measureText(logo).width;
  ctx.fillText(logo, W / 2 - 10, H - 64);
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.arc(W / 2 - 10 + logoW / 2 + 16, H - 72, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = MUTED;
  ctx.font = '600 20px "IBM Plex Mono", monospace';
  ctx.fillText('ARSIP TONTONANMU', W / 2, H - 28);

  return canvas;
}

async function canvasBlob(canvas) {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function cardFilename(t) {
  const safeName = String(t.title ?? 'rewind').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'rewind';
  return `rewind-${safeName}.png`;
}

/**
 * Bagikan kartu: Web Share API bila bisa file, fallback unduh PNG.
 * Batal di lembar berbagi dilaporkan jujur sebagai 'cancelled'.
 * @returns {Promise<'shared'|'downloaded'|'cancelled'>}
 */
export async function shareOrDownloadCard(t, scores, opts = {}) {
  const canvas = opts.canvas ?? await drawShareCard(t, scores, opts);
  const blob = await canvasBlob(canvas);
  if (!blob) throw new Error('canvas kosong');
  const file = new File([blob], cardFilename(t), { type: 'image/png' });

  if (!opts.forceDownload && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: `Rewind · ${t.title}` });
      return 'shared';
    } catch (err) {
      if (err?.name === 'AbortError') return 'cancelled';
      // Jatuh ke unduh di bawah.
    }
  }
  downloadBlob(blob, file.name);
  return 'downloaded';
}

/**
 * Pratinjau kartu sebelum dibagikan/diunduh. Catatan pribadi TIDAK ikut
 * kecuali pengguna menyalakan toggle-nya sendiri.
 */
export async function openSharePreview(t, scores, { onResult } = {}) {
  const lastFocus = document.activeElement;
  const prevOverflow = document.body.style.overflow;
  let includeNotes = false;
  let canvas = await drawShareCard(t, scores, { includeNotes });

  const backdrop = document.createElement('div');
  backdrop.className = 'preview-backdrop share-backdrop';
  backdrop.innerHTML = `
    <div class="share-preview" role="dialog" aria-modal="true" aria-label="Pratinjau kartu bagikan">
      <button class="preview__close" type="button" aria-label="Tutup pratinjau kartu">✕</button>
      <p class="eyebrow">Kartu arsip</p>
      <h2>Pratinjau sebelum dibagikan</h2>
      <img class="share-preview__img" alt="Pratinjau kartu bagikan">
      <label class="sound-toggle share-preview__toggle">
        <input type="checkbox" data-share-notes>
        <span>Sertakan catatan pribadiku</span>
      </label>
      <p class="muted share-preview__note">Bawaan tanpa catatan. Yang kamu lihat di pratinjau ini persis yang dibagikan.</p>
      <div class="share-preview__actions">
        <button class="btn" type="button" data-share-go>Bagikan kartu</button>
        <button class="btn btn--ghost" type="button" data-share-download>Unduh PNG</button>
      </div>
    </div>`;
  document.body.appendChild(backdrop);
  document.body.style.overflow = 'hidden';
  const img = backdrop.querySelector('.share-preview__img');
  const paint = (nextCanvas) => { img.src = nextCanvas.toDataURL('image/png'); };
  paint(canvas);
  const notesToggle = backdrop.querySelector('[data-share-notes]');
  const goBtn = backdrop.querySelector('[data-share-go]');
  const downloadBtn = backdrop.querySelector('[data-share-download]');
  const session = createShareCardSession({
    draw: (nextIncludeNotes) => drawShareCard(t, scores, { includeNotes: nextIncludeNotes }),
    share: (readyCanvas, readyIncludeNotes, forceDownload) => shareOrDownloadCard(
      t, scores, { includeNotes: readyIncludeNotes, canvas: readyCanvas, forceDownload },
    ),
    initialCanvas: canvas,
    initialIncludeNotes: includeNotes,
    onPaint: paint,
    onBusy: (busy) => {
      goBtn.disabled = busy;
      downloadBtn.disabled = busy;
      notesToggle.disabled = busy;
    },
  });

  function close() {
    document.removeEventListener('keydown', onKeydown, true);
    backdrop.remove();
    document.body.style.overflow = prevOverflow;
    lastFocus?.focus?.();
  }
  function onKeydown(e) {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab') return;
    const focusables = [...backdrop.querySelectorAll('button, input')].filter((el) => !el.disabled);
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  document.addEventListener('keydown', onKeydown, true);
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
  backdrop.querySelector('.preview__close').addEventListener('click', close);
  notesToggle.addEventListener('change', (e) => {
    includeNotes = e.currentTarget.checked;
    session.setIncludeNotes(includeNotes).catch(() => onResult?.('error'));
  });
  async function act(forceDownload) {
    try {
      const result = await session.act(forceDownload);
      if (result === 'busy') return;
      canvas = session.canvas;
      if (result !== 'cancelled') close();
      onResult?.(result);
    } catch {
      onResult?.('error');
    }
  }
  goBtn.addEventListener('click', () => act(false));
  downloadBtn.addEventListener('click', () => act(true));
  goBtn.focus();
  return { close };
}
