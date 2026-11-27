-- Suporte ao sincronizador meta-sync

alter table public.resultados_diarios add column if not exists acoes jsonb;

create or replace function public.sync_primeira_entrega()
returns void language sql security definer set search_path = '' as $$
  update public.veiculacoes v set primeira_entrega = r.dia
  from (select meta_ad_id, min(dia) dia from public.resultados_diarios
        where pais='*' and idade='*' and posicionamento='*' and impressoes > 0
        group by 1) r
  where r.meta_ad_id = v.meta_ad_id
    and (v.primeira_entrega is null or v.primeira_entrega > r.dia);
$$;
revoke all on function public.sync_primeira_entrega() from public, anon, authenticated;

create extension if not exists pg_net;
