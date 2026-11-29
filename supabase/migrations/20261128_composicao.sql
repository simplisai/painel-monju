-- Composição dos criativos em três níveis (28/11/2026):
--   ANÚNCIO (veiculacoes, ID real da Meta) -> MÍDIA (ativos, código CR) -> PARTE (componentes: gancho, corpo, locução).
-- Um anúncio aponta para uma mídia pelo vídeo. Uma mídia é montada com partes, e a mesma parte entra em várias mídias.
-- O conceito (ângulo do anúncio) liga teses, mídias e partes. A coluna produto prepara outros apps além do Monju.
-- Quem escreve: o carregador CATALOGO_CRIATIVOS/registro/carregar_registro.py (via CLI). O painel só lê.

create table if not exists public.conceitos (
  conceito text primary key check (conceito ~ '^[A-Z0-9_]+$'),
  produto  text not null default 'monju',
  dor      text not null,
  nota     text
);
comment on table public.conceitos is 'Lista fechada de ângulos de anúncio (a dor e a virada). Valor novo é decisão do gestor.';

create table if not exists public.componentes (
  chave      text primary key,
  produto    text not null default 'monju',
  conceito   text references public.conceitos(conceito),
  midia      text not null check (midia in ('video','imagem','audio')),
  papel      text not null,
  nivel      text,
  pessoa     text,
  mercado    text,
  idioma     text,
  som        text,
  risco      text,
  trecho     text,
  origem_cr  text references public.ativos(cr),
  acao       text,
  estado     text not null check (estado in ('aprovado','reprovado','preterido','sem_veredito','sem_revisao','falhou','nao_executado')),
  motivo     text,
  lote       text not null,
  unidade    text not null,
  tomada     int  not null,
  duracao    numeric,
  arquivo    text,
  url_geracao text,
  job_id     text,
  pedido     text,
  atualizado_em timestamptz not null default now()
);
create index if not exists componentes_conceito_idx on public.componentes(conceito);
create index if not exists componentes_estado_idx on public.componentes(estado);
comment on table public.componentes is 'PARTE: cada tomada gerada ou gravada que pode entrar numa mídia (clipe de gancho, B-roll, locução, imagem). Uma linha por tomada; chave = lote:unidade:tomada.';
comment on column public.componentes.papel is 'RECAST, RECRIACAO, BROLL, FALA, STILL, FICHA, ANCORA, LOCUCAO, LOCUCAO_GANCHO ou TESTE_DE_VOZ.';
comment on column public.componentes.nivel is 'O que mudou em relação ao take real: N1 cenário, N2 pessoa, N3 pessoa e cenário, B-ROLL, RECRIACAO, FALA.';
comment on column public.componentes.pessoa is 'Código do elenco (BR01, LA02...), CRIADORA (a pessoa do take real) ou VOZ:nome.';
comment on column public.componentes.trecho is 'Take real de origem do recast (T01 a T10; ver PRODUCAO_72H/originais/TRECHOS.md). Não confundir com tese (T001).';
comment on column public.componentes.origem_cr is 'Mídia de onde o take real foi cortado.';
comment on column public.componentes.conceito is 'Inferido do pedido de geração, não do vídeo assistido. Confira um quadro antes de usar.';
comment on column public.componentes.risco is 'seringa ou aplicacao quando agulha ou aplicação aparecem; vazio se não.';
comment on column public.componentes.arquivo is 'td:/... quando está no TG Drive; caminho local do workspace enquanto não subiu.';

create table if not exists public.ativo_componentes (
  cr         text not null references public.ativos(cr) on delete cascade,
  componente text not null references public.componentes(chave),
  papel      text not null default 'gancho' check (papel in ('gancho','corpo','locucao','apoio')),
  primary key (cr, componente)
);
create index if not exists ativo_componentes_componente_idx on public.ativo_componentes(componente);
comment on table public.ativo_componentes is 'Receita: quais partes formam cada mídia (CR), e em que papel. Registrada na montagem. Compare resultado só entre partes do mesmo papel.';

