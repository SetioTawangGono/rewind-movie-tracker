import { listTitles } from '../titles.js';
import { summarize } from '../logic/stats.js';
import { formatAverageRating } from '../logic/saran.js';
import { titlesToCsv, titlesToJson } from '../logic/export.js';
import { escapeHtml } from '../logic/escape.js';
import { isSoundOn, setSoundOn, getSoundVolume, setSoundVolume, playProjectorClick } from '../ui/sound.js';
import { isReduceMotion, setReduceMotion } from '../ui/motion.js';
import { handleAuthError } from '../guard.js';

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

function download(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Pengaturan dua kolom: kiri kartu anggota arsip visual berisi nama,
 * email sesi, stempel, dan statistik ringkas; kanan formulir profil,
 * preferensi perangkat, ekspor arsip, dan sumber data.
 * @param {HTMLElement} main
 * @param {{getProfile: Function, updateProfile: Function, redirect: Function,
 *   email?: string|null, listTitles?: Function}} deps
 */
export function initPengaturan(main, { getProfile, updateProfile, redirect, email = null, listTitles: listTitlesDep }) {
  main.innerHTML = `
    <div class="page-head page-head--title"><div><p class="eyebrow">Akun · Profil</p><h1>Kartu anggota <em>arsip</em></h1></div></div>
    <div class="pengaturan">
      <aside class="member-card" aria-label="Kartu anggota arsip">
        <div class="member-card__top">
          <span class="member-card__brand">Rewind<b>.</b></span>
          <span class="stamp stamp--done">Anggota</span>
        </div>
        <p class="eyebrow">Pemilik arsip</p>
        <h2 class="member-card__name" id="pengaturan-nama">Pengaturan</h2>
        ${email ? `<p class="member-card__email">${escapeHtml(email)}</p>` : ''}
        <p class="member-card__tagline">Arsip tontonanmu, bukan daftar tontonan orang lain.</p>
        <div class="member-card__stats" id="pengaturan-stats" hidden></div>
        <div class="member-card__foot">
          <span>Arsip pribadi</span><span id="member-country">Indonesia</span>
        </div>
      </aside>

      <div class="pengaturan__main stack stack--lg">
        <form class="card ticket stack" id="settings-form">
          <div class="pengaturan__head">
            <div>
              <p class="eyebrow">Profil</p>
              <h2>Pengaturan</h2>
            </div>
          </div>
          <div class="field">
            <label for="display-name">Nama tampilan</label>
            <input class="input" id="display-name" type="text" placeholder="[Nama]" disabled>
          </div>
          <div class="field">
            <label for="country">Negara tempat nonton</label>
            <select class="select" id="country" disabled>
              ${COUNTRIES.map(([code, name]) => `<option value="${code}">${name} (${code})</option>`).join('')}
            </select>
            <span class="muted">Dipakai untuk menampilkan tempat nonton.</span>
          </div>
          <p class="form-error" id="settings-error" role="alert" hidden></p>
          <div><button class="btn" id="settings-save" type="submit" disabled>Memuat profil…</button></div>
        </form>

        <section class="card ticket stack" aria-label="Preferensi perangkat">
          <div class="pengaturan__head"><div><p class="eyebrow">Perangkat ini</p><h2>Suara &amp; animasi</h2></div></div>
          <div class="field">
            <label class="sound-toggle">
              <input type="checkbox" id="sound-toggle">
              <span>Efek suara</span>
            </label>
            <span class="muted">Ketuk proyektor, kertas arsip, dan denting emas di setiap aksi. Pilihan tersimpan di perangkat ini.</span>
          </div>
          <div class="field">
            <label for="sound-volume">Volume efek suara <span class="mono" id="sound-volume-value"></span></label>
            <input class="range" id="sound-volume" type="range" min="0" max="100" step="5">
          </div>
          <div class="field">
            <label class="sound-toggle">
              <input type="checkbox" id="motion-toggle">
              <span>Kurangi animasi</span>
            </label>
            <span class="muted">Mematikan marquee poster, transisi, dan gerakan dekoratif. Bawaannya mengikuti pengaturan sistemmu.</span>
          </div>
        </section>

        <section class="card ticket stack" aria-label="Ekspor arsip">
          <div class="pengaturan__head"><div><p class="eyebrow">Datamu, milikmu</p><h2>Ekspor arsip</h2></div></div>
          <p class="muted" id="export-note">Memuat koleksimu…</p>
          <div class="row">
            <button class="btn" id="export-json" type="button" disabled>Unduh JSON</button>
            <button class="btn btn--ghost" id="export-csv" type="button" disabled>Unduh CSV</button>
          </div>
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
    </div>
  `;

  const form = main.querySelector('#settings-form');
  const nameEl = main.querySelector('#display-name');
  const countryEl = main.querySelector('#country');
  const errorEl = main.querySelector('#settings-error');
  const saveBtn = main.querySelector('#settings-save');
  const namaHead = main.querySelector('#pengaturan-nama');
  const memberCountry = main.querySelector('#member-country');
  const soundToggle = main.querySelector('#sound-toggle');
  const volumeEl = main.querySelector('#sound-volume');
  const volumeValue = main.querySelector('#sound-volume-value');
  const motionToggle = main.querySelector('#motion-toggle');

  soundToggle.checked = isSoundOn();
  soundToggle.addEventListener('change', () => {
    setSoundOn(soundToggle.checked);
    if (soundToggle.checked) playProjectorClick();
  });

  volumeEl.value = String(getSoundVolume());
  volumeValue.textContent = `${volumeEl.value}%`;
  volumeEl.addEventListener('input', () => {
    volumeValue.textContent = `${setSoundVolume(Number(volumeEl.value))}%`;
  });
  volumeEl.addEventListener('change', () => {
    if (isSoundOn()) playProjectorClick();
  });

  motionToggle.checked = isReduceMotion();
  motionToggle.addEventListener('change', () => setReduceMotion(motionToggle.checked));

  function syncCountry() {
    const found = COUNTRIES.find(([c]) => c === countryEl.value);
    if (found && memberCountry) memberCountry.textContent = found[1];
  }
  countryEl.addEventListener('change', syncCountry);

  let profileLoaded = false;
  function loadProfile() {
    saveBtn.disabled = true;
    saveBtn.textContent = 'Memuat profil…';
    errorEl.hidden = true;
    getProfile()
      .then((p) => {
        profileLoaded = true;
        nameEl.disabled = false;
        countryEl.disabled = false;
        saveBtn.disabled = false;
        saveBtn.textContent = 'Simpan';
        nameEl.value = p.display_name ?? '';
        if (p.display_name) namaHead.textContent = p.display_name;
        if (p.country && !COUNTRIES.some(([c]) => c === p.country)) {
          // Negara tersimpan di luar daftar pendek tetap ditampilkan apa
          // adanya, tidak diam-diam berubah jadi Indonesia saat disimpan.
          const opt = document.createElement('option');
          opt.value = p.country;
          opt.textContent = `${p.country} (${p.country})`;
          countryEl.appendChild(opt);
        }
        if (p.country) countryEl.value = p.country;
        syncCountry();
        if (memberCountry && p.country && !COUNTRIES.some(([c]) => c === p.country)) {
          memberCountry.textContent = p.country;
        }
      })
      .catch((err) => {
        if (handleAuthError(err, redirect)) return;
        // Profil gagal dimuat: form tetap terkunci supaya nama/negara asli
        // tidak tertimpa nilai kosong/default tanpa sengaja.
        profileLoaded = false;
        errorEl.innerHTML = 'Profil gagal dimuat, formulir dikunci supaya datamu tidak tertimpa. <button type="button" id="profile-retry">Coba lagi</button>';
        errorEl.hidden = false;
        saveBtn.textContent = 'Profil belum termuat';
        errorEl.querySelector('#profile-retry')?.addEventListener('click', loadProfile);
      });
  }
  loadProfile();

  let titles = null;
  (listTitlesDep ?? listTitles)()
    .then((loaded) => {
      titles = loaded;
      const { byStatus, averageRating } = summarize(titles);
      const average = formatAverageRating(averageRating);
      const cells = [
        [titles.length, 'Judul di arsip'],
        [byStatus.selesai, 'Tamat'],
        [byStatus.sedang_ditonton, 'Sedang jalan'],
        [average == null ? '–' : `${average}/10`, 'Rata-rata rating'],
      ];
      const statsEl = main.querySelector('#pengaturan-stats');
      statsEl.innerHTML = cells
        .map(([value, label]) => `
          <div class="member-card__stat">
            <div class="member-card__stat-value">${value}</div>
            <div class="member-card__stat-label">${label}</div>
          </div>`)
        .join('');
      statsEl.hidden = false;
      main.querySelector('#export-note').textContent =
        `${titles.length} judul siap diekspor, lengkap dengan status, rating /10, progres, dan catatanmu.`;
      main.querySelector('#export-json').disabled = false;
      main.querySelector('#export-csv').disabled = false;
    })
    .catch(() => {
      main.querySelector('#export-note').textContent = 'Koleksi gagal dimuat, ekspor belum tersedia. Muat ulang halaman untuk mencoba lagi.';
    });

  const stamp = () => new Date().toISOString().slice(0, 10);
  main.querySelector('#export-json').addEventListener('click', () => {
    if (titles) download(`rewind-arsip-${stamp()}.json`, titlesToJson(titles), 'application/json');
  });
  main.querySelector('#export-csv').addEventListener('click', () => {
    if (titles) download(`rewind-arsip-${stamp()}.csv`, titlesToCsv(titles), 'text/csv');
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!profileLoaded) return;
    errorEl.hidden = true;
    saveBtn.disabled = true;
    try {
      await updateProfile({
        display_name: nameEl.value.trim() || null,
        country: countryEl.value,
      });
      if (nameEl.value.trim()) namaHead.textContent = nameEl.value.trim();
      syncCountry();
      saveBtn.textContent = 'Tersimpan';
      setTimeout(() => { saveBtn.textContent = 'Simpan'; }, 1500);
    } catch (err) {
      if (handleAuthError(err, redirect)) return;
      errorEl.textContent = 'Gagal menyimpan. Coba lagi.';
      errorEl.hidden = false;
    } finally {
      saveBtn.disabled = !profileLoaded;
    }
  });
}
