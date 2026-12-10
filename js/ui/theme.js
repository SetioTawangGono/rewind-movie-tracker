// Bioskop Malam Emas adalah satu arah gelap; tidak ada tema terang.
// Fungsi dipertahankan agar pemanggil lama tetap aman (no-op ke "dark").
export function initTheme() {
  document.documentElement.dataset.theme = 'dark';
}

export function toggleTheme() {
  document.documentElement.dataset.theme = 'dark';
  return 'dark';
}
