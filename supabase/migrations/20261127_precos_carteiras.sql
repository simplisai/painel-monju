-- Preço por país (Monju_Precos_Paises.xlsx), câmbio diário e carteiras pessoais.
-- Receita por venda = média dos planos Anual 99 e Anual 149 do país (ou o único preço informado),
-- convertida para dólar pelo câmbio do dia, menos a taxa da loja (regras.taxa_loja).

-- 1. Preços
create table if not exists public.precos_pais (
  pais          text primary key check (pais ~ '^[A-Z]{2}$'),
  nome          text not null,
  moeda         text not null check (moeda ~ '^[A-Z]{3}$'),
  anual_99      numeric(14,2),
  anual_149     numeric(14,2),
  atualizado_em timestamptz not null default now()
);
insert into public.precos_pais (pais, nome, moeda, anual_99, anual_149) values
  ('AE', 'Emirados Árabes Unidos', 'AED', 79.99, 119.99),
  ('AF', 'Afeganistão', 'USD', 19.99, 29.99),
  ('AG', 'Antígua e Barbuda', 'USD', 19.99, 29.99),
  ('AI', 'Anguilla', 'USD', 19.99, 29.99),
  ('AL', 'Albânia', 'USD', 22.99, 34.99),
  ('AM', 'Armênia', 'USD', 22.99, 34.99),
  ('AO', 'Angola', 'USD', 19.99, 29.99),
  ('AR', 'Argentina', 'USD', 24.99, 34.99),
  ('AT', 'Áustria', 'EUR', 22.99, 34.99),
  ('AU', 'Austrália', 'AUD', 29.99, 49.99),
  ('AZ', 'Azerbaijão', 'USD', 22.99, 34.99),
  ('BA', 'Bósnia e Herzegovina', 'EUR', 22.99, 34.99),
  ('BB', 'Barbados', 'USD', 22.99, 34.99),
  ('BE', 'Bélgica', 'EUR', 22.99, 34.99),
  ('BG', 'Bulgária', 'EUR', 22.99, 34.99),
  ('BH', 'Bahrein', 'USD', 19.99, 29.99),
  ('BN', 'Brunei', 'USD', 19.99, 29.99),
  ('BO', 'Bolívia', 'USD', 19.99, 29.99),
  ('BR', 'Brasil', 'BRL', 99.9, 149.9),
  ('BS', 'Bahamas', 'USD', 19.99, 29.99),
  ('BT', 'Butão', 'USD', 19.99, 29.99),
  ('BW', 'Botsuana', 'USD', 19.99, 29.99),
  ('BZ', 'Belize', 'USD', 19.99, null),
  ('CA', 'Canadá', 'CAD', 34.99, 39.99),
  ('CD', 'Congo, República Democrática do', 'USD', 19.99, 29.99),
  ('CG', 'Congo, República do', 'USD', 19.99, 29.99),
  ('CH', 'Suíça', 'CHF', 18, 25),
  ('CI', 'Costa do Marfim', 'USD', 22.99, 34.99),
  ('CL', 'Chile', 'CLP', 22990, 34990),
  ('CM', 'Camarões', 'USD', 22.99, 34.99),
  ('CN', 'China continental', 'CNY', 148, 198),
  ('CO', 'Colômbia', 'COP', 89900, 129900),
  ('CR', 'Costa Rica', 'USD', 19.99, 29.99),
  ('CV', 'Cabo Verde', 'USD', 19.99, 29.99),
  ('CY', 'Chipre', 'EUR', 22.99, 34.99),
  ('CZ', 'República Tcheca', 'CZK', 499, 799),
  ('DE', 'Alemanha', 'EUR', 22.99, 34.99),
  ('DK', 'Dinamarca', 'DKK', 179, 249),
  ('DM', 'Dominica', 'USD', 19.99, 29.99),
  ('DO', 'República Dominicana', 'USD', 19.99, 29.99),
  ('DZ', 'Argélia', 'USD', 19.99, 29.99),
  ('EC', 'Equador', 'USD', 19.99, 29.99),
  ('EE', 'Estônia', 'EUR', 22.99, 34.99),
  ('EG', 'Egito', 'EGP', 999.99, 1499.99),
  ('ES', 'Espanha', 'EUR', 22.99, 34.99),
  ('FI', 'Finlândia', 'EUR', 22.99, 34.99),
  ('FJ', 'Fiji', 'USD', 19.99, 29.99),
  ('FM', 'Micronésia', 'USD', 19.99, 29.99),
  ('FX', 'França', 'EUR', 22.99, 34.99),
  ('GA', 'Gabão', 'USD', 19.99, 29.99),
  ('GD', 'Granada', 'USD', 19.99, 29.99),
  ('GE', 'Geórgia', 'USD', 22.99, 34.99),
  ('GH', 'Gana', 'USD', 22.99, 34.99),
  ('GM', 'Gâmbia', 'USD', 19.99, 29.99),
  ('GR', 'Grécia', 'EUR', 22.99, 34.99),
  ('GT', 'Guatemala', 'USD', 19.99, 29.99),
  ('GW', 'Guiné-Bissau', 'USD', 19.99, 29.99),
  ('GY', 'Guiana', 'USD', 19.99, 29.99),
  ('HK', 'Hong Kong', 'HKD', 148, 228),
  ('HN', 'Honduras', 'USD', 19.99, 29.99),
  ('HR', 'Croácia', 'EUR', 22.99, 34.99),
  ('HU', 'Hungria', 'HUF', 8990, 12990),
  ('HV', 'Burquina Faso', 'USD', 19.99, 29.99),
  ('ID', 'Indonésia', 'IDR', 349000, 499000),
  ('IE', 'Irlanda', 'EUR', 22.99, 34.99),
  ('IL', 'Israel', 'ILS', 69.9, 99.9),
  ('IN', 'Índia', 'INR', 1999, 2999),
  ('IQ', 'Iraque', 'USD', 19.99, 29.99),
  ('IS', 'Islândia', 'USD', 22.99, 34.99),
  ('IT', 'Itália', 'EUR', 22.99, 34.99),
  ('JM', 'Jamaica', 'USD', 19.99, 29.99),
  ('JO', 'Jordânia', 'USD', 19.99, 29.99),
  ('JP', 'Japão', 'JPY', 3000, 5000),
  ('KE', 'Quênia', 'USD', 22.99, 34.99),
  ('KG', 'Quirguistão', 'USD', 19.99, 29.99),
  ('KH', 'Camboja', 'USD', 19.99, 29.99),
  ('KN', 'São Cristóvão e Névis', 'USD', 19.99, null),
  ('KR', 'Coreia do Sul', 'KRW', 33000, 49000),
  ('KW', 'Kuwait', 'USD', 19.99, 29.99),
  ('KY', 'Ilhas Cayman', 'USD', 19.99, 29.99),
  ('KZ', 'Cazaquistão', 'KZT', 11990, 17990),
  ('LA', 'Laos', 'USD', 19.99, 29.99),
  ('LB', 'Líbano', 'USD', 19.99, 29.99),
  ('LC', 'Santa Lúcia', 'USD', 19.99, null),
  ('LK', 'Sri Lanka', 'USD', 19.99, null),
  ('LR', 'Libéria', 'USD', 19.99, 29.99),
  ('LT', 'Lituânia', 'EUR', 22.99, 34.99),
  ('LU', 'Luxemburgo', 'EUR', 22.99, 34.99),
  ('LV', 'Letônia', 'EUR', 22.99, 34.99),
  ('LY', 'Líbia', 'USD', 19.99, 29.99),
  ('MA', 'Marrocos', 'USD', 19.99, 29.99),
  ('MD', 'Moldova', 'USD', 22.99, 34.99),
  ('ME', 'Montenegro', 'EUR', 19.99, 29.99),
  ('MG', 'Madagascar', 'USD', 19.99, 29.99),
  ('MK', 'Macedônia do Norte', 'USD', 19.99, 29.99),
  ('ML', 'Mali', 'USD', 19.99, 29.99),
  ('MM', 'Myanmar', 'USD', 19.99, 29.99),
  ('MN', 'Mongólia', 'USD', 19.99, 29.99),
  ('MR', 'Mauritânia', 'USD', 19.99, 29.99),
  ('MS', 'Montserrat', 'USD', 19.99, 29.99),
  ('MT', 'Malta', 'EUR', 22.99, 34.99),
  ('MU', 'Maurício', 'USD', 22.99, 34.99),
  ('MV', 'Maldivas', 'USD', 19.99, 29.99),
  ('MW', 'Malaui', 'USD', 19.99, 29.99),
  ('MX', 'México', 'MXN', 399, 599),
  ('MY', 'Malásia', 'MYR', 99.9, 129.9),
  ('MZ', 'Moçambique', 'USD', 19.99, 29.99),
  ('NA', 'Namíbia', 'USD', 19.99, 29.99),
  ('NE', 'Níger', 'USD', 19.99, null),
  ('NG', 'Nigéria', 'NGN', 29900, 49900),
  ('NI', 'Nicarágua', 'USD', 19.99, null),
  ('NL', 'Países Baixos', 'EUR', 22.99, 34.99),
  ('NO', 'Noruega', 'NOK', 249, 399),
  ('NP', 'Nepal', 'USD', 22.99, null),
  ('NR', 'Nauru', 'USD', 19.99, null),
  ('NZ', 'Nova Zelândia', 'NZD', 39.99, 49.99),
  ('OM', 'Omã', 'USD', 19.99, 29.99),
  ('PA', 'Panamá', 'USD', 19.99, 29.99),
  ('PE', 'Peru', 'PEN', 89.9, 129.9),
  ('PG', 'Papua-Nova Guiné', 'USD', 19.99, 29.99),
  ('PH', 'Filipinas', 'PHP', 1290, 1990),
  ('PK', 'Paquistão', 'PKR', 4900, 7900),
  ('PL', 'Polônia', 'PLN', 99.99, 129.99),
  ('PT', 'Portugal', 'EUR', 22.99, 34.99),
  ('PW', 'Palau', 'USD', 19.99, 29.99),
  ('PY', 'Paraguai', 'USD', 19.99, 29.99),
  ('QA', 'Catar', 'QAR', 69.99, 99.99),
  ('RO', 'Romênia', 'RON', 99.99, 149.99),
  ('RS', 'Sérvia', 'EUR', 22.99, null),
  ('RU', 'Rússia', 'RUB', 1790.0, null),
  ('RW', 'Ruanda', 'USD', 19.99, null),
  ('SA', 'Arábia Saudita', 'SAR', 89.99, 129.99),
  ('SB', 'Ilhas Salomão', 'USD', 19.99, 29.99),
  ('SC', 'Seicheles', 'USD', 19.99, null),
  ('SE', 'Suécia', 'SEK', 249.0, null),
  ('SG', 'Singapura', 'SGD', 29.98, null),
  ('SI', 'Eslovênia', 'EUR', 22.99, 34.99),
  ('SK', 'Eslováquia', 'EUR', 22.99, 34.99),
  ('SL', 'Serra Leoa', 'USD', 19.99, null),
  ('SN', 'Senegal', 'USD', 22.99, null),
  ('SR', 'Suriname', 'USD', 19.99, 29.99),
  ('ST', 'São Tomé e Príncipe', 'USD', 19.99, null),
  ('SV', 'El Salvador', 'USD', 19.99, 29.99),
  ('SZ', 'Essuatíni', 'USD', 19.99, 29.99),
  ('TC', 'Ilhas Turcas e Caicos', 'USD', 19.99, 29.99),
  ('TD', 'Chade', 'USD', 19.99, 29.99),
  ('TH', 'Tailândia', 'THB', 699, 999),
  ('TJ', 'Tadjiquistão', 'USD', 19.99, 29.99),
  ('TM', 'Turcomenistão', 'USD', 19.99, 29.99),
  ('TN', 'Tunísia', 'USD', 19.99, 29.99),
  ('TO', 'Tonga', 'USD', 19.99, 29.99),
  ('TR', 'Turquia', 'TRY', 999.99, 1499.99),
  ('TT', 'Trinidad e Tobago', 'USD', 19.99, 29.99),
  ('TW', 'Taiwan', 'TWD', 690, 990),
  ('TZ', 'Tanzânia', 'TZS', 59900, 89900),
  ('UA', 'Ucrânia', 'USD', 22.99, 34.99),
  ('UG', 'Uganda', 'USD', 22.99, 34.99),
  ('UK', 'Reino Unido', 'GBP', 19.99, 29.99),
  ('US', 'Estados Unidos', 'USD', 25.9, 39.99),
  ('UY', 'Uruguai', 'USD', 19.99, 29.99),
  ('UZ', 'Uzbequistão', 'USD', 19.99, 29.99),
  ('VC', 'São Vicente e Granadinas', 'USD', 19.99, null),
  ('VE', 'Venezuela', 'USD', 19.99, 29.99),
  ('VN', 'Vietnã', 'VND', 599000, 999000),
  ('VU', 'Vanuatu', 'USD', 19.99, 29.99),
  ('XK', 'Kosovo', 'EUR', 22.99, 34.99),
  ('YE', 'Iêmen', 'USD', 19.99, 29.99),
  ('ZA', 'África do Sul', 'ZAR', 399.99, 599.99),
  ('ZM', 'Zâmbia', 'USD', 22.99, 34.99),
  ('ZW', 'Zimbábue', 'USD', 22.99, null)
