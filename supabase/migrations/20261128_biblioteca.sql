-- Biblioteca de vídeos da Meta como fonte de identidade da mídia (28/11/2026).
-- A biblioteca de cada conta informa o nome do arquivo enviado e a duração exata. Com isso:
--   1. vídeo cujo arquivo traz o código CR no nome é ligado à mídia sozinho (inclui os recortes "Auto_Cropped_..." da Meta);
--   2. vídeo com o mesmo nome de arquivo e a mesma duração de outro já ligado é a mesma mídia (duplicata entre contas ou reenvio);
--   3. classificar um vídeo de um grupo de duplicatas resolve o grupo inteiro na sincronização seguinte.
-- Decisão de pessoa (origem manual ou ia) nunca é sobrescrita. O nome do anúncio (origem nome) perde para o nome do arquivo.

alter table public.midias add column if not exists arquivo_nome text;
comment on column public.midias.arquivo_nome is 'Título do vídeo na Meta. Em vídeo enviado pela biblioteca é o nome do arquivo (sem espaços); em vídeo criado por post é a chamada do anúncio. Só o primeiro caso serve para ligar duplicatas sozinho.';
comment on column public.midias.duracao is 'Duração em segundos na biblioteca da Meta (advideos.length).';
comment on column public.midias.titulo is 'Título do anúncio (headline) em que o vídeo foi visto. Não é o nome do arquivo.';

alter table public.ativo_videos drop constraint if exists ativo_videos_origem_check;
alter table public.ativo_videos add constraint ativo_videos_origem_check
  check (origem in ('nome','manual','ia','arquivo','duplicata'));
comment on column public.ativo_videos.origem is 'Como o vídeo foi ligado à mídia: arquivo (CR no nome do arquivo), duplicata (mesmo arquivo e duração de um vídeo já ligado), nome (CR no nome do anúncio), manual ou ia (decisão na tela Vínculos).';

-- Nome do arquivo sem o prefixo dos recortes automáticos da Meta e sem extensão.
create or replace function public.midia_nome_base(p text)
returns text language sql immutable set search_path = '' as $$
  select nullif(trim(regexp_replace(regexp_replace(lower(coalesce(p, '')), '^auto_cropped_ar_[0-9]+_x_[0-9]+_dco_', ''), '\.(mp4|mov|m4v|webm)$', '')), '')
$$;

create or replace function public.midias_vincular_auto()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n_arq int := 0; n_corr int := 0; n_dup int := 0; n_veic int := 0;
begin
  -- 1a. CR no nome do arquivo, vídeo ainda sem vínculo
  with x as (
    insert into public.ativo_videos (meta_video_id, cr, relacao, origem, decidido_em)
    select m.meta_video_id, a.cr, 'mesmo', 'arquivo', now()
    from public.midias m join public.ativos a on a.cr = substring(m.arquivo_nome from 'CR[0-9]{4,}')
    where not exists (select 1 from public.ativo_videos av where av.meta_video_id = m.meta_video_id)
    on conflict (meta_video_id) do nothing returning 1)
  select count(*) into n_arq from x;

  -- 1b. o nome do arquivo corrige um vínculo feito só pelo nome do anúncio
  with x as (
    update public.ativo_videos av set cr = a.cr, origem = 'arquivo', decidido_em = now()
    from public.midias m join public.ativos a on a.cr = substring(m.arquivo_nome from 'CR[0-9]{4,}')
    where m.meta_video_id = av.meta_video_id and av.origem = 'nome' and av.cr <> a.cr returning 1)
  select count(*) into n_corr from x;

  -- 2. duplicata: mesmo nome de arquivo e mesma duração (até 0,1 s) de vídeos já ligados, todos à mesma mídia
  with cand as (
    select m.meta_video_id, min(av.cr) cr
    from public.midias m
    join public.midias l on public.midia_nome_base(l.arquivo_nome) = public.midia_nome_base(m.arquivo_nome)
      and abs(l.duracao - m.duracao) <= 0.1 and l.meta_video_id <> m.meta_video_id
    join public.ativo_videos av on av.meta_video_id = l.meta_video_id
    -- só nome de arquivo de verdade (sem espaços): em vídeo vindo de post o título é a chamada do anúncio,
    -- e variações diferentes podem ter a mesma chamada e a mesma duração. Esses ficam para decisão na tela.
    where char_length(public.midia_nome_base(m.arquivo_nome)) >= 8 and m.arquivo_nome !~ '\s'
      and m.duracao is not null and not m.ignorada
      and not exists (select 1 from public.ativo_videos x where x.meta_video_id = m.meta_video_id)
    group by m.meta_video_id having count(distinct av.cr) = 1),
  x as (
    insert into public.ativo_videos (meta_video_id, cr, relacao, origem, decidido_em)
    select meta_video_id, cr, 'mesmo', 'duplicata', now() from cand
    on conflict (meta_video_id) do nothing returning 1)
  select count(*) into n_dup from x;

  -- 3. o vídeo manda: todo anúncio aponta para a mídia do seu vídeo
  with x as (
    update public.veiculacoes v set cr = av.cr from public.ativo_videos av
    where av.meta_video_id = v.meta_video_id and v.cr is distinct from av.cr returning 1)
  select count(*) into n_veic from x;

  if n_arq + n_corr + n_dup + n_veic > 0 then
    insert into public.auditoria (autor, objeto, depois)
    values ('midias_vincular_auto', 'vinculos', jsonb_build_object('por_arquivo', n_arq, 'corrigidos', n_corr, 'duplicatas', n_dup, 'anuncios', n_veic));
  end if;
  return jsonb_build_object('por_arquivo', n_arq, 'corrigidos', n_corr, 'duplicatas', n_dup, 'anuncios', n_veic);
