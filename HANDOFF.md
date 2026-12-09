# HANDOFF — Rombak UI Rewind (Warna Bebas Terkendali)

> Satu-satunya sumber status. Diperbarui setiap selesai 1 fase / 1 halaman.
> Branch kerja: `feat/ui-revamp-warna`

---

## 1. Status Fase

| Fase | Nama | Status |
|------|------|--------|
| 0 | Fondasi | Selesai (terverifikasi) |
| 1 | Audit + Kunci Spesifikasi | Selesai (disetujui `SETUJUI FASE 1`) |
| 2 | Eksekusi per halaman | Selesai — 5 halaman + gerbang penutup |
| 3 | QA mandiri | Belum mulai |
| 4 | Laporan akhir | Belum mulai |

---

## 2. Ringkasan Selesai

- Akses GitHub terverifikasi: `gh` v2.46.0, login sebagai `SetioTawangGono` (fine-grained PAT: Contents R/W + Pull requests R/W).
- Repo diklone ke sandbox: `/root/rewind-movie-tracker` (vanilla HTML/CSS/JS + Supabase + TMDB, bukan React).
- **PR #1 (`fix/rewind-polish`) di-merge ke `main`** → merge commit `02088f3`. (Alasan: menyelesaikan Fase 0 sesuai arahan pemilik; PR ini menambah `js/logic/genres.js` + 2 test.)
- **PR #2 (`feat/ui-refresh`) TER-MERGE, tetapi ke base-nya sendiri (`fix/rewind-polish`), BUKAN ke `main`.** Merge commit `fb8548b` (parent: `1c3cabe` + `4ba0ba7`).
- **UI refresh PR #2 akhirnya MASUK `main` lewat PR #4** (`feat/ui-refresh-to-main`), dengan pendekatan **branch bersih 8-file UI** (tanpa README). Merge commit `1600463`. Files changed PR #4 = persis 8 file UI: `css/components.css`, `detail.html`, `index.html`, `js/pages/dashboard.js`, `js/pages/detail.js`, `js/pages/koleksi.js`, `js/ui/grid.js`, `login.html`.
- **PR #3 (`fix/rewind-polish → main`) DITUTUP** (tidak di-merge): membawa noise README yang tidak diinginkan; digantikan PR #4.
- Branch kerja `feat/ui-revamp-warna` dibuat dari `main` @ `02088f3`, lalu **disinkronkan ke `main` @ `1600463`** (merge commit `c1405a2`, merge commit, bukan rebase). `HANDOFF.md` dijaga utuh.

**KONDISI AKTUAL (terverifikasi):**
- `main` tips = `160046376eed78804c71cfad72664c5d465e912c` (`1600463`). Test = 89/89, fail 0.
- `feat/ui-revamp-warna` tips = `c1405a2` (sinkron ke main baru). Test = 89/89, fail 0. Isi kode masih = main (belum ada rombakan).
- Branch lain: `fix/rewind-polish`, `feat/ui-refresh`, `feat/ui-refresh-to-main`.

---

## 3. Keputusan Desain Terkunci

### 3A. Sistem desain milik pemilik (berlaku penuh — ditulis ulang apa adanya)

- **Arah: WARNA BEBAS TERKENDALI.** Poster/backdrop film **FULL COLOR** selalu, tanpa grayscale. Kerangka UI netral hitam/abu/putih. **Palet lama dark green/sage/cream DIBATALKAN total.**
- **CSS variables:**
  - `--ink #0A0A0A`, `--coal #131315`, `--panel #1A1A1C`, `--line #26262A`
  - `--grey-600 #3A3A3E`, `--grey-400 #6E6E73`, `--grey-300 #A1A1A6`
  - `--paper #F5F5F4`, `--white #FFFFFF`, `--paper-bg #FAFAF8` (hemat)
  - `--accent #EAB308`
