-- Miniaturas permanentes (29/11/2026). As URLs de miniatura da Meta (fbcdn) expiram em poucos
-- dias (403). O meta-sync copia cada miniatura para o bucket público `miniaturas` e grava a URL
-- permanente em midias.miniatura_arquivo. ativo_miniatura dá uma miniatura por CR.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('miniaturas', 'miniaturas', true, 1048576, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true;

alter table public.midias add column if not exists miniatura_arquivo text;
comment on column public.midias.miniatura_arquivo is 'URL permanente da miniatura no Storage (bucket miniaturas). Use no lugar de miniatura (URL da Meta, expira).';

create or replace view public.ativo_miniatura with (security_invoker = true) as
select distinct on (v.cr) v.cr, coalesce(m.miniatura_arquivo, m.miniatura) miniatura, m.meta_video_id
from public.ativo_videos v
join public.midias m on m.meta_video_id = v.meta_video_id
where coalesce(m.miniatura_arquivo, m.miniatura) is not null
order by v.cr, (m.miniatura_arquivo is null), m.ultima_vez desc nulls last;
comment on view public.ativo_miniatura is 'Uma miniatura por CR, preferindo a cópia permanente do Storage.';
grant select on public.ativo_miniatura to authenticated;
