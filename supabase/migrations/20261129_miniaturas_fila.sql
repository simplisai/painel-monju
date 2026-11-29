-- A fila de vínculos passa a usar a miniatura permanente (Storage) quando existir.
do $$
declare d text := pg_get_viewdef('public.midias_fila'::regclass);
begin
  d := replace(d, 'm.miniatura,', 'COALESCE(m.miniatura_arquivo, m.miniatura) AS miniatura,');
  execute 'create or replace view public.midias_fila with (security_invoker = true) as ' || d;
end $$;