- **Amber `#EAB308` HANYA di 4 tempat:** (1) nomor urut katalog 001/002/003, (2) garis bawah menu/tab aktif, (3) titik status, (4) isi progress bar "Lanjut nonton". **Dilarang** amber untuk teks body/heading/label, **dilarang** aksen kedua, **dilarang** tombol warna-warni.
- **Tipografi:** Archivo 700–900 untuk heading; JetBrains Mono uppercase kecil untuk label metadata; Inter untuk body. Hierarki dari ukuran/bobot, bukan warna. Kontras teks minimal WCAG AA.
- **Bentuk:** radius 4px poster, 2px tombol/label, shadow minim, pemisah garis 1px `--line`, layout asimetris bukan serba tengah, poster `aspect-ratio 2:3` `object-fit: cover`.
- **ANTI AI SLOP — dilarang:** gradasi apapun, glassmorphism, ikon emoji, glow neon, hero tengah + 3 kartu generik, bento generik, copy klise SaaS. **Efek yang BOLEH** (hormati `prefers-reduced-motion`): reveal judul per baris 600ms sekali jalan; hover/tap poster scale maks 1.03; SATU marquee strip genre di landing; CountUp statistik dashboard; garis progres scroll vertikal putih di detail; hover link Underline To Background.
- **Arah per halaman:**
  - **Landing:** hero asimetris judul raksasa rata kiri (pakai teks judul yang SUDAH ADA) + poster full color offset + marquee + list "Terakhir ditambahkan" bergaris dengan nomor urut amber.
  - **Dashboard:** sapaan mono + statistik CountUp + "Lanjut nonton" list bergaris dengan progress bar amber.
  - **Koleksi:** grid rapat katalog poster full color + label mono `JUDUL - TAHUN - GENRE - STATUS` + tab filter bergaris bawah amber saat aktif.
  - **Detail:** backdrop full color + overlay hitam solid 55% + grain; rating angka besar putih; blok "Tersedia di Indonesia" panel putih solid teks hitam.
  - **Login:** split asimetris — kiri hitam wordmark besar + poster full color, kanan form underline + tombol putih solid teks hitam.

### 3B. Spesifikasi terkunci oleh Fase 1 (untuk hal yang belum tetap)

Keputusan berikut konsisten dengan sistem di 3A — tidak membuat arah baru.

**1. Skala spacing (satu skala, preferensi 4px):**
`--sp-1 = 4px`, `--sp-2 = 8px`, `--sp-3 = 12px`, `--sp-4 = 16px`, `--sp-5 = 24px`, `--sp-6 = 32px`, `--sp-7 = 48px`, `--sp-8 = 64px`, `--sp-9 = 96px`.
- Jarak antar-elemen rapat (kartu→label): 4–8px. Jarak dalam panel: 16–24px. Jarak antar-seksi: 48–96px. Padding konten halaman: 16px (mobile) → 32–40px (desktop).
- Menggantikan nilai acak yang ada (`--gap: 16px`, `--space: 24px`) dengan skala ini; nilai lama dipetakan ke `--sp-4`/`--sp-5`.

**2. Ukuran judul (heading) per breakpoint 360 / 768 / 1280:**
| Elemen | 360px | 768px | 1280px |
|--------|-------|-------|--------|
| h1 heading halaman | 28px | 36px | 40px |
| h1 hero landing (judul raksasa, rata kiri) | 36px | 64px | 88px |
| h2 seksi | 20px | 24px | 28px |
| h3 / judul kartu | 16px | 17px | 18px |
| wordmark login/detail besar | 32px | 48px | 64px |
- Bobot Archivo 800–900 untuk hero & h1; 700 untuk h2/h3. `line-height` heading 1.1 (hero 1.0). Tidak pakai `clamp()` untuk hero (nilai diskret per breakpoint).

