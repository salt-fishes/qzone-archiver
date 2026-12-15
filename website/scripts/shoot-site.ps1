# Local preview screenshots of the website (headless Edge).
#
# Usage:
#   1) npm run build
#   2) python -m http.server 5180 --bind 127.0.0.1 --directory website\dist
#   3) powershell -NoProfile -ExecutionPolicy Bypass -File website\scripts\shoot-site.ps1
param(
  [string]$Base = "http://127.0.0.1:5180/",
  [string]$OutDir = "$PSScriptRoot\..\.preview",
  [string]$Edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
)

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$profile = Join-Path $env:TEMP "opencode\edge-site-shots"

function Shot([string]$name, [string]$hash, [int]$w = 1440, [int]$h = 900) {
  $out = Join-Path $OutDir "$name.png"
  $args = @(
    "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run",
    "--force-device-scale-factor=1", "--window-size=$w,$h", "--virtual-time-budget=8000",
    "--user-data-dir=$profile", "--screenshot=$out", "$Base$hash"
  )
  Start-Process -FilePath $Edge -ArgumentList $args -Wait -NoNewWindow `
    -RedirectStandardError (Join-Path $env:TEMP "opencode\edge-site.err") `
    -RedirectStandardOutput (Join-Path $env:TEMP "opencode\edge-site.out") | Out-Null
  if (Test-Path $out) { Write-Output "  OK   $name.png" } else { Write-Output "  FAIL $name.png" }
}

Shot "01-hero"     ""
Shot "02-why"      "#why"
Shot "03-features" "#features"
Shot "04-how"      "#how"
Shot "05-archive"  "#archive"
Shot "06-privacy"  "#privacy"
Shot "07-download" "#download"
Shot "08-faq"      "#faq"
Shot "09-mobile"   "" 390 844
Write-Output "done -> $OutDir"
