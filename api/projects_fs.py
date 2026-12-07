"""Projects stored as folders on disk (desktop app)."""
from __future__ import annotations

import json
import os
import shutil
import time
import uuid


META_NAME = ".bioloom.json"


def _uid() -> str:
    return str(uuid.uuid4())


def _safe_name(name: str) -> str:
    cleaned = "".join(c for c in (name or "").strip() if c not in '<>:"/\\|?*' and ord(c) >= 32).strip(" .")
    return cleaned or "Untitled project"


def _meta_path(folder: str) -> str:
    return os.path.join(folder, META_NAME)


def _read_meta(folder: str) -> dict | None:
    p = _meta_path(folder)
    if not os.path.isfile(p):
        return None
    try:
        with open(p, encoding="utf-8") as f:
            d = json.load(f)
        if not isinstance(d, dict) or not d.get("id"):
            return None
        return d
    except Exception:
        return None


def _write_meta(folder: str, meta: dict) -> None:
    with open(_meta_path(folder), "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2)


def _project_dirs(root: str) -> list[str]:
    if not root or not os.path.isdir(root):
        return []
    out = []
    try:
        names = os.listdir(root)
    except OSError:
        return []
    for name in names:
        path = os.path.join(root, name)
        if os.path.isdir(path) and not name.startswith("."):
            out.append(path)
    return out


def find_project_folder(root: str, project_id: str) -> str | None:
    for path in _project_dirs(root):
        meta = _read_meta(path)
        if meta and meta.get("id") == project_id:
            return path
    return None


def list_projects(root: str) -> list[dict]:
    rows = []
    for path in _project_dirs(root):
        meta = _read_meta(path)
        if not meta:
            # Adopt a plain folder as a project the first time we see it.
            now = int(time.time() * 1000)
            meta = {
                "id": _uid(),
                "name": os.path.basename(path),
                "createdAt": now,
                "updatedAt": int(os.path.getmtime(path) * 1000),
            }
            try:
                _write_meta(path, meta)
            except OSError:
                continue
        rows.append(
            {
                "id": meta["id"],
                "name": meta.get("name") or os.path.basename(path),
                "createdAt": int(meta.get("createdAt") or 0),
                "updatedAt": int(meta.get("updatedAt") or 0),
                "path": path,
            }
        )
    rows.sort(key=lambda r: r["updatedAt"], reverse=True)
    return rows


def create_project(root: str, name: str) -> dict:
    if not root or not os.path.isdir(root):
        raise ValueError("Set a projects folder first.")
    base = _safe_name(name)
    folder = os.path.join(root, base)
    n = 2
    while os.path.exists(folder):
        folder = os.path.join(root, "%s (%d)" % (base, n))
        n += 1
    os.makedirs(folder, exist_ok=False)
    now = int(time.time() * 1000)
    meta = {"id": _uid(), "name": base, "createdAt": now, "updatedAt": now}
    _write_meta(folder, meta)
    return {"id": meta["id"], "name": meta["name"], "createdAt": now, "updatedAt": now, "path": folder}


def rename_project(root: str, project_id: str, name: str) -> dict:
    folder = find_project_folder(root, project_id)
    if not folder:
        raise ValueError("Project not found")
    meta = _read_meta(folder) or {}
    meta["name"] = _safe_name(name)
    meta["updatedAt"] = int(time.time() * 1000)
    _write_meta(folder, meta)
    return {
        "id": meta["id"],
        "name": meta["name"],
        "createdAt": int(meta.get("createdAt") or 0),
        "updatedAt": meta["updatedAt"],
        "path": folder,
    }


def delete_project(root: str, project_id: str) -> None:
    folder = find_project_folder(root, project_id)
    if not folder:
        raise ValueError("Project not found")
    shutil.rmtree(folder)


def list_files(root: str, project_id: str) -> list[dict]:
    folder = find_project_folder(root, project_id)
    if not folder:
        raise ValueError("Project not found")
    out = []
    try:
        names = os.listdir(folder)
    except OSError:
        return []
    for name in sorted(names, key=str.lower):
        if name == META_NAME or name.startswith("."):
            continue
        path = os.path.join(folder, name)
        if not os.path.isfile(path):
            continue
        st = os.stat(path)
        out.append(
            {
                "id": project_id + ":" + name,
                "projectId": project_id,
                "name": name,
                "mime": "application/octet-stream",
                "size": st.st_size,
                "createdAt": int(st.st_mtime * 1000),
                "path": path,
            }
        )
    out.sort(key=lambda f: f["createdAt"], reverse=True)
    return out


def _unique_path(folder: str, name: str) -> str:
    name = os.path.basename(name.replace("\\", "/")).strip()
    name = "".join(c for c in name if c not in '<>:"/\\|?*' and ord(c) >= 32).strip(" .")
    if not name:
        raise ValueError("That file has no usable name.")
    base, ext = os.path.splitext(name)
    dst, k = os.path.join(folder, name), 2
    while os.path.exists(dst):
        dst = os.path.join(folder, "%s (%d)%s" % (base, k, ext))
        k += 1
    return dst


def add_file(root: str, project_id: str, name: str, data: bytes, source_tool: str | None = None) -> dict:
    folder = find_project_folder(root, project_id)
    if not folder:
        raise ValueError("Project not found")
    dst = _unique_path(folder, name)
    with open(dst, "wb") as f:
        f.write(data)
    meta = _read_meta(folder) or {"id": project_id, "name": os.path.basename(folder)}
    meta["updatedAt"] = int(time.time() * 1000)
    if source_tool:
        meta.setdefault("lastTool", source_tool)
    _write_meta(folder, meta)
    st = os.stat(dst)
    return {
        "id": project_id + ":" + os.path.basename(dst),
        "projectId": project_id,
        "name": os.path.basename(dst),
        "mime": "application/octet-stream",
        "size": st.st_size,
        "createdAt": int(st.st_mtime * 1000),
        "sourceTool": source_tool,
        "path": dst,
    }


def resolve_file(root: str, file_id: str) -> tuple[str, str] | None:
    """Return (path, name) for a file id of the form projectId:name."""
    if ":" not in file_id:
        return None
    project_id, name = file_id.split(":", 1)
    if not name or "/" in name or "\\" in name or name in (".", "..") or name == META_NAME:
        return None
    folder = find_project_folder(root, project_id)
    if not folder:
        return None
    path = os.path.join(folder, name)
    if not os.path.isfile(path):
        return None
    return path, name


def delete_file(root: str, file_id: str) -> None:
    resolved = resolve_file(root, file_id)
    if not resolved:
        raise ValueError("File not found")
    path, _name = resolved
    os.remove(path)
    project_id = file_id.split(":", 1)[0]
    folder = find_project_folder(root, project_id)
    if folder:
        meta = _read_meta(folder)
        if meta:
            meta["updatedAt"] = int(time.time() * 1000)
            _write_meta(folder, meta)


def suggest_projects_folder(desktop: str | None, documents: str | None) -> str:
    for base in (desktop, documents, os.path.expanduser("~")):
        if base and os.path.isdir(base):
            return os.path.join(base, "BioLoom Projects")
    return os.path.join(os.path.expanduser("~"), "BioLoom Projects")


def is_under(root: str, path: str) -> bool:
    try:
        root_a = os.path.abspath(root)
        path_a = os.path.abspath(path)
        return path_a == root_a or path_a.startswith(root_a + os.sep)
    except Exception:
        return False