alter table public.ativos add column if not exists conceito text references public.conceitos(conceito);
alter table public.ativos add column if not exists produto  text not null default 'monju';
comment on column public.ativos.conceito is 'Ângulo da mídia. Variação herda o da origem; nulo = ainda a classificar.';
-- O catálogo já usa CENARIO (mesma criadora, cenário novo) e BROLL (clipe sem fala com narração) desde o Lote BR01.
alter table public.ativos drop constraint if exists ativos_tipo_check;
alter table public.ativos add constraint ativos_tipo_check
  check (tipo in ('ORIGINAL','DUB','AVATAR','TRADUCAO','CORTE','REEXPORT','TARJA','CENARIO','BROLL'));

alter table public.teses add column if not exists conceito text references public.conceitos(conceito);
comment on column public.teses.conceito is 'Conceito que a tese testa. É por ele que se acha o material: mapa_midias e mapa_partes_livres.';

do $$ declare tb text; begin
  foreach tb in array array['conceitos','componentes','ativo_componentes'] loop
    execute format('alter table public.%I enable row level security', tb);
    execute format('drop policy if exists painel_le on public.%I', tb);
    execute format('create policy painel_le on public.%I for select to authenticated using (true)', tb);
    execute format('revoke all on public.%I from anon', tb);
    execute format('grant select on public.%I to authenticated', tb);
  end loop;
end $$;

-- ───────────── Consultas prontas (o "mapa"): tudo o que um agente precisa perguntar ─────────────

-- 1. O que está no ar e como vende: uma linha por mídia e conta (conta nula = mídia que nunca rodou).
create or replace view public.mapa_midias with (security_invoker = true) as
with h as (select (now() at time zone 'America/Sao_Paulo')::date d),
res as (
  select v.cr, v.conta,
    count(distinct v.meta_ad_id)                                                   as anuncios,
    count(distinct v.meta_ad_id) filter (where v.status = 'ACTIVE')                as anuncios_ativos,
    array_agg(distinct v.meta_ad_id) filter (where v.status = 'ACTIVE')            as ids_ativos,
    coalesce(sum(r.spend)   filter (where r.dia between h.d - 8 and h.d - 2), 0)   as spend_7d,
    coalesce(sum(r.compras) filter (where r.dia between h.d - 8 and h.d - 2), 0)   as compras_7d,
    coalesce(sum(r.spend), 0)   as spend_total,
    coalesce(sum(r.compras), 0) as compras_total,
    max(r.dia) filter (where r.spend > 0) as ultimo_gasto
  from public.veiculacoes v cross join h
  left join public.resultados_diarios r on r.meta_ad_id = v.meta_ad_id and r.pais = '*' and r.idade = '*' and r.posicionamento = '*'
  where v.cr is not null
  group by v.cr, v.conta)
select a.cr, a.produto, a.conceito, a.familia, a.tipo, a.idioma, a.origem_cr, a.status, a.arquivo, a.arquivo_link,
  (select count(*) from public.ativo_componentes ac where ac.cr = a.cr)::int as partes,
  (select count(*) from public.ativo_videos av where av.cr = a.cr)::int      as videos_meta,
  res.conta, c.nome as conta_nome, c.papel as conta_papel,
  coalesce(res.anuncios, 0)::int as anuncios, coalesce(res.anuncios_ativos, 0)::int as anuncios_ativos, res.ids_ativos,
  round(coalesce(res.spend_7d, 0)::numeric, 2) as spend_7d, coalesce(res.compras_7d, 0)::int as compras_7d,
  round((res.spend_7d / nullif(res.compras_7d, 0))::numeric, 2) as cpa_ger_7d,
  round(coalesce(res.spend_total, 0)::numeric, 2) as spend_total, coalesce(res.compras_total, 0)::int as compras_total,
  round((res.spend_total / nullif(res.compras_total, 0))::numeric, 2) as cpa_ger_total,
  res.ultimo_gasto
from public.ativos a
left join res on res.cr = a.cr
left join public.contas c on c.act_id = res.conta;
comment on view public.mapa_midias is 'O QUE ESTÁ NO AR E COMO VENDE. Uma linha por mídia (CR) e conta; conta nula = nunca rodou. Os 7 dias excluem os 2 últimos (maturação). CPA é o do gerenciador: real = × regras.subatrib. Nunca some conta de papel benchmark com operacao. Inclui Brasil: filtre pela conta.';