on conflict (pais) do update set nome = excluded.nome, moeda = excluded.moeda,
  anual_99 = excluded.anual_99, anual_149 = excluded.anual_149, atualizado_em = now();

-- 2. Câmbio (dólares por 1 unidade da moeda)
create table if not exists public.cambio (
  moeda           text not null check (moeda ~ '^[A-Z]{3}$'),
  dia             date not null,
  usd_por_unidade numeric(20,10) not null check (usd_por_unidade > 0),
  fonte           text,
  primary key (moeda, dia)
);
insert into public.cambio (moeda, dia, usd_por_unidade, fonte)
values ('USD', current_date, 1, 'fixo') on conflict do nothing;

-- 3. Receita líquida por venda em cada país (cotação mais recente)
create or replace view public.receita_pais with (security_invoker = true) as
with ult as (
  select distinct on (moeda) moeda, dia, usd_por_unidade from public.cambio order by moeda, dia desc
)
select p.pais, p.nome, p.moeda,
       (select avg(x) from unnest(array[p.anual_99, p.anual_149]) x) as preco_local,
       u.usd_por_unidade, u.dia as cambio_dia,
       round(((select avg(x) from unnest(array[p.anual_99, p.anual_149]) x) * u.usd_por_unidade)::numeric, 4) as bruto_usd,
       round(((select avg(x) from unnest(array[p.anual_99, p.anual_149]) x) * u.usd_por_unidade
              * (1 - (select taxa_loja from public.regras where id = 1)))::numeric, 4) as liquido_usd
