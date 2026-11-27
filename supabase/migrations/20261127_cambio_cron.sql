-- Câmbio diário (06:10 UTC). Usa a mesma chave do meta-sync, guardada no Vault.
create or replace function public.cambio_call()
returns bigint language sql security definer set search_path = '' as $$
  select net.http_post(
    url := 'https://ssgsjswcjakqcdxfqpui.supabase.co/functions/v1/cambio-diario',
    headers := jsonb_build_object('x-sync-key',
      (select decrypted_secret from vault.decrypted_secrets where name = 'meta_sync_key')),
    timeout_milliseconds := 60000);
$$;
revoke all on function public.cambio_call() from public, anon, authenticated;
select cron.schedule('cambio-diario', '10 6 * * *', $$select public.cambio_call()$$);
