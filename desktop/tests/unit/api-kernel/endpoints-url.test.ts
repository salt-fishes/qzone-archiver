import { describe, expect, it } from 'vitest';
import {
  ENDPOINTS,
  listEndpoints,
  normalizeEndpointUrl,
  resolveEndpointByUrl,
} from '../../../src/api-kernel/index.ts';

describe('端点 URL 反查（旧网络层透明切换）', () => {
  it('每个注册端点均可按自身 URL 反查回端点 id', () => {
    for (const endpoint of listEndpoints()) {
      expect(resolveEndpointByUrl(endpoint.url)?.id, endpoint.id).toBe(endpoint.id);
    }
  });

  it('忽略 query/hash/尾斜杠并归一化协议与主机大小写', () => {
    const base = ENDPOINTS.messagesList.url;
    const variant = base
      .replace('https://user.qzone.qq.com', 'HTTPS://USER.QZONE.QQ.COM')
      .concat('/?uin=10001&x=1#frag');
    expect(resolveEndpointByUrl(variant)?.id).toBe('messagesList');
    expect(normalizeEndpointUrl(variant)).toBe(normalizeEndpointUrl(base));
    expect(resolveEndpointByUrl(`${ENDPOINTS.sharesList.url}?page=1`)?.id).toBe('sharesList');
  });

  it('未注册地址与非法输入返回 null', () => {
    expect(resolveEndpointByUrl('https://user.qzone.qq.com/not-registered')).toBeNull();
    expect(resolveEndpointByUrl('not a url')).toBeNull();
    expect(resolveEndpointByUrl('')).toBeNull();
    expect(normalizeEndpointUrl('::bad')).toBe('');
  });

  it('已废弃的 main_page_cgi 仍可按 URL 反查（仅注册表保留历史参考）', () => {
    expect(resolveEndpointByUrl(ENDPOINTS.userOverview.url)?.deprecated).toBe(true);
  });
});
