import os

from api.ui_files import content_type, resolve_spa


def test_privacy_route_uses_spa_index(tmp_path):
    index = tmp_path / "index.html"
    index.write_text("shell", encoding="utf-8")
    found = resolve_spa(str(tmp_path), "/privacy")
    assert found == str(index)


def test_assetlinks_file_is_served(tmp_path):
    (tmp_path / "index.html").write_text("shell", encoding="utf-8")
    well = tmp_path / ".well-known"
    well.mkdir()
    asset = well / "assetlinks.json"
    asset.write_text("[]", encoding="utf-8")
    found = resolve_spa(str(tmp_path), "/.well-known/assetlinks.json")
    assert os.path.normcase(found) == os.path.normcase(str(asset))


def test_webmanifest_content_type():
    assert content_type("manifest.webmanifest") == "application/manifest+json"
