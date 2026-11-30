"""Serveur local pour le développement : désactive le cache du navigateur."""
import http.server
import socketserver


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, max-age=0")
        super().end_headers()


socketserver.TCPServer.allow_reuse_address = True
with socketserver.TCPServer(("127.0.0.1", 8080), NoCacheHandler) as httpd:
    print("http://127.0.0.1:8080")
    httpd.serve_forever()
