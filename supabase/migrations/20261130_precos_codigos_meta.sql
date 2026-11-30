-- A Meta usa o código ISO do país; a tabela de preços tinha códigos da Apple que não batem
-- (FX para França, UK para Reino Unido) e faltavam territórios que compram na loja de outro país.
-- Sem par, a venda caía no preço padrão (US$ 24 × 0,85). Em nov/2026: 20 vendas da França e 9 de Porto Rico.
insert into public.precos_pais (pais, nome, moeda, anual_99, anual_149)
select x.pais, x.nome, p.moeda, p.anual_99, p.anual_149
from (values ('FR', 'França', 'FX'), ('GB', 'Reino Unido', 'UK'), ('PR', 'Porto Rico (loja dos EUA)', 'US'),
             ('GF', 'Guiana Francesa (loja da França)', 'FX'), ('GP', 'Guadalupe (loja da França)', 'FX'),
             ('MQ', 'Martinica (loja da França)', 'FX'), ('RE', 'Reunião (loja da França)', 'FX'),
             ('YT', 'Mayotte (loja da França)', 'FX')) x(pais, nome, de)
join public.precos_pais p on p.pais = x.de
on conflict (pais) do nothing;
