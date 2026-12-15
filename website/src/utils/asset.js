/**
 * 静态资源地址 —— 兼容子路径部署（GitHub Pages 的 /repo/ 前缀）。
 * public/ 下的文件不经过打包，用 BASE_URL 拼相对地址最稳。
 */
export function asset(path) {
  const base = import.meta.env.BASE_URL || '/';
  return `${base}${path}`.replace(/([^:])\/\//g, '$1/');
}