**3. Perilaku marquee genre di mobile:**
- Desktop (≥768px): strip horizontal, teks JetBrains Mono uppercase, kecepatan konstan 40–60 detik/loop, duplikat konten agar loop mulus.
- Mobile (<768px): tetap satu strip, **kecepatan lebih lambat** (55–70 detik/loop) agar tidak memicu motion sickness; tinggi strip 40px; `overflow: hidden`.
- **`prefers-reduced-motion: reduce`:** marquee **berhenti total** (`animation: none`), menjadi baris statis yang bisa di-scroll horizontal manual (`overflow-x: auto`). Teks tetap mono uppercase.

**4. Ukuran poster & grid per breakpoint:**
| Konteks | 360px | 768px | 1280px |
|---------|-------|-------|--------|
| Grid koleksi (min lebar kolom) | 2 kolom, `minmax(140px,1fr)` | `minmax(170px,1fr)` | `minmax(200px,1fr)` |
| Gap grid | 12px | 16px | 20px |
| Poster detail (kolom kiri) | maks 220px (1 kolom) | 260px | 320px |
| Gambar "Lanjut nonton" (thumbnail) | 44px lebar | 54px | 60px |
| Poster landing (offset hero) | maks 200px | 280px | 360px |
- Semua poster `aspect-ratio: 2/3`, `object-fit: cover`, radius 4px.

**5. Tinggi target sentuh (touch target) minimal:**
- Tombol, tautan nav, tab, chip filter, rating pill: **minimal 44px** tinggi (dan 44px lebar untuk kontrol bulat/pill).
- Jarak antar target sentuh minimal 8px. Nav sidebar item & menu mobile minimal 48px tinggi.
- Menggantikan nilai lama `.rating-pill` 44px (sudah pas, dipertahankan), `.filter-chip` 40px → **naik ke 44px**, `.continue-card .btn` 40px → **naik ke 44px**.

### 3C. Catatan terkunci saat `SETUJUI FASE 1` (mengikat untuk Fase 2)

1. **CountUp** diterima **khusus strip statistik landing** saja. Selain dashboard + strip landing, **tidak ada CountUp di tempat lain** (mis. tidak di koleksi/detail/login).
2. **Grid koleksi:** `minmax(200px)` = aturan **desktop**. Di lebar **360px wajib 2 kolom minimal 140px, tanpa scroll horizontal**. Kalau dua aturan bentrok, **aturan mobile yang menang**.
3. **Titik status amber berlaku untuk SEMUA status.** Pembeda antar status = **label teks mono-nya**, bukan warna titik. **Dilarang membuat titik warna lain.**
4. **[UTANG TEKNIS — WAJIB DILUNASI]** Alias jembatan `--c-*` (di `tokens.css`) bersifat **sementara**. Setelah halaman terakhir (**login**) selesai dimigrasi, alias itu **WAJIB dihapus dari `tokens.css` sebelum Fase 3**. Laporan akhir Fase 2 **harus membuktikan `grep` pemakaian `--c-` di seluruh CSS sudah bersih** (0 hasil).
5. **[PENGECUALIAN RESMI — A11Y]** **Focus ring amber** (`:focus-visible { outline: 2px solid var(--accent) }`) diterima sebagai **pengecualian fungsional aksesibilitas**, **bukan** tempat amber dekoratif baru. Audit anti-slop Fase 3 **tidak menghitungnya sebagai pelanggaran**. Amber focus ring **tidak boleh melebar** ke outline/hover lain.

---

## 3D. GERBANG PENUTUP FASE 2 — SELESAI

Semua 5 item penutup dikerjakan dalam 1 commit kode (lihat bagian 6/riwayat).

| # | Item | Status | Bukti |
|---|------|--------|-------|
| 1 | `shell.js` menu aktif garis bawah amber | SELESAI | `components.css`: `.nav-link[aria-current='page'] { color: var(--paper); border-bottom-color: var(--accent); }` (background lama dihapus) |
| 2 | Migrasi `.btn` global `components.css` | SELESAI | `.btn { background: var(--white); color: var(--ink); font-family: var(--font-heading); font-weight: 700 }`; hover `filter:none; opacity:.9`. Blok `[data-theme='light'] .btn:hover` dihapus |
| 3 | Hapus alias `--c-*` | SELESAI | `grep "var(--c-"` seluruh kode = **0**; alias di `tokens.css` dihapus. Pemakaian tersisa di `components.css` (14) + `tambah.html` (1) dimigrasi ke token baru lebih dulu |
| 4 | `no-poster.svg` netral | SELESAI | Hex sage hilang; kini bg `#1A1A1C` + label mono `#6E6E73` |
| 5 | Buang `saturate(1.05)` backdrop detail | SELESAI | `grep saturate` = **0** |

