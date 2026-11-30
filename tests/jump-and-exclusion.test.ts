import { beforeEach, describe, expect, it } from 'vitest';
import {
  BUTLER_FAB_BEHAVIOR,
  installFabBridge,
} from '../miniprogram/behaviors/butler-fab-behavior';
import { BUTLER_CHAT_ROUTE, buildButlerChatUrl, parseQuery, sanitizeEntryPage } from '../miniprogram/behaviors/butler-fab-context';
import { FAB_EXCLUSIONS, isExcludedPage, normalizePagePath } from '../miniprogram/behaviors/butler-fab-exclusions';
import { createPage, installWxMock, type WxMock } from './helpers/wx-mock';

let mock: WxMock;

beforeEach(() => {
  mock = installWxMock();
  installFabBridge({ notify: () => undefined });
});

function openPage(route: string, overrides: Record<string, unknown> = {}) {
  const page = createPage(BUTLER_FAB_BEHAVIOR, route);
  Object.assign(page, overrides);
  BUTLER_FAB_BEHAVIOR.lifetimes.attached.call(page);
  return page;
}

/** 活动详情页的最小实现：只回传活动 id，与页面里 getButlerContext() 的写法一致 */
const activityPage = {
  activityId: 'evt_8f21c0d4',
  getButlerContext() {
    return { id: this.activityId };
  },
};

describe('活动详情页点击跳转参数（AC3）', () => {
  it('跳转 pages/butler/chat?entry_page=pages/event-detail/event-detail&ctx=<活动id>', () => {
    const page = openPage('pages/event-detail/event-detail', activityPage);
    page._butlerFabOnTap();
    expect(mock.calls.navigateTo).toEqual([
      'pages/butler/chat?entry_page=pages%2Fevent-detail%2Fevent-detail&ctx=evt_8f21c0d4',
    ]);
    const [path, query] = mock.calls.navigateTo[0].split('?');
    expect(path).toBe('pages/butler/chat');
    const parsed = parseQuery(query);
    expect(parsed.entry_page).toBe('pages/event-detail/event-detail');
    expect(parsed.ctx).toBe('evt_8f21c0d4');
    expect(JSON.parse(mock.storage['butler_last_context_id'])).toEqual({
      page: 'pages/event-detail/event-detail',
      id: 'evt_8f21c0d4',
    });
  });

  it('纯函数 buildButlerChatUrl：ctx 与 entry_page 始终成对出现，路径统一编码', () => {
    // 源码契约：两个查询参数始终成对写入，没有业务 id 时 ctx 为空串（与 EMPTY_CTX 一致）
    const empty = buildButlerChatUrl('pages/index/index', { id: '' });
    expect(empty).toBe('pages/butler/chat?entry_page=pages%2Findex%2Findex&ctx=');
    expect(parseQuery(empty.split('?')[1])).toEqual({ entry_page: 'pages/index/index', ctx: '' });
    expect(buildButlerChatUrl('/pages/mine/mine', null)).toBe('pages/butler/chat?entry_page=pages%2Fmine%2Fmine&ctx=');
    expect(buildButlerChatUrl('pages/event-detail/event-detail', { id: 'evt_8f21c0d4' })).toBe(
      'pages/butler/chat?entry_page=pages%2Fevent-detail%2Fevent-detail&ctx=evt_8f21c0d4',
    );
  });

  it('entry_page 白名单：站外地址、双斜杠、路径回溯与非内部路由一律退化为空串', () => {
    expect(sanitizeEntryPage('pages/index/index')).toBe('pages/index/index');
    expect(sanitizeEntryPage('/pages/space/space')).toBe('pages/space/space');
    expect(sanitizeEntryPage('https://evil.example.com/x')).toBe('');
    expect(sanitizeEntryPage('//evil.example.com')).toBe('');
    expect(sanitizeEntryPage('pages/../../etc/passwd')).toBe('');
    expect(sanitizeEntryPage('pages/index/index?x=1')).toBe('');
    expect(sanitizeEntryPage('not-a-page')).toBe('');
    expect(sanitizeEntryPage(undefined)).toBe('');
    // 恶意路径不会拼进跳转地址：URL 里 entry_page 为空串
    const url = buildButlerChatUrl('https://evil.example.com/x', { id: 'a&b=c' });
    const parsed = parseQuery(url.split('?')[1]);
    expect(parsed.entry_page).toBe('');
    // ctx 里的 & 与 = 被编码，不会多出查询参数
    expect(parsed.ctx).toBe('a&b=c');
    expect(Object.keys(parsed).sort()).toEqual(['ctx', 'entry_page']);
  });

  it('上下文里的 id 去空格，特殊字符被编码后能原样还原', () => {
    const url = buildButlerChatUrl('pages/articles/articles', { id: ' art 100% ' });
    expect(parseQuery(url.split('?')[1]).ctx).toBe('art 100%');
  });

  it('页面没有实现 getButlerContext 时退化为空 id，不抛错且仍跳转', () => {
    const page = openPage('pages/space/space');
    expect(page.getButlerContext()).toEqual({ id: '' });
    page._butlerFabOnTap();
    expect(parseQuery(mock.calls.navigateTo[0].split('?')[1])).toEqual({ entry_page: 'pages/space/space', ctx: '' });
  });

  it('页面 getButlerContext 抛异常时仍跳转（ctx 为空串）', () => {
    const page = openPage('pages/mine/mine', {
      getButlerContext() {
        throw new Error('page not ready');
      },
    });
    page._butlerFabOnTap();
    expect(mock.calls.navigateTo).toHaveLength(1);
    // 上下文取不到时退化为空串，仍与 entry_page 成对出现在 URL 里
    expect(parseQuery(mock.calls.navigateTo[0].split('?')[1]).ctx).toBe('');
  });
});

