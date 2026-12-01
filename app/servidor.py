"""Servidor local do painel: arquivos estáticos sem cache, só em 127.0.0.1.

Uso (de dentro de DASHBOARD_LUCRATIVIDADE):  python3 app/servidor.py
Abre em http://127.0.0.1:5179/app/

Prévia das mídias do TG Drive (só no Mac, com o `td` logado):
  /midia/status            {"ok": true} quando o `td` existe (o painel decide se mostra os players)
  /midia?a=<caminho td>    o arquivo, baixado com `td get` só quando alguém abre (aceita Range)
  /midia/mini?a=<caminho>  miniatura JPG de 320 px (imagem ou quadro do vídeo), gerada com ffmpeg
Só a miniatura fica guardada (~/Library/Caches/monju-painel/mini). O arquivo completo é temporário:
o da miniatura é apagado logo depois de gerá-la, e o que foi aberto no player é apagado 10 min
depois do último acesso (e tudo na partida do servidor). Só vale /projetos/monju/.
"""
import functools
import hashlib
import http.server
import json
import mimetypes
import os
import shutil
import subprocess
import sys
import threading
import time
import urllib.parse

PORTA = int(sys.argv[1]) if len(sys.argv) > 1 else 5179
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # DASHBOARD_LUCRATIVIDADE
CACHE = os.path.expanduser("~/Library/Caches/monju-painel")
TD = shutil.which("td") or os.path.expanduser("~/.local/bin/td")
FFMPEG = shutil.which("ffmpeg") or next((p for p in [os.path.expanduser("~/.nvm/versions/node/v26.13.1/bin/ffmpeg")] if os.path.exists(p)), None)
PREFIXO = "/projetos/monju/"
TEMPO_ABERTO = 600  # segundos que o arquivo completo fica no Mac depois do último acesso do player
ACESSO: dict[str, float] = {}  # arquivo local → último acesso do player
ACESSO_LOCK = threading.Lock()

# o td usa uma sessão só: um download por vez, e o mesmo arquivo nunca é pedido duas vezes.
# O que a pessoa abre no player passa na frente das miniaturas da lista.
FILA = threading.Condition()
ESTADO = {"ocupado": False}
URGENTES: dict[str, int] = {}  # caminho → pedidos de player esperando
EM_CURSO: dict[str, threading.Lock] = {}
EM_CURSO_LOCK = threading.Lock()


def td_get(remoto: str, destino: str):
    with FILA:
        while ESTADO["ocupado"] or (remoto not in URGENTES and URGENTES):
            FILA.wait()
        ESTADO["ocupado"] = True
    try:
        return subprocess.run([TD, "get", remoto, destino, "--json", "--wait"], capture_output=True, text=True, timeout=600)
    finally:
        with FILA:
            ESTADO["ocupado"] = False
            FILA.notify_all()


def caminho_remoto(q: str) -> str | None:
    a = (urllib.parse.parse_qs(q).get("a") or [""])[0]
    if a.startswith("td:"):
        a = a[3:]
    a = "/" + a.lstrip("/")
    if not a.startswith(PREFIXO) or ".." in a.split("/"):
        return None
    return a


def no_cache(remoto: str, urgente: bool = False) -> str:
    """Baixa com `td get` na primeira vez; devolve o caminho local."""
    h = hashlib.sha1(remoto.encode()).hexdigest()
    local = os.path.join(CACHE, "midia", h + os.path.splitext(remoto)[1].lower())
    if os.path.exists(local):
        return local
    if urgente:
        with FILA:
            URGENTES[remoto] = URGENTES.get(remoto, 0) + 1
            FILA.notify_all()
    try:
        return baixar(remoto, local)
    finally:
        if urgente:
            with FILA:
                URGENTES[remoto] -= 1
                if not URGENTES[remoto]:
                    del URGENTES[remoto]
                FILA.notify_all()


