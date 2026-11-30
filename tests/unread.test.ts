import { beforeEach, describe, expect, it } from 'vitest';
import {
  __resetUnreadState,
  getCachedUnread,
  markAppShow,
  normalizeUnread,
  readUnreadOnce,
} from '../miniprogram/services/butler-client';
import { installWxMock } from './helpers/wx-mock';

beforeEach(() => {
  __resetUnreadState();
});

describe('未读红点：回到前台调用一次 GET /api/mini/butler/unread', () => {
  it('同一次前台周期内（onLaunch + onShow）只发一次请求', async () => {
    const mock = installWxMock({ unread: 3 });
    markAppShow(1000);
    const first = readUnreadOnce({ now: 1000 });
    const second = readUnreadOnce({ now: 1005 });
    const [a, b] = await Promise.all([first, second]);
    expect(mock.calls.request).toHaveLength(1);
    expect(mock.calls.request[0].url).toContain('/api/mini/butler/unread');
    expect(a.unread).toBe(3);
    expect(b.unread).toBe(3);
  });

  it('从后台再次回到前台会重新请求一次（第二次 onShow）', async () => {
    const mock = installWxMock({ unread: 1 });
    markAppShow(1000);
    await readUnreadOnce({ now: 1000 });
    markAppShow(50000);
    await readUnreadOnce({ now: 50000 });
    expect(mock.calls.request).toHaveLength(2);
  });

  it('响应 unread>0 时红点显示，unread=0 时隐藏', async () => {
    installWxMock({ unread: 5 });
    markAppShow(1);
    const outcome = await readUnreadOnce({ now: 1 });
    expect(outcome.ok).toBe(true);
    expect(outcome.unread).toBe(5);
    expect(getCachedUnread().unread).toBe(5);

    __resetUnreadState();
    installWxMock({ unread: 0 });
    markAppShow(1);
    const zero = await readUnreadOnce({ now: 1 });
    expect(zero.unread).toBe(0);
  });

  it('接口异常时按 0 未读处理，不抛错、不显示红点', async () => {
    const mock = installWxMock();
    mock.wx.request = (arg: { url: string; fail?: (e: unknown) => void }) => {
      arg.fail && arg.fail({ errMsg: 'request:fail timeout' });
    };
    markAppShow(1);
    const outcome = await readUnreadOnce({ now: 1 });
    expect(outcome.ok).toBe(false);
    expect(outcome.unread).toBe(0);
  });

  it('响应体归一化：{data:{unread}}、{unread}、负数与非数字', () => {
    expect(normalizeUnread({ data: { unread: 4 } })).toBe(4);
    expect(normalizeUnread({ unread: '7' })).toBe(7);
    expect(normalizeUnread({ data: { unread: -2 } })).toBe(0);
    expect(normalizeUnread({ data: { unread: 'n/a' } })).toBe(0);
    expect(normalizeUnread(null)).toBe(0);
  });

  it('请求头带会话令牌（令牌来自本地缓存，代码内不硬编码）', async () => {
    const mock = installWxMock({ storage: { member_access_token: 'token-from-storage' } });
    markAppShow(1);
    await readUnreadOnce({ now: 1 });
    expect(mock.calls.request[0].header.authorization).toBe('Bearer token-from-storage');
  });
});
