-- Instalações no financeiro (análise por conta da Caixa: custo por instalação e conversão em assinatura)
drop function if exists public.financeiro(date, date, text, text, uuid);
drop view if exists public.resultados_brt;
create or replace view public.resultados_brt with (security_invoker = on) as
with fora as (
  select c.act_id conta, c.fuso, min(h.dia) ini
  from public.contas c
  join public.veiculacoes v on v.conta = c.act_id
  join public.resultados_hora h on h.meta_ad_id = v.meta_ad_id
  where coalesce(c.fuso, 'America/Sao_Paulo') <> 'America/Sao_Paulo'
  group by 1, 2
)
select r.dia, r.meta_ad_id, r.spend, coalesce(r.compras, 0) compras, coalesce(r.instalacoes, 0) instalacoes
from public.resultados_diarios r
join public.veiculacoes v on v.meta_ad_id = r.meta_ad_id
left join fora f on f.conta = v.conta
where r.pais = '*' and r.idade = '*' and r.posicionamento = '*'
  and (f.conta is null or r.dia < f.ini)
union all
select ((h.dia + make_interval(hours => h.hora))::timestamp at time zone f.fuso at time zone 'America/Sao_Paulo')::date,
       h.meta_ad_id, sum(h.spend), sum(h.compras), coalesce(sum(h.instalacoes), 0)
from public.resultados_hora h
join public.veiculacoes v on v.meta_ad_id = h.meta_ad_id
join fora f on f.conta = v.conta
group by 1, 2;
CREATE OR REPLACE FUNCTION public.financeiro(p_de date, p_ate date, p_nivel text DEFAULT 'anuncio'::text, p_escopo text DEFAULT 'monju'::text, p_carteira uuid DEFAULT NULL::uuid)
 RETURNS TABLE(dia date, conta text, meta_campaign_id text, campanha_nome text, meta_adset_id text, conjunto_nome text, meta_ad_id text, anuncio_nome text, cr text, meta_video_id text, status text, spend numeric, compras bigint, instalacoes bigint, vendas numeric, receita numeric, lucro numeric, vendas_receita_media numeric, dias_com_gasto integer)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with prm as (
    select r.subatrib sub, r.preco * (1 - r.taxa_loja) padrao, r.conta_operacao,
           coalesce(p_carteira, (select c.id from public.carteiras c where c.dono = (select auth.uid()))) cart
    from public.regras r where r.id = 1
  ),
  t as (
    select r.dia, r.meta_ad_id, r.spend, r.compras, r.instalacoes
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
    select t.dia, t.meta_ad_id, t.spend, t.compras, t.instalacoes, v.conta, v.meta_campaign_id, v.campanha_nome, v.meta_adset_id,
           v.conjunto_nome, v.nome anuncio_nome, v.cr, v.meta_video_id, v.status,
           t.compras / prm.sub vendas,
           -- mix de países do mesmo dia; no dia de Brasília de conta em outro fuso, o do dia anterior da conta
           round(t.compras / prm.sub * coalesce(mix.liq, mix0.liq, media.liq, prm.padrao), 2) receita,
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
         round(sum(b.spend), 2), sum(b.compras)::bigint, coalesce(sum(b.instalacoes), 0)::bigint, round(sum(b.vendas), 2), round(sum(b.receita), 2),
         round(sum(b.receita) - sum(b.spend), 2), round(sum(b.vendas_rm), 2),
         (count(distinct b.dia) filter (where b.spend > 0))::int
  from b
  group by 1, 2, 7
$function$
;
revoke all on function public.financeiro(date, date, text, text, uuid) from public, anon;
grant execute on function public.financeiro(date, date, text, text, uuid) to authenticated;
revoke all on public.resultados_brt from anon;
grant select on public.resultados_brt to authenticated;
