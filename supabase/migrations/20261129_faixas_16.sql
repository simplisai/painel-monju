-- Novas faixas de comissão (gestor, 29/11/2026), em CPA real misturado do ciclo:
--   abaixo de 16 → 15% · de 16 a 18,50 → 10% · acima de 18,50 → 0%.
-- O teto de CPA da estratégia e o CPA da meta acompanham o limite da faixa de 15%,
-- que passa a ser 16 dentro e fora do Brasil.
update regras set faixa15 = 16, faixa10 = 18.50, cpa_meta = 16, teto_cpa = 16, teto_cpa_br = 16, atualizado_em = now();
update carteiras set f1_ate = 16, f1_pct = 0.15, f2_ate = 18.50, f2_pct = 0.10, f3_pct = 0, cpa_meta = 16, atualizado_em = now()
 where f1_ate = 14.50 and f2_ate = 18.50;
