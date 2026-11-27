-- Painel estratégico: regras configuráveis, acesso do usuário logado e agregação
-- da operação (Monju - Externo, sem Brasil). Não altera as migrações anteriores.

-- 1. Campos novos do meta-sync (venda = subscribe_mobile_app em `conversions`)
alter table public.resultados_diarios add column if not exists conversoes jsonb;
alter table public.resultados_diarios add column if not exists valor_meta numeric(12,2);

-- 2. Regras de negócio (uma linha, editável pelo painel)
create table if not exists public.regras (
  id              int primary key default 1 check (id = 1),
  conta_operacao  text not null default 'act_1797648228154865',
  preco           numeric(8,2) not null default 24,
  taxa_loja       numeric(5,4) not null default 0.15,
  subatrib        numeric(5,4) not null default 0.80,
  faixa15         numeric(8,2) not null default 14.50,
  faixa10         numeric(8,2) not null default 18.50,
  meta_mes        numeric(12,2) not null default 200000,
  cambio          numeric(8,4) not null default 5,
  dias_mes        int not null default 30,
  min_compras     int not null default 3,
  min_spend       numeric(8,2) not null default 30,
  alvo_braco      int not null default 300,
  atualizado_em   timestamptz not null default now()
);
insert into public.regras(id) values (1) on conflict do nothing;
alter table public.regras enable row level security;

-- 3. Teses da CAM0009 (C2 · T01..T05). Demais campos o gestor completa no painel.
insert into public.teses(t, titulo, status) values
  ('T001','Collab Pri','em_andamento'),
  ('T002','Tráfego 1','em_andamento'),
  ('T003','Nadie aberturas','em_andamento'),
  ('T004','Nadie vozes','em_andamento'),
  ('T005','Hook alternativo','em_andamento')
on conflict (t) do nothing;
alter table public.teses add column if not exists tipo text;
alter table public.teses add column if not exists entidades text[];

-- 4. Acesso: só usuário logado. Leitura do painel; escrita em teses, ativos e regras.
do $$
declare tb text;
begin
  foreach tb in array array['ativos','ativo_videos','teses','veiculacoes','resultados_diarios',
                            'snapshots_conjunto','auditoria','regras'] loop
    execute format('drop policy if exists painel_le on public.%I', tb);
    execute format('create policy painel_le on public.%I for select to authenticated using (true)', tb);
    execute format('grant select on public.%I to authenticated', tb);
  end loop;
  foreach tb in array array['teses','ativos','regras'] loop
    execute format('drop policy if exists painel_insere on public.%I', tb);
    execute format('drop policy if exists painel_altera on public.%I', tb);
    execute format('create policy painel_insere on public.%I for insert to authenticated with check (true)', tb);
    execute format('create policy painel_altera on public.%I for update to authenticated using (true) with check (true)', tb);
    execute format('grant insert, update on public.%I to authenticated', tb);
  end loop;
end $$;

-- Auditoria das escritas feitas pelo painel
create or replace function public.painel_audita() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.auditoria(autor, objeto, antes, depois)
  values (coalesce(auth.jwt()->>'email', current_user), tg_table_name,
          case when tg_op = 'UPDATE' then to_jsonb(old) end, to_jsonb(new));
  return new;
end $$;
revoke all on function public.painel_audita() from public, anon, authenticated;
drop trigger if exists painel_audita on public.teses;
drop trigger if exists painel_audita on public.ativos;
drop trigger if exists painel_audita on public.regras;
create trigger painel_audita after insert or update on public.teses  for each row execute function public.painel_audita();
create trigger painel_audita after insert or update on public.ativos for each row execute function public.painel_audita();
create trigger painel_audita after insert or update on public.regras for each row execute function public.painel_audita();

