-- CBT ASTS: penyimpanan gambar untuk Bank Soal.
-- Bucket publik agar URL gambar dapat ditampilkan pada Preview dan halaman ujian.
-- Upload/perubahan/penghapusan hanya untuk akun Admin dan Guru yang terautentikasi.

insert into storage.buckets (
    id,
    name,
    public,
    file_size_limit,
    allowed_mime_types
)
values (
    'question-media',
    'question-media',
    true,
    5242880,
    array['image/jpeg', 'image/png', 'image/webp', 'image/gif']::text[]
)
on conflict (id) do update
set
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "question_media_staff_upload" on storage.objects;
create policy "question_media_staff_upload"
on storage.objects
for insert
to authenticated
with check (
    bucket_id = 'question-media'
    and exists (
        select 1
        from public.profiles p
        where p.id = auth.uid()
          and p.role::text in ('admin', 'teacher')
    )
);

drop policy if exists "question_media_staff_update" on storage.objects;
create policy "question_media_staff_update"
on storage.objects
for update
to authenticated
using (
    bucket_id = 'question-media'
    and exists (
        select 1
        from public.profiles p
        where p.id = auth.uid()
          and p.role::text in ('admin', 'teacher')
    )
)
with check (
    bucket_id = 'question-media'
    and exists (
        select 1
        from public.profiles p
        where p.id = auth.uid()
          and p.role::text in ('admin', 'teacher')
    )
);

drop policy if exists "question_media_staff_delete" on storage.objects;
create policy "question_media_staff_delete"
on storage.objects
for delete
to authenticated
using (
    bucket_id = 'question-media'
    and exists (
        select 1
        from public.profiles p
        where p.id = auth.uid()
          and p.role::text in ('admin', 'teacher')
    )
);
