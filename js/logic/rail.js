/**
 * Logic murni rel horizontal desktop: terjemahan roda mouse,
 * ambang drag, dan tepi rel. Dipakai js/rail.js.
 */

export const RAIL_DRAG_THRESHOLD = 6;

/** Drag dianggap geser (bukan klik) setelah melewati ambang px. */
export function isDragExceeded(dx, threshold = RAIL_DRAG_THRESHOLD) {
  return Number.isFinite(dx) && Math.abs(dx) > threshold;
}

/**
 * Keadaan tepi rel: masih bisa geser ke kiri/kanan?
 * Toleransi 1px untuk pembulatan scrollLeft.
 * @param {{scrollLeft: number, scrollWidth: number, clientWidth: number}} m
 */
export function railEdges({ scrollLeft, scrollWidth, clientWidth }) {
  const max = Math.max(0, scrollWidth - clientWidth);
  return {
    canPrev: scrollLeft > 1,
    canNext: scrollLeft < max - 1,
    max,
  };
}

/**
 * Berapa px rel digeser dari event roda mouse.
 * 0 berarti jangan cegat: roda horizontal/trackpad native,
 * atau rel sudah mentok di arah itu (halaman scroll normal).
 * @param {{deltaX: number, deltaY: number, deltaMode?: number,
 *          scrollLeft: number, scrollWidth: number, clientWidth: number}} e
 * @returns {number}
 */
export function wheelScrollAmount(e) {
  const { deltaX = 0, deltaY = 0, deltaMode = 0 } = e;
  if (!Number.isFinite(deltaY) || deltaY === 0) return 0;
  // Gerak horizontal dominan = trackpad, biarkan native.
  if (Math.abs(deltaX) > Math.abs(deltaY)) return 0;
  const unit = deltaMode === 1 ? 16 : deltaMode === 2 ? e.clientWidth : 1;
  const amount = deltaY * unit;
  const { canPrev, canNext } = railEdges(e);
  if (amount > 0 && !canNext) return 0;
  if (amount < 0 && !canPrev) return 0;
  return amount;
}
