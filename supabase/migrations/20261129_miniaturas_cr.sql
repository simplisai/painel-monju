-- Miniatura própria do CR (quadro tirado do arquivo no TG Drive), para criativos que nunca rodaram
-- na Meta. ativo_miniatura passa a usar, nesta ordem: cópia permanente do vídeo na Meta, a do CR, a URL da Meta.
alter table public.ativos add column if not exists miniatura text;
comment on column public.ativos.miniatura is 'URL permanente (bucket miniaturas/cr/) de um quadro do arquivo do CR, para quando não há vídeo na Meta.';

create or replace view public.ativo_miniatura with (security_invoker = true) as
with meta as (
  select distinct on (v.cr) v.cr, m.miniatura_arquivo, m.miniatura, m.meta_video_id
  from public.ativo_videos v
  join public.midias m on m.meta_video_id = v.meta_video_id
  where coalesce(m.miniatura_arquivo, m.miniatura) is not null
  order by v.cr, (m.miniatura_arquivo is null), m.ultima_vez desc nulls last
)
select a.cr, coalesce(meta.miniatura_arquivo, a.miniatura, meta.miniatura) miniatura, meta.meta_video_id
from public.ativos a
left join meta on meta.cr = a.cr
where coalesce(meta.miniatura_arquivo, a.miniatura, meta.miniatura) is not null;
grant select on public.ativo_miniatura to authenticated;

update public.ativos set miniatura = 'https://ssgsjswcjakqcdxfqpui.supabase.co/storage/v1/object/public/miniaturas/cr/' || cr || '.jpg'
where cr in ('CR0005', 'CR0006', 'CR0007', 'CR0021', 'CR0022');
