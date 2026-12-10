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

export function initPengaturan(main, { getProfile, updateProfile, redirect }) {
  main.innerHTML = `
    <div class="page-head"><div><p class="eyebrow">Akun</p><h1>Pengaturan</h1></div></div>
    <form class="card ticket form-card stack" id="settings-form">
      <div class="field">
        <label for="display-name">Nama tampilan</label>
        <input class="input" id="display-name" type="text" placeholder="[Nama]">
      </div>
      <div class="field">
        <label for="country">Negara</label>
        <select class="select" id="country">
          ${COUNTRIES.map(([code, name]) => `<option value="${code}">${name} (${code})</option>`).join('')}
        </select>
        <span class="muted">Dipakai untuk menampilkan tempat nonton.</span>
      </div>
      <p class="form-error" id="settings-error" role="alert" hidden></p>
      <div><button class="btn" id="settings-save" type="submit">Simpan</button></div>
    </form>
  `;

  const form = main.querySelector('#settings-form');
  const nameEl = main.querySelector('#display-name');
  const countryEl = main.querySelector('#country');
  const errorEl = main.querySelector('#settings-error');
  const saveBtn = main.querySelector('#settings-save');

  getProfile()
    .then((p) => {
      nameEl.value = p.display_name ?? '';
      if (COUNTRIES.some(([c]) => c === p.country)) countryEl.value = p.country;
    })
    .catch((err) => {
      if (err && err.status === 401) redirect('login.html');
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
