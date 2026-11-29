-- Escopo do painel: 'monju' (todas as contas ativas de operação e Monju), 'benchmark',
-- ou uma conta específica ('act_…'). Mesmo contrato de carteira_agg, com receita por país.
-- A operação (sem Brasil) continua em painel_agg; a carteira em carteira_agg.
create or replace function public.escopo_agg(
  p_escopo text, p_dims text[] default '{}', p_desde date default null, p_ate date default null,
  p_filtros jsonb default '{}', p_nivel text default '*')
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  ok text[] := array['dia','pais','idade','posicionamento','cr','t','familia','tipo','idioma','conta','papel',
                     'origem_cr','meta_adset_id','meta_campaign_id','meta_ad_id','meta_post_id',
                     'campanha_nome','conjunto_nome','anuncio_nome'];
  d text; sel text := ''; grp text := ''; wh text; k text; res jsonb; nivel_real text;
  sub numeric := (select subatrib from public.regras where id = 1);
  padrao numeric := (select preco * (1 - taxa_loja) from public.regras where id = 1);
begin
  if p_nivel not in ('*','pais','idade','posicionamento') then raise exception 'nivel invalido'; end if;
  nivel_real := case when p_nivel = '*' then 'pais' else p_nivel end;
  foreach d in array p_dims loop
    if not d = any(ok) then raise exception 'dimensao invalida: %', d; end if;
    sel := sel || format('b.%I, ', d); grp := grp || format('b.%I, ', d);
  end loop;
  wh := format('b.pais %s and b.idade %s and b.posicionamento %s',
    case when nivel_real = 'pais' then '<> ''*''' else '= ''*''' end,
    case when nivel_real = 'idade' then '<> ''*''' else '= ''*''' end,
    case when nivel_real = 'posicionamento' then '<> ''*''' else '= ''*''' end);
  wh := wh || case
    when p_escopo = 'monju' then ' and b.papel in (''operacao'',''monju'')'
    when p_escopo = 'benchmark' then ' and b.papel = ''benchmark'''
    when p_escopo ~ '^act_[0-9]+$' then format(' and b.conta = %L', p_escopo)
    else ' and false' end;
  if p_desde is not null then wh := wh || format(' and b.dia >= %L', p_desde); end if;
  if p_ate   is not null then wh := wh || format(' and b.dia <= %L', p_ate); end if;
  for k in select jsonb_object_keys(p_filtros) loop
    if not k = any(ok) then raise exception 'filtro invalido: %', k; end if;
    wh := wh || format(' and b.%I = %L', k, p_filtros->>k);
  end loop;
  execute format($q$
    select coalesce(jsonb_agg(x), '[]') from (
      select %s sum(b.spend)::float spend, sum(b.impressoes)::bigint impressoes, sum(b.cliques)::bigint cliques,
             sum(b.instalacoes)::bigint instalacoes, sum(b.compras)::bigint compras,
             sum(b.video_3s)::bigint video_3s, sum(b.video_p25)::bigint p25, sum(b.video_p50)::bigint p50,
             sum(b.video_p75)::bigint p75, sum(b.video_p95)::bigint p95,
             count(distinct b.meta_ad_id)::int anuncios, count(distinct b.meta_post_id)::int posts,
             min(b.dia) primeiro_dia, max(b.dia) ultimo_dia, %s receita_liq
      from public.painel_base_geral b
      left join public.receita_pais rp on rp.pais = b.pais
      where %s %s) x$q$,
    sel,
    case when nivel_real = 'pais' then format('sum(b.compras / %s * coalesce(rp.liquido_usd, %s))::float', sub, padrao) else 'null::float' end,
    wh, case when grp = '' then '' else 'group by ' || rtrim(grp, ', ') end)
  into res;
  return res;
end $$;
revoke all on function public.escopo_agg(text, text[], date, date, jsonb, text) from public, anon;
grant execute on function public.escopo_agg(text, text[], date, date, jsonb, text) to authenticated;
