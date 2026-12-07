# Windows setup

`orf.nsi` builds `ORF-Sorter-Setup.exe` with NSIS (`makensis orf.nsi`).

Put these in a `stage` folder next to it first:

- `stage/python/` a Windows Python 3.12 (python-build-standalone, install_only_stripped build), with tcl, tkinter, test and idlelib removed
- `stage/app/` the files from `app/`
- `stage/sample_data/` the M. tuberculosis sample files
- `stage/installed.txt` any text, it tells the app it was installed

The setup installs to `%LOCALAPPDATA%\Programs\ORF Sorter` without admin rights.
