-- Dia contado no horário de Brasília (gestor, 29/11/2026).
-- A Meta entrega o dia no fuso de cada conta. Monju - Externo e Monju 4 já estão em São Paulo;
-- Monju 6 e Lucas - Pessoal estão em Los Angeles (4 a 5 h atrás). Para essas, o sync grava gasto e
-- vendas por hora (passada `hora`) e a view resultados_brt remonta o dia de Brasília.

create table if not exists public.resultados_hora (
  meta_ad_id    text not null,
  dia           date not null,          -- dia no fuso da conta
  hora          smallint not null check (hora between 0 and 23), -- hora no fuso da conta
  spend         numeric not null default 0,
  compras       integer not null default 0,
  instalacoes   integer,
  impressoes    bigint,
  atualizado_em timestamptz not null default now(),
  primary key (meta_ad_id, dia, hora)
);
comment on table public.resultados_hora is 'Gasto e vendas por anúncio e hora, no fuso da conta. Só contas fora do fuso de Brasília. Fonte da view resultados_brt.';
alter table public.resultados_hora enable row level security;
drop policy if exists painel_le on public.resultados_hora;
create policy painel_le on public.resultados_hora for select to authenticated using (true);
create index if not exists resultados_hora_dia on public.resultados_hora (dia);

-- Uma linha por anúncio e dia de Brasília. Conta em São Paulo: o dia da Meta. Conta em outro fuso:
-- soma das horas convertidas para Brasília, a partir do primeiro dia com dado por hora; antes disso,
-- o dia da conta (sem dupla contagem: o diário vale só para dias anteriores ao primeiro dia por hora).
create or replace view public.resultados_brt with (security_invoker = on) as
with fora as (
  select c.act_id conta, c.fuso, min(h.dia) ini
  from public.contas c
  join public.veiculacoes v on v.conta = c.act_id
  join public.resultados_hora h on h.meta_ad_id = v.meta_ad_id
  where coalesce(c.fuso, 'America/Sao_Paulo') <> 'America/Sao_Paulo'
  group by 1, 2
)
select r.dia, r.meta_ad_id, r.spend, coalesce(r.compras, 0) compras
from public.resultados_diarios r
join public.veiculacoes v on v.meta_ad_id = r.meta_ad_id
left join fora f on f.conta = v.conta
where r.pais = '*' and r.idade = '*' and r.posicionamento = '*'
  and (f.conta is null or r.dia < f.ini)
union all
select ((h.dia + make_interval(hours => h.hora))::timestamp at time zone f.fuso at time zone 'America/Sao_Paulo')::date,
       h.meta_ad_id, sum(h.spend), sum(h.compras)
from public.resultados_hora h
join public.veiculacoes v on v.meta_ad_id = h.meta_ad_id
join fora f on f.conta = v.conta
group by 1, 2;
comment on view public.resultados_brt is 'Gasto e compras por anúncio e dia de Brasília (America/Sao_Paulo), em todas as contas. Use no lugar de resultados_diarios para dinheiro por dia.';

