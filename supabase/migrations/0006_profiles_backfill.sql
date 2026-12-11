-- Backfill baris profil untuk user yang belum punya (mis. terdaftar sebelum
-- trigger on_auth_user_created ada, atau trigger sempat gagal). Idempotent:
-- aman dijalankan ulang, baris yang sudah ada tidak disentuh.
insert into public.profiles (id, display_name)
select u.id, u.raw_user_meta_data ->> 'display_name'
from auth.users u
left join public.profiles p on p.id = u.id
where p.id is null
on conflict (id) do nothing;
