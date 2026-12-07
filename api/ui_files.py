"""Static file helpers for the desktop BioLoom UI."""
from __future__ import annotations

import mimetypes
import os


SPA_PREFIXES = ("/settings", "/projects", "/privacy", "/tools/")


def content_type(path: str) -> str:
    ext = os.path.splitext(path)[1].lower()
    known = {
        ".html": "text/html; charset=utf-8",
        ".js": "application/javascript; charset=utf-8",
        ".mjs": "application/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".webmanifest": "application/manifest+json",
        ".svg": "image/svg+xml",
        ".png": "image/png",
        ".webp": "image/webp",
        ".ico": "image/x-icon",
        ".woff": "font/woff",
        ".woff2": "font/woff2",
        ".map": "application/json",
        ".wasm": "application/wasm",
        ".txt": "text/plain; charset=utf-8",
    }
    if ext in known:
        return known[ext]
    guess, _ = mimetypes.guess_type(path)
    return guess or "application/octet-stream"


def safe_join(root: str, rel: str) -> str | None:
    root_abs = os.path.abspath(root)
    full = os.path.abspath(os.path.join(root_abs, rel.replace("/", os.sep)))
    if full == root_abs or full.startswith(root_abs + os.sep):
        return full
    return None


def resolve_spa(ui_root: str, path: str) -> str | None:
    """Map a URL path to a file under the built frontend, or SPA index.html."""
    if path in ("/", "/index.html"):
        index = os.path.join(ui_root, "index.html")
        return index if os.path.isfile(index) else None
    rel = path.lstrip("/")
    file_path = safe_join(ui_root, rel)
    if file_path and os.path.isfile(file_path):
        return file_path
    if path in SPA_PREFIXES or any(path.startswith(p) for p in SPA_PREFIXES):
        index = os.path.join(ui_root, "index.html")
        return index if os.path.isfile(index) else None
    # Vite hashed assets and public files
    if path.startswith("/assets/") or path.startswith("/brand/") or path in ("/favicon.svg", "/favicon.ico", "/icons.svg"):
        return None
    return None


def read_bytes(path: str) -> bytes:
    with open(path, "rb") as f:
        return f.read()
