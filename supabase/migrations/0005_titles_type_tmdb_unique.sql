-- Kepemilikan TMDB dibedakan tipe: film dan series boleh berbagi tmdb_id.
-- Menggantikan unique index lama (user_id, tmdb_id) dari 0001_init.sql
-- dengan (user_id, type, tmdb_id). Idempotent: aman dijalankan ulang.
-- BELUM dijalankan live oleh agen; parent/Kim yang menjalankan di Supabase.

drop index if exists public.titles_user_id_tmdb_id_key;

create unique index if not exists titles_user_type_tmdb_id_key
  on public.titles (user_id, type, tmdb_id)
  where tmdb_id is not null;
