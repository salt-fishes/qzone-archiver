# 把官网发到服务器：构建 -> 打包 -> scp -> 远端解包 + nginx 注入
#
# 复用 blog 仓库的 SSH 登录脚本（deploy/run-remote.ps1），不在本仓库保存服务器地址。
# 用法（仓库根目录）：
#   powershell -NoProfile -ExecutionPolicy Bypass -File website/scripts/deploy.ps1
param(
  [string]$Runner = "C:\Users\15572\Documents\blog\deploy\run-remote.ps1",
  [string]$SshHost = "",
  [string]$Url = "https://qzone.saltfish.top/"
)

$ErrorActionPreference = 'Stop'
$site = Split-Path -Parent $PSScriptRoot
$repo = Split-Path -Parent $site

if (-not (Test-Path $Runner)) { throw "找不到 SSH 登录脚本：$Runner" }

# ---------- 1. 构建 ----------
Write-Host '==> 构建'
Push-Location $site
try {
  npm run build
  if ($LASTEXITCODE -ne 0) { throw '构建失败' }
} finally { Pop-Location }

# ---------- 2. 打包 ----------
$tar = Join-Path $env:TEMP 'qzone.tar.gz'
if (Test-Path $tar) { Remove-Item $tar -Force }
Write-Host '==> 打包 dist/'
tar -czf $tar -C (Join-Path $site 'dist') .
if ($LASTEXITCODE -ne 0) { throw '打包失败' }
$size = [math]::Round((Get-Item $tar).Length / 1KB, 1)
Write-Host "    产物 $size KB"

# ---------- 3. 解析 SSH 主机（从 blog 的登录脚本里读） ----------
if (-not $SshHost) {
  $m = Select-String -Path $Runner -Pattern '([A-Za-z0-9_.-]+@[0-9]{1,3}(?:\.[0-9]{1,3}){3})' |
    Select-Object -First 1
  if (-not $m) { throw "无法从 $Runner 解析 SSH 主机，请传 -SshHost" }
  $SshHost = $m.Matches[0].Groups[1].Value
}
Write-Host "==> 上传到 $SshHost"

scp -q $tar "${SshHost}:/tmp/qzone.tar.gz"
if ($LASTEXITCODE -ne 0) { throw 'scp 上传失败' }

# ---------- 4. 远端部署 ----------
Write-Host '==> 远端部署'
& powershell -NoProfile -ExecutionPolicy Bypass -File $Runner (Join-Path $PSScriptRoot 'deploy-remote.sh')
if ($LASTEXITCODE -ne 0) { throw '远端部署失败' }

# ---------- 5. 线上自检 ----------
Write-Host "==> 线上自检 $Url"
try {
  $resp = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 20
  # 响应头没带 charset，按 UTF-8 显式解码
  $html = [Text.Encoding]::UTF8.GetString($resp.RawContentStream.ToArray())
  $state = if ($html -match '<title>.+?</title>') { 'ok' } else { 'missing' }
  Write-Host "    HTTP $($resp.StatusCode) - $([math]::Round($html.Length / 1KB, 1)) KB - title $state"
} catch {
  Write-Warning "    自检失败：$($_.Exception.Message)"
  Write-Host "    提示：若还没加 DNS，请在 Cloudflare 为 saltfish.top 添加 A 记录："
  Write-Host "          Name = qzone，IPv4 = 源站地址，Proxy status = Proxied（橙云）"
  Write-Host "          记录生效后重跑本命令即可（源站 nginx 已配好）。"
}

# ---------- 6. 预热 Cloudflare 边缘缓存 ----------
# 首次访问某个边缘节点时静态资源要回源；发布后主动把 HTML 与静态资源打一遍，
# 让访客直接命中缓存（HTML 仍是 no-cache，只预热 on-disk 资源）。
Write-Host '==> 预热边缘缓存'
$dist = Join-Path $site 'dist'
$files = Get-ChildItem $dist -Recurse -File
foreach ($f in $files) {
  $rel = '/' + $f.FullName.Substring($dist.Length + 1).Replace('\', '/')
  try { Invoke-WebRequest -Uri ($Url.TrimEnd('/') + $rel) -UseBasicParsing -TimeoutSec 20 | Out-Null } catch {}
}
# HTML 过期策略是「先返回旧页、后台刷新」，再打一次拿新版本
try { Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 20 | Out-Null } catch {}
Write-Host "    已预热 $($files.Count) 个文件"

Write-Host "==> 完成：$Url"
