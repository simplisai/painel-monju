-- Ajustes do advisor: auth.uid() avaliado uma vez por consulta e sem políticas duplicadas de leitura.
drop policy if exists dono_ou_admin on public.carteiras;
create policy dono_ou_admin on public.carteiras for all to authenticated
  using (dono = (select auth.uid()) or (select public.eh_admin())) with check (dono = (select auth.uid()) or (select public.eh_admin()));
drop policy if exists dono_ou_admin on public.carteira_contas;
create policy dono_ou_admin on public.carteira_contas for all to authenticated
  using (exists (select 1 from public.carteiras c where c.id = carteira and (c.dono = (select auth.uid()) or (select public.eh_admin()))))
  with check (exists (select 1 from public.carteiras c where c.id = carteira and (c.dono = (select auth.uid()) or (select public.eh_admin()))));
drop policy if exists dono_ou_admin on public.conexoes_meta;
create policy dono_ou_admin on public.conexoes_meta for select to authenticated
  using (dono = (select auth.uid()) or (select public.eh_admin()));
do $$
declare tb text;
begin
  foreach tb in array array['cambio','precos_pais'] loop
    execute format('drop policy if exists admin_escreve on public.%I', tb);
    execute format('create policy admin_insere on public.%I for insert to authenticated with check ((select public.eh_admin()))', tb);
    execute format('create policy admin_altera on public.%I for update to authenticated using ((select public.eh_admin())) with check ((select public.eh_admin()))', tb);
    execute format('create policy admin_apaga on public.%I for delete to authenticated using ((select public.eh_admin()))', tb);
  end loop;
end $$;
