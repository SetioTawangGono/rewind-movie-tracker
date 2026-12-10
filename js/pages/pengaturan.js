import { listTitles } from '../titles.js';
import { summarize } from '../logic/stats.js';
import { formatAverageRating } from '../logic/saran.js';
import { isSoundOn, setSoundOn, playProjectorClick } from '../ui/sound.js';

const COUNTRIES = [
  ['ID', 'Indonesia'],
  ['US', 'Amerika Serikat'],
  ['GB', 'Britania Raya'],
  ['SG', 'Singapura'],
  ['MY', 'Malaysia'],
  ['AU', 'Australia'],
  ['JP', 'Jepang'],
  ['KR', 'Korea Selatan'],
];

/**
 * Pengaturan sebagai kartu anggota arsip: tiket profil, ringkasan arsip
 * dari data asli, dan catatan sumber data. Perilaku simpan dipertahankan.
 * @param {HTMLElement} main
 * @param {{getProfile: Function, updateProfile: Function, redirect: Function,
 *   listTitles?: Function}} deps
 */
export function initPengaturan(main, { getProfile, updateProfile, redirect, listTitles: listTitlesDep }) {
  main.innerHTML = `
    <div class="page-head page-head--title"><div><p class="eyebrow">Akun · Profil</p><h1>Kartu anggota <em>arsip</em></h1></div></div>
    <div class="stack stack--lg pengaturan">
      <form class="card ticket stack" id="settings-form">
        <div class="pengaturan__head">
          <div>
            <p class="eyebrow">Profil</p>
            <h2 id="pengaturan-nama">Pengaturan</h2>
          </div>
          <span class="stamp stamp--done">Anggota</span>
        </div>
        <div class="field">
          <label for="display-name">Nama tampilan</label>
          <input class="input" id="display-name" type="text" placeholder="[Nama]">
        </div>
        <div class="field">
          <label for="country">Negara tempat nonton</label>
          <select class="select" id="country">
            ${COUNTRIES.map(([code, name]) => `<option value="${code}">${name} (${code})</option>`).join('')}
          </select>
          <span class="muted">Dipakai untuk menampilkan tempat nonton.</span>
        </div>
        <div class="field">
          <label class="sound-toggle">
            <input type="checkbox" id="sound-toggle">
            <span>Efek suara</span>
          </label>
          <span class="muted">Ketuk proyektor, kertas arsip, dan denting emas yang sangat pelan di setiap aksi. Pilihan tersimpan di perangkat ini.</span>
        </div>
        <p class="form-error" id="settings-error" role="alert" hidden></p>
        <div><button class="btn" id="settings-save" type="submit">Simpan</button></div>
      </form>

      <section id="pengaturan-ringkasan" hidden>
        <div class="saran-head"><h2>Arsipmu sejauh ini</h2><span class="mono">Ringkasan</span></div>
        <div class="stats" id="pengaturan-stats"></div>
      </section>

      <section class="pengaturan__sumber">
        <div class="saran-head"><h2>Sumber data</h2><span class="mono">Catatan arsip</span></div>
        <div class="scores__row">
          <div>
            <p class="scores__src">TMDB</p>
            <p class="scores__det">Pencarian judul, poster, sinopsis, dan saran film. This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
          </div>
        </div>
        <div class="scores__row">
          <div>
            <p class="scores__src">MDBList + Zapi</p>
            <p class="scores__det">Panel Skor Lengkap di halaman detail: IMDb, Rotten Tomatoes, Metacritic, dan Letterboxd, terutama dari MDBList dengan Zapi sebagai cadangan.</p>
          </div>
        </div>
      </section>
    </div>
  `;

  const form = main.querySelector('#settings-form');
  const nameEl = main.querySelector('#display-name');
  const countryEl = main.querySelector('#country');
  const errorEl = main.querySelector('#settings-error');
  const saveBtn = main.querySelector('#settings-save');
  const namaHead = main.querySelector('#pengaturan-nama');
  const soundToggle = main.querySelector('#sound-toggle');
  if (soundToggle) {
    soundToggle.checked = isSoundOn();
    soundToggle.addEventListener('change', () => {
      setSoundOn(soundToggle.checked);
      if (soundToggle.checked) playProjectorClick();
    });
  }

  getProfile()
    .then((p) => {
      nameEl.value = p.display_name ?? '';
      if (p.display_name) namaHead.textContent = p.display_name;
      if (COUNTRIES.some(([c]) => c === p.country)) countryEl.value = p.country;
    })
    .catch((err) => {
      if (err && err.status === 401) redirect('login.html');
    });

  (listTitlesDep ?? listTitles)()
    .then((titles) => {
      const { byStatus, averageRating } = summarize(titles);
      const average = formatAverageRating(averageRating);
      const cells = [
        [titles.length, 'Judul di arsip'],
        [byStatus.selesai, 'Tamat'],
        [byStatus.sedang_ditonton, 'Sedang jalan'],
      ];
      if (average != null) cells.push([average, 'Rata-rata rating kamu']);
      main.querySelector('#pengaturan-stats').innerHTML = cells
        .map(([value, label]) => `
          <div class="stat">
            <div class="stat__value">${value}</div>
            <div class="stat__label">${label}</div>
          </div>`)
        .join('');
      main.querySelector('#pengaturan-ringkasan').hidden = false;
    })
    .catch(() => {
      // Ringkasan murni pengayaan; form pengaturan tetap jalan tanpanya.
    });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorEl.hidden = true;
    saveBtn.disabled = true;
    try {
      await updateProfile({
        display_name: nameEl.value.trim() || null,
        country: countryEl.value,
      });
      if (nameEl.value.trim()) namaHead.textContent = nameEl.value.trim();
      saveBtn.textContent = 'Tersimpan';
      setTimeout(() => { saveBtn.textContent = 'Simpan'; }, 1500);
    } catch (err) {
      if (err && err.status === 401) { redirect('login.html'); return; }
      errorEl.textContent = 'Gagal menyimpan. Coba lagi.';
      errorEl.hidden = false;
    } finally {
      saveBtn.disabled = false;
    }
  });
}
