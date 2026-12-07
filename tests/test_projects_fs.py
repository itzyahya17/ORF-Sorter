import json
from pathlib import Path

from api import projects_fs


def test_create_list_rename_delete(tmp_path: Path):
    root = tmp_path / "BioLoom Projects"
    root.mkdir()
    p = projects_fs.create_project(str(root), "Demo")
    assert p["name"] == "Demo"
    assert (root / "Demo" / ".bioloom.json").is_file()

    listed = projects_fs.list_projects(str(root))
    assert len(listed) == 1
    assert listed[0]["id"] == p["id"]

    renamed = projects_fs.rename_project(str(root), p["id"], "Demo 2")
    assert renamed["name"] == "Demo 2"

    meta = projects_fs.add_file(str(root), p["id"], "a.fa", b">x\nATGTAA\n", "orf-sorter")
    assert meta["name"] == "a.fa"
    files = projects_fs.list_files(str(root), p["id"])
    assert len(files) == 1
    assert files[0]["size"] == len(b">x\nATGTAA\n")

    blob = projects_fs.resolve_file(str(root), files[0]["id"])
    assert blob and Path(blob[0]).read_bytes().startswith(b">x")

    projects_fs.delete_file(str(root), files[0]["id"])
    assert projects_fs.list_files(str(root), p["id"]) == []

    projects_fs.delete_project(str(root), p["id"])
    assert projects_fs.list_projects(str(root)) == []


def test_folder_starts_empty(tmp_path: Path):
    root = tmp_path / "empty"
    root.mkdir()
    assert projects_fs.list_projects(str(root)) == []
    assert list(root.iterdir()) == []


def test_adopt_plain_folder(tmp_path: Path):
    root = tmp_path / "Projects"
    root.mkdir()
    plain = root / "Old work"
    plain.mkdir()
    (plain / "seq.fa").write_text(">a\nATG\n", encoding="utf-8")
    listed = projects_fs.list_projects(str(root))
    assert len(listed) == 1
    assert listed[0]["name"] == "Old work"
    meta = json.loads((plain / ".bioloom.json").read_text(encoding="utf-8"))
    assert meta["id"] == listed[0]["id"]