def baixar(remoto: str, local: str) -> str:
    with EM_CURSO_LOCK:
        trava = EM_CURSO.setdefault(remoto, threading.Lock())
    with trava:
        if os.path.exists(local):
            return local
        os.makedirs(os.path.dirname(local), exist_ok=True)
        tmp = local + ".part"
        if os.path.exists(tmp):  # sobra de um download interrompido
            os.remove(tmp)
        r = td_get(remoto, tmp)
        if r.returncode != 0 or not os.path.exists(tmp):
            raise FileNotFoundError((r.stdout or r.stderr or "td get falhou").strip()[:300])
        os.replace(tmp, local)
        return local


def miniatura(remoto: str) -> str:
    h = hashlib.sha1(remoto.encode()).hexdigest()
    mini = os.path.join(CACHE, "mini", h + ".jpg")
    if os.path.exists(mini):
        return mini
    if not FFMPEG:
        raise FileNotFoundError("ffmpeg não encontrado")
    origem = no_cache(remoto)
    try:
        return gerar_miniatura(remoto, origem, mini)
    finally:
        # o arquivo foi baixado só para a miniatura: sai na hora (se ninguém abriu no player)
        with ACESSO_LOCK:
            aberto = origem in ACESSO
        if not aberto and os.path.exists(origem):
            os.remove(origem)


def gerar_miniatura(remoto: str, origem: str, mini: str) -> str:
    os.makedirs(os.path.dirname(mini), exist_ok=True)
    video = (mimetypes.guess_type(remoto)[0] or "").startswith("video")
    args = [FFMPEG, "-v", "error", "-y"] + (["-ss", "1"] if video else []) + ["-i", origem, "-frames:v", "1", "-vf", "scale=320:-2", "-q:v", "5", mini + ".tmp.jpg"]
    r = subprocess.run(args, capture_output=True, text=True, timeout=120)
    if r.returncode != 0 and video:  # vídeo com menos de 1 s: pega o primeiro quadro
        args[args.index("-ss"):args.index("-ss") + 2] = []
        r = subprocess.run(args, capture_output=True, text=True, timeout=120)
    if r.returncode != 0:
        raise FileNotFoundError(r.stderr.strip()[:300] or "ffmpeg falhou")
    os.replace(mini + ".tmp.jpg", mini)
    return mini


# Miniaturas em segundo plano: o pedido volta na hora (marcador cinza enquanto não existe), para a
# lista não prender as 6 conexões que o navegador abre com o servidor e travar o player.
MINI_FILA: list[str] = []
MINI_SET: set[str] = set()
MINI_CV = threading.Condition()
MARCADOR = b'<svg xmlns="http://www.w3.org/2000/svg" width="44" height="58"><rect width="44" height="58" fill="#2a2f37"/></svg>'


def pedir_miniatura(remoto: str):
    with MINI_CV:
        if remoto not in MINI_SET:
            MINI_SET.add(remoto)
            MINI_FILA.append(remoto)
            MINI_CV.notify()


def trabalhador_miniaturas():
    while True:
        with MINI_CV:
            while not MINI_FILA:
                MINI_CV.wait()
            remoto = MINI_FILA.pop()  # a mais recente primeiro: é a que está na tela
        try:
            miniatura(remoto)
        except Exception as e:  # noqa: BLE001
            print("miniatura:", remoto, str(e)[:120], flush=True)
        finally:
            with MINI_CV:
                MINI_SET.discard(remoto)


def limpar_midia(tudo: bool = False):
    """Apaga os arquivos completos fora de uso (a miniatura fica)."""
    pasta = os.path.join(CACHE, "midia")
    if not os.path.isdir(pasta):
        return
    agora = time.time()
    for nome in os.listdir(pasta):
        p = os.path.join(pasta, nome)
        with ACESSO_LOCK:
            ultimo = ACESSO.get(p)
        if ultimo is None:
            try:
                ultimo = os.path.getmtime(p)
            except OSError:
                continue
        parcial = ".part" in nome  # download em curso: só se estiver parado há 1 h
        if tudo or agora - ultimo > (3600 if parcial else TEMPO_ABERTO):
            try:
                os.remove(p)
            except OSError:
                pass
            with ACESSO_LOCK:
                ACESSO.pop(p, None)


