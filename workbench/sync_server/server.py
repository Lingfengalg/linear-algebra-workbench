# -*- coding: utf-8 -*-
"""
Optional local companion sync server for Linear Algebra Study Workbench.
1. Serves the static production build from ../dist on http://127.0.0.1:8765/
2. Provides GET/PUT /api/state for atomic disk persistence to ./data/study_state.json
Zero external dependencies (Python 3 stdlib only).
"""
import argparse
import json
import mimetypes
import os
import posixpath
import threading
import urllib.parse
import webbrowser
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
WORKBENCH_ROOT = os.path.dirname(HERE)
DIST_DIR = os.path.join(WORKBENCH_ROOT, 'dist')
DATA_DIR = os.path.join(HERE, 'data')
STATE_FILE = os.path.join(DATA_DIR, 'study_state.json')
STATE_LOCK = threading.Lock()

# Ensure critical web font and module MIME types are always registered cleanly on Windows
mimetypes.add_type('application/javascript; charset=utf-8', '.js')
mimetypes.add_type('application/javascript; charset=utf-8', '.mjs')
mimetypes.add_type('text/css; charset=utf-8', '.css')
mimetypes.add_type('application/json; charset=utf-8', '.json')
mimetypes.add_type('font/woff2', '.woff2')
mimetypes.add_type('font/woff', '.woff')
mimetypes.add_type('font/ttf', '.ttf')
mimetypes.add_type('image/svg+xml', '.svg')


def read_disk_state():
    with STATE_LOCK:
        if not os.path.exists(STATE_FILE):
            return None
        with open(STATE_FILE, 'r', encoding='utf-8') as f:
            return json.load(f)


def write_disk_state(obj):
    os.makedirs(DATA_DIR, exist_ok=True)
    tmp_path = STATE_FILE + '.tmp'
    with STATE_LOCK:
        with open(tmp_path, 'w', encoding='utf-8') as f:
            json.dump(obj, f, ensure_ascii=False, indent=2)
        os.replace(tmp_path, STATE_FILE)


class WorkbenchHandler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, fmt, *args):
        # Keep console output crisp and readable
        pass

    def _send_cors(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, PUT, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')

    def _send_json(self, code: int, payload: dict):
        body = json.dumps(payload, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self._send_cors()
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)
        self.wfile.flush()

    def do_OPTIONS(self):
        self.send_response(HTTPStatus.NO_CONTENT)
        self._send_cors()
        self.send_header('Content-Length', '0')
        self.end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        req_path = parsed.path

        if req_path == '/api/health':
            self._send_json(HTTPStatus.OK, {
                'ok': True,
                'mode': 'local-companion',
                'stateFile': STATE_FILE,
                'distReady': os.path.isdir(DIST_DIR),
            })
            return

        if req_path == '/api/state':
            try:
                st = read_disk_state()
                self._send_json(HTTPStatus.OK, {'ok': True, 'state': st})
            except Exception as exc:
                self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {'ok': False, 'error': str(exc)})
            return

        self._serve_static(req_path)

    def do_PUT(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path != '/api/state':
            self._send_json(HTTPStatus.NOT_FOUND, {'ok': False, 'error': 'Unknown endpoint'})
            return
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if length <= 0 or length > 20 * 1024 * 1024:
                self._send_json(HTTPStatus.BAD_REQUEST, {'ok': False, 'error': 'Invalid body size'})
                return
            raw = self.rfile.read(length).decode('utf-8')
            obj = json.loads(raw)
            if not isinstance(obj, dict) or 'attempts' not in obj:
                self._send_json(HTTPStatus.BAD_REQUEST, {'ok': False, 'error': 'Invalid state schema'})
                return
            write_disk_state(obj)
            self._send_json(HTTPStatus.OK, {'ok': True})
        except Exception as exc:
            self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {'ok': False, 'error': str(exc)})

    def _serve_static(self, req_path: str):
        if not os.path.isdir(DIST_DIR):
            msg = 'Frontend build (dist/) missing. Run "npm run build" inside workbench/ first.'.encode('utf-8')
            self.send_response(HTTPStatus.SERVICE_UNAVAILABLE)
            self.send_header('Content-Type', 'text/plain; charset=utf-8')
            self.send_header('Content-Length', str(len(msg)))
            self.end_headers()
            self.wfile.write(msg)
            return

        clean = posixpath.normpath(urllib.parse.unquote(req_path))
        if clean.startswith('..') or '/../' in clean:
            self.send_error(HTTPStatus.FORBIDDEN)
            return

        rel = clean.lstrip('/')
        if not rel:
            rel = 'index.html'

        target = os.path.abspath(os.path.join(DIST_DIR, rel))
        dist_abs = os.path.abspath(DIST_DIR)
        if not target.startswith(dist_abs):
            self.send_error(HTTPStatus.FORBIDDEN)
            return

        if os.path.isdir(target):
            target = os.path.join(target, 'index.html')
        if not os.path.isfile(target):
            # HashRouter fallback to index.html for clean entry
            target = os.path.join(dist_abs, 'index.html')

        ctype, _ = mimetypes.guess_type(target)
        if not ctype:
            ctype = 'application/octet-stream'

        with open(target, 'rb') as f:
            data = f.read()

        self.send_response(HTTPStatus.OK)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(data)))
        if target.endswith(('.html', '.json')):
            self.send_header('Cache-Control', 'no-cache')
        else:
            self.send_header('Cache-Control', 'public, max-age=86400')
        self.end_headers()
        self.wfile.write(data)


def main():
    parser = argparse.ArgumentParser(description='Linear Algebra Workbench local sync server')
    parser.add_argument('--host', default='127.0.0.1')
    parser.add_argument('--port', type=int, default=8765)
    parser.add_argument('--open', action='store_true', help='Open browser on startup')
    args = parser.parse_args()

    os.makedirs(DATA_DIR, exist_ok=True)
    server = ThreadingHTTPServer((args.host, args.port), WorkbenchHandler)
    url = f'http://{args.host}:{args.port}/'
    print(f'Linear Algebra Workbench running at {url}')
    print(f'Disk state sync file: {STATE_FILE}')
    if args.open:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\nShutting down workbench server...')
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
