"""Build the signed Play App Bundle. The upload key stays outside this repo."""
from __future__ import annotations

import json
import os
import secrets
import shutil
import subprocess
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
KEY_DIR = Path(os.environ["USERPROFILE"]) / ".bioloom" / "android"
KEYSTORE = KEY_DIR / "bioloom-upload.keystore"
PASSWORD_FILE = KEY_DIR / "keystore-password.txt"
ALIAS = "bioloom"
PACKAGE = "automation.yahya.bioloom"
TEMPLATE = ROOT / "android" / "twa-manifest.json"
# Gradle on Windows breaks on spaces and brackets in the path, so the Android project lives next to the key.
TWA_DIR = KEY_DIR / "twa"
OUT_AAB = ROOT / "android" / "BioLoom.aab"
ASSETLINKS = ROOT / "frontend" / "public" / ".well-known" / "assetlinks.json"


def keytool_bin() -> str:
    found = shutil.which("keytool")
    if found:
        return found
    java_home = Path(r"C:\Program Files\Java")
    if java_home.is_dir():
        found_jdk = sorted(java_home.glob("jdk*/bin/keytool.exe"), reverse=True)
        if found_jdk:
            return str(found_jdk[0])
    raise SystemExit("keytool was not found. Install a JDK, then run this script again.")


def run(cmd: list[str], **kwargs) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, check=True, **kwargs)


def ensure_keystore() -> str:
    KEY_DIR.mkdir(parents=True, exist_ok=True)
    if KEYSTORE.exists() and PASSWORD_FILE.exists():
        return PASSWORD_FILE.read_text(encoding="utf-8").strip()
    password = secrets.token_urlsafe(18)
    PASSWORD_FILE.write_text(password + "\n", encoding="utf-8")
    run(
        [
            keytool_bin(),
            "-genkeypair",
            "-keystore",
            str(KEYSTORE),
            "-alias",
            ALIAS,
            "-keyalg",
            "RSA",
            "-keysize",
            "2048",
            "-validity",
            "10000",
            "-storepass",
            password,
            "-keypass",
            password,
            "-dname",
            "CN=BioLoom, OU=BioLoom, O=Yahya Automation, C=PK",
        ]
    )
    return password


def fingerprint(password: str) -> str:
    out = subprocess.check_output(
        [keytool_bin(), "-list", "-v", "-keystore", str(KEYSTORE), "-alias", ALIAS, "-storepass", password],
        text=True,
    )
    for line in out.splitlines():
        if "SHA256:" in line:
            return line.split("SHA256:", 1)[1].strip()
    raise SystemExit("keytool did not print a SHA256 fingerprint")


def write_assetlinks(sha: str) -> None:
    data = [
        {
            "relation": ["delegate_permission/common.handle_all_urls"],
            "target": {
                "namespace": "android_app",
                "package_name": PACKAGE,
                "sha256_cert_fingerprints": [sha],
            },
        }
    ]
    ASSETLINKS.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def write_twa_manifest(asset_base: str | None = None) -> None:
    manifest = json.loads(TEMPLATE.read_text(encoding="utf-8"))
    manifest["signingKey"]["path"] = str(KEYSTORE)
    # Icons and the manifest are baked in at build time. The app still opens the public site.
    if asset_base:
        manifest["iconUrl"] = asset_base + "/brand/logos/bioloom-app-512.png"
        manifest["maskableIconUrl"] = asset_base + "/brand/logos/bioloom-maskable-512.png"
        manifest["webManifestUrl"] = asset_base + "/manifest.webmanifest"
    TWA_DIR.mkdir(parents=True, exist_ok=True)
    (TWA_DIR / "twa-manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


def serve_dist() -> tuple[ThreadingHTTPServer, int]:
    dist = ROOT / "frontend" / "dist"
    if not (dist / "manifest.webmanifest").is_file():
        raise SystemExit("Build the website first: npm --prefix frontend run build")

    class Handler(SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(dist), **kwargs)

        def log_message(self, fmt: str, *args) -> None:
            return

    httpd = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd, int(httpd.server_address[1])


def bubblewrap_build(password: str) -> None:
    env = os.environ.copy()
    env["BUBBLEWRAP_KEYSTORE_PASSWORD"] = password
    env["BUBBLEWRAP_KEY_PASSWORD"] = password
    # Bubblewrap runs "gradlew.bat" from the project folder, which this Windows setting blocks.
    for key in [k for k in env if k.upper() == "NODEFAULTCURRENTDIRECTORYINEXEPATH"]:
        del env[key]
    # Bubblewrap signs the bundle with jarsigner, so its JDK must be on PATH.
    config = Path.home() / ".bubblewrap" / "config.json"
    if config.is_file():
        jdk = json.loads(config.read_text(encoding="utf-8")).get("jdkPath")
        if jdk:
            path_key = next((k for k in env if k.upper() == "PATH"), "PATH")
            env[path_key] = str(Path(jdk) / "bin") + os.pathsep + env.get(path_key, "")
    npx = "npx.cmd" if os.name == "nt" else "npx"
    if shutil.which(npx) is None:
        raise SystemExit("npx is not on PATH, so the Android bundle was not built.")
    httpd, port = serve_dist()
    try:
        write_twa_manifest(f"http://127.0.0.1:{port}")
        # The first build asks you to accept the Android SDK licence. Answer it yourself.
        run([npx, "--yes", "@bubblewrap/cli", "update", "--skipVersionUpgrade"], cwd=TWA_DIR, env=env)
        run([npx, "--yes", "@bubblewrap/cli", "build"], cwd=TWA_DIR, env=env)
        built = TWA_DIR / "app-release-bundle.aab"
        if built.is_file():
            shutil.copy2(built, OUT_AAB)
            print("Play bundle:", OUT_AAB)
    finally:
        httpd.shutdown()


def main() -> None:
    keytool_bin()
    password = ensure_keystore()
    sha = fingerprint(password)
    write_assetlinks(sha)
    write_twa_manifest()
    print("Upload key:", KEYSTORE)
    print("Password file:", PASSWORD_FILE)
    print("SHA-256:", sha)
    if "--key-only" in sys.argv:
        return
    bubblewrap_build(password)


if __name__ == "__main__":
    main()