from public.precos_pais p
left join ult u on u.moeda = p.moeda;

-- 4. Perfis e papel de administrador
create table if not exists public.perfis (
  user_id   uuid primary key references auth.users(id) on delete cascade,
  nome      text,
  papel     text not null default 'membro' check (papel in ('admin','membro')),
  criado_em timestamptz not null default now()
);
insert into public.perfis (user_id, nome, papel)
values ('9d73a801-ffce-4113-8697-dd53ff9a1949', 'Antônio', 'admin') on conflict (user_id) do nothing;

create or replace function public.eh_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfis where user_id = auth.uid() and papel = 'admin');
$$;
revoke all on function public.eh_admin() from public, anon;
grant execute on function public.eh_admin() to authenticated;

-- Perfil criado no primeiro acesso
create or replace function public.meu_perfil() returns public.perfis
language plpgsql security definer set search_path = '' as $$
declare p public.perfis;
begin
  if auth.uid() is null then raise exception 'sem login'; end if;
  insert into public.perfis (user_id, nome) values (auth.uid(), split_part(coalesce(auth.jwt()->>'email',''), '@', 1))
  on conflict (user_id) do nothing;
  select * into p from public.perfis where user_id = auth.uid();
  return p;
end $$;
revoke all on function public.meu_perfil() from public, anon;
grant execute on function public.meu_perfil() to authenticated;