-- 5. Base da operação: só a conta da operação e nunca Brasil.
create or replace view public.painel_base with (security_invoker = true) as
select r.dia, r.meta_ad_id, r.pais, r.idade, r.posicionamento,
       r.spend, r.impressoes, r.alcance, coalesce(r.cliques_link_unicos,0) cliques,
       coalesce(r.instalacoes,0) instalacoes, coalesce(r.compras,0) compras,
       coalesce(r.video_3s,0) video_3s, coalesce(r.video_p25,0) video_p25,
       coalesce(r.video_p50,0) video_p50, coalesce(r.video_p75,0) video_p75,
       coalesce(r.video_p95,0) video_p95, coalesce(r.thruplays,0) thruplays,
       v.meta_campaign_id, v.meta_adset_id, v.meta_post_id, v.meta_video_id,
       v.campanha_nome, v.conjunto_nome, v.nome anuncio_nome, v.status,
       v.cr, v.t, a.familia, a.tipo, a.idioma, a.origem_cr
from public.resultados_diarios r
join public.veiculacoes v on v.meta_ad_id = r.meta_ad_id
left join public.ativos a on a.cr = v.cr
where v.conta = (select conta_operacao from public.regras where id = 1)
  and r.pais <> 'BR'
  and coalesce(v.campanha_nome,'') !~ '(_BR$|🇧🇷|BRASIL)';
grant select on public.painel_base to authenticated;

-- 6. Agregação genérica. p_nivel escolhe a passada da Meta ('*', 'pais', 'idade',
--    'posicionamento'); dimensões e filtros vêm de uma lista fechada.
create or replace function public.painel_agg(
  p_dims text[] default '{}', p_desde date default null, p_ate date default null,
  p_filtros jsonb default '{}', p_nivel text default '*')
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  ok text[] := array['dia','pais','idade','posicionamento','cr','t','familia','tipo','idioma',
                     'origem_cr','meta_adset_id','meta_campaign_id','meta_ad_id','meta_post_id',
                     'campanha_nome','conjunto_nome','anuncio_nome'];
  d text; sel text := ''; grp text := ''; wh text; k text; res jsonb;
begin
  if p_nivel not in ('*','pais','idade','posicionamento') then raise exception 'nivel invalido'; end if;
  foreach d in array p_dims loop
    if not d = any(ok) then raise exception 'dimensao invalida: %', d; end if;
    sel := sel || format('%I, ', d);
    grp := grp || format('%I, ', d);
  end loop;
  wh := format('pais %s and idade %s and posicionamento %s',
    case when p_nivel = 'pais' then '<> ''*''' else '= ''*''' end,
    case when p_nivel = 'idade' then '<> ''*''' else '= ''*''' end,
    case when p_nivel = 'posicionamento' then '<> ''*''' else '= ''*''' end);
  if p_desde is not null then wh := wh || format(' and dia >= %L', p_desde); end if;
  if p_ate   is not null then wh := wh || format(' and dia <= %L', p_ate); end if;
  for k in select jsonb_object_keys(p_filtros) loop
    if not k = any(ok) then raise exception 'filtro invalido: %', k; end if;
    wh := wh || format(' and %I = %L', k, p_filtros->>k);
  end loop;
  execute format($q$
    select coalesce(jsonb_agg(x), '[]') from (
      select %s sum(spend)::float spend, sum(impressoes)::bigint impressoes, sum(cliques)::bigint cliques,
             sum(instalacoes)::bigint instalacoes, sum(compras)::bigint compras,
             sum(video_3s)::bigint video_3s, sum(video_p25)::bigint p25, sum(video_p50)::bigint p50,
             sum(video_p75)::bigint p75, sum(video_p95)::bigint p95,
             count(distinct meta_ad_id)::int anuncios, count(distinct meta_post_id)::int posts,
             min(dia) primeiro_dia, max(dia) ultimo_dia
      from public.painel_base where %s %s) x$q$,
    sel, wh, case when grp = '' then '' else 'group by ' || rtrim(grp, ', ') end)
  into res;
  return res;
end $$;
revoke all on function public.painel_agg(text[], date, date, jsonb, text) from public, anon;
grant execute on function public.painel_agg(text[], date, date, jsonb, text) to authenticated;
