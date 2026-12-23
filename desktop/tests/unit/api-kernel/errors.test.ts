import { describe, expect, it } from 'vitest';
import {
  QzoneApiError,
  classifyBusinessCode,
  classifyHttpStatus,
  extractBusinessInfo,
  parseRetryAfterMs,
} from '../../../src/api-kernel/index.ts';

describe('错误分类', () => {
  it('业务 code 0 / 缺省视为成功', () => {
    expect(classifyBusinessCode(0, '')).toBeNull();
    expect(classifyBusinessCode('0', '')).toBeNull();
    expect(classifyBusinessCode(undefined, '')).toBeNull();
    expect(classifyBusinessCode('', '')).toBeNull();
    expect(extractBusinessInfo({ msglist: [] })).toBeNull();
    expect(extractBusinessInfo([{ code: -1 }])).toBeNull();
  });

  it.each([
    [-8, '原文已经被删除', 'deleted', false],
    [-4009, '您无权访问', 'forbidden', false],
    [-3000, '未登录', 'auth', false],
    [-4002, 'nologin', 'auth', false],
    [-18, '操作频繁', 'rate_limited', true],
    [-10000, '使用人数过多', 'rate_limited', true],
    [-1, '某个未知错误', 'transient', true],
  ])('code=%s message=%s -> %s', (code, message, kind, retryable) => {
    const result = classifyBusinessCode(code, message);
    expect(result?.kind).toBe(kind);
    expect(result?.retryable).toBe(retryable);
  });

  it('按消息识别无权限/已删除/限流/登录失效', () => {
    expect(classifyBusinessCode(-1, '仅自己可见')?.kind).toBe('forbidden');
    expect(classifyBusinessCode(-1, '该内容已删除')?.kind).toBe('deleted');
    expect(classifyBusinessCode(-1, '请先登录')?.kind).toBe('auth');
    expect(classifyBusinessCode(-1, 'too many requests')?.kind).toBe('rate_limited');
    expect(classifyBusinessCode(-1, '系统压力稍后再试')?.kind).toBe('rate_limited');
  });

  it('优先识别已删除，不把已删除消息误判为普通瞬时错误', () => {
    expect(classifyBusinessCode(-8, '原文已经被删除')?.kind).toBe('deleted');
    expect(classifyBusinessCode(-8, '原文已经被删除')?.matchedBy).toBe('code:-8');
  });

  it('extractBusinessInfo 解析字符串 code/subcode 与 message', () => {
    expect(extractBusinessInfo({ code: '0', subcode: '0', message: 'ok' })).toEqual({
      code: 0,
      rawCode: '0',
      subcode: 0,
      message: 'ok',
    });
    expect(extractBusinessInfo({ code: '-4009', msg: '无权' })?.message).toBe('无权');
  });

  it('HTTP 状态分类覆盖 auth/forbidden/rate_limited/transient/redirect', () => {
    expect(classifyHttpStatus(401).kind).toBe('auth');
    expect(classifyHttpStatus(401).retryable).toBe(false);

    const forbidden = classifyHttpStatus(403, { headers: { server: 'nginx' }, body: 'forbidden' });
    expect(forbidden.kind).toBe('forbidden');
    expect(forbidden.retryable).toBe(false);
    expect(forbidden.waf).toBeFalsy();

    const wafHeader = classifyHttpStatus(403, { headers: { 'x-waf-event': '1' } });
    expect(wafHeader.kind).toBe('rate_limited');
    expect(wafHeader.waf).toBe(true);
    expect(wafHeader.retryable).toBe(false);

    const wafBody = classifyHttpStatus(403, { body: '<h1>腾讯安全拦截 WAF</h1>' });
    expect(wafBody.kind).toBe('rate_limited');
    expect(wafBody.waf).toBe(true);

    const limited = classifyHttpStatus(429);
    expect(limited).toEqual({
      kind: 'rate_limited',
      retryable: true,
      retryAfterMs: undefined,
      message: 'HTTP 429 请求频率超限',
    });
    expect(classifyHttpStatus(500).retryable).toBe(true);
    expect(classifyHttpStatus(503).kind).toBe('transient');
    expect(classifyHttpStatus(501).retryable).toBe(false);
    expect(classifyHttpStatus(404).kind).toBe('transient');
    expect(classifyHttpStatus(404).retryable).toBe(false);
    expect(classifyHttpStatus(302).kind).toBe('auth');
    expect(classifyHttpStatus(302).retryable).toBe(false);
  });

  it('解析 Retry-After 秒数与 HTTP 日期', () => {
    expect(parseRetryAfterMs('3')).toBe(3000);
    expect(parseRetryAfterMs('0')).toBe(0);
    expect(parseRetryAfterMs(null)).toBeUndefined();
    expect(parseRetryAfterMs('invalid')).toBeUndefined();
    const now = Date.parse('2026-12-23T00:00:00Z');
    expect(parseRetryAfterMs('Wed, 23 Dec 2026 00:00:05 GMT', now)).toBe(5000);
  });

  it('QzoneApiError 默认重试语义与 kind 对应', () => {
    expect(new QzoneApiError('forbidden', 'x').retryable).toBe(false);
    expect(new QzoneApiError('deleted', 'x').retryable).toBe(false);
    expect(new QzoneApiError('auth', 'x').retryable).toBe(false);
    expect(new QzoneApiError('transient', 'x').retryable).toBe(true);
    expect(new QzoneApiError('rate_limited', 'x').retryable).toBe(true);
    expect(new QzoneApiError('parse', 'x').retryable).toBe(false);
    const custom = new QzoneApiError('rate_limited', 'x', { retryable: false });
    expect(custom.retryable).toBe(false);
  });
});
