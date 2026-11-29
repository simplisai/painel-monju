-- Caixa do dia e Método (29/11/2026).
-- 1. ciclos_apple: meses fiscais da Apple (4 ou 5 semanas, domingo a sábado). Comissão, faixa e meta
--    são apuradas no ciclo. Pagamento estimado = fim + 33 dias (a Apple não publica a data; corrigir aqui).
-- 2. regras.teto_cpa / teto_cpa_br: teto de CPA real do gestor (14,50 fora do Brasil, 16 no Brasil).
-- 3. snapshots_conjunto: valor do lance, orçamento vitalício, data final e os mesmos dados da campanha.
-- 4. conjuntos_hoje: estrutura, lance, uso do orçamento e gasto previsto de cada conjunto.
-- 5. financeiro(): gasto, vendas, receita pelo mix de países e lucro por anúncio, por dia e conta.
-- 6. lote_criativos: veredito de cada criativo nas campanhas de limite de lance.

-- 1. Ciclos da Apple ---------------------------------------------------------------------------
create table if not exists public.ciclos_apple (
  nome               text primary key,
  inicio             date not null unique,
  fim                date not null,
  pagamento_estimado date,
  check (fim > inicio)
);
comment on table public.ciclos_apple is
  'Meses fiscais da Apple (domingo a sábado, 4-4-5 semanas). Comissão, faixa e meta são apuradas no ciclo. '
  'pagamento_estimado = fim + 33 dias (estimativa; o calendário oficial fica no App Store Connect).';

insert into public.ciclos_apple (nome, inicio, fim, pagamento_estimado) values
  ('out/2026', '2026-09-27', '2026-10-31', '2026-12-03'),
  ('nov/2026', '2026-11-01', '2026-11-28', '2026-12-31'),
  ('dez/2026', '2026-11-29', '2026-12-26', '2027-01-28'),
  ('jan/2027', '2026-12-27', '2027-01-30', '2027-03-04'),
  ('fev/2027', '2027-01-31', '2027-02-27', '2027-04-01'),
  ('mar/2027', '2027-02-28', '2027-03-27', '2027-04-29'),
  ('abr/2027', '2027-03-28', '2027-05-01', '2027-06-03'),
  ('mai/2027', '2027-05-02', '2027-05-29', '2027-07-01'),
  ('jun/2027', '2027-05-30', '2027-06-26', '2027-07-29'),
  ('jul/2027', '2027-06-27', '2027-07-31', '2027-09-02'),
  ('ago/2027', '2027-08-01', '2027-08-28', '2027-09-30'),
  ('set/2027', '2027-08-29', '2027-09-25', '2027-10-28')
on conflict (nome) do nothing;

alter table public.ciclos_apple enable row level security;
drop policy if exists ciclos_ler on public.ciclos_apple;
create policy ciclos_ler on public.ciclos_apple for select to authenticated using (true);
drop policy if exists ciclos_admin_ins on public.ciclos_apple;
create policy ciclos_admin_ins on public.ciclos_apple for insert to authenticated with check ((select public.eh_admin()));
drop policy if exists ciclos_admin_upd on public.ciclos_apple;
create policy ciclos_admin_upd on public.ciclos_apple for update to authenticated using ((select public.eh_admin())) with check ((select public.eh_admin()));
drop policy if exists ciclos_admin_del on public.ciclos_apple;
create policy ciclos_admin_del on public.ciclos_apple for delete to authenticated using ((select public.eh_admin()));
grant select, insert, update, delete on public.ciclos_apple to authenticated;

-- 2. Teto de CPA real do gestor ----------------------------------------------------------------
alter table public.regras add column if not exists teto_cpa numeric not null default 14.50;
alter table public.regras add column if not exists teto_cpa_br numeric not null default 16;
comment on column public.regras.teto_cpa is 'Teto de CPA real fora do Brasil (decisão do gestor, 27/11/2026). Gerenciador = teto ÷ subatrib.';
comment on column public.regras.teto_cpa_br is 'Teto de CPA real no Brasil (decisão do gestor, 27/11/2026).';

