# HANDOFF — Rombak UI Rewind (Warna Bebas Terkendali)

> Satu-satunya sumber status. Diperbarui setiap selesai 1 fase / 1 halaman.
> Branch kerja: `feat/ui-revamp-warna`

---

## 1. Status Fase

| Fase | Nama | Status |
|------|------|--------|
| 0 | Fondasi | Selesai (menunggu persetujuan pemilik) |
| 1 | Audit + Kunci Spesifikasi | Belum mulai |
| 2 | Eksekusi per halaman | Belum mulai |
| 3 | QA mandiri | Belum mulai |
| 4 | Laporan akhir | Belum mulai |

---

## 2. Ringkasan Selesai

- Akses GitHub terverifikasi: `gh` v2.46.0, login sebagai `SetioTawangGono` (fine-grained PAT: Contents R/W + Pull requests R/W).
- Repo diklone ke sandbox: `/root/rewind-movie-tracker` (vanilla HTML/CSS/JS + Supabase + TMDB, bukan React).
- **PR #1 (`fix/rewind-polish`) di-merge ke `main`** → merge commit `02088f3`. (Alasan: menyelesaikan Fase 0 sesuai arahan pemilik; PR ini menambah `js/logic/genres.js` + 2 test.)
- **PR #2 (`feat/ui-refresh`) TER-MERGE, tetapi ke base-nya sendiri (`fix/rewind-polish`), BUKAN ke `main`.** Karena `baseRefName` PR #2 sejak awal = `fix/rewind-polish`. Merge commit `fb8548b` (parent: `1c3cabe` + `4ba0ba7`). **`main` TIDAK memuat perubahan UI PR #2.**
- Branch kerja `feat/ui-revamp-warna` dibuat dari `main` @ `02088f3`.

---

## 3. Keputusan Desain Terkunci

> Diisi di Fase 1. Belum ada.

Sistem desain yang sudah dikunci oleh pemilik (dari brief, berlaku penuh):
- Palet: `--ink #0A0A0A`, `--coal #131315`, `--panel #1A1A1C`, `--line #26262A`, `--grey-600 #3A3A3E`, `--grey-400 #6E6E73`, `--grey-300 #A1A1A6`, `--paper #F5F5F4`, `--white #FFFFFF`, `--paper-bg #FAFAF8` (hemat), `--accent #EAB308`.
- Aksen amber hanya di 4 tempat: nomor urut katalog, garis bawah menu/tab aktif, titik status, isi progress bar Lanjut nonton.
- Arah lama (dark green #0F2A1D / sage / cream) DIBATALKAN.

---

## 4. Perintah Test + Hasil Test Terakhir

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
| Setelah merge PR #2 | `main` @ `02088f3` (tidak berubah) | **89 lulus, 0 gagal** |

Test terakhir yang dijalankan: **89/89 lulus** (pada `main` @ `02088f3`).

---

## 5. Masalah Terbuka

1. **[PERLU KEPUTUSAN]** PR #2 (`feat/ui-refresh`) tidak masuk `main`. `main` sekarang hanya memuat PR #1 (89/89), tanpa perubahan UI PR #2. Opsi yang diusulkan: buat PR baru `fix/rewind-polish → main` (= PR#1 + UI PR#2) lalu merge lewat mekanisme PR. Belum dilaksanakan — menunggu keputusan pemilik.
2. **[BELUM DIVERIFIKASI]** Ketersediaan browser headless di sandbox (Chrome/Firefox/Playwright/Puppeteer) untuk Fase 3 — belum dicek. Akan dicek di awal Fase 3; jika tidak tersedia, berhenti dan lapor (tanpa install tanpa izin).
3. **[BELUM DIVERIFIKASI]** Baseline acuan brief menyebut 89/89; hasil aktual sebelum merge = 87/87, setelah PR #1 merge = 89/89. Selisih 2 test berasal dari `test/logic/genres.test.js` (dari PR #1). Tidak ada paksaan angka.

---

## 6. Langkah Berikutnya + Persetujuan yang Ditunggu

**Menunggu: `SETUJUI FASE 0`**

Setelah disetujui, Fase 1 (Audit + Kunci Spesifikasi) akan:
- Membaca 5 halaman target (landing, dashboard, koleksi, detail, login) + seluruh CSS.
- Menyusun tabel audit: Halaman | Inkonsistensi | Masalah Mobile | Rencana (maks 5).
- Mengunci spesifikasi (spacing, ukuran judul per breakpoint, marquee di mobile) di bagian 3 dokumen ini.
- **Berhenti** dan menunggu `SETUJUI FASE 1` sebelum Fase 2.

**Catatan gerbang:** Pekerjaan tidak melewati gerbang fase tanpa balasan persis `SETUJUI FASE [nomor]` dari pemilik. Merge ke `main` dan deploy = keputusan pemilik, tidak dilakukan agen.

---

## Perubahan Repo Selama Fase 0 (oleh agen)

- Merge PR #1 ke `main` (merge commit `02088f3`).
- Merge PR #2 (merge commit `fb8548b`, masuk ke `fix/rewind-polish`, bukan `main`).
- Pembuatan branch `feat/ui-revamp-warna` dari `main` @ `02088f3`.
- Pembuatan file `HANDOFF.md` ini.

Tidak ada perubahan kode halaman/CSS yang dilakukan pada fase ini.