Tambahan bersih-bersih (konsekuensi wajar, bukan arah baru):
- `[data-theme='light']` seluruhnya dihapus dari `components.css` (2 sisa blok) → satu kerangka netral.
- Warna bata `#B23B3B` (chip--done / filter-chip selesai) dihapus → netral.
- `.chip--accent`, `.chip--watching/plan/done`, `.filter-chip` status → netral (titik/label pembeda, bukan warna).

**Catatan `.btn` override per halaman (keputusan konservatif, sesuai instruksi "kalau ragu biarkan"):**
Setelah `.btn` global jadi putih solid, override `.btn` di landing/dashboard/koleksi/detail/login **terbukti identik persis** dengan global baru (bandingkan token: `--border === --line`, `--text === --paper`, jadi `.btn--ghost` global = override). Secara teori boleh dihapus, **tetapi DIBIARKAN** agar tidak menanggung risiko regresi spesifisitas demi bersih-bersih. Bisa dihapus kapan saja bila diinginkan. **Tidak dihitung sebagai pelanggaran Fase 3.**

---

## 4. TABEL AUDIT FASE 1 (5 halaman)

> Temuan = inkonsistensi kode sekarang vs sistem desain 3A. **DICATAT, bukan diperbaiki** di fase ini.

### Ringkasan temuan global (berlaku lintas halaman)
1. **Palet lama masih hidup di seluruh CSS.** `css/tokens.css` masih mendefinisikan `--c-900/#0F2A1D` (dark green), `--c-700/#375534`, `--c-500/#6B9071` (sage), `--c-300/#AEC3B0`, `--c-100/#E3EED4` (cream). Variabel baru (`--ink/--coal/--panel/--line/--grey-*/--paper/--accent #EAB308`) **belum ada sama sekali**. `--accent` lama = `--c-100` (cream), bukan amber.
2. **Dua mode tema (dark + `[data-theme='light']`).** Sistem baru = satu kerangka netral hitam/abu/putih; blok `[data-theme='light']` di `tokens.css` + `components.css` perlu dibatalkan/disederhanakan.
3. **Gradasi & efek yang dilarang masih ada:** `.landing__visual::after` (linear-gradient), `.detail` (linear-gradient 165deg), `.auth-collage__tile` (5× linear-gradient). Semua melanggar larangan "gradasi apapun".
4. **Font masih `system-ui`,** belum Archivo/JetBrains Mono/Inter. Ikon fitur landing pakai SVG outline generik (bukan emoji, jadi relatif aman, tapi arahnya ke bento 3-kartu generik).
5. **Radius lama** 12px/20px (`--radius`/`--radius-lg`) vs target 4px poster / 2px tombol.
6. **Focus ring** masih `2px solid var(--c-500)` (sage) — harus jadi netral putih/aksen netral, bukan sage.

### Tabel per halaman