-- financeiro passa a contar o dia de Brasília
create or replace function public.financeiro(p_de date, p_ate date, p_nivel text default 'anuncio', p_escopo text default 'monju', p_carteira uuid default null)
returns table(dia date, conta text, meta_campaign_id text, campanha_nome text, meta_adset_id text, conjunto_nome text, meta_ad_id text, anuncio_nome text, cr text, meta_video_id text, status text, spend numeric, compras bigint, vendas numeric, receita numeric, lucro numeric, vendas_receita_media numeric, dias_com_gasto integer)
language sql stable set search_path to ''
as $function$
  with prm as (
    select r.subatrib sub, r.preco * (1 - r.taxa_loja) padrao, r.conta_operacao,
           coalesce(p_carteira, (select c.id from public.carteiras c where c.dono = (select auth.uid()))) cart
    from public.regras r where r.id = 1
  ),
  t as (
    select r.dia, r.meta_ad_id, r.spend, r.compras
    from public.resultados_brt r
    where r.dia between p_de and p_ate
  ),
  mix as (
    select r.dia, r.meta_ad_id,
           sum(r.compras * coalesce(rp.liquido_usd, (select padrao from prm))) / nullif(sum(r.compras), 0) liq
    from public.resultados_diarios r
    left join public.receita_pais rp on rp.pais = r.pais
    where r.pais <> '*' and r.dia between p_de - 1 and p_ate and r.compras > 0
    group by 1, 2
  ),
  media as (
    select v.conta, sum(r.compras * coalesce(rp.liquido_usd, (select padrao from prm))) / nullif(sum(r.compras), 0) liq
    from public.resultados_diarios r
    join public.veiculacoes v on v.meta_ad_id = r.meta_ad_id
    left join public.receita_pais rp on rp.pais = r.pais
    where r.pais <> '*' and r.dia between p_ate - 30 and p_ate and r.compras > 0
    group by 1
  ),
  b as (
    select t.dia, t.meta_ad_id, t.spend, t.compras, v.conta, v.meta_campaign_id, v.campanha_nome, v.meta_adset_id,
           v.conjunto_nome, v.nome anuncio_nome, v.cr, v.meta_video_id, v.status,
           t.compras / prm.sub vendas,
           -- mix de países do mesmo dia; no dia de Brasília de conta em outro fuso, o do dia anterior da conta
           t.compras / prm.sub * coalesce(mix.liq, mix0.liq, media.liq, prm.padrao) receita,
           case when coalesce(mix.liq, mix0.liq) is null then t.compras / prm.sub else 0 end vendas_rm
    from t
    cross join prm
    join public.veiculacoes v on v.meta_ad_id = t.meta_ad_id
    join public.contas ct on ct.act_id = v.conta and ct.ativa
    left join mix on mix.dia = t.dia and mix.meta_ad_id = t.meta_ad_id
    left join mix mix0 on mix0.dia = t.dia - 1 and mix0.meta_ad_id = t.meta_ad_id
    left join media on media.conta = v.conta
    where case
      when p_escopo = 'carteira' then exists (
        select 1 from public.carteira_contas cc where cc.carteira = prm.cart and cc.conta = v.conta
          and not ('BR' = any(cc.excluir_paises) and coalesce(v.campanha_nome, '') ~ '(_BR$|🇧🇷|BRASIL)'))
      when p_escopo = 'operacao' then v.conta = prm.conta_operacao and not coalesce(v.campanha_nome, '') ~ '(_BR$|🇧🇷|BRASIL)'
      when p_escopo = 'monju' then ct.papel in ('operacao', 'monju')
      when p_escopo = 'benchmark' then ct.papel = 'benchmark'
      else v.conta = p_escopo end
  )
  select case when p_nivel in ('dia_conta', 'anuncio_dia') then b.dia end,
         b.conta,
         max(b.meta_campaign_id) filter (where p_nivel <> 'dia_conta'),
         max(b.campanha_nome) filter (where p_nivel <> 'dia_conta'),
         max(b.meta_adset_id) filter (where p_nivel <> 'dia_conta'),
         max(b.conjunto_nome) filter (where p_nivel <> 'dia_conta'),
         case when p_nivel <> 'dia_conta' then b.meta_ad_id end,
         max(b.anuncio_nome) filter (where p_nivel <> 'dia_conta'),
         max(b.cr) filter (where p_nivel <> 'dia_conta'),
         max(b.meta_video_id) filter (where p_nivel <> 'dia_conta'),
         max(b.status) filter (where p_nivel <> 'dia_conta'),
         round(sum(b.spend), 2), sum(b.compras)::bigint, round(sum(b.vendas), 2), round(sum(b.receita), 2),
         round(sum(b.receita) - sum(b.spend), 2), round(sum(b.vendas_rm), 2),
         (count(distinct b.dia) filter (where b.spend > 0))::int
  from b
  group by 1, 2, 7
$function$;
comment on function public.financeiro(date, date, text, text, uuid) is 'Dinheiro por anúncio, por dia × conta ou por anúncio × dia, no dia de Brasília (resultados_brt). vendas = compras ÷ subatribuição (estimativa; arredonde ao exibir).';

-- Agenda: passada `hora` só para contas fora do fuso de Brasília; base e hora a cada 15 min
create or replace function public.meta_sync_tick()
returns integer language plpgsql security definer set search_path to ''
as $function$
declare r record; n int := 0; chave text;
begin
  insert into public.sync_estado (conta, parte, backfill_ate)
  select c.act_id, p.parte, current_date
  from public.contas c cross join (values ('base'),('pais'),('idade'),('posicionamento')) p(parte)
  where c.ativa and c.conexao_id is not null
  on conflict do nothing;
  insert into public.sync_estado (conta, parte, backfill_ate)
  select c.act_id, 'hora', current_date + 1
  from public.contas c
  where c.ativa and c.conexao_id is not null and coalesce(c.fuso, 'America/Sao_Paulo') <> 'America/Sao_Paulo'
  on conflict do nothing;

  select decrypted_secret into chave from vault.decrypted_secrets where name = 'meta_sync_key';
  for r in
    select s.conta, s.parte from public.sync_estado s join public.contas c on c.act_id = s.conta
    where c.ativa and c.conexao_id is not null and s.proximo_em <= now()
      and (s.rodando_desde is null or s.rodando_desde < now() - interval '10 minutes')
      and (s.parte <> 'hora' or coalesce(c.fuso, 'America/Sao_Paulo') <> 'America/Sao_Paulo')
    -- base primeiro (as outras passadas dependem dos anúncios que ela registra), depois hora
    order by (s.parte <> 'base'), (s.parte <> 'hora'), s.proximo_em
    limit 5
  loop
    update public.sync_estado set rodando_desde = now() where conta = r.conta and parte = r.parte;
    perform net.http_post(
      url := 'https://ssgsjswcjakqcdxfqpui.supabase.co/functions/v1/meta-sync?account=' || r.conta || '&part=' || r.parte,
      headers := jsonb_build_object('x-sync-key', chave),
      timeout_milliseconds := 150000);
    n := n + 1;
  end loop;
  return n;
end $function$;

-- sync_estado aceita a passada nova
alter table public.sync_estado drop constraint if exists sync_estado_parte_check;
alter table public.sync_estado add constraint sync_estado_parte_check check (parte in ('base', 'pais', 'idade', 'posicionamento', 'hora'));
