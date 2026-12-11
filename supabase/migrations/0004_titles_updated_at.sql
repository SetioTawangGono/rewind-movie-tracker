-- Aktivitas terakhir judul untuk hero dashboard "Terakhir kamu berhenti".
-- Frontend sudah memakai updated_at bila ada dan jatuh ke finished_on /
-- created_at bila migrasi ini belum jalan, jadi aman diterapkan kapan saja.
alter table public.titles
  add column if not exists updated_at timestamptz not null default now();

create or replace function public.touch_titles_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists titles_touch_updated_at on public.titles;
create trigger titles_touch_updated_at
  before update on public.titles
  for each row execute function public.touch_titles_updated_at();