| Halaman | Inkonsistensi | Masalah Mobile | Rencana (maks 5, spesifik file/komponen) |
|---------|---------------|----------------|-------------------------------------------|
| **Landing** (`index.html`) | 1. Hero **rata tengah** (`text-align:center`) — arah baru wajib asimetris rata kiri. 2. Hero pakai `<img src="design/03-Dashboard.png">` + `linear-gradient` overlay (dilarang). 3. `landing__features` = 3 kartu generik (bento generik, dilarang). 4. Statistik statis hardcoded (48/31/4) — belum CountUp. 5. Tema sage (`--c-500`, `--c-900`) di ikon & overlay. | 1. `landing__features` jatuh ke 1 kolom <800px (stacking monoton). 2. `landing__stats` jadi 1 kolom <640px + layout baseline aneh. 3. Hero visual img bisa terlalu tinggi/penuh di 360px. 4. Tidak ada marquee. 5. Tombol hero bisa sempit saat 360px. | 1. Ganti hero: hapus `text-align:center`, buat `.landing__hero` grid 2 kolom (teks kiri raksasa + poster offset) pakai teks judul yang sudah ada. 2. Hapus `.landing__visual::after` gradasi; ganti poster full color offset tanpa overlay. 3. Ganti `landing__features` 3-kartu jadi: SATU marquee strip genre + list "Terakhir ditambahkan" bergaris + nomor urut amber. 4. Tambah CountUp pada `.stat__value` (hormati reduced-motion). 5. Set `--accent` amber untuk nomor urut & garis; ikon/sage dihapus. |
| **Dashboard** (`dashboard.html` + `js/pages/dashboard.js`) | 1. `<h1>Halo, ${name}</h1>` pakai font body (belum mono untuk sapaan). 2. Statistik `.stat` statis, belum CountUp. 3. "Lanjut nonton" = `.continue-card` kartu, belum list bergaris + **progress bar amber**. 4. "Baru ditambahkan" pakai `<table>` polos (belum list bergaris + nomor urut amber). 5. Warna chip status sage/cream/bata (`chip--watching/plan/done`). | 1. `.stats` 4→2 kolom <900px, 1 kolom <480px (bisa jadi terlalu tinggi). 2. `continue-card` tombol "Lanjut" 40px (<44px target). 3. Sapaan + tombol "+ Tambah judul" wrap tidak rapi (`page-head` flex-wrap). 4. Tabel horizontal sempit di 360px. 5. Header sapaan belum mono. | 1. Sapaan jadi label mono uppercase + nama besar (Archivo). 2. `.stat__value` pakai CountUp. 3. Ubah `continueCard()` (dashboard.js) dari kartu → baris list bergaris (`border-bottom: 1px --line`) dengan progress bar amber (isi dari `formatProgress`). 4. `latestTable()` ganti `<table>` → daftar baris bergaris + nomor urut amber (001…). 5. Chip status → titik status amber/netral sesuai 4-tempat-amber. |
| **Koleksi** (`koleksi.html` + `js/pages/koleksi.js` + `js/ui/grid.js`) | 1. Grid `auto-fill minmax(190px)` belum rapat katalog (target 200px desktop / 2 kolom 140px mobile). 2. Label kartu cuma judul+tahun+rating+chip status; belum format mono `JUDUL - TAHUN - GENRE - STATUS`. 3. Filter: `.segment` (999px pill) + `.filter-chip` pill, bukan **tab bergaris bawah amber**. 4. Chip status warna-warni (sage/bata) — dilarang aksen kedua. 5. Hover poster `translateY(-4px) + box-shadow + brightness` — arah baru hanya `scale ≤1.03`. | 1. Grid min 140px tapi gap 16px → poster bisa <135px terasa sesak di 360px. 2. `.filter-chip` 40px (<44px target). 3. Baris filter banyak (q, segment, chips, 3 select) menumpuk di mobile. 4. `.select` full-width bikin baris panjang. 5. Tombol "+ Tambah judul" menumpuk dengan judul. | 1. `poster-grid` (grid.js.css) → `minmax(200px,1fr)` desktop, `repeat(2,1fr)` mobile 360px, gap 12–20px per breakpoint. 2. Kartu (`card()` di grid.js): tambah baris label mono `judul - tahun - genre - status`, nomor urut amber opsional. 3. Ganti `.segment` + `.filter-chip` (koleksi) jadi tab bar bergaris bawah amber saat aktif. 4. Chip status → titik + label mono netral (amber hanya titik). 5. Hover poster → `transform: scale(1.03)` saja, tanpa shadow/brightness. |
| **Detail** (`detail.html` + `js/pages/detail.js`) | 1. `.detail` pakai `linear-gradient(165deg, sage…)` (gradasi dilarang). 2. Belum ada **backdrop full color + overlay hitam solid 55% + grain**; sekarang cuma poster + kolom. 3. Blok "Tersedia" = `.chip chip--accent` (cream sage), belum **panel putih solid teks hitam**. 4. Rating besar pakai `--text` biasa, belum dipastikan putih murni & label mono. 5. `.btn--danger` bata + chip jenis/genre pakai `chip--accent` (cream) → aksen kedua. | 1. `.detail` 1 kolom <720px; poster `max-width:320px` (di 360px penuh, ok tapi belum ditata katalog). 2. `.detail__rating-big-value` 44→36px (masih besar, cek kontras). 3. Rating pill 10 biji wrap berantakan di 360px. 4. Baris `detail__progress` (season/episode) sempit. 5. Tombol Simpan/Hapus + toast wrap. | 1. Hapus gradasi `.detail`; tambah backdrop full color + `overlay rgba(0,0,0,0.55)` solid + grain (CSS). 2. Blok `renderAvailability()` (detail.js): ubah jadi panel `--white` solid teks `--ink`. 3. `.detail__rating-big-value` → putih murni, label mono uppercase. 4. Gen/cjenis chip → netral mono; hapus `chip--accent` cream. 5. Tambah garis progres scroll vertikal putih (efek diizinkan, hormati reduced-motion). |
| **Login** (`login.html`) | 1. Layout **tengah** (`.auth-wrap` flex center, `.auth-card` max 420px) — arah baru **split asimetris** kiri/kanan. 2. `.auth-collage` = 5 tile `linear-gradient` (gradasi dilarang). 3. Tombol submit `.btn` pakai `--accent` (cream/sage), belum **putih solid teks hitam**. 4. Form pakai `.input` box, belum gaya **underline**. 5. Wordmark kecil (20px), belum besar di panel kiri hitam. | 1. Collage 5 tile → 4 lalu 5 disembunyikan <640px (juga turunkan opacity) — belum jadi split mobile rapi. 2. `.auth-card h1` 28px; field & tombol full-width (ok, tapi belum target sentuh pastikan 44px). 3. Tile posisi absolut bisa menabrak form di 360px. 4. Tabs Masuk/Daftar (`.segment` pill) belum garis bawah amber. 5. Tidak ada panel kiri di mobile. | 1. Ubah `.auth-wrap` → grid split asimetris: kiri hitam (`--ink`) wordmark besar + poster full color, kanan form. 2. Hapus `.auth-collage` (5 gradasi) → poster full color asli 1–2 buah. 3. Tombol submit → `--white` solid teks `--ink`. 4. `.input` → gaya underline (`border-bottom: 1px --line`, radius 0). 5. Tabs Masuk/Daftar → tab bergaris bawah amber; di mobile panel kiri jadi header ramping di atas form. |