-- 3. Snapshot de conjunto com lance e orçamento da campanha --------------------------------------
alter table public.snapshots_conjunto
  add column if not exists lance_valor numeric,
  add column if not exists orcamento_vitalicio numeric,
  add column if not exists fim timestamptz,
  add column if not exists campanha_lance text,
  add column if not exists campanha_orc_diario numeric,
  add column if not exists campanha_orc_vitalicio numeric,
  add column if not exists campanha_fim timestamptz;

-- 4. Conjuntos: estrutura, lance, uso do orçamento e previsão -----------------------------------
-- Estrutura lida da Meta: orçamento vitalício = vitalicio; lance com teto ou custo-alvo = limite;
-- o resto = sem_teto. Gasto previsto = média dos últimos 3 dias completos com gasto, limitada ao
-- orçamento do conjunto e, em campanha com orçamento na campanha, ao orçamento da campanha.
-- Sem histórico, a previsão fica nula (nada inventado).
create or replace view public.conjuntos_hoje with (security_invoker = true) as
with ult as (
  select distinct on (s.meta_adset_id) s.*
  from public.snapshots_conjunto s
  order by s.meta_adset_id, s.dia desc
),
desde as (
  select u.meta_adset_id,
         coalesce((select max(s2.dia) + 1 from public.snapshots_conjunto s2
                   where s2.meta_adset_id = u.meta_adset_id and s2.dia < u.dia
                     and s2.lance_valor is distinct from u.lance_valor),
                  (select min(s3.dia) from public.snapshots_conjunto s3 where s3.meta_adset_id = u.meta_adset_id)) lance_desde
  from ult u
),
cj as (
  select distinct on (v.meta_adset_id) v.meta_adset_id, v.meta_campaign_id, v.campanha_nome, v.conjunto_nome
  from public.veiculacoes v
  order by v.meta_adset_id, v.visto_em desc nulls last
),
hj as (
  select ct.act_id conta, ct.nome conta_nome, ct.papel, ct.fuso,
         (now() at time zone coalesce(ct.fuso, 'America/Sao_Paulo'))::date hoje
  from public.contas ct where ct.ativa
),
g as (
  select v.meta_adset_id,
         sum(r.spend) filter (where r.dia < hj.hoje) gasto3,
         count(distinct r.dia) filter (where r.dia < hj.hoje and r.spend > 0) dias3,
         sum(r.spend) filter (where r.dia = hj.hoje) gasto_hoje,
         sum(coalesce(r.compras, 0)) filter (where r.dia = hj.hoje) compras_hoje
  from public.resultados_diarios r
  join public.veiculacoes v on v.meta_ad_id = r.meta_ad_id
  join hj on hj.conta = v.conta
  where r.pais = '*' and r.idade = '*' and r.posicionamento = '*' and r.dia between hj.hoje - 3 and hj.hoje
  group by 1
),
b as (
  select u.conta, hj.conta_nome, hj.papel, hj.fuso, hj.hoje,
         cj.meta_campaign_id, cj.campanha_nome, u.meta_adset_id, cj.conjunto_nome,
         u.dia snapshot_dia, u.status, (u.status = 'ACTIVE' and u.dia >= hj.hoje - 1) ativo,
         case when coalesce(u.orcamento_vitalicio, u.campanha_orc_vitalicio) > 0 then 'vitalicio'
              when coalesce(u.lance, u.campanha_lance) in ('LOWEST_COST_WITH_BID_CAP', 'COST_CAP', 'LOWEST_COST_WITH_MIN_ROAS') then 'limite'
              when coalesce(u.lance, u.campanha_lance) is null then 'desconhecida'
              else 'sem_teto' end estrutura,
         coalesce(u.lance, u.campanha_lance) lance_tipo, u.lance_valor, d.lance_desde,
         u.orcamento_diario, u.campanha_orc_diario,
         coalesce(u.orcamento_vitalicio, u.campanha_orc_vitalicio) orcamento_vitalicio,
         coalesce(u.fim, u.campanha_fim) fim,
         coalesce(g.dias3, 0)::int dias_historico,
         round(g.gasto3 / nullif(g.dias3, 0), 2) gasto_medio_3d,
         coalesce(g.gasto_hoje, 0) gasto_hoje, coalesce(g.compras_hoje, 0)::int compras_hoje
  from ult u
  join hj on hj.conta = u.conta
  left join cj on cj.meta_adset_id = u.meta_adset_id
  left join desde d on d.meta_adset_id = u.meta_adset_id
  left join g on g.meta_adset_id = u.meta_adset_id
),
p as (
  select b.*,
         case when b.ativo and b.gasto_medio_3d is not null
              then least(b.gasto_medio_3d, coalesce(b.orcamento_diario, b.gasto_medio_3d)) end previsto_bruto
  from b
)
select p.conta, p.conta_nome, p.papel, p.fuso, p.hoje, p.meta_campaign_id, p.campanha_nome, p.meta_adset_id,
       p.conjunto_nome, p.snapshot_dia, p.status, p.ativo, p.estrutura, p.lance_tipo, p.lance_valor, p.lance_desde,
       p.orcamento_diario, p.campanha_orc_diario, p.orcamento_vitalicio, p.fim, p.dias_historico,
       p.gasto_medio_3d, p.gasto_hoje, p.compras_hoje,
       round(case when p.orcamento_diario is null and p.campanha_orc_diario is not null
                  then p.previsto_bruto * least(1, p.campanha_orc_diario
                       / nullif(sum(p.previsto_bruto) over (partition by p.meta_campaign_id), 0))
                  else p.previsto_bruto end, 2) gasto_previsto,
       round(case when p.orcamento_diario is not null then p.gasto_medio_3d / p.orcamento_diario
                  when p.campanha_orc_diario is not null
                  then sum(p.gasto_medio_3d) filter (where p.ativo) over (partition by p.meta_campaign_id) / p.campanha_orc_diario
             end, 3) uso_orcamento