-- 2. O que posso usar para testar: partes aprovadas que ainda não entraram em nenhuma mídia.
create or replace view public.mapa_partes_livres with (security_invoker = true) as
select p.chave, p.produto, p.conceito, p.midia, p.papel, p.nivel, p.pessoa, p.mercado, p.idioma, p.som, p.risco,
  p.trecho, p.origem_cr, p.acao, p.duracao, p.arquivo, p.lote, p.unidade, p.tomada
from public.componentes p
where p.estado = 'aprovado'
  -- a unidade inteira sai da lista quando qualquer tomada dela já entrou numa mídia (as tomadas são a mesma cena)
  and not exists (select 1 from public.ativo_componentes ac join public.componentes u on u.chave = ac.componente
                  where u.lote = p.lote and u.unidade = p.unidade);
comment on view public.mapa_partes_livres is 'O QUE POSSO USAR PARA TESTAR. Partes aprovadas cuja unidade ainda não entrou em nenhuma mídia. Filtre por conceito, midia, mercado, som, risco e origem_cr (a mídia de onde o take saiu). Há mais de uma tomada por unidade: escolha uma.';

-- 3. Onde há sobra e onde falta, por conceito.
create or replace view public.mapa_cobertura with (security_invoker = true) as
select c.conceito, c.produto, c.dor,
  (select count(*) from public.ativos a where a.conceito = c.conceito and a.status = 'ativo')::int as midias,
  (select count(distinct v.cr) from public.veiculacoes v join public.ativos a on a.cr = v.cr
     where a.conceito = c.conceito and v.status = 'ACTIVE')::int as midias_no_ar,
  (select count(distinct p.unidade) from public.componentes p
     where p.conceito = c.conceito and p.midia = 'video' and p.estado = 'aprovado')::int as clipes_aprovados,
  (select count(distinct p.unidade) from public.mapa_partes_livres p
     where p.conceito = c.conceito and p.midia = 'video')::int as clipes_livres,
  (select count(distinct p.unidade) from public.mapa_partes_livres p
     where p.conceito = c.conceito and p.midia = 'video' and p.mercado = 'LATAM')::int as clipes_livres_latam,
  (select count(distinct p.unidade) from public.mapa_partes_livres p
     where p.conceito = c.conceito and p.midia = 'video' and p.mercado = 'BR')::int as clipes_livres_br,
  (select string_agg(t.t, ' ' order by t.t) from public.teses t where t.conceito = c.conceito) as teses
from public.conceitos c;
comment on view public.mapa_cobertura is 'ONDE HÁ SOBRA E ONDE FALTA. Por conceito: mídias prontas, mídias no ar, clipes aprovados e clipes ainda livres (unidades de vídeo, não tomadas).';

-- 4. O que funciona: resultado por atributo da parte. Só vale comparar dentro do mesmo papel na mídia.
create or replace view public.mapa_aprendizado with (security_invoker = true) as
select ct.papel as conta_papel, ac.papel as papel_na_midia, p.conceito, p.nivel, p.pessoa, p.trecho,
  count(distinct ac.cr)::int as midias, count(distinct v.meta_ad_id)::int as anuncios,
  round(coalesce(sum(r.spend), 0)::numeric, 2) as spend, coalesce(sum(r.compras), 0)::int as compras,
  round((sum(r.spend) / nullif(sum(r.compras), 0))::numeric, 2) as cpa_ger
from public.ativo_componentes ac
join public.componentes p on p.chave = ac.componente
join public.veiculacoes v on v.cr = ac.cr
join public.contas ct on ct.act_id = v.conta
left join public.resultados_diarios r on r.meta_ad_id = v.meta_ad_id and r.pais = '*' and r.idade = '*' and r.posicionamento = '*'
group by ct.papel, ac.papel, p.conceito, p.nivel, p.pessoa, p.trecho;
comment on view public.mapa_aprendizado is 'O QUE FUNCIONA. Resultado acumulado por conceito, nível de mudança, pessoa e trecho das partes usadas. Compare só dentro do mesmo papel_na_midia e da mesma conta_papel. Com menos de 3 compras e US$ 30 o dado é insuficiente.';

