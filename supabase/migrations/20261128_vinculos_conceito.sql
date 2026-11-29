-- Classificação de vídeos (tela Vínculos) alinhada ao modelo anúncio -> mídia -> parte (28/11/2026):
--   1. a variação herda conceito e produto da mídia de origem (ninguém preenche de novo);
--   2. a mídia nova nasce sem conceito e aparece em mapa_pendencias até ser classificada;
--   3. o vídeo manda: ao confirmar, todos os anúncios desse vídeo passam a apontar para a mídia, e não só os sem CR;
--   4. variação aceita também CENARIO e BROLL, tipos que o catálogo usa desde o Lote BR01.
-- A assinatura não muda, então a tela e as permissões seguem como estão.
create or replace function public.vinculo_confirmar(
  p_video text, p_relacao text, p_cr text default null, p_tipo text default null,
  p_idioma text default null, p_familia text default null, p_nota text default null, p_origem text default 'manual')
returns text language plpgsql security definer set search_path = '' as $$
declare alvo text; base public.ativos; prox text; m public.midias;
begin
  if auth.uid() is null then raise exception 'sem login'; end if;
  select * into m from public.midias where meta_video_id = p_video;
  if m.meta_video_id is null then raise exception 'vídeo não encontrado'; end if;
  if p_relacao not in ('mesmo','variacao','novo') then raise exception 'relação inválida'; end if;
  if p_origem not in ('manual','ia') then p_origem := 'manual'; end if;
  perform pg_advisory_xact_lock(hashtext('monju.ativos'));
  if p_relacao in ('mesmo','variacao') then
    select * into base from public.ativos where cr = p_cr;
    if base.cr is null then raise exception 'CR % não existe no catálogo', p_cr; end if;
  end if;
  if p_relacao = 'mesmo' then
    alvo := base.cr;
  else
    select 'CR' || lpad((coalesce(max(substring(cr from 3)::int), 0) + 1)::text, 4, '0') into prox from public.ativos;
    if p_relacao = 'variacao' then
      if coalesce(p_tipo, '') not in ('DUB','AVATAR','TRADUCAO','CORTE','REEXPORT','TARJA','CENARIO','BROLL') then raise exception 'tipo de variação inválido'; end if;
      insert into public.ativos (cr, familia, origem_cr, tipo, idioma, nota, conceito, produto)
      values (prox, base.familia, base.cr, p_tipo, coalesce(nullif(p_idioma, ''), base.idioma),
              coalesce(nullif(p_nota, ''), 'Variação vista na conta ' || m.conta), base.conceito, base.produto);
    else
      if coalesce(trim(p_familia), '') = '' then raise exception 'informe a família do ativo novo'; end if;
      insert into public.ativos (cr, familia, origem_cr, tipo, idioma, nota)
      values (prox, upper(trim(p_familia)), null, 'ORIGINAL', coalesce(nullif(p_idioma, ''), 'ES'),
              coalesce(nullif(p_nota, ''), 'Original visto na conta ' || m.conta));
    end if;
    alvo := prox;
  end if;
  insert into public.ativo_videos (meta_video_id, cr, relacao, origem, decidido_por, decidido_em)
  values (p_video, alvo, case when p_relacao = 'mesmo' then 'mesmo' else 'variacao' end, p_origem, auth.uid(), now())
  on conflict (meta_video_id) do update set cr = excluded.cr, relacao = excluded.relacao, origem = excluded.origem,
    decidido_por = excluded.decidido_por, decidido_em = excluded.decidido_em;
  update public.veiculacoes set cr = alvo where meta_video_id = p_video and cr is distinct from alvo;
  update public.vinculo_sugestoes set status = case when cr = p_cr and p_relacao <> 'novo' then 'aceita' else 'rejeitada' end
  where meta_video_id = p_video and status = 'pendente';
  insert into public.auditoria (autor, objeto, depois) values (auth.jwt()->>'email', 'vinculos',
    jsonb_build_object('video', p_video, 'relacao', p_relacao, 'cr', alvo, 'base', p_cr, 'origem', p_origem));
  return alvo;
end $$;
