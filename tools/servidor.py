"""Servidor local para testar o app no computador.

Igual ao `python -m http.server`, mas manda o navegador sempre conferir a versão nova dos arquivos
(sem isso, depois de editar, o navegador pode continuar mostrando a versão antiga por um tempo).

Uso:  python tools/servidor.py        (abre em http://localhost:8765/)
      python tools/servidor.py 9000   (outra porta)
"""
import functools
import http.server
import os
import sys


class SemCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()


def main():
    porta = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    raiz = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    handler = functools.partial(SemCache, directory=raiz)
    with http.server.ThreadingHTTPServer(('127.0.0.1', porta), handler) as srv:
        print(f'E agora? rodando em http://localhost:{porta}/  (Ctrl+C para parar)', flush=True)
        try:
            srv.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
