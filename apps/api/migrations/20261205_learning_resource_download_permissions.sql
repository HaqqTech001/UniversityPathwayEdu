-- Per-resource student download/access control.
-- Existing resources remain downloadable unless an administrator turns this off.
alter table public.upec_learning_resources
 add column if not exists allow_downloads boolean not null default true;

comment on column public.upec_learning_resources.allow_downloads is
 'When false, students cannot obtain the resource URL or signed storage URL through the learning API.';
