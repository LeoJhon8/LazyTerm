$ErrorActionPreference = 'Stop'
# NSIS itself is a 32-bit process even for x64 and ARM64 application bundles.
$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
$vs = & $vswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if (-not $vs) { throw 'The NSIS progress plugin requires the MSVC x86 tools.' }
$vcvars = Join-Path $vs 'VC\Auxiliary\Build\vcvars32.bat'
$output = Join-Path $PSScriptRoot '..\target\nsis-progress'
New-Item -ItemType Directory -Force -Path $output | Out-Null
Push-Location $output
try {
  & $env:ComSpec /d /c "call `"$vcvars`" && cl /nologo /std:c++17 /EHsc /O2 /MT /LD /utf-8 `"$PSScriptRoot\LazyProgress.cpp`" /link user32.lib gdi32.lib comctl32.lib gdiplus.lib /OUT:LazyProgress.dll"
  if ($LASTEXITCODE -ne 0) { throw 'Could not compile the NSIS progress plugin.' }
} finally {
  Pop-Location
}
