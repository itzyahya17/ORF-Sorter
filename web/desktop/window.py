"""Open the Chromium app window and desktop shortcut."""
import os
import re
import subprocess
import sys
import webbrowser


def ensure_shortcut(here, desktop, script=None, name="BioLoom", ico=None, description=None):
    # makes the Desktop icon with Windows' own shortcut tool, pointing straight at pythonw.exe
    if not sys.platform.startswith("win") or not desktop or not os.path.isdir(desktop):
        return
    exe = sys.executable
    pw = os.path.join(os.path.dirname(exe), "pythonw.exe")
    if not os.path.isfile(pw):
        pw = exe
    lnk = os.path.join(desktop, name + ".lnk")
    if ico is None:
        ico = os.path.join(here, "icons", "orf_sorter.ico")
        brand_ico = os.path.join(os.path.dirname(here), "brand", "logos", "bioloom.ico")
        if os.path.isfile(brand_ico):
            ico = brand_ico
    if script is None:
        script = os.path.join(here, "orf_sorter.py")
    if description is None:
        description = name + " by Yahya Automation"
    q = lambda x: x.replace("'", "''")
    ps = ("$s=(New-Object -ComObject WScript.Shell).CreateShortcut('%s');$s.TargetPath='%s';"
          "$s.Arguments='\"%s\"';$s.WorkingDirectory='%s';$s.IconLocation='%s,0';"
          "$s.Description='%s';$s.WindowStyle=1;$s.Save()"
          % (q(lnk), q(pw), q(script), q(os.path.dirname(script)), q(ico), q(description)))
    try:
        subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", ps],
                       creationflags=0x08000000, timeout=30, capture_output=True)
    except Exception:
        pass


CHROMIUM = ("msedge.exe", "chrome.exe", "brave.exe", "vivaldi.exe", "chromium.exe")


def default_browser():
    # the user's default browser on Windows, but only if it can open app windows (Chromium based)
    try:
        import winreg
        k = winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice")
        prog = winreg.QueryValueEx(k, "ProgId")[0]
        k = winreg.OpenKey(winreg.HKEY_CLASSES_ROOT, prog + r"\shell\open\command")
        cmd = winreg.QueryValueEx(k, "")[0]
    except Exception:
        return None
    m = re.match(r'\s*"([^"]+)"', cmd) or re.match(r"\s*(\S+)", cmd)
    exe = m and m.group(1)
    if exe and os.path.basename(exe).lower() in CHROMIUM and os.path.isfile(exe):
        return exe
    return None


def open_window(url, profile_name="bioloom"):
    # open as its own app window (no tabs or address bar). Edge comes with every Windows 10
    # and 11, so use it first and the app looks the same on every PC, then any other
    # Chromium browser (default one, Chrome)
    pf = [os.environ.get(k, "") for k in ("ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA")]
    cands = []
    for base in pf:
        if base:
            cands.append(os.path.join(base, "Microsoft", "Edge", "Application", "msedge.exe"))
    d = default_browser()
    if d:
        cands.append(d)
    for base in pf:
        if base:
            cands.append(os.path.join(base, "Google", "Chrome", "Application", "chrome.exe"))
    cands += ["/usr/bin/google-chrome", "/usr/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"]
    for exe in cands:
        if exe and os.path.isfile(exe):
            # each browser gets its own window profile, they can't share one folder
            name = os.path.basename(exe).lower().replace(".exe", "")
            profile = os.path.join(os.path.expanduser("~"), "." + profile_name + "_window" + ("" if name == "msedge" else "_" + name))
            # the window profile remembers the last window size, which beats --start-maximized, so forget it
            try:
                import json as _j
                pf_file = os.path.join(profile, "Default", "Preferences")
                with open(pf_file, encoding="utf-8") as f:
                    pr = _j.load(f)
                br = pr.get("browser", {})
                if br.pop("window_placement", None) is not None or br.pop("app_window_placement", None) is not None:
                    with open(pf_file, "w", encoding="utf-8") as f:
                        _j.dump(pr, f)
            except Exception:
                pass
            try:
                subprocess.Popen([exe, "--app=" + url, "--start-maximized", "--user-data-dir=" + profile,
                                  "--no-first-run", "--no-default-browser-check", "--disable-background-mode"])
                return
            except Exception:
                pass
    webbrowser.open(url)
