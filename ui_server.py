from __future__ import annotations

import json
import mimetypes
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from memory_core import MemoryStore

ROOT = Path(__file__).resolve().parent
WEB_ROOT = ROOT / "web"
LOG_ROOT = ROOT / "logs"
SETTINGS_PATH = ROOT / "settings.json"
HOST = "127.0.0.1"
PORT = 8787

DEFAULT_SETTINGS = {
    "appName": "AGI Memory",
    "language": "zh-CN",
    "theme": "dark",
    "accentColor": "#0f766e",
    "memoryListLimit": 50,
    "defaultMemoryType": "fact",
    "defaultImportance": 3,
    "defaultConfidence": 0.8,
    "confirmBeforeDelete": True,
    "autoRebuildLinks": False,
    "showGraphOnStartup": False,
    "logRetentionDays": 14,
}


def normalize_settings(payload: dict | None) -> dict:
    raw = {**DEFAULT_SETTINGS, **(payload or {})}
    memory_types = {"fact", "event", "lesson", "preference", "project", "note"}

    settings = dict(DEFAULT_SETTINGS)
    settings["appName"] = str(raw.get("appName") or DEFAULT_SETTINGS["appName"]).strip() or DEFAULT_SETTINGS["appName"]
    settings["language"] = "zh-CN"
    settings["theme"] = raw.get("theme") if raw.get("theme") in {"light", "dark", "system"} else "dark"
    accent = str(raw.get("accentColor") or DEFAULT_SETTINGS["accentColor"]).strip()
    settings["accentColor"] = accent if len(accent) == 7 and accent.startswith("#") else DEFAULT_SETTINGS["accentColor"]
    settings["memoryListLimit"] = min(200, max(10, int(raw.get("memoryListLimit") or 50)))
    settings["defaultMemoryType"] = raw.get("defaultMemoryType") if raw.get("defaultMemoryType") in memory_types else "fact"
    settings["defaultImportance"] = min(5, max(1, int(raw.get("defaultImportance") or 3)))
    settings["defaultConfidence"] = min(1.0, max(0.0, round(float(raw.get("defaultConfidence") or 0.8), 2)))
    settings["confirmBeforeDelete"] = bool(raw.get("confirmBeforeDelete"))
    settings["autoRebuildLinks"] = bool(raw.get("autoRebuildLinks"))
    settings["showGraphOnStartup"] = bool(raw.get("showGraphOnStartup"))
    settings["logRetentionDays"] = min(90, max(1, int(raw.get("logRetentionDays") or 14)))
    settings["paths"] = {
        "project": str(ROOT),
        "database": str(ROOT / "memory.sqlite"),
        "logs": str(LOG_ROOT),
        "settings": str(SETTINGS_PATH),
    }
    return settings

def load_settings() -> dict:
    if not SETTINGS_PATH.exists():
        settings = normalize_settings({})
        save_settings(settings)
        return settings
    try:
        return normalize_settings(json.loads(SETTINGS_PATH.read_text(encoding="utf-8")))
    except Exception:
        return normalize_settings({})


def save_settings(settings: dict) -> None:
    SETTINGS_PATH.write_text(json.dumps(normalize_settings(settings), ensure_ascii=False, indent=2), encoding="utf-8")


def prune_logs(retention_days: int) -> int:
    LOG_ROOT.mkdir(exist_ok=True)
    cutoff = time.time() - retention_days * 86400
    removed = 0
    for item in LOG_ROOT.glob("*.log"):
        try:
            if item.stat().st_mtime < cutoff:
                item.unlink()
                removed += 1
        except OSError:
            continue
    return removed


def list_logs() -> list[dict]:
    LOG_ROOT.mkdir(exist_ok=True)
    logs = []
    for item in sorted(LOG_ROOT.glob("*.log"), key=lambda path: path.stat().st_mtime, reverse=True):
        stat = item.stat()
        logs.append({
            "name": item.name,
            "size": stat.st_size,
            "updated_at": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(stat.st_mtime)),
            "path": str(item),
        })
    return logs


def send_json(handler: BaseHTTPRequestHandler, status: int, payload: object) -> None:
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(data)))
    handler.end_headers()
    handler.wfile.write(data)


def memory_to_dict(item: object) -> dict:
    if hasattr(item, "__dict__"):
        return dict(item.__dict__)
    return dict(item)