from p;
comment on view public.conjuntos_hoje is
  'Último snapshot de cada conjunto: estrutura (limite | sem_teto | vitalicio), lance atual e desde quando, orçamento, '
  'gasto médio dos 3 últimos dias completos, gasto previsto de hoje (nulo sem histórico) e uso do orçamento '
  '(gasto ÷ orçamento: alto = o orçamento limita; baixo = o lance limita).';
grant select on public.conjuntos_hoje to authenticated;

-- 5. Financeiro ----------------------------------------------------------------------------------
-- Gasto e compras vêm do total do anúncio no dia; a receita por venda vem do mix de países daquele
-- anúncio no dia (preço de cada país, receita_pais). Sem o recorte por país (o de hoje chega a cada
-- 60 min), usa a receita média da conta nos 30 dias anteriores e conta essas vendas em
-- vendas_receita_media. Venda real = compras ÷ subatrib (estimativa).
-- p_nivel: 'anuncio' (soma o período por anúncio) | 'dia_conta' (por dia e conta) | 'anuncio_dia'.
-- p_escopo: carteira | operacao | monju | benchmark | act_…
create or replace function public.financeiro(
  p_de date, p_ate date, p_nivel text default 'anuncio', p_escopo text default 'monju', p_carteira uuid default null)
returns table (
  dia date, conta text, meta_campaign_id text, campanha_nome text, meta_adset_id text, conjunto_nome text,
  meta_ad_id text, anuncio_nome text, cr text, meta_video_id text, status text,
  spend numeric, compras bigint, vendas numeric, receita numeric, lucro numeric,
  vendas_receita_media numeric, dias_com_gasto int)