end $$;
revoke all on function public.midias_vincular_auto() from public, anon, authenticated;
grant execute on function public.midias_vincular_auto() to service_role;

-- Fila: só vídeos que rodaram em algum anúncio (a biblioteca tem vídeos nunca usados), com o nome do arquivo
-- quantos anúncios ativos o usam (o que tem anúncio ativo vem primeiro na prioridade) e quantos outros vídeos da fila
-- têm o mesmo título e a mesma duração.
create or replace view public.midias_fila with (security_invoker = true) as
select m.meta_video_id, m.conta, c.nome conta_nome, c.papel, m.miniatura, m.titulo, m.texto, m.duracao,
       m.primeira_vez, m.ultima_vez,
       coalesce(sum(r.spend), 0)::float spend, coalesce(sum(r.compras), 0)::int compras,
       count(distinct v.meta_ad_id)::int anuncios,
       (select s.cr from public.vinculo_sugestoes s where s.meta_video_id = m.meta_video_id and s.status = 'pendente' order by s.criado_em desc limit 1) sugestao_cr,
       (select s.relacao from public.vinculo_sugestoes s where s.meta_video_id = m.meta_video_id and s.status = 'pendente' order by s.criado_em desc limit 1) sugestao_relacao,
       (select s.confianca from public.vinculo_sugestoes s where s.meta_video_id = m.meta_video_id and s.status = 'pendente' order by s.criado_em desc limit 1) sugestao_confianca,
       (select s.motivo from public.vinculo_sugestoes s where s.meta_video_id = m.meta_video_id and s.status = 'pendente' order by s.criado_em desc limit 1) sugestao_motivo,
       (select s.tipo from public.vinculo_sugestoes s where s.meta_video_id = m.meta_video_id and s.status = 'pendente' order by s.criado_em desc limit 1) sugestao_tipo,
       m.arquivo_nome,
       (select count(*) from public.midias d where d.meta_video_id <> m.meta_video_id and not d.ignorada
          and public.midia_nome_base(d.arquivo_nome) = public.midia_nome_base(m.arquivo_nome) and abs(d.duracao - m.duracao) <= 0.1
          and not exists (select 1 from public.ativo_videos av where av.meta_video_id = d.meta_video_id))::int duplicatas,
       count(distinct v.meta_ad_id) filter (where v.status = 'ACTIVE')::int anuncios_ativos
from public.midias m
join public.contas c on c.act_id = m.conta and c.ativa
join public.veiculacoes v on v.meta_video_id = m.meta_video_id
left join public.resultados_diarios r on r.meta_ad_id = v.meta_ad_id and r.pais = '*' and r.idade = '*' and r.posicionamento = '*'
  and r.dia >= current_date - 89
where not m.ignorada and not exists (select 1 from public.ativo_videos av where av.meta_video_id = m.meta_video_id)
group by m.meta_video_id, c.nome, c.papel;
grant select on public.midias_fila to authenticated;