def limpador():
    while True:
        time.sleep(60)
        limpar_midia()


def mini_pronta(remoto: str) -> str | None:
    p = os.path.join(CACHE, "mini", hashlib.sha1(remoto.encode()).hexdigest() + ".jpg")
    return p if os.path.exists(p) else None


class Painel(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "private, max-age=86400" if self.path.startswith("/midia") and not getattr(self, "provisorio", False) else "no-store")
        super().end_headers()

    def log_message(self, *args):
        pass

    def do_GET(self):
        url = urllib.parse.urlsplit(self.path)
        if url.path == "/midia/status":
            return self.json({"ok": bool(TD and os.path.exists(TD)), "miniatura": bool(FFMPEG)})
        if url.path in ("/midia", "/midia/mini"):
            remoto = caminho_remoto(url.query)
            if not remoto:
                return self.json({"ok": False, "erro": "caminho fora de /projetos/monju/"}, 400)
            if url.path == "/midia/mini":
                pronta = mini_pronta(remoto)
                if pronta:
                    return self.arquivo(pronta, "image/jpeg")
                pedir_miniatura(remoto)
                self.provisorio = True
                self.send_response(200)
                self.send_header("Content-Type", "image/svg+xml")
                self.send_header("Content-Length", str(len(MARCADOR)))
                self.send_header("X-Miniatura", "gerando")
                self.end_headers()
                self.wfile.write(MARCADOR)
                return
            try:
                local = no_cache(remoto, urgente=True)
                with ACESSO_LOCK:
                    ACESSO[local] = time.time()
            except Exception as e:  # noqa: BLE001 — devolve o motivo para o console do painel
                return self.json({"ok": False, "erro": str(e)}, 404)
            return self.arquivo(local, "image/jpeg" if url.path == "/midia/mini" else mimetypes.guess_type(remoto)[0])
        return super().do_GET()

    def json(self, obj, status=200):
        corpo = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(corpo)))
        self.end_headers()
        self.wfile.write(corpo)

    def arquivo(self, local, tipo):
        """Serve com suporte a Range (o player de vídeo e áudio pede pedaços para avançar)."""
        total = os.path.getsize(local)
        ini, fim, parcial = 0, total - 1, False
        rng = self.headers.get("Range", "")
        if rng.startswith("bytes="):
            a, _, b = rng[6:].split(",")[0].partition("-")
            try:
                if a:
                    ini, fim = int(a), (int(b) if b else total - 1)
                else:
                    ini = max(0, total - int(b))
                fim = min(fim, total - 1)
                parcial = ini <= fim
            except ValueError:
                pass
            if not parcial:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{total}")
                self.end_headers()
                return
        self.send_response(206 if parcial else 200)
        self.send_header("Content-Type", tipo or "application/octet-stream")
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(fim - ini + 1))
        if parcial:
            self.send_header("Content-Range", f"bytes {ini}-{fim}/{total}")
        self.end_headers()
        try:
            with open(local, "rb") as f:
                f.seek(ini)
                falta = fim - ini + 1
                while falta > 0:
                    bloco = f.read(min(65536, falta))
                    if not bloco:
                        break
                    self.wfile.write(bloco)
                    falta -= len(bloco)
        except (BrokenPipeError, ConnectionResetError):
            pass  # o player cancelou o pedido ao avançar


if __name__ == "__main__":
    limpar_midia(tudo=True)  # arquivo completo não sobrevive ao servidor
    threading.Thread(target=trabalhador_miniaturas, daemon=True).start()
    threading.Thread(target=limpador, daemon=True).start()
    handler = functools.partial(Painel, directory=RAIZ)
    with http.server.ThreadingHTTPServer(("127.0.0.1", PORTA), handler) as httpd:
        print(f"Painel em http://127.0.0.1:{PORTA}/app/ · prévia do TG Drive: {'sim' if TD and os.path.exists(TD) else 'não (td ausente)'}", flush=True)
        httpd.serve_forever()
