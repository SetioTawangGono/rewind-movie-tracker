/**
 * Urutan poster satu baris dinding hero: semua poster dengan offset per
 * baris, diulang genap sampai target sel supaya separuh baris selalu
 * menutup lebar layar saat marquee bergeser -50%.
 */
export function posterWallSequence(posters, row, targetCells = 40) {
  if (!posters?.length) return [];
  const start = (row * 3) % posters.length;
  const base = [...posters.slice(start), ...posters.slice(0, start)];
  let reps = Math.ceil(targetCells / base.length);
  if (reps % 2) reps += 1;
  return Array.from({ length: reps }, () => base).flat();
}

/** Jumlah sel per baris menurut lebar layar; mobile jauh lebih ringan. */
export function wallCellsForWidth(width) {
  return width <= 760 ? 24 : 40;
}