---

## 5. Perintah Test + Hasil Test Terakhir

**Perintah test (dari README + package.json):**
```
npm test
```
Yaitu `node --test`, tanpa jaringan. Runtime: Node v22.22.1, npm 9.2.0.

**Catatan:** test pgTAP (`supabase db reset && supabase test db`) butuh Docker + Supabase CLI — belum diverifikasi tersedia di sandbox; bukan test utama.

**Riwayat hasil:**

| Waktu | Kondisi | Hasil |
|-------|---------|-------|
| Fase 0 awal | `main` @ `12f3d14` (sebelum merge) | **87 lulus, 0 gagal** |
| Setelah merge PR #1 | `main` @ `02088f3` | **89 lulus, 0 gagal** |
| Setelah merge PR #2 (nyasar) | `main` @ `02088f3` (tidak berubah) | **89 lulus, 0 gagal** |
| Setelah merge PR #4 (UI ke main) | `main` @ `1600463` | **89 lulus, 0 gagal** |
| Setelah sinkron branch kerja | `feat/ui-revamp-warna` @ `c1405a2` | **89 lulus, 0 gagal** |

Test terakhir yang dijalankan: **89/89 lulus** (pada `feat/ui-revamp-warna` @ `c1405a2`, Fase 1).

---

## 6. Masalah Terbuka

