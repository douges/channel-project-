#!/usr/bin/env python3
"""
GraphoClip — servidor local opcional (importação a partir de links do YouTube).

Uso:
    pip install yt-dlp
    python server/server.py
    Abra http://127.0.0.1:8765

Com este servidor rodando, o GraphoClip consegue, a partir de um link do YouTube:
  - GET  /api/health              -> {ok, ytDlp}
  - POST /api/youtube/import      {url} -> título, autor, duração e legendas (pt/en, com tempos)
  - POST /api/youtube/download    {url} -> baixa o vídeo (até 1080p, MP4) p/ server/files/ e devolve
                                           a URL + título + legendas, para editar/cortar/exportar.

Apenas use links de vídeos seus ou devidamente licenciados.
Somente stdlib + yt-dlp (opcional). Escuta apenas em 127.0.0.1.
"""
import json
import re
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

ROOT = Path(__file__).resolve().parent.parent
SERVER_DIR = Path(__file__).resolve().parent
FILES_DIR = SERVER_DIR / "files"
FILES_DIR.mkdir(parents=True, exist_ok=True)
PORT = 8765

_ffmpeg_location = None


def ensure_ffmpeg():
    """Localiza o FFmpeg: PATH do sistema, server/bin/ ou baixa o build portátil (Windows, 1ª vez)."""
    global _ffmpeg_location
    if _ffmpeg_location:
        return _ffmpeg_location
    import shutil
    found = shutil.which("ffmpeg")
    if found:
        _ffmpeg_location = found
        return found
    exe_name = "ffmpeg.exe" if sys.platform.startswith("win") else "ffmpeg"
    local = SERVER_DIR / "bin" / exe_name
    if local.is_file():
        _ffmpeg_location = str(local)
        return _ffmpeg_location
    if sys.platform.startswith("win"):
        try:
            import io, urllib.request, zipfile
            print("Baixando FFmpeg portátil (primeira vez, ~35 MB)...")
            url = "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip"
            with urllib.request.urlopen(url, timeout=120) as r:
                data = r.read()
            local.parent.mkdir(parents=True, exist_ok=True)
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                for name in z.namelist():
                    base = Path(name).name
                    if base in ("ffmpeg.exe", "ffprobe.exe") and "/bin/" in name.replace("\\", "/"):
                        (SERVER_DIR / "bin" / base).write_bytes(z.read(name))
            if local.is_file():
                _ffmpeg_location = str(local)
                return _ffmpeg_location
        except Exception as e:
            print("Não foi possível baixar o FFmpeg portátil:", e)
    return None

try:
    import yt_dlp  # type: ignore
except Exception:
    yt_dlp = None


def safe_id(v):
    return re.sub(r"[^A-Za-z0-9_-]", "", str(v or ""))[:40] or "video"


def parse_vtt(path):
    text = Path(path).read_text(encoding="utf-8", errors="ignore")
    cues = []
    current = None
    def to_sec(h, m, s, ms):
        return int(h) * 3600 + int(m) * 60 + int(s) + int(ms) / 1000.0
    for line in text.splitlines():
        t = re.match(r"(\d+):(\d+):(\d+)\.(\d+)\s+-->\s+(\d+):(\d+):(\d+)\.(\d+)", line)
        if t:
            if current and current["text"].strip():
                cues.append(current)
            current = {"start": to_sec(*t.groups()[0:4]), "end": to_sec(*t.groups()[4:8]), "text": ""}
            continue
        if current is None:
            continue
        if not line.strip():
            if current["text"].strip():
                cues.append(current)
            current = None
            continue
        clean = re.sub(r"<[^>]+>", " ", line).strip()
        if clean:
            current["text"] = (current["text"] + " " + clean).strip()
    if current and current["text"].strip():
        cues.append(current)
    return cues


def find_subtitle_file(vid):
    exts = (".vtt", ".json3", ".srv1", ".srv3", ".srt", ".ass")
    candidates = []
    for ext in exts:
        candidates += list(FILES_DIR.glob(safe_id(vid) + ".*" + ext)) + list(FILES_DIR.glob(safe_id(vid) + ext))
    if not candidates:
        return None
    def score(c):
        name = c.name
        lang = 0
        if "pt-BR" in name or "pt_BR" in name:
            lang = 0
        elif ".pt." in name or ".pt-" in name or name.endswith(".pt.vtt"):
            lang = 1
        elif ".en." in name or ".en-" in name:
            lang = 2
        ext_rank = exts.index(c.suffix.lower()) if c.suffix.lower() in exts else 99
        return (lang, ext_rank)
    candidates.sort(key=score)
    return candidates[0]


