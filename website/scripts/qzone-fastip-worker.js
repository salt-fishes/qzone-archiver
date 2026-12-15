// 空间档案官网 · Cloudflare 优选入口（实验代码，2026-10-28 试过后已回滚，当前未部署）
// ---------------------------------------------------------------------------
// 链路：qzone.saltfish.top（灰云 CNAME -> cf.090227.xyz）
//      -> Cloudflare 边缘（优选 IP，实测 HKG）
//      -> Worker（本文件）
//      -> qz-origin.saltfish.top（橙云 CNAME -> 隧道）
//      -> cloudflared -> 本机 nginx :80 -> /var/www/qzone
//
// 为什么不用普通橙云：Tunnel 的回源主机名只能由 Cloudflare 自己解析；
// 把 qzone 改成灰云 A / CNAME 后边缘不会走隧道（实测 403），
// 所以用 Worker 路由把「路由规则」和「DNS 解析」拆开，Worker 再回源到
// qz-origin（仍是橙云 + 隧道）。
//
// 缓存：HTML 300s（过期后先返回旧页，后台刷新）；带 hash 的静态资源 7 天。
// 修改后：Cloudflare Dashboard -> Workers & Pages -> qzone-fastip -> Edit code
//        或 wrangler deploy（见 website/README.md）。
// ---------------------------------------------------------------------------

const UPSTREAM = 'https://qz-origin.saltfish.top';
const HTML_TTL = 300;      // HTML 新鲜期（秒）
const ASSET_TTL = 604800;  // 静态资源 7 天

addEventListener('fetch', (event) => {
  event.respondWith(handle(event));
});

async function handle(event) {
  const request = event.request;
  const url = new URL(request.url);

  if (url.protocol === 'http:') {
    return Response.redirect('https://' + url.host + url.pathname + url.search, 301);
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return proxy(request, url);
  }

  const cache = caches.default;
  const key = new Request('https://' + url.host + url.pathname + url.search, { method: 'GET' });
  const cached = await cache.match(key);

  if (cached) {
    const isHtml = (cached.headers.get('content-type') || '').includes('text/html');
    const age = (Date.now() - Number(cached.headers.get('x-cached-at') || 0)) / 1000;
    if (isHtml && age > HTML_TTL) {
      event.waitUntil(refresh(cache, key, request));
    }
    return respond(cached, 'HIT');
  }

  const fresh = await build(request, url);
  if (fresh.status === 200 && request.method === 'GET') {
    event.waitUntil(cache.put(key, fresh.clone()));
  }
  return respond(fresh, 'MISS');
}

function respond(res, state) {
  const out = new Response(res.body, res);
  out.headers.set('x-qzone-cache', state);
  out.headers.delete('x-cached-at');
  return out;
}

async function refresh(cache, key, request) {
  try {
    const fresh = await build(request, new URL(request.url));
    if (fresh.status === 200) await cache.put(key, fresh);
  } catch (e) {}
}

async function build(request, url) {
  const headers = new Headers(request.headers);
  headers.delete('host');
  const upstream = await fetch(UPSTREAM + url.pathname + url.search, {
    method: request.method,
    headers,
    redirect: 'manual',
  });
  const res = new Response(upstream.body, upstream);
  const isHtml = (res.headers.get('content-type') || '').includes('text/html');
  res.headers.set('cache-control', 'public, max-age=0, s-maxage=' + (isHtml ? HTML_TTL : ASSET_TTL));
  res.headers.set('x-cached-at', String(Date.now()));
  return res;
}

async function proxy(request, url) {
  const headers = new Headers(request.headers);
  headers.delete('host');
  const init = { method: request.method, headers, redirect: 'manual' };
  if (request.method !== 'GET' && request.method !== 'HEAD') init.body = request.body;
  return fetch(UPSTREAM + url.pathname + url.search, init);
}
