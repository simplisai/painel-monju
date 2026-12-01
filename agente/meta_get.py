#!/usr/bin/env python3
"""Leitura em tempo real da Meta Marketing API para o agente analista Monju.

Só GET. Só as três contas permitidas (ou IDs numéricos de objetos dentro delas).
O token vem do Vault do Supabase (função meta_app_credentials) e nunca é impresso.

Uso:
  python3 -I DASHBOARD_LUCRATIVIDADE/agente/meta_get.py <caminho> [chave=valor ...]

Exemplos:
  meta_get.py act_1797648228154865/insights level=campaign date_preset=today \
      fields=campaign_name,spend,impressions,conversions,conversion_values
  meta_get.py act_1797648228154865/insights level=ad date_preset=last_7d breakdowns=country \
      fields=ad_name,spend,impressions,unique_inline_link_clicks,actions,conversions
  meta_get.py 120250895278870098 fields=name,effective_status,daily_budget
Pagina sozinho (até 20 páginas) e imprime JSON com {"data": [...]}.
"""
import json
import re
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request

VERSAO = "v26.0"
PROJETO = "ssgsjswcjakqcdxfqpui"
CONTAS = {
    "act_1797648228154865": "Monju - Externo (operação, leitura e escrita — este script só lê)",
    "act_5771998239692036": "Monju 4 (benchmark, somente leitura)",
    "act_1453023023520818": "Lucas - Pessoal (benchmark, somente leitura)",
    "act_1843832756841638": "Monju 6 (Brasil, limite de lance; leitura e escrita desde 27/11/2026 — este script só lê)",
    "act_2010179599949951": "Monju 7 (Brasil, limite de lance, lote 02; liberada pelo gestor em 30/11/2026 — este script só lê)",
}


def token() -> str:
    sql = "select (public.meta_app_credentials())->>'token' as t"
    out = subprocess.run(
        ["supabase", "db", "query", f"--remote={PROJETO}", "--yes", "-o", "json", sql],
        capture_output=True, text=True, check=True,
    ).stdout
    inicio = min(i for i in (out.find("{"), out.find("[")) if i >= 0)
    d = json.loads(out[inicio:])
    linhas = d.get("rows", d) if isinstance(d, dict) else d
    t = linhas[0]["t"] if linhas else None
    if not t:
        sys.exit("token Meta ausente no Supabase")
    return t


def permitido(caminho: str) -> bool:
    raiz = caminho.strip("/").split("/")[0]
    if raiz.startswith("act_"):
        return raiz in CONTAS
    return bool(re.fullmatch(r"\d{6,}", raiz))  # campanha, conjunto, anúncio, criativo, vídeo


def main() -> None:
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    caminho = sys.argv[1].strip("/")
    if not permitido(caminho):
        sys.exit(f"bloqueado: {caminho} não pertence às contas permitidas {list(CONTAS)}")
    params = dict(a.split("=", 1) for a in sys.argv[2:])
    params.setdefault("limit", "500")
    tk = token()
    url = f"https://graph.facebook.com/{VERSAO}/{caminho}?" + urllib.parse.urlencode(params)
    dados, paginas = [], 0
    while url and paginas < 20:
        req = urllib.request.Request(url, headers={"Authorization": "Bearer " + tk})
        try:
            j = json.load(urllib.request.urlopen(req, timeout=90))
        except urllib.error.HTTPError as e:
            j = json.loads(e.read() or b"{}")
        if "error" in j:
            sys.exit(json.dumps({"erro": j["error"].get("message")}, ensure_ascii=False))
        if "data" not in j:  # objeto único
            print(json.dumps(j, ensure_ascii=False, indent=1))
            return
        dados.extend(j["data"])
        url = (j.get("paging") or {}).get("next")
        paginas += 1
    print(json.dumps({"data": dados, "paginas": paginas}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
