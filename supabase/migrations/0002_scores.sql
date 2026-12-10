-- Panel Skor Lengkap: cache skor IMDb/Rotten Tomatoes/Metacritic/Letterboxd
-- dari Zapi, diisi lewat Edge Function get-scores (secret ZAPI_KEY).
alter table public.titles
  add column if not exists scores jsonb,
  add column if not exists scores_updated_at timestamptz;