class UiHandler(BaseHTTPRequestHandler):
    server_version = "AgiMemoryUI/0.1"

    def log_message(self, format: str, *args: object) -> None:
        return

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/"):
            self.handle_api_get(parsed.path, parse_qs(parsed.query))
            return
        self.serve_static(parsed.path)

    def do_POST(self) -> None:
        self.handle_api_write("POST")

    def do_PUT(self) -> None:
        self.handle_api_write("PUT")

    def do_DELETE(self) -> None:
        parsed = urlparse(self.path)
        parts = parsed.path.strip("/").split("/")
        if parts[:2] == ["api", "memories"] and len(parts) == 3:
            store = MemoryStore()
            try:
                send_json(self, 200, store.forget(parts[2]))
            finally:
                store.close()
            return
        send_json(self, 404, {"error": "not found"})

    def read_json(self) -> dict:
        length = int(self.headers.get("Content-Length", "0"))
        if length == 0:
            return {}
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def handle_api_get(self, path: str, query: dict[str, list[str]]) -> None:
        if path == "/api/settings":
            send_json(self, 200, load_settings())
            return
        if path == "/api/logs":
            send_json(self, 200, {"results": list_logs()})
            return

        store = MemoryStore()
        try:
            if path == "/api/memories":
                q = (query.get("q") or [""])[0].strip()
                settings = load_settings()
                limit = int((query.get("limit") or [str(settings["memoryListLimit"])])[0])
                types = query.get("type") or []
                if q:
                    results = [memory_to_dict(item) for item in store.search(q, limit=limit, types=types or None)]
                else:
                    results = store.recent(limit=limit)
                send_json(self, 200, {"results": results})
                return
            parts = path.strip("/").split("/")
            if parts[:2] == ["api", "memories"] and len(parts) == 4 and parts[3] == "related":
                limit = int((query.get("limit") or ["8"])[0])
                send_json(self, 200, {"results": store.related_memories(parts[2], limit=limit)})
                return
            if path == "/api/graph":
                q = (query.get("q") or [""])[0].strip() or None
                send_json(self, 200, store.read_memory_graph(q, limit=100))
                return
            send_json(self, 404, {"error": "not found"})
        except Exception as exc:
            send_json(self, 500, {"error": str(exc)})
        finally:
            store.close()

    def handle_api_write(self, method: str) -> None:
        parsed = urlparse(self.path)
        payload = self.read_json()

        if method == "PUT" and parsed.path == "/api/settings":
            settings = normalize_settings(payload)
            save_settings(settings)
            removed = prune_logs(settings["logRetentionDays"])
            send_json(self, 200, {**settings, "removedLogs": removed})
            return

        store = MemoryStore()
        try:
            if method == "POST" and parsed.path == "/api/links/rebuild":
                send_json(self, 200, store.rebuild_all_links())
                return
            if method == "POST" and parsed.path == "/api/memories":
                result = store.remember(
                    content=payload.get("content", ""),
                    type=payload.get("type", "fact"),
                    tags=payload.get("tags", []),
                    importance=int(payload.get("importance", 3)),
                    confidence=float(payload.get("confidence", 0.8)),
                    source="ui",
                    summary=payload.get("summary", ""),
                )
                send_json(self, 201, result)
                return
            parts = parsed.path.strip("/").split("/")
            if method == "PUT" and parts[:2] == ["api", "memories"] and len(parts) == 3:
                result = store.update_memory(
                    parts[2],
                    content=payload.get("content"),
                    summary=payload.get("summary"),
                    tags=payload.get("tags"),
                    importance=payload.get("importance"),
                    confidence=payload.get("confidence"),
                )
                send_json(self, 200, result)
                return
            send_json(self, 404, {"error": "not found"})
        except Exception as exc:
            send_json(self, 400, {"error": str(exc)})
        finally:
            store.close()

    def serve_static(self, path: str) -> None:
        target = WEB_ROOT / ("index.html" if path in {"", "/"} else path.lstrip("/"))
        target = target.resolve()
        if not str(target).startswith(str(WEB_ROOT.resolve())) or not target.exists() or target.is_dir():
            self.send_error(404)
            return
        data = target.read_bytes()
        content_type = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        if target.suffix == ".js":
            content_type = "text/javascript"
        self.send_response(200)
        self.send_header("Content-Type", f"{content_type}; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def main() -> None:
    WEB_ROOT.mkdir(exist_ok=True)
    LOG_ROOT.mkdir(exist_ok=True)
    settings = load_settings()
    prune_logs(settings["logRetentionDays"])
    httpd = ThreadingHTTPServer((HOST, PORT), UiHandler)
    print(f"AGI Memory UI: http://{HOST}:{PORT}", flush=True)
    httpd.serve_forever()


if __name__ == "__main__":
    main()



