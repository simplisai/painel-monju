-- Vínculos de criativos: liga vídeos das contas (midias) aos ativos do catálogo (CR),
-- à mão ou por sugestão de IA. Sugestão nunca vira vínculo sem uma pessoa confirmar.

alter table public.ativo_videos add column if not exists relacao text not null default 'mesmo' check (relacao in ('mesmo','variacao'));
alter table public.ativo_videos add column if not exists origem text not null default 'nome' check (origem in ('nome','manual','ia'));
alter table public.ativo_videos add column if not exists decidido_por uuid references auth.users(id) on delete set null;
alter table public.ativo_videos add column if not exists decidido_em timestamptz;
alter table public.midias add column if not exists ignorada boolean not null default false;

create table if not exists public.vinculo_sugestoes (
  id            bigint generated always as identity primary key,
  meta_video_id text not null references public.midias(meta_video_id) on delete cascade,
  cr            text references public.ativos(cr),
  relacao       text not null check (relacao in ('mesmo','variacao','nenhum')),
  tipo          text,
  confianca     numeric(4,3),
  motivo        text,
  origem        text not null default 'ia',
  status        text not null default 'pendente' check (status in ('pendente','aceita','rejeitada')),
  criado_em     timestamptz not null default now()
);
create index if not exists vinculo_sugestoes_video_idx on public.vinculo_sugestoes(meta_video_id);
alter table public.vinculo_sugestoes enable row level security;
drop policy if exists le on public.vinculo_sugestoes;
create policy le on public.vinculo_sugestoes for select to authenticated using (true);
grant select on public.vinculo_sugestoes to authenticated;

-- Fila: vídeos sem CR, do maior gasto para o menor (últimos 90 dias)
create or replace view public.midias_fila with (security_invoker = true) as
select m.meta_video_id, m.conta, c.nome conta_nome, c.papel, m.miniatura, m.titulo, m.texto, m.duracao,
       m.primeira_vez, m.ultima_vez,
       coalesce(sum(r.spend), 0)::float spend, coalesce(sum(r.compras), 0)::int compras,
       count(distinct v.meta_ad_id)::int anuncios,
       (select s.cr from public.vinculo_sugestoes s where s.meta_video_id = m.meta_video_id and s.status = 'pendente' order by s.criado_em desc limit 1) sugestao_cr,
       (select s.relacao from public.vinculo_sugestoes s where s.meta_video_id = m.meta_video_id and s.status = 'pendente' order by s.criado_em desc limit 1) sugestao_relacao,
       (select s.confianca from public.vinculo_sugestoes s where s.meta_video_id = m.meta_video_id and s.status = 'pendente' order by s.criado_em desc limit 1) sugestao_confianca,
       (select s.motivo from public.vinculo_sugestoes s where s.meta_video_id = m.meta_video_id and s.status = 'pendente' order by s.criado_em desc limit 1) sugestao_motivo,
       (select s.tipo from public.vinculo_sugestoes s where s.meta_video_id = m.meta_video_id and s.status = 'pendente' order by s.criado_em desc limit 1) sugestao_tipo
from public.midias m
join public.contas c on c.act_id = m.conta and c.ativa
left join public.veiculacoes v on v.meta_video_id = m.meta_video_id
left join public.resultados_diarios r on r.meta_ad_id = v.meta_ad_id and r.pais = '*' and r.idade = '*' and r.posicionamento = '*'
  and r.dia >= current_date - 89
where not m.ignorada and not exists (select 1 from public.ativo_videos av where av.meta_video_id = m.meta_video_id)
group by m.meta_video_id, c.nome, c.papel;
grant select on public.midias_fila to authenticated;

-- Confirmar: 'mesmo' liga ao CR; 'variacao' cria um CR novo derivado (origem_cr) e liga a ele;
-- 'novo' cria um ativo original. Também preenche o CR das veiculações desse vídeo.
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
      if coalesce(p_tipo, '') not in ('DUB','AVATAR','TRADUCAO','CORTE','REEXPORT','TARJA') then raise exception 'tipo de variação inválido'; end if;
      insert into public.ativos (cr, familia, origem_cr, tipo, idioma, nota)
      values (prox, base.familia, base.cr, p_tipo, coalesce(nullif(p_idioma, ''), base.idioma),
              coalesce(nullif(p_nota, ''), 'Variação vista na conta ' || m.conta));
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
  update public.veiculacoes set cr = alvo where meta_video_id = p_video and cr is null;
  update public.vinculo_sugestoes set status = case when cr = p_cr and p_relacao <> 'novo' then 'aceita' else 'rejeitada' end
  where meta_video_id = p_video and status = 'pendente';
  insert into public.auditoria (autor, objeto, depois) values (auth.jwt()->>'email', 'vinculos',
    jsonb_build_object('video', p_video, 'relacao', p_relacao, 'cr', alvo, 'base', p_cr, 'origem', p_origem));
  return alvo;
end $$;

create or replace function public.midia_ignorar(p_video text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'sem login'; end if;
  update public.midias set ignorada = true where meta_video_id = p_video;
  update public.vinculo_sugestoes set status = 'rejeitada' where meta_video_id = p_video and status = 'pendente';
  insert into public.auditoria (autor, objeto, depois) values (auth.jwt()->>'email', 'vinculos', jsonb_build_object('video', p_video, 'acao', 'ignorada'));
end $$;

-- a função de IA grava sugestões com o service role
create or replace function public.vinculo_sugerir(p_video text, p_cr text, p_relacao text, p_tipo text, p_confianca numeric, p_motivo text)
returns void language sql security definer set search_path = '' as $$
  update public.vinculo_sugestoes set status = 'rejeitada' where meta_video_id = p_video and status = 'pendente' and origem = 'ia';
  insert into public.vinculo_sugestoes (meta_video_id, cr, relacao, tipo, confianca, motivo, origem)
  values (p_video, nullif(p_cr, ''), p_relacao, p_tipo, p_confianca, p_motivo, 'ia');
$$;
revoke all on function public.vinculo_confirmar(text, text, text, text, text, text, text, text) from public, anon;
revoke all on function public.midia_ignorar(text) from public, anon;
revoke all on function public.vinculo_sugerir(text, text, text, text, numeric, text) from public, anon, authenticated;
grant execute on function public.vinculo_confirmar(text, text, text, text, text, text, text, text) to authenticated;
grant execute on function public.midia_ignorar(text) to authenticated;
grant execute on function public.vinculo_sugerir(text, text, text, text, numeric, text) to service_role;