1. **[SELESAI]** PR #2 tidak masuk `main` — diselesaikan via PR #4 (branch bersih 8-file UI). `main` kini `1600463`.
2. **[BELUM DIVERIFIKASI]** Ketersediaan browser headless di sandbox (Chrome/Firefox/Playwright/Puppeteer) untuk Fase 3 — belum dicek. Akan dicek di awal Fase 3; jika tidak tersedia, berhenti dan lapor (tanpa install tanpa izin).
3. **[CATATAN ANGKA]** Baseline brief menyebut 89/89; hasil aktual sebelum PR #1 = 87/87, setelah PR #1 = 89/89 (selisih 2 dari `test/logic/genres.test.js`). Tidak ada paksaan angka.
4. **[TEMUAN FASE 1]** Seluruh kode UI masih memakai palet lama (dark green/sage/cream) dan belum ada variabel/tipografi baru. Rombakan penuh belum dimulai (sesuai larangan Fase 1). Tabel audit di bagian 4 memetakan semua ini per halaman.
5. **[PERLU KEPUTUSAN FASE 2]** Validasi browser (poin 2) dan pemetaan token lama→baru (`--c-*` → `--ink/--coal/...`) sebaiknya dikerjakan di awal Fase 2; menunggu `SETUJUI FASE 1`.

---

## 7. Langkah Berikutnya + Persetujuan yang Ditunggu

**Menunggu: `SETUJUI FASE 1`**

Setelah disetujui, Fase 2 (Eksekusi per halaman) akan:
- Memetakan token lama `--c-*` → variabel baru `--ink/--coal/--panel/--line/--grey-*/--paper/--accent` di `css/tokens.css` (membatalkan palet sage/cream).
- Mengeksekusi rombakan per halaman sesuai tabel audit (landing → dashboard → koleksi → detail → login), mengerjakan 1 halaman lalu berhenti untuk persetujuan.
- Menerapkan spek terkunci 3B (spacing, judul, marquee, poster/grid, touch target).
- Tidak menyentuh alur login/TMDB/data user/fitur yang sudah jalan; tidak install library; tidak commit ke `main`.

**Catatan gerbang:** Pekerjaan tidak melewati gerbang fase tanpa balasan persis `SETUJUI FASE [nomor]` dari pemilik. Merge ke `main` dan deploy = keputusan pemilik, tidak dilakukan agen.

---

## Perubahan Repo Selama Fase 0 (oleh agen)

- Merge PR #1 ke `main` (merge commit `02088f3`).
- Merge PR #2 (merge commit `fb8548b`, masuk ke `fix/rewind-polish`, bukan `main`).
- Pembuatan branch `feat/ui-revamp-warna` dari `main` @ `02088f3`.
- Pembuatan file `HANDOFF.md` ini.

Tidak ada perubahan kode halaman/CSS yang dilakukan pada fase ini.

## Perubahan Repo Selama Fase 1 (oleh agen)

- **PR #3 ditutup** (tidak di-merge) — noise README.
- **PR #4 dibuka + di-merge ke `main`** (merge commit `1600463`) — UI refresh 8 file dari PR #2, tanpa README.
- **Branch `feat/ui-revamp-warna` disinkronkan** ke `main` @ `1600463` (merge commit `c1405a2`).
- **`HANDOFF.md` diperbarui** dengan tabel audit Fase 1 + spesifikasi terkunci.

**Hanya `HANDOFF.md` yang diubah pada Fase 1.** Tidak ada file HTML/CSS/JS yang disentuh di fase ini. Commit Fase 1: `docs: audit fase 1 + spesifikasi terkunci`.
