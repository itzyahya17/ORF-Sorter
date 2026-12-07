@echo off
cd /d "%~dp0"
if not exist "frontend\dist\index.html" (
  echo Building BioLoom shell…
  call npm --prefix frontend run build
  if errorlevel 1 (
    echo Could not build the frontend. Is Node.js installed?
    pause
    exit /b 1
  )
)
cd /d "%~dp0app"
where pythonw >nul 2>nul && (start "" pythonw orf_sorter.py & exit /b)
where pyw >nul 2>nul && (start "" pyw orf_sorter.py & exit /b)
python orf_sorter.py
if errorlevel 1 py orf_sorter.py