describe('排除名单 4 类页面不显示按钮（AC5）', () => {
  const cases = [
    ['管家对话页', 'pages/butler/chat'],
    ['隐私首次授权页', 'pages/auth/privacy'],
    ['电子票页', 'pages/ticket/ticket'],
    ['员工扫码页', 'pages/staff/scan'],
  ];

  it.each(cases)('%s（%s）：fabVisible=false 且不广播布局', (kind, route) => {
    expect(FAB_EXCLUSIONS.some((item) => item.kind === kind && item.path === route)).toBe(true);
    const layout: unknown[] = [];
    installFabBridge({ notify: (type, payload) => layout.push({ type, payload }) });
    const page = createPage(BUTLER_FAB_BEHAVIOR, route);
    BUTLER_FAB_BEHAVIOR.lifetimes.attached.call(page);
    expect(page.data.fabVisible).toBe(false);
    expect(layout.some((m: any) => m.type === 'butler-fab:layout')).toBe(false);
  });

  it('非排除页面 fabVisible=true 并广播布局矩形', () => {
    const layout: any[] = [];
    installFabBridge({ notify: (type, payload) => layout.push({ type, payload }) });
    const page = createPage(BUTLER_FAB_BEHAVIOR, 'pages/event-detail/event-detail');
    BUTLER_FAB_BEHAVIOR.lifetimes.attached.call(page);
    expect(page.data.fabVisible).toBe(true);
    const evt = layout.find((m) => m.type === 'butler-fab:layout');
    expect(evt.payload.rect).toMatchObject({ edge: 'right', inset: 16, bottom: 80, size: 56 });
  });

  it('排除判定按精确路径：带 query 能识别，目录下的其它页面仍要接入', () => {
    expect(isExcludedPage('/pages/butler/chat?entry_page=pages%2Findex%2Findex')).toBe(true);
    expect(isExcludedPage('pages/ticket/ticket.wxml')).toBe(true);
    expect(isExcludedPage('pages/butler/chat-history')).toBe(false);
    expect(isExcludedPage('pages/ticket/list')).toBe(false);
    expect(normalizePagePath('//pages/auth/privacy/')).toBe('pages/auth/privacy');
  });

  it('排除名单恰好 4 类', () => {
    expect(FAB_EXCLUSIONS.map((item) => item.kind)).toEqual(['管家对话页', '隐私首次授权页', '电子票页', '员工扫码页']);
    expect(new Set(FAB_EXCLUSIONS.map((item) => item.path)).size).toBe(4);
  });
});