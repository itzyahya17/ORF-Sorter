# Windows setup

The current installer lives in `build/installer.nsi` and builds `BioLoom-Setup.exe`.

## Stage the files

From the repo root:

```
python build/make_installer_art.py
python build/stage_installer.py
```

Then put a trimmed Windows Python 3.12 (python-build-standalone, install_only_stripped) in `build/stage/python/`, with tcl, tkinter, test and idlelib removed if you want a smaller installer.

`stage_installer.py` copies:

- `stage/app/`, `stage/core/`, `stage/api/`, `stage/desktop/`, `stage/tools/`
- `stage/brand/`, `stage/frontend/dist/`, `stage/web/`, `stage/sample_data/`
- `stage/installed.txt`, `stage/LICENSE.txt`
- BioLoom icon at `stage/app/icons/bioloom.ico`

## Build the setup

```
cd build
makensis installer.nsi
```

Installs to `%LOCALAPPDATA%\Programs\BioLoom` without admin rights. Shortcuts run `python\pythonw.exe app\orf_sorter.py`.

The older `installer/orf.nsi` still builds the ORF Sorter-only setup if you need it.
