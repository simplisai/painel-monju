#!/bin/sh
# Gera app/config.js a partir de SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY.
# Roda no build do Netlify (netlify.toml) e também no Mac, para testar:
#   SUPABASE_URL=... SUPABASE_PUBLISHABLE_KEY=... sh scripts/gerar-config.sh
# Só aceita a chave publicável: a secreta nunca deve ir para o navegador.
set -eu

DESTINO="$(cd "$(dirname "$0")/.." && pwd)/app/config.js"

: "${SUPABASE_URL:?defina SUPABASE_URL (ex.: https://<projeto>.supabase.co)}"
: "${SUPABASE_PUBLISHABLE_KEY:?defina SUPABASE_PUBLISHABLE_KEY (chave publicável do Supabase)}"

# Valida o formato antes de escrever em JS (evita aspas ou código injetado).
if ! printf '%s' "$SUPABASE_URL" | grep -Eq '^https://[a-z0-9-]+\.supabase\.co$'; then
  echo "SUPABASE_URL inválida: use https://<projeto>.supabase.co, sem barra no fim" >&2
  exit 1
fi
if ! printf '%s' "$SUPABASE_PUBLISHABLE_KEY" | grep -Eq '^[A-Za-z0-9._-]+$'; then
  echo "SUPABASE_PUBLISHABLE_KEY com caracteres inesperados" >&2
  exit 1
fi
case "$SUPABASE_PUBLISHABLE_KEY" in
  sb_secret_*)
    echo "Essa é a chave secreta. Use a publicável (sb_publishable_...)." >&2
    exit 1 ;;
esac

cat > "$DESTINO" <<JS
// Chave publicável (pública por definição; o acesso é controlado por login + RLS).
// Gerado por scripts/gerar-config.sh; não versionar.
window.MONJU_CFG = {
  url: "$SUPABASE_URL",
  key: "$SUPABASE_PUBLISHABLE_KEY",
};
JS
echo "app/config.js gerado para $SUPABASE_URL"
