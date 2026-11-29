-- Índices para o painel (29/11/2026). A chave primária de resultados_diarios começa por dia,
-- então buscar os dias de um anúncio varria o índice inteiro do período (1,7 ms por anúncio).
-- As junções do painel partem do anúncio (veiculacoes → resultados), com igualdade em
-- idade/posicionamento e faixa de dia: o índice segue essa ordem.
create index if not exists resultados_diarios_anuncio_idx
  on public.resultados_diarios (meta_ad_id, idade, posicionamento, dia);
-- conjuntos_hoje: último snapshot e histórico de lance por conjunto
create index if not exists snapshots_conjunto_conjunto_idx
  on public.snapshots_conjunto (meta_adset_id, dia desc);
-- conjuntos_hoje e lote_criativos juntam anúncios pelo conjunto
create index if not exists veiculacoes_conjunto_idx on public.veiculacoes (meta_adset_id);
create index if not exists veiculacoes_conta_idx on public.veiculacoes (conta);
analyze public.resultados_diarios, public.snapshots_conjunto, public.veiculacoes;
