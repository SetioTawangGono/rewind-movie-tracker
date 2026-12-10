// Arsip Kertas adalah satu arah terang; tidak ada tema gelap lagi.
// Fungsi dipertahankan agar pemanggil lama tetap aman (no-op ke "light").
export function initTheme() {
  document.documentElement.dataset.theme = 'light';
}

export function toggleTheme() {
  document.documentElement.dataset.theme = 'light';
  return 'light';
}
