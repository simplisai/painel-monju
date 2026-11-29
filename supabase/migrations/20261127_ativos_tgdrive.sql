-- TG Drive passa a ser a fonte das mídias (27/11/2026).
-- arquivo: caminho remoto "td:/projetos/monju/criativos/..." (antes: caminho local do MP4).
-- arquivo_link: link da mensagem no canal privado "Monju Midias [TD]" (só membros; não é download público).
alter table public.ativos add column if not exists arquivo_link text
  check (arquivo_link is null or arquivo_link ~ '^https://t\.me/c/[0-9]+/[0-9]+$');
comment on column public.ativos.arquivo is 'Caminho remoto no TG Drive (td:/...). Valores sem prefixo td: são caminhos locais legados.';
comment on column public.ativos.arquivo_link is 'Link da mensagem do Telegram (https://t.me/c/<canal>/<message_id>), aberto só por membros do canal.';
