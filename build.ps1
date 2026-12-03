# Gera dist\kanbanMD\kanbanMD.exe (pasta portátil). Rode na raiz do projeto.
$ErrorActionPreference = 'Stop'
$py = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
function Check-Step($what) { if ($LASTEXITCODE) { throw "Falhou: $what (feche o kanbanMD se ele estiver aberto a partir de dist\)" } }
& $py -m pip install -q -r (Join-Path $PSScriptRoot 'requirements-dev.txt')
Check-Step 'pip install'
& $py -m pytest -q (Join-Path $PSScriptRoot 'tests')
Check-Step 'testes'
& $py (Join-Path $PSScriptRoot 'tools\make_icons.py')
Check-Step 'icones'
& $py -m PyInstaller --noconfirm --clean --windowed --name kanbanMD `
    --icon (Join-Path $PSScriptRoot 'assets\kanbanMD.ico') `
    --add-data "ui;ui" `
    --hidden-import pystray._win32 `
    (Join-Path $PSScriptRoot 'app.py')
Check-Step 'PyInstaller'
# build\ only holds PyInstaller's intermediate files; its kanbanMD.exe does not run on its own.
Remove-Item -Recurse -Force (Join-Path $PSScriptRoot 'build') -ErrorAction SilentlyContinue
Remove-Item -Force (Join-Path $PSScriptRoot 'kanbanMD.spec') -ErrorAction SilentlyContinue
Write-Host "Pronto: dist\kanbanMD\kanbanMD.exe"