language sql stable security invoker set search_path = '' as $$
  with prm as (
    select r.subatrib sub, r.preco * (1 - r.taxa_loja) padrao, r.conta_operacao,
           coalesce(p_carteira, (select c.id from public.carteiras c where c.dono = (select auth.uid()))) cart
    from public.regras r where r.id = 1
  ),
  t as (
    select r.dia, r.meta_ad_id, r.spend, coalesce(r.compras, 0) compras
    from public.resultados_diarios r
    where r.pais = '*' and r.idade = '*' and r.posicionamento = '*' and r.dia between p_de and p_ate
  ),
  mix as (
    select r.dia, r.meta_ad_id,
           sum(r.compras * coalesce(rp.liquido_usd, (select padrao from prm))) / nullif(sum(r.compras), 0) liq
    from public.resultados_diarios r
    left join public.receita_pais rp on rp.pais = r.pais
    where r.pais <> '*' and r.dia between p_de and p_ate and r.compras > 0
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
           t.compras / prm.sub * coalesce(mix.liq, media.liq, prm.padrao) receita,
           case when mix.liq is null then t.compras / prm.sub else 0 end vendas_rm
    from t
    cross join prm
    join public.veiculacoes v on v.meta_ad_id = t.meta_ad_id
    join public.contas ct on ct.act_id = v.conta and ct.ativa
    left join mix on mix.dia = t.dia and mix.meta_ad_id = t.meta_ad_id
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
$$;
comment on function public.financeiro(date, date, text, text, uuid) is
  'Gasto, compras, vendas reais (÷ subatrib), receita líquida pelo mix de países e lucro. '
  'p_nivel anuncio | dia_conta | anuncio_dia; p_escopo carteira | operacao | monju | benchmark | act_…';
revoke all on function public.financeiro(date, date, text, text, uuid) from public, anon;
grant execute on function public.financeiro(date, date, text, text, uuid) to authenticated;

-- 6. Vereditos do método ---------------------------------------------------------------------------
-- Uma linha por criativo (CR, ou o vídeo quando não há CR) em cada campanha que tem conjunto de
-- limite de lance. O lote vem do nome da campanha (LOTE01 ou L01); sem isso, o lote é a campanha.
-- Regras da estrategista-monju (27/11/2026):
--   sinal_vencedor  3+ compras e CPA real abaixo do teto até o dia 3 de vida
--   validado        vendeu com CPA real dentro do teto
--   acima_teto      vendeu, mas acima do teto
--   fraco           gastou um lance inteiro sem vender, ou está no lance teto e não gastou em 2 dias
--   sem_veredito    nenhum dos casos acima
-- em_escala: o mesmo CR roda agora em campanha sem teto ou vitalícia da mesma conta.
-- cansado: CPA real dos últimos 7 dias do CR na conta acima do teto, com 10+ compras.
-- Teto do Brasil quando o Brasil leva mais da metade do gasto da campanha.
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
         when z.compras_d3 >= 3 and z.spend_d3 * z.sub / z.compras_d3 < z.teto_real then 'sinal_vencedor'
         when z.compras > 0 and z.spend * z.sub / z.compras <= z.teto_real then 'validado'
         when z.compras > 0 then 'acima_teto'
         when z.spend >= coalesce(z.lance, z.teto_real / z.sub) then 'fraco'
         when z.lance >= round(z.teto_real / z.sub, 2) and z.spend_2d < 1 and z.lance_desde <= z.hoje - 2 then 'fraco'
         else 'sem_veredito'
       end veredito,
       (esc.cr is not null) em_escala,
       coalesce(c7.compras7 >= 10 and c7.spend7 * z.sub / c7.compras7 > z.teto_real, false) cansado
from z
left join esc on esc.conta = z.conta and esc.cr = z.cr
left join c7 on c7.conta = z.conta and c7.cr = z.cr;
comment on view public.lote_criativos is
  'Veredito de cada criativo nas campanhas de limite de lance (regras da estrategista-monju): '
  'sinal_vencedor | validado | acima_teto | fraco | sem_veredito, mais em_escala e cansado. CPA real = ger. × subatrib.';
grant select on public.lote_criativos to authenticated;
