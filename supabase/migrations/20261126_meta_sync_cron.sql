-- Agenda o meta-sync (Monju - Externo). A chave fica no Vault como 'meta_sync_key'.
create or replace function public.meta_sync_call(p_part text, p_days int default 3)
returns bigint language sql security definer set search_path = '' as $$
  select net.http_post(
    url := 'https://ssgsjswcjakqcdxfqpui.supabase.co/functions/v1/meta-sync?days=' || p_days || '&part=' || p_part,
    headers := jsonb_build_object('x-sync-key',
      (select decrypted_secret from vault.decrypted_secrets where name = 'meta_sync_key')),
    timeout_milliseconds := 150000);
$$;
revoke all on function public.meta_sync_call(text, int) from public, anon, authenticated;

select cron.schedule('meta-sync-base',  '*/30 * * * *', $$select public.meta_sync_call('base')$$);
select cron.schedule('meta-sync-pais',  '5,35 * * * *', $$select public.meta_sync_call('pais')$$);
select cron.schedule('meta-sync-idade', '10,40 * * * *', $$select public.meta_sync_call('idade')$$);
select cron.schedule('meta-sync-posic', '15,45 * * * *', $$select public.meta_sync_call('posicionamento')$$);