-- 5. O que falta classificar ou corrigir. Regra do gestor (28/11/2026): mídia antiga só importa se ainda tem anúncio ativo.
create or replace view public.mapa_pendencias with (security_invoker = true) as
select 'video_ativo_sem_midia'::text as tipo, v.meta_video_id as objeto, min(v.conta) as conta,
  count(*)::text || ' anúncio(s) ativo(s); título na Meta: ' || coalesce(max(m.arquivo_nome), 'não lido') as detalhe, max(v.nome) as rotulo
from public.veiculacoes v join public.contas c on c.act_id = v.conta and c.ativa
join public.midias m on m.meta_video_id = v.meta_video_id and not m.ignorada
where v.status = 'ACTIVE'
  and not exists (select 1 from public.ativo_videos av where av.meta_video_id = v.meta_video_id)
group by v.meta_video_id
union all
select 'nome_divergente', v.meta_ad_id, v.conta,
  'nome diz ' || substring(v.nome from 'CR[0-9]{4,}') || ', o vídeo é ' || av.cr, v.nome
from public.veiculacoes v join public.ativo_videos av on av.meta_video_id = v.meta_video_id
where v.status = 'ACTIVE' and substring(v.nome from 'CR[0-9]{4,}') is not null and substring(v.nome from 'CR[0-9]{4,}') <> av.cr
union all
select 'midia_sem_arquivo_remoto', a.cr, null, coalesce(a.arquivo, 'sem arquivo'), a.familia
from public.ativos a
where a.status = 'ativo' and coalesce(a.arquivo, '') !~ '^td:/'
  and (exists (select 1 from public.veiculacoes v where v.cr = a.cr and v.status = 'ACTIVE')
       or not exists (select 1 from public.veiculacoes v where v.cr = a.cr))
union all
select 'midia_sem_conceito', a.cr, null, a.familia, a.nota
from public.ativos a where a.status = 'ativo' and a.conceito is null
union all
select 'midia_com_parte_nao_aprovada', ac.cr, null, p.unidade || ' tomada ' || p.tomada || ': ' || p.estado, p.lote
from public.ativo_componentes ac join public.componentes p on p.chave = ac.componente
join public.ativos a on a.cr = ac.cr and a.status = 'ativo'
where p.estado <> 'aprovado'
union all
select 'tese_nao_cadastrada', 'T' || lpad(x.n, 3, '0'), min(x.conta), count(*)::text || ' anúncio(s) ativo(s) citam a tese', max(x.nome)
from (select v.conta, v.nome, coalesce(substring(v.nome from '(?:^|[\s_·])T([0-9]{1,4})(?=$|[\s_·])'), substring(v.conjunto_nome from '^T([0-9]{1,4})(?=$|[\s_·])')) n
      from public.veiculacoes v where v.status = 'ACTIVE') x
where x.n is not null and not exists (select 1 from public.teses t where t.t = 'T' || lpad(x.n, 3, '0'))
group by x.n;
comment on view public.mapa_pendencias is 'O QUE FALTA CLASSIFICAR OU CORRIGIR, só do que está vivo. video_ativo_sem_midia: vídeo com anúncio ativo e sem CR (classifique na tela Vínculos). nome_divergente: anúncio ativo cujo nome cita um CR e o vídeo pertence a outro (vale o vídeo). midia_sem_arquivo_remoto: CR com anúncio ativo, ou que nunca rodou, fora do TG Drive. midia_sem_conceito: CR a classificar. midia_com_parte_nao_aprovada: CR montado com uma tomada que a revisão não aprovou. tese_nao_cadastrada: anúncio ativo cita uma tese que não existe em teses. Vídeo antigo sem anúncio ativo não é pendência; a fila completa está em midias_fila.';

grant select on public.mapa_midias, public.mapa_partes_livres, public.mapa_cobertura, public.mapa_aprendizado, public.mapa_pendencias to authenticated;

comment on column public.ativos.status is 'ativo = mídia em uso no catálogo; arquivado = fora de uso. Não diz se há anúncio rodando: isso é mapa_midias.anuncios_ativos.';
comment on column public.teses.entidades is 'Mídias de origem que a tese testa (códigos CR). O material da tese são as partes com origem_cr nessa lista, além do conceito.';
