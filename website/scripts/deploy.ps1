# 把官网发到 Cloudflare Pages：构建 -> 直接上传 dist/（项目 qzone）
#
# 用法（website 目录或仓库根目录）：
#   npm run deploy
# 或：
#   powershell -NoProfile -ExecutionPolicy Bypass -File website/scripts/deploy.ps1
param(
  [string]$Url = "https://qzone.saltfish.top/"
)

$ErrorActionPreference = 'Stop'
$site = Split-Path -Parent $PSScriptRoot

# ---------- 1. 构建 ----------
Write-Host '==> 构建'
Push-Location $site
try {
  npm run build
  if ($LASTEXITCODE -ne 0) { throw '构建失败' }
} finally { Pop-Location }

$dist = Join-Path $site 'dist'
if (-not (Test-Path (Join-Path $dist 'index.html'))) { throw '构建产物异常：dist/index.html 不存在' }

# ---------- 2. 发布到 Cloudflare Pages ----------
Write-Host '==> 发布到 Cloudflare Pages（项目 qzone）'
$env:WRANGLER_HIDE_BANNER = 'true'
& npx --no-install wrangler pages deploy $dist --project-name qzone --branch main --commit-dirty=true
if ($LASTEXITCODE -ne 0) { throw 'wrangler pages deploy 失败' }

# ---------- 3. 线上自检 ----------
Write-Host "==> 线上自检 $Url"
try {
  $resp = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 20
  # 响应头没带 charset，按 UTF-8 显式解码
  $html = [Text.Encoding]::UTF8.GetString($resp.RawContentStream.ToArray())
  $state = if ($html -match '<title>.+?</title>') { 'ok' } else { 'missing' }
  Write-Host "    HTTP $($resp.StatusCode) - $([math]::Round($html.Length / 1KB, 1)) KB - title $state"
} catch {
  Write-Warning "    自检失败：$($_.Exception.Message)"
}

Write-Host "==> 完成：$Url"
