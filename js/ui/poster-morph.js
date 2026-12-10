import { posterTransitionName } from '../logic/polish2.js';

/**
 * Poster morph koleksi/rel -> detail lewat View Transition lintas halaman.
 * Nama hanya dipasang pada poster yang diklik (satu nama aktif), jadi
 * tidak bentrok antar kartu. Halaman detail memasang nama yang sama
 * dari id judulnya. Reduced-motion: tidak dipasang sama sekali.
 * @param {ParentNode} root
 */
export function attachPosterMorph(root) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  root.querySelectorAll('a[href^="detail.html?id="]').forEach((link) => {
    link.addEventListener('click', () => {
      const id = new URLSearchParams(link.getAttribute('href').split('?')[1] ?? '').get('id');
      const name = posterTransitionName(id);
      const img = link.querySelector('img') ?? link.closest('[data-card]')?.querySelector('img');
      if (name && img) img.style.viewTransitionName = name;
    });
  });
}
