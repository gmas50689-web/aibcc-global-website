-- AIBCC Global: private digital-product file storage and paid-order delivery.
alter table public.business_products
  add column if not exists description text not null default '',
  add column if not exists digital_file_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'aibcc-digital-products',
  'aibcc-digital-products',
  false,
  20971520,
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/zip',
    'application/x-zip-compressed'
  ]
)
on conflict (id) do update
set public = false,
    file_size_limit = 20971520,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "AIBCC owner reads digital product files" on storage.objects;
drop policy if exists "AIBCC owner uploads digital product files" on storage.objects;
drop policy if exists "AIBCC owner updates digital product files" on storage.objects;
drop policy if exists "AIBCC owner deletes digital product files" on storage.objects;

create policy "AIBCC owner reads digital product files"
on storage.objects for select to authenticated
using (bucket_id = 'aibcc-digital-products' and (select private.is_owner()));

create policy "AIBCC owner uploads digital product files"
on storage.objects for insert to authenticated
with check (bucket_id = 'aibcc-digital-products' and (select private.is_owner()));

create policy "AIBCC owner updates digital product files"
on storage.objects for update to authenticated
using (bucket_id = 'aibcc-digital-products' and (select private.is_owner()))
with check (bucket_id = 'aibcc-digital-products' and (select private.is_owner()));

create policy "AIBCC owner deletes digital product files"
on storage.objects for delete to authenticated
using (bucket_id = 'aibcc-digital-products' and (select private.is_owner()));
