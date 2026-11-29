-- Sync em escala: fila por conta e passada, histórico de 90 dias em blocos, mídias das contas.

-- 1. Estado da fila
create table if not exists public.sync_estado (
  conta          text not null references public.contas(act_id) on delete cascade,
  parte          text not null check (parte in ('base','pais','idade','posicionamento')),
  proximo_em     timestamptz not null default now(),
  rodando_desde  timestamptz,
  ultimo_ok_em   timestamptz,
  ultimo_erro    text,
  erros_seguidos int not null default 0,
  backfill_ate   date,          -- histórico já coletado até esta data (vai voltando no tempo)
  primary key (conta, parte)
);
alter table public.sync_estado enable row level security;
drop policy if exists le on public.sync_estado;
create policy le on public.sync_estado for select to authenticated using (true);
grant select on public.sync_estado to authenticated;

-- histórico de 90 dias para as contas atuais
update public.contas set sync_desde = current_date - 89 where sync_desde is null;

-- 2. Mídias (vídeos) vistas nas contas
create table if not exists public.midias (
  meta_video_id  text primary key,
  conta          text not null references public.contas(act_id) on delete cascade,
  miniatura      text,
  titulo         text,
  texto          text,
  duracao        numeric(8,2),
  primeira_vez   date,
  ultima_vez     date,
  atualizado_em  timestamptz not null default now()
);
alter table public.midias enable row level security;
drop policy if exists le on public.midias;
create policy le on public.midias for select to authenticated using (true);
grant select on public.midias to authenticated;

-- 3. Disparo: a cada 5 min, pega as passadas vencidas (até 4 por vez) e chama o meta-sync de cada uma
create or replace function public.meta_sync_tick()
returns int language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0; chave text;
begin
  -- garante uma linha por conta ativa e passada
  insert into public.sync_estado (conta, parte, backfill_ate)
  select c.act_id, p.parte, current_date
  from public.contas c cross join (values ('base'),('pais'),('idade'),('posicionamento')) p(parte)
  where c.ativa and c.conexao_id is not null
  on conflict do nothing;

  select decrypted_secret into chave from vault.decrypted_secrets where name = 'meta_sync_key';
  for r in
    select s.conta, s.parte from public.sync_estado s join public.contas c on c.act_id = s.conta
    where c.ativa and c.conexao_id is not null and s.proximo_em <= now()
      and (s.rodando_desde is null or s.rodando_desde < now() - interval '10 minutes')
    -- base primeiro (as outras passadas dependem dos anúncios que ela registra)
    order by (s.parte <> 'base'), s.proximo_em
    limit 4
  loop
    update public.sync_estado set rodando_desde = now() where conta = r.conta and parte = r.parte;
    perform net.http_post(
      url := 'https://ssgsjswcjakqcdxfqpui.supabase.co/functions/v1/meta-sync?account=' || r.conta || '&part=' || r.parte,
      headers := jsonb_build_object('x-sync-key', chave),
      timeout_milliseconds := 150000);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.meta_sync_tick() from public, anon, authenticated;

-- troca os 4 agendamentos antigos (uma conta fixa) pela fila
do $$
declare j text;
begin
  foreach j in array array['meta-sync-base','meta-sync-pais','meta-sync-idade','meta-sync-posic'] loop
    if exists (select 1 from cron.job where jobname = j) then perform cron.unschedule(j); end if;
  end loop;
end $$;
select cron.schedule('meta-sync-tick', '*/5 * * * *', $$select public.meta_sync_tick()$$);
