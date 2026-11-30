import { beforeEach, describe, expect, it } from 'vitest';
import {
  BUTLER_FAB_BEHAVIOR,
  installFabBridge,
  type FabMessage,
} from '../miniprogram/behaviors/butler-fab-behavior';
import {
  computeFabRect,
  defaultEdgePosition,
  defaultBottomPx,
  fabSizePx,
  rpxToPx,
} from '../miniprogram/behaviors/butler-fab-geometry';
import { createPage, installWxMock, type WxMock } from './helpers/wx-mock';

let mock: WxMock;
let messages: FabMessage[] = [];

beforeEach(() => {
  mock = installWxMock();
  messages = [];
  installFabBridge({ notify: (type, payload) => messages.push({ type, payload }) });
});

function openPage(route: string, props: Record<string, unknown> = {}) {
  const page = createPage(BUTLER_FAB_BEHAVIOR, route, props);
  BUTLER_FAB_BEHAVIOR.lifetimes.attached.call(page);
  return page;
}

describe('默认位置与尺寸', () => {
  it('按钮 112rpx，屏幕宽 375px 时约为 56px', () => {
    expect(rpxToPx(112, 375)).toBe(56);
    expect(fabSizePx(375)).toBe(56);
    // 414 / 750 * 112 = 61.824，结果保留两位小数
    expect(fabSizePx(414)).toBe(61.82);
  });

  it('默认距右 32rpx、距底 160rpx（tabBar 与安全区之上）', () => {
    const pos = defaultEdgePosition(375);
    expect(pos).toEqual({ edge: 'right', inset: 16 });
    expect(defaultBottomPx(375)).toBe(80);
    const rect = computeFabRect({ position: pos, windowWidth: 375 });
    expect(rect.edge).toBe('right');
    expect(rect.inset).toBe(16);
    expect(rect.bottom).toBe(80);
    expect(rect.size).toBe(56);
  });

  it('bottomOffset 抬高按钮：传 95rpx 时底部距离从 160 变为 255rpx', () => {
    const rect = computeFabRect({ position: defaultEdgePosition(375), windowWidth: 375, bottomOffsetRpx: 95 });
    expect(rect.bottom).toBeCloseTo(rpxToPx(255, 375), 2);
    expect(rect.bottom).toBeGreaterThan(defaultBottomPx(375));
  });

  it('bottomOffset 非法值（负数/NaN/字符串）按 0 处理', () => {
    for (const bad of [-20, Number.NaN, 'abc']) {
      const rect = computeFabRect({ position: defaultEdgePosition(375), windowWidth: 375, bottomOffsetRpx: bad as number });
      expect(rect.bottom).toBe(80);
    }
  });

  it('纵向不越过安全区上边界（小屏 + 大 bottomOffset 时被夹住）', () => {
    const rect = computeFabRect({
      position: defaultEdgePosition(375),
      windowWidth: 375,
      windowHeight: 520,
      safeArea: { top: 20, bottom: 486, width: 375, height: 466 },
      statusBarHeight: 20,
      bottomOffsetRpx: 400,
    });
    expect(rect.bottom).toBeLessThanOrEqual(520 - 64 - 12);
  });
});

