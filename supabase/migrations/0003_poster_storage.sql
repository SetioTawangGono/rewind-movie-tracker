-- Upload poster form manual: bucket publik `posters`.
-- File disimpan di folder per pengguna: <user_id>/<uuid>.<ext>,
-- lalu public URL-nya masuk ke titles.poster_url.
-- Idempoten: aman dijalankan ulang di SQL Editor.

insert into storage.buckets (id, name, public)
values ('posters', 'posters', true)
on conflict (id) do update set public = true;

-- Poster boleh dilihat siapa saja (bucket publik).
drop policy if exists "posters_select_public" on storage.objects;
create policy "posters_select_public"
  on storage.objects for select
  using (bucket_id = 'posters');

-- Pengguna terautentikasi hanya boleh menulis di foldernya sendiri.
drop policy if exists "posters_insert_own" on storage.objects;
create policy "posters_insert_own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'posters'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "posters_update_own" on storage.objects;
create policy "posters_update_own"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'posters'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'posters'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "posters_delete_own" on storage.objects;
create policy "posters_delete_own"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'posters'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
