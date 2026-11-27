"""Servidor local do painel: arquivos estáticos sem cache, só em 127.0.0.1.

Uso (de dentro de DASHBOARD_LUCRATIVIDADE):  python3 app/servidor.py
Abre em http://127.0.0.1:5179/app/
"""
import functools
import http.server
import os
import sys

PORTA = int(sys.argv[1]) if len(sys.argv) > 1 else 5179
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # DASHBOARD_LUCRATIVIDADE


class SemCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    handler = functools.partial(SemCache, directory=RAIZ)
    with http.server.ThreadingHTTPServer(("127.0.0.1", PORTA), handler) as httpd:
        print(f"Painel em http://127.0.0.1:{PORTA}/app/", flush=True)
        httpd.serve_forever()