-- 5. Carteiras: contas com receita, faixas de comissão e meta de cada pessoa.
--    Faixas: CPA real < f1_ate → f1_pct; CPA real ≤ f2_ate → f2_pct; acima → f3_pct.
create table if not exists public.carteiras (
  id          uuid primary key default gen_random_uuid(),
  dono        uuid not null unique references auth.users(id) on delete cascade default auth.uid(),
  nome        text not null default 'Minha carteira',
  meta_mes    numeric(14,2),
  meta_inicio date,
  rampa_dias  int check (rampa_dias is null or rampa_dias between 1 and 365),
  cpa_meta    numeric(8,2),
  f1_ate      numeric(8,2) not null default 14.50,
  f1_pct      numeric(5,4) not null default 0.15,
  f2_ate      numeric(8,2) not null default 18.50,
  f2_pct      numeric(5,4) not null default 0.10,
  f3_pct      numeric(5,4) not null default 0,
  atualizado_em timestamptz not null default now(),
  check (f2_ate >= f1_ate)
);
create table if not exists public.carteira_contas (
  carteira        uuid not null references public.carteiras(id) on delete cascade,
  conta           text not null check (conta ~ '^act_[0-9]+$'),
  excluir_paises  text[] not null default '{}',
  primary key (carteira, conta)
);
alter table public.perfis          enable row level security;
alter table public.precos_pais     enable row level security;
alter table public.cambio          enable row level security;
alter table public.carteiras       enable row level security;
alter table public.carteira_contas enable row level security;

