import { FAB_CONFIG } from '../config/butler-fab';
import { readSessionToken } from './butler-session';

/**
 * 管家未读状态接口对接点。
 *
 * 真实接口：GET /api/mini/butler/unread  ->  { data: { unread: number } }
 *   由会员小程序后端工单提供；未联调前走本地 mock。
 * 切换方式：编译期环境变量 BUTLER_API_BASE（scripts/build.mjs 读取并写入 app-meta.json）。
 *   为空 -> mock：scripts/build.mjs 在 app.js 顶部 require('./app-mock.js')，由它拦截 wx.request
 *   并在本地回填响应，不发任何网络请求；非空 -> 直接请求 <base>/api/mini/butler/unread。
 */
export interface UnreadResponse {
  unread: number;
}

export type UnreadOutcome =
  | { ok: true; unread: number; source: 'mock' | 'remote' }
  | { ok: false; unread: 0; source: 'mock' | 'remote'; reason: string };

let appShownAt = 0;
let lastRequestAt = 0;
let inflight: Promise<UnreadOutcome> | null = null;
let cached: UnreadOutcome = { ok: false, unread: 0, source: 'mock', reason: 'pending' };

const REQUEST_TIMEOUT_MS = 8000;

function getWx(): { request?: (opt: unknown) => void; emit?: (name: string, payload: unknown) => void } {
  return (globalThis as { wx?: any }).wx || {};
}

function readAppMeta(): { apiBase: string; useMock: boolean } {
  try {
    // app-meta.json 由 scripts/build.mjs 生成；缺失时按 mock 处理（离线可跑）。
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const meta = require('../app-meta.json');
    return { apiBase: String(meta.apiBase || ''), useMock: meta.useMock !== false };
  } catch (err) {
    return { apiBase: '', useMock: true };
  }
}

/** 由 App.onShow 调用：记录前台时刻，用于“每次回到前台最多一次”的判定 */
export function markAppShow(now: number = Date.now()): void {
  appShownAt = now;
}

export interface ReadUnreadOptions {
  force?: boolean;
  now?: number;
}

/** wx.request 不可用（单元测试 / 非小程序环境）时返回 mock 结论，方便纯逻辑测试 */
function requestUnread(): Promise<UnreadOutcome> {
  const wxApi = getWx();
  if (typeof wxApi.request !== 'function') {
    return Promise.resolve({ ok: true, unread: 0, source: 'mock' });
  }
  const meta = readAppMeta();
  // mock 模式：本地 mock 服务（mock/services/butler-unread.js 拦截 request）回填同一份响应结构，
  // 不发起真实网络请求；联调时把 app-meta 的 useMock 关掉、apiBase 换成网关域名即可。
  const source: 'mock' | 'remote' = meta.useMock || !meta.apiBase ? 'mock' : 'remote';
  // 小程序 wx.request 的 url 必须是绝对地址：mock 模式下用本地 mock 契约地址（app-mock.js 拦截这段路径）,
  // 真机联调时 apiBase 来自构建期环境变量 BUTLER_API_BASE。
  const requestUrl = (meta.apiBase || 'https://mock.local') + FAB_CONFIG.unreadEndpoint;
  const token = readSessionToken();
  return new Promise<UnreadOutcome>((resolve) => {
    wxApi.request?.({
      url: requestUrl,
      method: 'GET',
      timeout: REQUEST_TIMEOUT_MS,
      header: token ? { authorization: 'Bearer ' + token } : {},
      success: (res: { statusCode?: number; data?: unknown }) => {
        const status = Number(res && res.statusCode);
        if (status >= 200 && status < 300) resolve({ ok: true, unread: normalizeUnread(res.data), source });
        else resolve({ ok: false, unread: 0, source, reason: 'http_' + status });
      },
      fail: (err: { errMsg?: string }) =>
        resolve({ ok: false, unread: 0, source, reason: err && err.errMsg ? err.errMsg : 'request_failed' }),
    });
  });
}

/**
 * 回到前台后调用一次未读接口。
 * onLaunch 与紧随其后的 onShow 属于同一次前台周期：复用同一个请求/结果，页面里再调用不会重复发。
 * 从小程序后台切回（又一次 onShow）会重新发一次。
 */
export function readUnreadOnce(options: ReadUnreadOptions = {}): Promise<UnreadOutcome> {
  const now = options.now ?? Date.now();
  const sameForegroundCycle = appShownAt > 0 && lastRequestAt >= appShownAt;
  if (!options.force && sameForegroundCycle) {
    return inflight || Promise.resolve(cached);
  }
  lastRequestAt = now;
  inflight = requestUnread().then((outcome) => {
    inflight = null;
    cached = outcome;
    if (typeof getWx().emit === 'function') getWx().emit?.('butlerUnreadUpdated', outcome);
    return outcome;
  });
  return inflight;
}

export function getCachedUnread(): UnreadOutcome {
  return cached;
}

/** 仅测试用：重置模块级状态 */
export function __resetUnreadState(): void {
  appShownAt = 0;
  lastRequestAt = 0;
  inflight = null;
  cached = { ok: false, unread: 0, source: 'mock', reason: 'pending' };
}

export function normalizeUnread(body: unknown): number {
  const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const data = record.data && typeof record.data === 'object' ? (record.data as Record<string, unknown>) : record;
  const raw = data.unread;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? Math.floor(num) : 0;
}