def parse_json3(path):
    data = json.loads(Path(path).read_text(encoding="utf-8", errors="ignore"))
    cues = []
    for ev in data.get("events") or []:
        txt = "".join(seg.get("utf8", "") for seg in (ev.get("segs") or [])).replace("\n", " ").strip()
        txt = re.sub(r"\s+", " ", txt)
        if not txt:
            continue
        start = (ev.get("tStartMs") or 0) / 1000.0
        dur = (ev.get("dDurationMs") or 2000) / 1000.0
        cues.append({"start": start, "end": start + dur, "text": txt})
    return cues


def parse_srv(path):
    import xml.etree.ElementTree as ET
    cues = []
    try:
        root = ET.parse(path).getroot()
    except Exception:
        return cues
    for p in root.iter("p"):
        txt = re.sub(r"\s+", " ", "".join(p.itertext())).strip()
        if not txt:
            continue
        try:
            start = float(p.get("begin") or 0)
            dur = float(p.get("dur") or 2)
        except ValueError:
            continue
        cues.append({"start": start, "end": start + dur, "text": txt})
    return cues


def parse_subtitle_file(path, vid):
    suffix = Path(path).suffix.lower()
    if suffix == ".vtt":
        return parse_vtt(path)
    if suffix == ".json3":
        return parse_json3(path)
    if suffix in (".srv1", ".srv2", ".srv3"):
        return parse_srv(path)
    if suffix == ".srt":
        text = Path(path).read_text(encoding="utf-8", errors="ignore").replace(",", ".")
        tmp = FILES_DIR / (safe_id(vid) + ".__tmp.vtt")
        tmp.write_text(text, encoding="utf-8")
        try:
            return parse_vtt(tmp)
        finally:
            try:
                tmp.unlink()
            except Exception:
                pass
    return []


def ydl_options(download):
    opts = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "skip_download": not download,
        "writesubtitles": True,
        "writeautomaticsub": True,
        "subtitleslangs": ["pt-BR", "pt", "en", "en-orig"],
        "ignoreerrors": True,
        "subtitlesformat": "vtt/json3/srv1/best",
        "outtmpl": str(FILES_DIR / "%(id)s.%(ext)s"),
        "socket_timeout": 20,
    }
    if download:
        opts.update({
            # Prefere H.264+AAC: o FFmpeg do navegador (GraphoClip) não decodifica AV1.
            "format": "bv*[vcodec^=avc][height<=1080]+ba[acodec^=mp4a]/bv*[vcodec^=avc][height<=1080]+ba/bv*[height<=1080]+ba/b[height<=1080]",
            "merge_output_format": "mp4",
            "restrictfilenames": True,
        })
        ffmpeg_loc = ensure_ffmpeg()
        if ffmpeg_loc:
            opts["ffmpeg_location"] = ffmpeg_loc
    return opts


def extract(url, download):
    if yt_dlp is None:
        raise RuntimeError("yt-dlp não instalado no servidor. Rode: pip install yt-dlp")
    with yt_dlp.YoutubeDL(ydl_options(download)) as ydl:
        # download=True mesmo no modo importação: é o process_info que baixa as legendas
        # (o skip_download nas opções é o que evita baixar o vídeo nesse modo).
        info = ydl.extract_info(url, download=True)
    vid = safe_id(info.get("id"))
    sub_file = find_subtitle_file(vid)
    subtitles = parse_subtitle_file(sub_file, vid) if sub_file else []
    transcript = " ".join(s["text"] for s in subtitles).strip()
    data = {
        "id": vid,
        "title": info.get("title") or "",
        "author": info.get("uploader") or info.get("channel") or "",
        "duration": info.get("duration"),
        "thumbnail": info.get("thumbnail") or "",
        "width": info.get("width"),
        "height": info.get("height"),
        "transcript": transcript,
        "subtitles": subtitles,
    }
    if download:
        filename = None
        req = info.get("requested_downloads") or []
        if req and req[0].get("filepath"):
            filename = Path(req[0]["filepath"]).name
        # Sem FFmpeg no sistema, o yt-dlp baixa vídeo e áudio separados e NÃO junta:
        # o caminho "merged" indicado não existe. Nesse caso, baixa um formato único
        # (áudio+vídeo juntos) e marca a resolução real dessa segunda passagem.
        if filename and not (FILES_DIR / filename).is_file():
            opts2 = ydl_options(True)
            opts2["format"] = "b[height<=720][ext=mp4]/b[height<=720]/b"
            try:
                with yt_dlp.YoutubeDL(opts2) as ydl2:
                    info2 = ydl2.extract_info(url, download=True)
                req2 = info2.get("requested_downloads") or []
                cand = Path(req2[0]["filepath"]).name if req2 and req2[0].get("filepath") else None
                if cand and (FILES_DIR / cand).is_file():
                    filename = cand
                    data["width"] = info2.get("width") or data["width"]
                    data["height"] = info2.get("height") or data["height"]
                else:
                    filename = None
            except Exception:
                filename = None
        if not filename or not (FILES_DIR / filename).is_file():
            # Último recurso: qualquer arquivo único (não os streams separados .fNNN) já baixado.
            for c in sorted(FILES_DIR.glob(vid + ".*")):
                if c.suffix.lower() in (".mp4", ".mkv", ".webm", ".mov") and not re.search(r"\.f\d+$", c.stem):
                    filename = c.name
                    break
        if not filename or not (FILES_DIR / filename).is_file():
            raise RuntimeError("O download terminou, mas o arquivo final não foi localizado (instale o FFmpeg no sistema para juntar áudio+vídeo em 1080p: winget install Gyan.FFmpeg).")
        data["fileUrl"] = "/files/" + filename
        data["filename"] = filename
    return data


