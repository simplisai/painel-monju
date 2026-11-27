-- Metas do gestor (26/11/2026): US$ 200 mil/mês, ticket US$ 24, CPA médio esperado US$ 15.
-- Crescimento progressivo: rampa linear até o ritmo cheio em 60 dias; depois, meta mensal fixa.
alter table public.regras add column if not exists cpa_meta    numeric(8,2) not null default 15;
alter table public.regras add column if not exists meta_inicio date         not null default '2026-11-26';
alter table public.regras add column if not exists rampa_dias  int          not null default 60;

update public.regras
   set meta_mes = 200000, preco = 24, cpa_meta = 15,
       meta_inicio = '2026-11-26', rampa_dias = 60, atualizado_em = now()
 where id = 1;

-- 26/11/2026: gestor fixou o CPA real máximo em US$ 14,50.
update public.regras set cpa_meta = 14.50, atualizado_em = now() where id = 1;
