-- Venda = assinatura do app (subscribe_mobile_app / subscribe_total em `conversoes`).
-- O sync usava a compra do pixel do site (`purchase`) como reserva quando não vinha assinatura,
-- e isso contou 2 vendas a mais na Monju - Externo em 12 e 13/11/2026 (mais 4 linhas de recorte).
update public.resultados_diarios r
set compras = 0, atualizado_em = now()
where r.compras > 0
  and not exists (select 1 from jsonb_array_elements(coalesce(r.conversoes, '[]'::jsonb)) c
                  where c->>'action_type' in ('subscribe_mobile_app', 'subscribe_total'));
