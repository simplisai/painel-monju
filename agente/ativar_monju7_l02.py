#!/usr/bin/env python3
"""Ativação única do lote 02 da Monju 7 (act_2010179599949951), ordenada pelo gestor em 30/11/2026
para 01/12/2026 às 02h de Brasília. Ativa os anúncios não reprovados, os 19 conjuntos e as 5 campanhas
do L02, nessa ordem, e lê de volta. Não mexe em outra conta nem nas campanhas arquivadas.

Uso: python3 -I DASHBOARD_LUCRATIVIDADE/agente/ativar_monju7_l02.py [--simular]
"""
import json, subprocess, sys, time, urllib.parse, urllib.request, urllib.error

V = "v26.0"
ACT = "act_2010179599949951"
CAMPS = ["52617112177823", "52617112324623", "52617112452823", "52617112540223", "52617112587823"]
SIMULAR = "--simular" in sys.argv


def token():
    out = subprocess.run(["supabase", "db", "query", "--remote=ssgsjswcjakqcdxfqpui", "--yes", "-o", "json",
                          "select (public.meta_app_credentials())->>'token' as t"],
                         capture_output=True, text=True, check=True).stdout
    i = min(x for x in (out.find("{"), out.find("[")) if x >= 0)
    d = json.loads(out[i:])
    return (d.get("rows", d) if isinstance(d, dict) else d)[0]["t"]


TK = token()


def call(m, p, params=None):
    url = f"https://graph.facebook.com/{V}/{p}"
    data = None
    if m == "GET":
        url += "?" + urllib.parse.urlencode(params or {})
    else:
        data = urllib.parse.urlencode(params or {}).encode()
    req = urllib.request.Request(url, data=data, method=m, headers={"Authorization": "Bearer " + TK})
    for tent in range(4):
        try:
            return json.load(urllib.request.urlopen(req, timeout=90))
        except urllib.error.HTTPError as e:
            r = json.loads(e.read() or b"{}")
            if r.get("error", {}).get("code") in (4, 17, 613, 80004) and tent < 3:
                time.sleep(120)
                continue
            return r


def ativar(obj, rotulo, espera):
    if SIMULAR:
        print("simular", rotulo, obj)
        return True
    r = call("POST", obj, {"status": "ACTIVE"})
    ok = bool(r.get("success"))
    print("OK  " if ok else "ERRO", rotulo, obj, "" if ok else json.dumps(r)[:300], flush=True)
    time.sleep(espera)
    return ok


conta = call("GET", ACT, {"fields": "name,account_status"})
assert conta.get("name") == "Monju 7", conta
adsets = [x for x in call("GET", f"{ACT}/adsets", {"fields": "id,name,campaign_id", "limit": 100})["data"]
          if x["campaign_id"] in CAMPS]
ads = [x for x in call("GET", f"{ACT}/ads", {"fields": "id,name,effective_status,campaign_id", "limit": 200})["data"]
       if x["campaign_id"] in CAMPS]
print(f"conjuntos {len(adsets)} · anúncios {len(ads)}")
erros = 0
for x in ads:
    if x["effective_status"] in ("DISAPPROVED", "ARCHIVED", "DELETED"):
        print("pula", x["effective_status"], x["name"])
        continue
    erros += not ativar(x["id"], "anúncio " + x["name"], 4)
for x in adsets:
    erros += not ativar(x["id"], "conjunto " + x["name"], 4)
for c in CAMPS:
    erros += not ativar(c, "campanha", 31)

time.sleep(60)
final = call("GET", f"{ACT}/ads", {"fields": "name,effective_status,campaign_id", "limit": 200})["data"]
cont = {}
for x in final:
    if x["campaign_id"] in CAMPS:
        cont[x["effective_status"]] = cont.get(x["effective_status"], 0) + 1
print("leitura de volta dos anúncios:", json.dumps(cont), "· erros:", erros)
