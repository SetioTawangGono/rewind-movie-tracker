# 🎬 Rewind

**Catat semua yang kamu tonton.** Rewind adalah pelacak film dan series pribadi: simpan judul yang mau ditonton, lacak progres season dan episode, beri rating, dan lihat di mana judul itu bisa ditonton di Indonesia.

🌐 **Live:** https://rewind-tracker.vercel.app/

## 🎨 Arah desain: Bioskop Malam Emas

Hitam elegan sinematik (`#0A0A0C`), putih hangat, emas `#E4C063` sebagai
satu-satunya aksen, font Fraunces + Archivo + IBM Plex Mono. Navbar kaca
transparan (blur + saturate), stempel status outline emas, poster jadi
bintang utama: landing hero dinding poster bergerak + strip "Sedang Tayang
Minggu Ini" top-10, dashboard rel poster sedang jalan, detail hero backdrop
film yang melebur ke hitam. Interaksi reaktif: stepper season/episode bebas
ratusan, tombol +1 episode optimistic dengan toast Urungkan, chip status
sekali klik, bintang rating. Sistem gerak 150/250/400ms hanya
transform/opacity dan menghormati `prefers-reduced-motion`.

## ✨ Fitur

- **Koleksi berposter** — judul, status, rating, dan catatan dalam satu koleksi
- **Lanjut nonton** — lacak season dan episode supaya gampang lanjutin series
- **Tersedia di mana?** — cek ketersediaan streaming (langganan, sewa, beli) di Indonesia
- **Cari dari TMDB** — tambah judul langsung dari database TMDB, atau isi manual
- **Saran film** — halaman Tambah menampilkan trending TMDB minggu ini dan rekomendasi dari judul koleksimu (lihat aktivasi di bawah)
- **Rating 1–10** — plus catatan pribadi di tiap judul
- **Panel Skor Lengkap** — skor IMDb, Rotten Tomatoes, Metacritic, dan Letterboxd di halaman detail (via MDBList, Zapi cadangan; lihat aktivasi di bawah)
- **Akun pribadi** — daftar dan masuk dengan email, datamu terpisah per akun

## 🛠️ Teknologi

