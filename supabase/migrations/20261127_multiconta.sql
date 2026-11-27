-- Multi-conta e multi-time: cada pessoa conecta o próprio token da Meta (Vault) e marca
-- quais contas dela são Monju. Todo mundo vê os dados de todas as contas; o token só é
-- lido pelo servidor (service role). Escrita na Meta continua fora do painel.

-- 1. Conexões (token por pessoa)
create table if not exists public.conexoes_meta (
  id              uuid primary key default gen_random_uuid(),
  dono            uuid not null references auth.users(id) on delete cascade,
  nome            text not null,
  token_secret_id uuid not null,
  status          text not null default 'nova' check (status in ('nova','ativa','erro','expirada')),
  erro            text,
  meta_usuario    text,
  escopos         jsonb,
  expira_em       timestamptz,
  checado_em      timestamptz,
  criado_em       timestamptz not null default now()
);
alter table public.conexoes_meta enable row level security;
drop policy if exists dono_ou_admin on public.conexoes_meta;
create policy dono_ou_admin on public.conexoes_meta for select to authenticated
  using (dono = auth.uid() or public.eh_admin());
-- o navegador nunca recebe nem o id do segredo
revoke all on public.conexoes_meta from anon, authenticated;
grant select (id, dono, nome, status, erro, meta_usuario, escopos, expira_em, checado_em, criado_em)
  on public.conexoes_meta to authenticated;

