-- Catálogo simplificado (ver CATALOGO_SIMPLIFICADO.md)
-- Tabelas novas; o legado (catalog_*, tracking_*) não é alterado.

create table if not exists public.ativos (
  cr          text primary key check (cr ~ '^CR[0-9]{4,}$'),
  familia     text not null,
  origem_cr   text references public.ativos(cr),
  tipo        text not null check (tipo in ('ORIGINAL','DUB','AVATAR','TRADUCAO','CORTE','REEXPORT','TARJA')),
  idioma      text not null,
  arquivo     text,
  status      text not null default 'ativo' check (status in ('ativo','arquivado')),
  nota        text,
  criado_em   timestamptz not null default now()
);

create table if not exists public.ativo_videos (
  meta_video_id text primary key,
  cr            text not null references public.ativos(cr)
);

create table if not exists public.teses (
  t          text primary key check (t ~ '^T[0-9]{3,}$'),
  titulo     text not null,
  mecanismo  text,
  controle   text,
  metrica    text not null default 'cpa_real',
  sucesso    text,
  refutacao  text,
  orcamento  numeric(12,2),
  prazo      date,
  status     text not null default 'em_andamento'
             check (status in ('rascunho','em_andamento','confirmada','refutada','inconclusiva')),
  criado_em  timestamptz not null default now()
);

create table if not exists public.veiculacoes (
  meta_ad_id        text primary key,
  conta             text not null check (conta in ('act_1797648228154865','act_5771998239692036','act_1453023023520818')),
  meta_campaign_id  text not null,
  meta_adset_id     text not null,
  meta_post_id      text,
  meta_video_id     text,
  cr                text references public.ativos(cr),
  t                 text references public.teses(t),
  geo               text,
  estagio           text,
  nome              text not null,
  campanha_nome     text,
  conjunto_nome     text,
  status            text,
  primeira_entrega  date,
  visto_em          timestamptz not null default now()
);
create index if not exists veiculacoes_cr_idx on public.veiculacoes(cr);
create index if not exists veiculacoes_t_idx on public.veiculacoes(t);

create table if not exists public.resultados_diarios (
  dia                 date not null,
  meta_ad_id          text not null references public.veiculacoes(meta_ad_id),
  pais                text not null default '*',
  idade               text not null default '*',
  posicionamento      text not null default '*',
  spend               numeric(12,2) not null default 0,
  impressoes          integer not null default 0,
  alcance             integer,
  cliques_link_unicos integer,
  instalacoes         integer,
  compras             integer,
  video_3s            integer,
  video_p25           integer,
  video_p50           integer,
  video_p75           integer,
  video_p95           integer,
  thruplays           integer,
  atualizado_em       timestamptz not null default now(),
  primary key (dia, meta_ad_id, pais, idade, posicionamento)
);

create table if not exists public.snapshots_conjunto (
  dia              date not null,
  meta_adset_id    text not null,
  conta            text not null,
  orcamento_diario numeric(12,2),
  status           text,
  lance            text,
  otimizacao       text,
  capturado_em     timestamptz not null default now(),
  primary key (dia, meta_adset_id)
);

create table if not exists public.auditoria (
  id      bigint generated always as identity primary key,
  em      timestamptz not null default now(),
  autor   text,
  objeto  text not null,
  antes   jsonb,
  depois  jsonb,
  motivo  text
);

-- Acesso só pelo service role (sem políticas = anon/authenticated bloqueados)
alter table public.ativos             enable row level security;
alter table public.ativo_videos       enable row level security;
alter table public.teses              enable row level security;
alter table public.veiculacoes        enable row level security;
alter table public.resultados_diarios enable row level security;
alter table public.snapshots_conjunto enable row level security;
alter table public.auditoria          enable row level security;