drop policy if exists le on public.perfis;
create policy le on public.perfis for select to authenticated using (true);
drop policy if exists admin_altera on public.perfis;
create policy admin_altera on public.perfis for update to authenticated using (public.eh_admin()) with check (public.eh_admin());
grant select, update on public.perfis to authenticated;

drop policy if exists le on public.precos_pais;
create policy le on public.precos_pais for select to authenticated using (true);
drop policy if exists admin_escreve on public.precos_pais;
create policy admin_escreve on public.precos_pais for all to authenticated using (public.eh_admin()) with check (public.eh_admin());
grant select, insert, update, delete on public.precos_pais to authenticated;

drop policy if exists le on public.cambio;
create policy le on public.cambio for select to authenticated using (true);
drop policy if exists admin_escreve on public.cambio;
create policy admin_escreve on public.cambio for all to authenticated using (public.eh_admin()) with check (public.eh_admin());
grant select, insert, update, delete on public.cambio to authenticated;
grant select on public.receita_pais to authenticated;

drop policy if exists dono_ou_admin on public.carteiras;
create policy dono_ou_admin on public.carteiras for all to authenticated
  using (dono = auth.uid() or public.eh_admin()) with check (dono = auth.uid() or public.eh_admin());
grant select, insert, update, delete on public.carteiras to authenticated;

drop policy if exists dono_ou_admin on public.carteira_contas;
create policy dono_ou_admin on public.carteira_contas for all to authenticated
  using (exists (select 1 from public.carteiras c where c.id = carteira and (c.dono = auth.uid() or public.eh_admin())))
  with check (exists (select 1 from public.carteiras c where c.id = carteira and (c.dono = auth.uid() or public.eh_admin())));
grant select, insert, update, delete on public.carteira_contas to authenticated;

drop trigger if exists painel_audita on public.carteiras;
create trigger painel_audita after insert or update on public.carteiras for each row execute function public.painel_audita();
drop trigger if exists painel_audita on public.precos_pais;
create trigger painel_audita after insert or update on public.precos_pais for each row execute function public.painel_audita();

-- Carteira do Antônio = regra atual: Monju - Externo sem Brasil, faixas 14,50/18,50, meta com rampa.
insert into public.carteiras (dono, nome, meta_mes, meta_inicio, rampa_dias, cpa_meta)
select '9d73a801-ffce-4113-8697-dd53ff9a1949', 'Operação externa', r.meta_mes, r.meta_inicio, r.rampa_dias, r.cpa_meta
from public.regras r where r.id = 1
on conflict (dono) do nothing;
insert into public.carteira_contas (carteira, conta, excluir_paises)
select id, 'act_1797648228154865', '{BR}' from public.carteiras where dono = '9d73a801-ffce-4113-8697-dd53ff9a1949'
on conflict do nothing;

-- 6. Base geral: todas as contas, Brasil incluído (o recorte vem da carteira ou do escopo)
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
       (coalesce(v.campanha_nome,'') ~ '(_BR$|🇧🇷|BRASIL)') as campanha_br
from public.resultados_diarios r
join public.veiculacoes v on v.meta_ad_id = r.meta_ad_id
left join public.ativos a on a.cr = v.cr;
grant select on public.painel_base_geral to authenticated;