class Handler(BaseHTTPRequestHandler):
    server_version = "GraphoClip/1.0"

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        super().end_headers()

    def log_message(self, fmt, *args):
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    def send_json(self, obj, status=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/api/health":
            self.send_json({"ok": True, "ytDlp": yt_dlp is not None})
            return
        if path.startswith("/files/"):
            self.serve_file(FILES_DIR / unquote(path[len("/files/"):]))
            return
        # Arquivos estáticos do projeto
        rel = "index.html" if path in ("/", "") else path.lstrip("/")
        self.serve_file(ROOT / rel, root=ROOT)

    def serve_file(self, target, root=None):
        try:
            resolved = Path(target).resolve()
            base = (root or FILES_DIR).resolve()
            if base not in resolved.parents and resolved != base:
                self.send_json({"error": "caminho inválido"}, 400)
                return
            if not resolved.is_file():
                self.send_json({"error": "arquivo não encontrado"}, 404)
                return
            types = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
                     ".js": "text/javascript; charset=utf-8", ".mp4": "video/mp4",
                     ".webm": "video/webm", ".mov": "video/quicktime", ".mkv": "video/x-matroska",
                     ".vtt": "text/vtt; charset=utf-8", ".md": "text/plain; charset=utf-8"}
            ctype = types.get(resolved.suffix.lower(), "application/octet-stream")
            # Range support (206) so the browser <video> can seek/scrub large files.
            size = resolved.stat().st_size
            start, end, status = 0, size - 1, 200
            range_header = self.headers.get("Range") or ""
            m = re.match(r"bytes=(\d*)-(\d*)", range_header)
            if m and size > 0:
                if m.group(1):
                    start = int(m.group(1))
                    end = int(m.group(2)) if m.group(2) else size - 1
                elif m.group(2):
                    start = max(0, size - int(m.group(2)))
                end = min(end, size - 1)
                if start > end or start >= size:
                    self.send_response(416)
                    self.send_header("Content-Range", f"bytes */{size}")
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
                status = 206
            self.send_response(status)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(end - start + 1) if size else "0")
            self.send_header("Accept-Ranges", "bytes")
            if status == 206:
                self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
            self.end_headers()
            if self.command != "HEAD" and size:
                remaining = end - start + 1
                with open(resolved, "rb") as fh:
                    fh.seek(start)
                    while remaining > 0:
                        chunk = fh.read(min(262144, remaining))
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                        remaining -= len(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def do_POST(self):
        path = urlparse(self.path).path
        if path not in ("/api/youtube/import", "/api/youtube/download"):
            self.send_json({"error": "rota não encontrada"}, 404)
            return
        try:
            length = int(self.headers.get("Content-Length") or 0)
            payload = json.loads(self.rfile.read(length).decode("utf-8") or "{}") if length else {}
        except Exception:
            self.send_json({"error": "JSON inválido"}, 400)
            return
        url = (payload.get("url") or "").strip()
        if not url:
            self.send_json({"error": "informe a URL do vídeo"}, 400)
            return
        try:
            data = extract(url, download=(path == "/api/youtube/download"))
            self.send_json(data)
        except RuntimeError as e:
            self.send_json({"error": str(e)[:500]}, 501)
        except Exception as e:
            self.send_json({"error": (str(e) or e.__class__.__name__)[:500]}, 500)


def main():
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print("GraphoClip local: http://127.0.0.1:%d" % PORT)
    print("yt-dlp:", "OK" if yt_dlp else "NÃO instalado (rode: pip install yt-dlp)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nEncerrado.")


if __name__ == "__main__":
    main()