create or replace function public.conexao_salvar(p_nome text, p_token text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare sid uuid; cid uuid;
begin
  if auth.uid() is null then raise exception 'sem login'; end if;
  if coalesce(length(trim(p_token)), 0) < 20 then raise exception 'token inválido'; end if;
  if (select count(*) from public.conexoes_meta where dono = auth.uid()) >= 10 then raise exception 'limite de 10 conexões por pessoa'; end if;
  sid := vault.create_secret(trim(p_token));
  insert into public.conexoes_meta (dono, nome, token_secret_id) values (auth.uid(), coalesce(nullif(trim(p_nome), ''), 'Minha conexão'), sid)
  returning id into cid;
  insert into public.auditoria (autor, objeto, depois) values (auth.jwt()->>'email', 'conexoes_meta', jsonb_build_object('id', cid, 'acao', 'criada'));
  return cid;
end $$;

create or replace function public.conexao_remover(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.conexoes_meta;
begin
  select * into c from public.conexoes_meta where id = p_id;
  if c.id is null or not (c.dono = auth.uid() or public.eh_admin()) then raise exception 'conexão não encontrada'; end if;
  update public.contas set conexao_id = null, ativa = false where conexao_id = p_id;
  delete from public.conexoes_meta where id = p_id;
  delete from vault.secrets where id = c.token_secret_id;
  insert into public.auditoria (autor, objeto, antes) values (auth.jwt()->>'email', 'conexoes_meta', jsonb_build_object('id', p_id, 'acao', 'removida'));
end $$;

-- Só o servidor lê o token
create or replace function public.conexao_token(p_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select s.decrypted_secret from public.conexoes_meta c join vault.decrypted_secrets s on s.id = c.token_secret_id where c.id = p_id;
$$;
create or replace function public.conexao_status(p_id uuid, p_status text, p_erro text, p_usuario text, p_escopos jsonb, p_expira timestamptz)
returns void language sql security definer set search_path = '' as $$
  update public.conexoes_meta set status = p_status, erro = p_erro, meta_usuario = coalesce(p_usuario, meta_usuario),
    escopos = coalesce(p_escopos, escopos), expira_em = p_expira, checado_em = now() where id = p_id;
$$;
revoke all on function public.conexao_token(uuid) from public, anon, authenticated;
revoke all on function public.conexao_status(uuid, text, text, text, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.conexao_token(uuid) to service_role;
grant execute on function public.conexao_status(uuid, text, text, text, jsonb, timestamptz) to service_role;
revoke all on function public.conexao_salvar(text, text) from public, anon;
revoke all on function public.conexao_remover(uuid) from public, anon;
grant execute on function public.conexao_salvar(text, text) to authenticated;
grant execute on function public.conexao_remover(uuid) to authenticated;

-- 2. Contas de anúncio conhecidas pelo painel
create table if not exists public.contas (
  act_id      text primary key check (act_id ~ '^act_[0-9]+$'),
  nome        text not null,
  moeda       text,
  fuso        text,
  bm          text,
  papel       text not null default 'monju' check (papel in ('operacao','monju','benchmark')),
  conexao_id  uuid references public.conexoes_meta(id) on delete set null,
  marcada_por uuid references auth.users(id) on delete set null,
  marcada_em  timestamptz not null default now(),
  ativa       boolean not null default true,
  sync_desde  date
);
alter table public.contas enable row level security;
drop policy if exists le on public.contas;
create policy le on public.contas for select to authenticated using (true);
grant select on public.contas to authenticated;

-- A conexão "Simplis.ai" (app global antigo) vira a conexão do Antônio; o segredo do Vault é o mesmo.
insert into public.conexoes_meta (id, dono, nome, token_secret_id, status, checado_em)
select '6f0d3a5e-6d2b-4b1e-9c51-1a2b3c4d5e6f', '9d73a801-ffce-4113-8697-dd53ff9a1949', 'Simplis.ai (Antônio)', a.token_secret_id, 'ativa', now()
from public.meta_apps a where a.is_active
on conflict (id) do nothing;

insert into public.contas (act_id, nome, papel, conexao_id, marcada_por, ativa) values
  ('act_1797648228154865', 'Monju - Externo', 'operacao',  '6f0d3a5e-6d2b-4b1e-9c51-1a2b3c4d5e6f', '9d73a801-ffce-4113-8697-dd53ff9a1949', true),
  ('act_5771998239692036', 'Monju 4',         'benchmark', '6f0d3a5e-6d2b-4b1e-9c51-1a2b3c4d5e6f', '9d73a801-ffce-4113-8697-dd53ff9a1949', true),
  ('act_1453023023520818', 'Lucas - Pessoal', 'benchmark', '6f0d3a5e-6d2b-4b1e-9c51-1a2b3c4d5e6f', '9d73a801-ffce-4113-8697-dd53ff9a1949', true)
on conflict (act_id) do nothing;

-- veiculações: da lista fixa de 3 contas para a tabela de contas
alter table public.veiculacoes drop constraint if exists veiculacoes_conta_check;
alter table public.veiculacoes drop constraint if exists veiculacoes_conta_fkey;
alter table public.veiculacoes add constraint veiculacoes_conta_fkey foreign key (conta) references public.contas(act_id);
alter table public.carteira_contas drop constraint if exists carteira_contas_conta_fkey;
alter table public.carteira_contas add constraint carteira_contas_conta_fkey foreign key (conta) references public.contas(act_id);

-- 3. Marcar e desmarcar contas (qualquer membro; fica registrado quem e quando)
create or replace function public.contas_marcar(p_conexao uuid, p_contas jsonb, p_papel text default 'monju')
returns int language plpgsql security definer set search_path = '' as $$
declare n int := 0; x jsonb;
begin
  if p_papel not in ('monju','benchmark') then raise exception 'papel inválido'; end if;
  if not exists (select 1 from public.conexoes_meta where id = p_conexao and dono = auth.uid()) then
    raise exception 'conexão não pertence a você';
  end if;
  for x in select * from jsonb_array_elements(p_contas) loop
    if (x->>'id') !~ '^act_[0-9]+$' then continue; end if;
    insert into public.contas (act_id, nome, moeda, fuso, bm, papel, conexao_id, marcada_por, ativa, sync_desde)
    values (x->>'id', coalesce(x->>'nome', x->>'id'), x->>'moeda', x->>'fuso', x->>'bm', p_papel, p_conexao, auth.uid(), true, current_date - 89)
    on conflict (act_id) do update set
      nome = excluded.nome, moeda = excluded.moeda, fuso = excluded.fuso, bm = excluded.bm,
      -- a conta da operação mantém o papel; as demais recebem o papel escolhido
      papel = case when public.contas.papel = 'operacao' then 'operacao' else excluded.papel end,
      conexao_id = case when public.contas.conexao_id is null or not public.contas.ativa then excluded.conexao_id else public.contas.conexao_id end,
      ativa = true, marcada_por = excluded.marcada_por, marcada_em = now(),
      sync_desde = coalesce(public.contas.sync_desde, excluded.sync_desde);
    n := n + 1;
  end loop;
  insert into public.auditoria (autor, objeto, depois) values (auth.jwt()->>'email', 'contas', jsonb_build_object('acao', 'marcadas', 'papel', p_papel, 'contas', p_contas));
  return n;
end $$;

create or replace function public.conta_desmarcar(p_act text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'sem login'; end if;
  if p_act = (select conta_operacao from public.regras where id = 1) and not public.eh_admin() then
    raise exception 'só o admin desmarca a conta da operação';
  end if;
  update public.contas set ativa = false where act_id = p_act;
  insert into public.auditoria (autor, objeto, depois) values (auth.jwt()->>'email', 'contas', jsonb_build_object('acao', 'desmarcada', 'conta', p_act));
end $$;
revoke all on function public.contas_marcar(uuid, jsonb, text) from public, anon;
revoke all on function public.conta_desmarcar(text) from public, anon;
grant execute on function public.contas_marcar(uuid, jsonb, text) to authenticated;
grant execute on function public.conta_desmarcar(text) to authenticated;

-- 4. Base geral só com contas ativas (dados de contas desmarcadas ficam guardados, fora do painel)
create or replace view public.painel_base_geral with (security_invoker = true) as
select r.dia, r.meta_ad_id, r.pais, r.idade, r.posicionamento,
       r.spend, r.impressoes, r.alcance, coalesce(r.cliques_link_unicos,0) cliques,
       coalesce(r.instalacoes,0) instalacoes, coalesce(r.compras,0) compras,
       coalesce(r.video_3s,0) video_3s, coalesce(r.video_p25,0) video_p25,
       coalesce(r.video_p50,0) video_p50, coalesce(r.video_p75,0) video_p75,
       coalesce(r.video_p95,0) video_p95, coalesce(r.thruplays,0) thruplays,
       v.conta, v.meta_campaign_id, v.meta_adset_id, v.meta_post_id, v.meta_video_id,
       v.campanha_nome, v.conjunto_nome, v.nome anuncio_nome, v.status,
       v.cr, v.t, a.familia, a.tipo, a.idioma, a.origem_cr,
       (coalesce(v.campanha_nome,'') ~ '(_BR$|🇧🇷|BRASIL)') as campanha_br,
       ct.papel
from public.resultados_diarios r
join public.veiculacoes v on v.meta_ad_id = r.meta_ad_id
join public.contas ct on ct.act_id = v.conta and ct.ativa
left join public.ativos a on a.cr = v.cr;
grant select on public.painel_base_geral to authenticated;
