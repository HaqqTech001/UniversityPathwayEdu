create table if not exists public.upec_site_media (
 id uuid primary key default gen_random_uuid(),
 title text not null check(length(trim(title)) between 2 and 160),
 alt_text text not null check(length(trim(alt_text)) between 2 and 250),
 caption text not null default '' check(length(caption)<=600),
 category text not null default 'General' check(length(trim(category)) between 2 and 80),
 storage_path text not null unique,
 mime_type text not null check(mime_type in ('image/jpeg','image/png','image/webp','image/gif')),
 file_size bigint not null check(file_size between 1 and 10485760),
 is_gallery boolean not null default false,
 status text not null default 'draft' check(status in ('draft','published')),
 upload_complete boolean not null default false,
 created_by uuid not null references public.local_accounts(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists upec_site_media_gallery_idx on public.upec_site_media(status,created_at desc) where is_gallery=true;
alter table public.upec_site_media enable row level security;
revoke all on public.upec_site_media from anon,authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('upec-site-media','upec-site-media',true,10485760,array['image/jpeg','image/png','image/webp','image/gif'])
on conflict(id) do update set public=excluded.public,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
