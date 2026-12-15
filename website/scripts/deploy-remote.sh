#!/usr/bin/env bash
# 空间档案官网部署（在服务器上执行）
#   /tmp/qzone.tar.gz -> /var/www/qzone
#   nginx:
#     1) 独立 server 块 /etc/nginx/sites-enabled/qzone（qzone.saltfish.top）
#     2) saltfish.top 上的 /qzone/ 兜底入口（幂等，改前备份，校验失败自动回滚）
# 一般由 website/scripts/deploy.ps1 调用。
set -euo pipefail

TAR=/tmp/qzone.tar.gz
DEST=/var/www/qzone
KEEP=/var/www/qzone.bak.old
STAGE=/tmp/qzone-stage.$$
LANDING=/etc/nginx/sites-enabled/landing
SUBDOMAIN_AVAILABLE=/etc/nginx/sites-available/qzone
SUBDOMAIN=/etc/nginx/sites-enabled/qzone
BACKUP_DIR=/root/nginx-backups
BEGIN="# >>> qzone-archiver"
END="# <<< qzone-archiver"

[ -f "$TAR" ] || { echo "错误：找不到 $TAR（先在本地跑 deploy.ps1 上传）"; exit 1; }
mkdir -p "$BACKUP_DIR"

# ---------- 1. 解包 ----------
rm -rf "$STAGE"
mkdir -p "$STAGE"
tar -xzf "$TAR" -C "$STAGE"
[ -f "$STAGE/index.html" ] || { echo "错误：包内缺 index.html"; rm -rf "$STAGE"; exit 1; }
[ -d "$STAGE/assets" ] || { echo "错误：包内缺 assets/"; rm -rf "$STAGE"; exit 1; }

# ---------- 2. 切换目录（上一版留底） ----------
if [ -d "$DEST" ]; then
  rm -rf "$KEEP"
  mv "$DEST" "$KEEP"
fi
mv "$STAGE" "$DEST"
chown -R root:root "$DEST"
find "$DEST" -type d -exec chmod 755 {} \;
find "$DEST" -type f -exec chmod 644 {} \;

NEED_RELOAD=0

# ---------- 3. 子域名 server 块 ----------
read -r -d '' SUB_CONF <<'CONF' || true
# qzone.saltfish.top — 空间档案官网（静态站，部署产物在 /var/www/qzone）
# qz-origin.saltfish.top — 同一份产物的回源主机名，供优选 Worker 取源
# 由 website/scripts/deploy-remote.sh 管理，手改前记得同步脚本。
server {
    listen 80;
    listen [::]:80;
    server_name qzone.saltfish.top qz-origin.saltfish.top;

    root /var/www/qzone;
    index index.html;
    charset utf-8;

    gzip on;
    gzip_types text/css text/plain application/javascript application/json image/svg+xml application/manifest+json application/xml;
    gzip_min_length 1024;

    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    # HTML 不缓存：发布后立刻可见
    location = / {
        expires -1;
        try_files /index.html =404;
    }
    location = /index.html {
        expires -1;
        try_files $uri =404;
    }
    # 自托管字体
    location ~* \.woff2$ {
        default_type application/font-woff2;
        expires 30d;
        try_files $uri =404;
    }
    # 截图
    location ~* \.(png|gif|svg|jpg|jpeg|webp|ico)$ {
        expires 7d;
        try_files $uri =404;
    }
    # 带 hash 的 CSS / JS
    location ~* ^/assets/.*\.(js|css)$ {
        expires 30d;
        add_header Cache-Control "public, immutable";
        try_files $uri =404;
    }
    location / {
        try_files $uri $uri/ =404;
    }

    access_log /var/log/nginx/qzone.access.log;
    error_log  /var/log/nginx/qzone.error.log warn;
}
CONF

if [ -f "$SUBDOMAIN_AVAILABLE" ] && cmp -s <(printf '%s\n' "$SUB_CONF") "$SUBDOMAIN_AVAILABLE"; then
  echo "==> nginx: 子域 server 块无变化"