-- 7. Agregação da carteira. Mesmo contrato de painel_agg + receita por país.
--    Total (nivel '*') é somado a partir do corte por país, para aplicar exclusões de país
--    e o preço de cada país. Em idade/posicionamento a Meta não cruza país: a exclusão de BR
--    usa o nome da campanha (aproximação).
create or replace function public.carteira_agg(
  p_dims text[] default '{}', p_desde date default null, p_ate date default null,
  p_filtros jsonb default '{}', p_nivel text default '*', p_carteira uuid default null)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  ok text[] := array['dia','pais','idade','posicionamento','cr','t','familia','tipo','idioma','conta',
                     'origem_cr','meta_adset_id','meta_campaign_id','meta_ad_id','meta_post_id',
                     'campanha_nome','conjunto_nome','anuncio_nome'];
  c public.carteiras; d text; sel text := ''; grp text := ''; wh text; k text; res jsonb; nivel_real text;
  sub numeric := (select subatrib from public.regras where id = 1);
  padrao numeric := (select preco * (1 - taxa_loja) from public.regras where id = 1);
begin
  select * into c from public.carteiras where id = coalesce(p_carteira, (select id from public.carteiras where dono = auth.uid()));
  if c.id is null then return '[]'::jsonb; end if;
  if p_nivel not in ('*','pais','idade','posicionamento') then raise exception 'nivel invalido'; end if;
  nivel_real := case when p_nivel = '*' then 'pais' else p_nivel end;
  foreach d in array p_dims loop
    if not d = any(ok) then raise exception 'dimensao invalida: %', d; end if;
    sel := sel || format('b.%I, ', d); grp := grp || format('b.%I, ', d);
  end loop;
  wh := format('b.pais %s and b.idade %s and b.posicionamento %s',
    case when nivel_real = 'pais' then '<> ''*''' else '= ''*''' end,
    case when nivel_real = 'idade' then '<> ''*''' else '= ''*''' end,
    case when nivel_real = 'posicionamento' then '<> ''*''' else '= ''*''' end);
  wh := wh || format(' and exists (select 1 from public.carteira_contas cc where cc.carteira = %L and cc.conta = b.conta'
    || case when nivel_real = 'pais' then ' and not (b.pais = any(cc.excluir_paises))'
            else ' and not (''BR'' = any(cc.excluir_paises) and b.campanha_br)' end || ')', c.id);
  if p_desde is not null then wh := wh || format(' and b.dia >= %L', p_desde); end if;
  if p_ate   is not null then wh := wh || format(' and b.dia <= %L', p_ate); end if;
  for k in select jsonb_object_keys(p_filtros) loop
    if not k = any(ok) then raise exception 'filtro invalido: %', k; end if;
    wh := wh || format(' and b.%I = %L', k, p_filtros->>k);
  end loop;
  execute format($q$
    select coalesce(jsonb_agg(x), '[]') from (
      select %s sum(b.spend)::float spend, sum(b.impressoes)::bigint impressoes, sum(b.cliques)::bigint cliques,
             sum(b.instalacoes)::bigint instalacoes, sum(b.compras)::bigint compras,
             sum(b.video_3s)::bigint video_3s, sum(b.video_p25)::bigint p25, sum(b.video_p50)::bigint p50,
             sum(b.video_p75)::bigint p75, sum(b.video_p95)::bigint p95,
             count(distinct b.meta_ad_id)::int anuncios, count(distinct b.meta_post_id)::int posts,
             min(b.dia) primeiro_dia, max(b.dia) ultimo_dia,
             %s receita_liq,
             %s receita_padrao_vendas
      from public.painel_base_geral b
      left join public.receita_pais rp on rp.pais = b.pais
      where %s %s) x$q$,
    sel,
    case when nivel_real = 'pais'
      then format('sum(b.compras / %s * coalesce(rp.liquido_usd, %s))::float', sub, padrao)
      else 'null::float' end,
    case when nivel_real = 'pais'
      then format('sum(case when rp.liquido_usd is null then b.compras / %s else 0 end)::float', sub)
      else 'null::float' end,
    wh, case when grp = '' then '' else 'group by ' || rtrim(grp, ', ') end)
  into res;
  return res;
end $$;
revoke all on function public.carteira_agg(text[], date, date, jsonb, text, uuid) from public, anon;
grant execute on function public.carteira_agg(text[], date, date, jsonb, text, uuid) to authenticated;