- HTML, CSS, dan JavaScript biasa (ES modules, tanpa build step)
- [Supabase](https://supabase.com) — Auth dan database (Row Level Security melindungi data tiap pengguna)
- [TMDB API](https://www.themoviedb.org/documentation/api) — data film dan series
- Edge Functions (Supabase/Deno) — `search-titles`, `get-availability`, dan `get-scores`
- Deploy: [Vercel](https://vercel.com)

## 🚀 Menjalankan lokal

```powershell
python -m http.server 8080
```

Buka http://localhost:8080/index.html.

## ⚙️ Konfigurasi

1. Buat proyek di [supabase.com](https://supabase.com).
2. Isi `js/config.js`:

```js
export const SUPABASE_URL = 'https://<proyek>.supabase.co';
export const SUPABASE_ANON_KEY = '<anon key>';
```

Kunci anon memang publik; RLS melindungi data tiap pengguna.

3. Jalankan migrasi `supabase/migrations/0001_init.sql`, `0002_scores.sql`, lalu `0003_poster_storage.sql` di SQL Editor, atau `supabase db push` bila memakai Supabase CLI.
4. (Pengembangan) Matikan konfirmasi email di Authentication → Providers → Email, agar daftar langsung bisa masuk.

### Secret Edge Function

```powershell
supabase secrets set TMDB_TOKEN=<token>
supabase functions deploy search-titles get-availability
```

### Panel Skor Lengkap (MDBList + Zapi)

Panel skor di detail mengambil data terutama dari
[MDBList](https://mdblist.com) (satu panggilan per judul berdasarkan TMDB ID)
lewat Edge Function `get-scores`, dengan [Zapi](https://zapi.ink) sebagai
cadangan untuk sumber yang masih kosong dan konsensus kritikus. Keempat
endpoint movie Zapi berstatus `endpoint_disabled` per 10 Des 2026, jadi
MDBList yang jadi sumber utama. API key **tidak pernah** ditaruh di frontend;
simpan sebagai secret Supabase. Panel baru hidup setelah secret terpasang,
migrasi `0002_scores.sql` dijalankan, dan function ter-deploy. Sebelum itu
panel sembunyi diam-diam dan detail tetap utuh.

```powershell
supabase secrets set MDBLIST_KEY=<api key MDBList>
supabase secrets set ZAPI_KEY=<api key Zapi>
supabase functions deploy get-scores
```

Skor di-cache di kolom `titles.scores` selama 7 hari. Judul dan tahun hasil
divalidasi dulu; yang tidak cocok dibuang, jadi skor judul lain tidak
akan nyasar tampil.

### Saran film, strip tayang, dan backdrop (search-titles)

Halaman Tambah meminta saran lewat Edge Function `search-titles` mode
`trending` dan `recommendations`, landing meminta strip "Sedang Tayang
Minggu Ini" lewat mode `now_playing` (TMDB now playing region Indonesia,
jatuh ke `trending` bila kosong), dan detail meminta `backdrop_url` lewat
mode `details`. Function yang sudah ter-deploy sebelum fitur ini belum
mengenal mode `now_playing` dan field `backdrop_url`, jadi ketiganya baru
hidup penuh setelah `search-titles` di-deploy ulang:

```powershell
supabase functions deploy search-titles
```

Sebelum deploy ulang, baris saran sembunyi diam-diam, strip landing jatuh
ke trending, hero detail memakai ambient poster, dan semua halaman tetap
bisa dipakai seperti biasa.

### Poster aset landing dan login

10 poster dekoratif landing dan login adalah aset sendiri tanpa panggilan
API: sumbernya TMDB image CDN (w342), dikonversi ke WebP, lalu ditanam
sebagai data URI base64 di `js/poster-assets.js` (generated) supaya ikut
push snapshot UTF-8. File WebP sumbernya di `img/posters/` tidak di-track
git. Regenerasi: unduh poster w342 dari TMDB, konversi ke WebP dengan nama
yang sama ke `img/posters/`, lalu jalankan
`node tools/generate-poster-assets.mjs`.

### Upload poster manual

Form isi manual bisa menerima file gambar poster (JPG/PNG/WebP, maks 5 MB,
di-resize maks lebar 800px di klien) selain tautan poster. File baru diunggah
saat menyimpan, ke Supabase Storage bucket publik `posters` di folder
`<user_id>/`, lalu public URL-nya masuk ke `titles.poster_url`. Upload baru
hidup setelah migrasi `0003_poster_storage.sql` dijalankan (membuat bucket
dan policy-nya). Sebelum itu upload gagal dengan pesan jelas, judul tidak
tersimpan setengah, dan jalur tautan poster tetap jalan seperti biasa.

## 🧪 Tes

```powershell
npm test
```

Tes logika murni dan pemetaan API berjalan dengan `node --test` (tanpa jaringan).
Tes database (pgTAP) butuh Docker + Supabase CLI:

```powershell
supabase db reset
supabase test db
```

## 📄 Halaman

| Berkas | Isi |
| --- | --- |
| `index.html` | Landing |
| `login.html` | Masuk / daftar |
| `dashboard.html` | Ringkasan + lanjut nonton |
| `koleksi.html` | Grid koleksi + filter |
| `tambah.html` | Cari TMDB + form manual |
| `detail.html` | Detail, status, rating, ketersediaan |
| `pengaturan.html` | Nama tampilan + negara |

## ☁️ Deploy

Situs statis: Vercel, Netlify, atau GitHub Pages. Atur Site URL dan Redirect URL di Supabase → Authentication → URL Configuration ke alamat situs.

---

Data dari TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.

Poster contoh di landing dan halaman masuk (`img/posters/`, 10 poster WebP
terkompresi) diambil dari TMDB (`image.tmdb.org/t/p/w342`): Parasite,
Dune: Part Two, Interstellar, Inception, The Dark Knight, Pulp Fiction,
Fight Club, Past Lives, Se7en, dan The Green Mile. Aset lokal ini dipakai
supaya halaman depan dan login langsung hidup tanpa panggilan API.