describe('拖动松手吸附最近边缘 + 写缓存', () => {
  it('拖到左侧（中心在左半边）吸附左边缘并写缓存', () => {
    const page = openPage('pages/index/index');
    page._butlerFabOnDragEnd({ x: 24, y: 400, width: 56, height: 56 });
    expect(page.data.fabPosition.edge).toBe('left');
    expect(page.data.fabPosition.inset).toBe(24);
    const saved = JSON.parse(mock.storage['butler_fab_position_v1']);
    expect(saved).toEqual({ edge: 'left', insetRpx: 48 });
    expect(messages.some((m) => m.type === 'butler-fab:position' && m.payload.edge === 'left')).toBe(true);
  });

  it('拖到右侧吸附右边缘，距边量按右边缘计算', () => {
    const page = openPage('pages/index/index');
    page._butlerFabOnDragEnd({ x: 295, y: 300, width: 56, height: 56 });
    expect(page.data.fabPosition.edge).toBe('right');
    expect(page.data.fabPosition.inset).toBe(24);
    expect(JSON.parse(mock.storage['butler_fab_position_v1'])).toEqual({ edge: 'right', insetRpx: 48 });
  });

  it('越过窗口边界的拖动先被夹回窗口内再吸附', () => {
    const page = openPage('pages/index/index');
    page._butlerFabOnDragEnd({ x: -80, y: 300, width: 56, height: 56 });
    expect(page.data.fabPosition.edge).toBe('left');
    expect(page.data.fabPosition.inset).toBe(0);
    page._butlerFabOnDragEnd({ x: 500, y: 300, width: 56, height: 56 });
    expect(page.data.fabPosition.edge).toBe('right');
    expect(page.data.fabPosition.inset).toBe(0);
  });

  it('切换页面后位置保持：新页面 attached 时从缓存恢复吸附边与距边量', () => {
    const first = openPage('pages/index/index');
    first._butlerFabOnDragEnd({ x: 40, y: 380, width: 56, height: 56 });
    expect(first.data.fabPosition.edge).toBe('left');

    const second = openPage('pages/events/events');
    expect(second.data.fabPosition.edge).toBe('left');
    expect(second.data.fabPosition.inset).toBe(40);

    // 换一台更宽的机型（414px）打开：rpx 归一化后按新屏宽换算成 px
    installWxMock({ windowWidth: 414, storage: mock.storage });
    const wide = createPage(BUTLER_FAB_BEHAVIOR, 'pages/space/space');
    BUTLER_FAB_BEHAVIOR.lifetimes.attached.call(wide);
    expect(wide.data.fabPosition.edge).toBe('left');
    expect(wide.data.fabPosition.inset).toBeCloseTo(rpxToPx(80, 414), 2);
  });

  it('缓存越界（换小屏后距边超过窗口）时收回到边界内', () => {
    installWxMock({ windowWidth: 320, storage: { butler_fab_position_v1: JSON.stringify({ edge: 'left', insetRpx: 900 }) } });
    const page = createPage(BUTLER_FAB_BEHAVIOR, 'pages/mine/mine');
    BUTLER_FAB_BEHAVIOR.lifetimes.attached.call(page);
    const maxInset = rpxToPx(750 - 112 - 24, 320);
    expect(page.data.fabPosition.inset).toBeCloseTo(maxInset, 2);
  });

  it('缓存损坏时回落默认位置，不抛错', () => {
    installWxMock({ storage: { butler_fab_position_v1: '{not-json' } });
    const page = createPage(BUTLER_FAB_BEHAVIOR, 'pages/index/index');
    BUTLER_FAB_BEHAVIOR.lifetimes.attached.call(page);
    expect(page.data.fabPosition).toEqual({ edge: 'right', inset: 16 });
  });

  it('重置后删除缓存并回到默认右侧位置', () => {
    const page = openPage('pages/index/index');
    page._butlerFabOnDragEnd({ x: 24, y: 400, width: 56, height: 56 });
    page._butlerFabReset();
    expect(mock.storage['butler_fab_position_v1']).toBeUndefined();
    expect(page.data.fabPosition).toEqual({ edge: 'right', inset: 16 });
  });
});

describe('长列表滚动透明度', () => {
  it('滚动时广播 0.6，停止 1 秒后恢复 1，期间连续滚动只广播一次降到 0.6', () => {
    vi.useFakeTimers();
    try {
      const page = openPage('pages/events/events');
      messages = [];
      page._butlerFabOnScroll();
      page._butlerFabOnScroll();
      page._butlerFabOnScroll();
      const dims = messages.filter((m) => m.type === 'butler-fab:opacity' && m.payload.opacity === 0.6);
      expect(dims.length).toBe(1);
      vi.advanceTimersByTime(999);
      expect(messages.some((m) => m.payload.opacity === 1)).toBe(false);
      vi.advanceTimersByTime(1);
      const restores = messages.filter((m) => m.payload.opacity === 1);
      expect(restores.length).toBe(1);
      expect(restores[0].payload.scrolling).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