else
  [ -f "$SUBDOMAIN_AVAILABLE" ] && cp "$SUBDOMAIN_AVAILABLE" "$BACKUP_DIR/qzone.$(date +%Y%m%d%H%M%S)"
  printf '%s\n' "$SUB_CONF" > "$SUBDOMAIN_AVAILABLE"
  echo "==> nginx: 已写入子域 server 块 qzone.saltfish.top"
  NEED_RELOAD=1
fi
# 与 blog / landing / atlas 一致：sites-available 存档 + sites-enabled 软链
ln -sfn "$SUBDOMAIN_AVAILABLE" "$SUBDOMAIN"

# ---------- 4. saltfish.top 的 /qzone/ 兜底入口 ----------
if grep -q "$BEGIN" "$LANDING"; then
  echo "==> nginx: /qzone/ 兜底入口已存在"
else
  command -v python3 >/dev/null || { echo "错误：服务器缺 python3"; exit 1; }
  LANDING_BACKUP="$BACKUP_DIR/landing.$(date +%Y%m%d%H%M%S)"
  cp "$LANDING" "$LANDING_BACKUP"

  python3 - "$LANDING" <<'PY'
import sys
path = sys.argv[1]
s = open(path, encoding="utf-8").read()
idx = s.rstrip().rfind("}")
if idx < 0:
    raise SystemExit("找不到 server 块的结尾")
block = """
    # >>> qzone-archiver (managed by website/scripts/deploy-remote.sh)
    location = /qzone {
        return 301 /qzone/;
    }
    # ^~ ：命中后不再走图片/字体的正则 location，避免被 landing 的规则抢走
    location ^~ /qzone/ {
        root /var/www;
        index index.html;
        try_files $uri $uri/ /qzone/index.html;
        expires -1;
    }
    # <<< qzone-archiver
"""
s = s[:idx] + block + "\n" + s[idx:]
open(path, "w", encoding="utf-8").write(s)
PY

  # 记录待回滚的备份，供下面校验失败时使用
  echo "$LANDING_BACKUP" > /tmp/qzone-landing-backup
  NEED_RELOAD=1
fi

# ---------- 5. 校验 + reload（失败回滚） ----------
if [ "$NEED_RELOAD" -eq 1 ]; then
  if nginx -t; then
    systemctl reload nginx
    echo "==> nginx: 配置已 reload"
  else
    echo "错误：nginx 配置校验失败，回滚"
    [ -f /tmp/qzone-landing-backup ] && cp "$(cat /tmp/qzone-landing-backup)" "$LANDING"
    nginx -t && systemctl reload nginx || true
    rm -f /tmp/qzone-landing-backup
    exit 1
  fi
  rm -f /tmp/qzone-landing-backup
else
  echo "==> nginx: 无需 reload"
fi

# ---------- 6. 自检 ----------
echo "==> 自检"
# reload 后 worker 切换有个瞬间，重试几次；curl 失败不要把脚本顶掉
code=""
for _ in 1 2 3 4 5; do
  code=$(curl -s -o /dev/null -w '%{http_code}' -H 'Host: qzone.saltfish.top' http://127.0.0.1/ 2>/dev/null || true)
  [ "$code" = "200" ] && break
  sleep 1
done
echo "    子域 qzone.saltfish.top  -> ${code:-000}"
curl -s -o /dev/null -w "    路径 saltfish.top/qzone/  -> %{http_code}\n" -H 'Host: saltfish.top' http://127.0.0.1/qzone/ 2>/dev/null || true
JS=$(curl -s -H 'Host: qzone.saltfish.top' http://127.0.0.1/ | grep -oE '(\./)?assets/[^"]+\.js' | head -1 | sed 's|^\./||' || true)
if [ -n "$JS" ]; then
  curl -s -o /dev/null -w "    资源 /$JS -> %{http_code}\n" -H 'Host: qzone.saltfish.top' "http://127.0.0.1/$JS" 2>/dev/null || true
fi

echo "    文件数 $(find "$DEST" -type f | wc -l) · 体积 $(du -sh "$DEST" | cut -f1)"
rm -f "$TAR"
