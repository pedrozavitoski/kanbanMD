# Gera dist\kanbanMD\kanbanMD.exe (pasta portátil). Rode na raiz do projeto.
$ErrorActionPreference = 'Stop'
$py = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
& $py -m pip install -q -r (Join-Path $PSScriptRoot 'requirements-dev.txt')
& $py -m pytest -q (Join-Path $PSScriptRoot 'tests')
& $py -m PyInstaller --noconfirm --clean --windowed --name kanbanMD `
    --add-data "ui;ui" `
    --hidden-import pystray._win32 `
    (Join-Path $PSScriptRoot 'app.py')
Write-Host "Pronto: dist\kanbanMD\kanbanMD.exe"
