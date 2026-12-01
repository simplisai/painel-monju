-- Regra de corte do anúncio (decisão do gestor em 30/11/2026, skill estrategista-monju):
-- pausar quando o gasto acumulado passar de (compras + 1) × lance. O pior caso de cada criativo
-- é um lance; quem não gasta fica ligado.
--
-- Mudanças em lote_criativos:
--   cortar        novo veredito, avaliado antes de todos: gasto > (compras + 1) × lance.
--                 Absorve o antigo "fraco por gastar um lance sem vender" (caso de 0 compras).
--   fraco         agora só: está no lance teto e não gastou nos últimos 2 dias.
--   limite_corte  nova coluna, no fim: (compras + 1) × lance, o gasto em que o criativo sai.
-- O resto da view é igual a 20261129_caixa_metodo.sql.

create or replace view public.lote_criativos with (security_invoker = true) as
with prm as (select subatrib sub, teto_cpa, teto_cpa_br from public.regras where id = 1),
lim as (
  select v.meta_ad_id, v.conta, v.meta_campaign_id, v.campanha_nome, v.meta_adset_id, v.cr, v.meta_video_id,
         v.status ad_status, ch.ativo set_ativo, ch.lance_valor, ch.lance_desde, ch.hoje,
         coalesce(v.cr, 'vídeo ' || v.meta_video_id, 'anúncio ' || v.meta_ad_id) criativo
  from public.veiculacoes v
  join public.conjuntos_hoje ch on ch.meta_adset_id = v.meta_adset_id
  where ch.estrutura = 'limite'
),
d as (
  select r.dia, r.meta_ad_id, r.spend, coalesce(r.compras, 0) compras
  from public.resultados_diarios r
  join lim on lim.meta_ad_id = r.meta_ad_id
  where r.pais = '*' and r.idade = '*' and r.posicionamento = '*'
),
brs as (
  select lim.meta_campaign_id, sum(r.spend) filter (where r.pais = 'BR') / nullif(sum(r.spend), 0) fatia_br
  from public.resultados_diarios r
  join lim on lim.meta_ad_id = r.meta_ad_id
  where r.pais <> '*'
  group by 1
),
k as (
  select l.conta, l.meta_campaign_id, max(l.campanha_nome) campanha_nome, l.criativo,
         max(l.cr) cr, max(l.meta_video_id) meta_video_id, max(l.hoje) hoje,
         max(l.lance_valor) lance, min(l.lance_desde) lance_desde,
         count(distinct l.meta_adset_id)::int conjuntos, bool_or(l.ad_status = 'ACTIVE' and l.set_ativo) ativo,
         min(d.dia) filter (where d.spend > 0) dia1,
         coalesce(sum(d.spend), 0) spend, coalesce(sum(d.compras), 0)::int compras
  from lim l
  left join d on d.meta_ad_id = l.meta_ad_id
  group by l.conta, l.meta_campaign_id, l.criativo
),
k2 as (
  select k.meta_campaign_id, k.criativo,
         coalesce(sum(d.spend) filter (where d.dia <= k.dia1 + 2), 0) spend_d3,
         coalesce(sum(d.compras) filter (where d.dia <= k.dia1 + 2), 0)::int compras_d3,
         coalesce(sum(d.spend) filter (where d.dia >= k.hoje - 1), 0) spend_2d
  from k
  join lim l on l.meta_campaign_id = k.meta_campaign_id and l.criativo = k.criativo
  join d on d.meta_ad_id = l.meta_ad_id
  group by 1, 2
),
c7 as (
  select v.conta, v.cr, sum(r.spend) spend7, sum(coalesce(r.compras, 0)) compras7
  from public.resultados_diarios r
  join public.veiculacoes v on v.meta_ad_id = r.meta_ad_id
  join (select distinct conta, hoje from lim) h on h.conta = v.conta
  where r.pais = '*' and r.idade = '*' and r.posicionamento = '*' and v.cr is not null
    and r.dia between h.hoje - 7 and h.hoje - 1
  group by 1, 2
),
esc as (
  select distinct v.conta, v.cr
  from public.veiculacoes v
  join public.conjuntos_hoje ch on ch.meta_adset_id = v.meta_adset_id
  where ch.estrutura in ('sem_teto', 'vitalicio') and ch.ativo and v.status = 'ACTIVE' and v.cr is not null
),
z as (
  select k.*, coalesce(k2.spend_d3, 0) spend_d3, coalesce(k2.compras_d3, 0) compras_d3, coalesce(k2.spend_2d, 0) spend_2d,
         brs.fatia_br,
         case when coalesce(brs.fatia_br, 0) > 0.5 then prm.teto_cpa_br else prm.teto_cpa end teto_real,
         prm.sub
  from k
  cross join prm
  left join k2 on k2.meta_campaign_id = k.meta_campaign_id and k2.criativo = k.criativo
  left join brs on brs.meta_campaign_id = k.meta_campaign_id
)
select z.conta,
       coalesce('Lote ' || lpad(coalesce(substring(z.campanha_nome from '(?i)lote\s*0*([0-9]+)'),
                                         substring(z.campanha_nome from '(?:^|[ ·_])L0*([0-9]+)(?:$|[ ·_])')), 2, '0'),
                z.campanha_nome) lote,
       z.meta_campaign_id, z.campanha_nome, z.criativo, z.cr, z.meta_video_id, z.conjuntos, z.ativo,
       z.lance, z.lance_desde, z.teto_real, round(z.teto_real / z.sub, 2) teto_ger, round(z.fatia_br, 3) fatia_br,
       z.dia1, (z.hoje - z.dia1 + 1) idade, round(z.spend, 2) spend, z.compras,
       round(z.spend * z.sub / nullif(z.compras, 0), 2) cpa_real, round(z.spend / nullif(z.compras, 0), 2) cpa_ger,
       z.compras_d3, round(z.spend_d3 * z.sub / nullif(z.compras_d3, 0), 2) cpa_real_d3,
       case
         when z.spend > (z.compras + 1) * coalesce(z.lance, z.teto_real / z.sub) then 'cortar'
         when z.compras_d3 >= 3 and z.spend_d3 * z.sub / z.compras_d3 < z.teto_real then 'sinal_vencedor'
         when z.compras > 0 and z.spend * z.sub / z.compras <= z.teto_real then 'validado'
         when z.compras > 0 then 'acima_teto'
         when z.lance >= round(z.teto_real / z.sub, 2) and z.spend_2d < 1 and z.lance_desde <= z.hoje - 2 then 'fraco'
         else 'sem_veredito'
       end veredito,
       (esc.cr is not null) em_escala,
       coalesce(c7.compras7 >= 10 and c7.spend7 * z.sub / c7.compras7 > z.teto_real, false) cansado,
       round((z.compras + 1) * coalesce(z.lance, z.teto_real / z.sub), 2) limite_corte
from z
left join esc on esc.conta = z.conta and esc.cr = z.cr
left join c7 on c7.conta = z.conta and c7.cr = z.cr;
comment on view public.lote_criativos is
  'Veredito de cada criativo nas campanhas de limite de lance (regras da estrategista-monju): '
  'cortar | sinal_vencedor | validado | acima_teto | fraco | sem_veredito, mais em_escala, cansado e limite_corte. '
  'cortar = gasto acima de (compras + 1) × lance (regra de 30/11/2026). CPA real = ger. × subatrib.';
grant select on public.lote_criativos to authenticated;
