import { describe, expect, it } from 'vitest';
import {
  QzoneApiError,
  buildCookieHeader,
  computeGtk,
  createAuthContext,
  deriveOwnerUin,
  extractQzonetokenFromHtml,
  normalizeUin,
  parseCookieHeader,
  resolveSkey,
} from '../../../src/api-kernel/index.ts';

describe('api-kernel auth', () => {
  it('解析 Cookie 请求头并保留首个同名值', () => {
    const cookies = parseCookieHeader(
      ' p_skey="abc=def"; uin=o10001; path=/; p_skey=second; empty= ',
    );
    expect(cookies.p_skey).toBe('abc=def');
    expect(cookies.uin).toBe('o10001');
    expect(cookies.empty).toBe('');
  });

  it('从 Cookie 归一化 uin 并推导 owner', () => {
    expect(normalizeUin('o2630805516')).toBe('2630805516');
    expect(normalizeUin(' 12345 ')).toBe('12345');
    expect(normalizeUin('o')).toBeUndefined();
    expect(deriveOwnerUin({ p_uin: 'o999' })).toBe('999');
    expect(deriveOwnerUin({ uin: 'o10001', p_uin: 'o999' })).toBe('10001');
    expect(deriveOwnerUin({})).toBeUndefined();
  });

  it('computeGtk 与 QZone djb2 变体公式一致', () => {
    expect(computeGtk('p_skey_test_123')).toBe(1687922852);
    expect(computeGtk('')).toBe(5381);
    expect(computeGtk('abc')).toBe(computeGtk('abc'));
  });

  it('createAuthContext 计算 g_tk、支持可选 qzonetoken', () => {
    const auth = createAuthContext({
      cookieHeader: 'p_skey=p_skey_test_123; uin=o10001; skey=fallback',
      targetUin: '20002',
    });
    expect(auth.ownerUin).toBe('10001');
    expect(auth.targetUin).toBe('20002');
    expect(auth.gtk).toBe(1687922852);
    expect(auth.qzonetoken).toBeUndefined();
    expect(auth.cookieHeader).toContain('p_skey=p_skey_test_123');
    expect(resolveSkey(auth.cookies)).toBe('p_skey_test_123');
    expect(buildCookieHeader(auth.cookies)).toContain('uin=o10001');
  });

  it('显式提供 qzonetoken 时保留，缺省不伪造', () => {
    const withToken = createAuthContext({
      cookieHeader: 'p_skey=abc; uin=o10001',
      qzonetoken: 'token-xyz',
      route: 102,
    });
    expect(withToken.qzonetoken).toBe('token-xyz');
    expect(withToken.route).toBe(102);
    const emptyToken = createAuthContext({
      cookieHeader: 'p_skey=abc; uin=o10001',
      qzonetoken: '   ',
    });
    expect(emptyToken.qzonetoken).toBeUndefined();
  });

  it('缺 Cookie / 缺 p_skey / 缺 uin 抛出 auth 错误', () => {
    expect(() => createAuthContext({ cookieHeader: '' })).toThrowError(QzoneApiError);
    try {
      createAuthContext({ cookieHeader: 'foo=bar; uin=o10001' });
      throw new Error('should fail');
    } catch (error) {
      expect(error).toBeInstanceOf(QzoneApiError);
      expect((error as QzoneApiError).kind).toBe('auth');
      expect((error as QzoneApiError).retryable).toBe(false);
    }
    expect(() => createAuthContext({ cookieHeader: 'p_skey=abc; foo=bar' })).toThrowError(
      /uin/,
    );
    expect(
      createAuthContext({ cookieHeader: 'p_skey=abc; foo=bar', ownerUin: '10001' }).ownerUin,
    ).toBe('10001');
  });

  it('可从页面脚本提取可选 qzonetoken，当前页面不存在时返回 undefined', () => {
    const html =
      '<script>window.g_qzonetoken = function(){ return "AbC123xyz"; };</script>';
    expect(extractQzonetokenFromHtml(html)).toBe('AbC123xyz');
    expect(extractQzonetokenFromHtml('<html><body>no token</body></html>')).toBeUndefined();
  });
});
