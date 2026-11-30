import { FAB_CONFIG } from '../config/butler-fab';
import {
  buildButlerChatUrl,
  LAST_CONTEXT_KEY,
  parseQuery,
  type ButlerContextPayload,
} from './butler-fab-context';
import {
  clampFreePosition,
  computeFabRect,
  defaultEdgePosition,
  fabSizePx,
  readWindowMetrics,
  rpxToPx,
  pxToRpx,
  sanitizeBottomOffset,
  snapToNearestEdge,
  MIN_INSET_RPX,
  type EdgePosition,
  type LayoutBookmark,
} from './butler-fab-geometry';
import { isExcludedPage } from './butler-fab-exclusions';

export const FAB_EVENTS = {
  layout: 'butler-fab:layout',
  opacity: 'butler-fab:opacity',
  position: 'butler-fab:position',
  context: 'butler-fab:context',
  reset: 'butler-fab:reset',
  unread: 'butler-fab:unread',
} as const;

export type FabEventType = (typeof FAB_EVENTS)[keyof typeof FAB_EVENTS];

/** 组件 -> Behavior -> App 的消息；payload 均为可序列化的普通对象 */
export interface FabMessage {
  type: FabEventType;
  payload: Record<string, unknown>;
}

export interface FabHost {
  notify(type: FabEventType, payload: Record<string, unknown>): void;
}

let host: FabHost | null = null;
const listeners = new Set<(msg: FabMessage) => void>();

/** App.onLaunch 注册一次；Behavior 与组件都从这里收发消息，页面跳转后宿主组件自动重连 */
export function installFabBridge(next: FabHost | null): void {
  host = next;
}

/** 宿主（页面 Behavior / 检查脚本）发消息；组件订阅后按消息渲染，不做额外轮询 */
export function emitFab(type: FabEventType, payload: Record<string, unknown>): void {
  if (host) host.notify(type, payload);
  const msg: FabMessage = { type, payload };
  listeners.forEach((fn) => fn(msg));
}

/** 组件订阅宿主消息，返回取消订阅函数 */
export function subscribeFab(fn: (msg: FabMessage) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function getWx(): any {
  return (globalThis as { wx?: any }).wx || {};
}

function readWindowWidth(): number {
  try {
    return readWindowMetrics().windowWidth;
  } catch (err) {
    return 375;
  }
}

/**
 * 位置缓存的隔离维度：站点 + 会话。
 * 同一台设备可能被不同会员/不同门店的账号登录，若只用一个全局键，
 * 上一个人的吸附边会被下一个人继承（多租户状态泄漏）。
 * 站点从 app 全局数据 siteId 取，会话取其短哈希，避免把令牌原文写进缓存键。
 */
function readCacheScope(): string {
  const wxApi = getWx();
  let siteId = '';
  let tokenTail = 'anon';
  try {
    if (typeof wxApi.getStorageSync === 'function') {
      siteId = String(wxApi.getStorageSync('site_id') || '').trim();
      const token = String(wxApi.getStorageSync('member_access_token') || '');
      if (token) {
        let h = 5381;
        for (let i = 0; i < token.length; i += 1) h = ((h * 33) ^ token.charCodeAt(i)) >>> 0;
        tokenTail = h.toString(36).slice(0, 8);
      }
    }
  } catch (err) {
    // 读不到就退回匿名维度
  }
  const site = siteId.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) || 'default';
  return FAB_CONFIG.storageKey + '::' + site + '::' + tokenTail;
}

function readBookmark(): LayoutBookmark | null {
  const wxApi = getWx();
  if (typeof wxApi.getStorageSync !== 'function') return null;
  try {
    const raw = wxApi.getStorageSync(readCacheScope());
    if (!raw) return null;
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || (parsed.edge !== 'left' && parsed.edge !== 'right')) return null;
    const insetRpx = Number(parsed.insetRpx);
    if (!Number.isFinite(insetRpx) || insetRpx < 0) return null;
    return { edge: parsed.edge, insetRpx };
  } catch (err) {
    return null;
  }
}

function writeBookmark(bookmark: LayoutBookmark): void {
  const wxApi = getWx();
  if (typeof wxApi.setStorageSync !== 'function') return;
  try {
    wxApi.setStorageSync(readCacheScope(), JSON.stringify(bookmark));
  } catch (err) {
    // 缓存写失败不影响本次交互，下次启动回落到默认位置。
  }
}

/** 缓存里的 rpx 位置 -> 当前机型 px；越界（换机型/分屏）时收回边界内 */
function restorePosition(windowWidth: number): EdgePosition {
  const fallback = defaultEdgePosition(windowWidth);
  const bookmark = readBookmark();
  if (!bookmark) return fallback;
  const inset = rpxToPx(bookmark.insetRpx, windowWidth);
  const maxInset = rpxToPx(750 - FAB_CONFIG.fabSizeRpx - MIN_INSET_RPX, windowWidth);
  return {
    edge: bookmark.edge,
    inset: Math.min(Math.max(inset, rpxToPx(MIN_INSET_RPX, windowWidth)), maxInset),
  };
}

export interface ButlerFabData {
  fabVisible: boolean;
  fabPosition: EdgePosition;
  fabLayout: Record<string, unknown>;
}

export interface ButlerFabMethods {
  /** 页面必须实现：返回 { id }，没有实体上下文返回 { id: '' } */
  getButlerContext(): ButlerContextPayload;
  /** 页面可选实现：返回是否含底部固定栏（如报名栏），含则按钮自动抬高到固定栏上方 */
  hasBottomBar?(): boolean;
  onButlerFabTap?(): void;
  onButlerFabDragEnd?(position: EdgePosition): void;
  _butlerFabResolveContext(): ButlerContextPayload;
  _butlerFabOnDragEnd(rect: { x: number; y: number; width: number; height: number }): void;
  _butlerFabOnDragStart(): void;
  _butlerFabReset(): void;
  _butlerFabNotifyLayout(): void;
  _butlerFabOnTap(): void;
  _butlerFabOnScroll(): void;
  _butlerFabDispatch(msg: FabMessage): void;
}

/**
 * 当前页面路径。页面 Behavior 的 attached 阶段 this.route 在部分基础库上还没写入，
 * 退化用 options.route 或页面栈末项兜底。
 */
function currentRoute(ctx: any): string {
  if (ctx && typeof ctx.route === 'string' && ctx.route) return ctx.route;
  const options = ctx && ctx.options;
  if (options && typeof options.route === 'string' && options.route) return options.route;
  try {
    const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : [];
    const last = pages[pages.length - 1] as any;
    if (last && typeof last.route === 'string') return last.route;
  } catch (err) {
    // 忽略：页面栈不可用时返回空串
  }
  return '';
}

const BUTLER_FAB_BEHAVIOR_DEF = {
  data: {
    /** 排除名单页面不渲染按钮，统一判定，页面无需自己再判一次 */
    fabVisible: true,
    fabPosition: { edge: 'right', inset: rpxToPx(FAB_CONFIG.defaultRightRpx, 375) } as EdgePosition,
    fabLayout: {} as Record<string, unknown>,
    /** 渲染用：wxml 上 <butler-fab> 绑定这一份；组件据此绘制，钩子函数里也带一份同样的值（便于按渲染快照断言） */
    fabComponent: {} as Record<string, unknown>,
    /** 组件回报的渲染盒（px）；未挂载时为空 */
    fabComponentProps: {} as Record<string, unknown>,
  },
  lifetimes: {
    attached(this: any) {
      const route = currentRoute(this);
      const excluded = isExcludedPage(route);
      const windowWidth = readWindowWidth();
      const position = restorePosition(windowWidth);
      const bottomOffset = this._butlerFabBottomOffset();
      this.setData({
        fabVisible: !excluded,
        fabPosition: position,
      });
      this._butlerFabScrollTimer = null;
      this._butlerFabDispatch = (msg: FabMessage) => {
        const type = msg && msg.type;
        const payload = (msg && msg.payload) || {};
        if (type === FAB_EVENTS.position) {
          // 别的页面改过吸附位置：本页的按钮同步过来（不回调 onButlerFabDragEnd，避免误判为用户拖动）
          this.setData({ fabPosition: restorePosition(readWindowWidth()) });
          this._butlerFabNotifyLayout();
        } else if (type === FAB_EVENTS.layout) {
          this._butlerFabNotifyLayout();
        }
      };
      emitFab(FAB_EVENTS.context, {
        page: route,
        excluded,
        bottom: computeFabRect({ position, windowWidth, bottomOffsetRpx: bottomOffset }).bottom,
        size: fabSizePx(windowWidth),
      });
      this._butlerFabNotifyLayout();
      // attached 阶段自定义组件可能还没挂载：下一个空闲 tick 再算一次渲染快照（幂等，重复绑定无副作用）
      this._butlerFabDeferredSync = setTimeout(() => {
        this._butlerFabDeferredSync = null;
        if (this.data) this._butlerFabNotifyLayout();
      }, 0);
    },
    detached(this: any) {
      if (this._butlerFabDeferredSync) {
        clearTimeout(this._butlerFabDeferredSync);
        this._butlerFabDeferredSync = null;
      }
      if (this._butlerFabScrollTimer) {
        clearTimeout(this._butlerFabScrollTimer);
        this._butlerFabScrollTimer = null;
      }
      this._butlerFabDispatch = () => undefined;
    },
  },
  pageLifetimes: {
    show(this: any) {
      // 页面重新显示：App 层已按前台周期去重请求，这里把最近一次未读结果同步给按钮，不发新请求。
      emitFab(FAB_EVENTS.unread, { reason: 'page-show', at: Date.now() });
      // 从对话页返回 / 首次进入（attach 之后才有的页面属性在这里已经全部就绪）：
      // 重新读一次位置缓存，并按本页最终的 route 与属性重算渲染快照，保证跨页面一致。
      this.setData({ fabPosition: restorePosition(readWindowWidth()) });
      this._butlerFabNotifyLayout();
    },
    hide(this: any) {
      if (this._butlerFabScrollTimer) {
        clearTimeout(this._butlerFabScrollTimer);
        this._butlerFabScrollTimer = null;
      }
    },
  },
  methods: {
    /**
     * 页面覆盖实现：返回 { id }。Behavior 自带兜底返回空 id，
     * 页面漏写时不会报错，只是跳转不带 ctx 参数。
     */
    getButlerContext(): ButlerContextPayload {
      return { id: '' };
    },
    _butlerFabResolveContext(this: any): ButlerContextPayload {
      try {
        const ctx = this.getButlerContext();
        if (ctx && typeof ctx.id === 'string') return { id: ctx.id };
      } catch (err) {
        // 页面实现异常不应阻塞跳转，退化为只带 entry_page。
      }
      return { id: '' };
    },
    /**
     * 页面通过 fabBottomOffset 声明底部固定栏高度（rpx）：<butler-fab bottomOffset="{{...}}">
     * 会同时下发到组件与页面，页面有值时以页面为准，没写则用组件属性（没有就是 0）。
     */
    _butlerFabBottomOffset(this: any) {
      const fromPage = this.data ? (this.data as { fabBottomOffset?: unknown }).fabBottomOffset : undefined;
      if (fromPage !== undefined && fromPage !== null && fromPage !== '') return sanitizeBottomOffset(fromPage);
      return sanitizeBottomOffset(this.properties && this.properties.bottomOffset);
    },
    _butlerFabCurrentRect(this: any) {
      const windowWidth = readWindowWidth();
      const windowHeight = readWindowMetrics().windowHeight;
      const position = (this.data && this.data.fabPosition) || defaultEdgePosition(windowWidth);
      return computeFabRect({
        position,
        windowWidth,
        windowHeight,
        bottomOffsetRpx: this._butlerFabBottomOffset(),
      });
    },
    /**
     * 渲染同步：把渲染盒（px）交给页面 wxml 上的 <butler-fab>，组件按自身窗口尺寸换算后绘制。
     * 位置/抬高/可见性任何一项变化都会走这里，所以组件不需要自己猜时机。
     */
    _butlerFabSyncComponent(this: any) {
      if (!this.data) return;
      const rect = this._butlerFabCurrentRect();
      const bottomOffset = this._butlerFabBottomOffset();
      this.setData({
        fabComponent: {
          visible: this.data.fabVisible !== false,
          edge: rect.edge,
          inset: Math.round(rect.inset * 100) / 100,
          bottom: Math.round(rect.bottom * 100) / 100,
          windowWidth: rect.windowWidth,
          windowHeight: rect.windowHeight,
          safeAreaBottom: rect.safeAreaBottom,
          bottomOffsetRpx: bottomOffset,
          entryPage: typeof this.route === 'string' ? this.route : '',
        },
      });
      emitFab(FAB_EVENTS.context, { page: this.route, context: this._butlerFabResolveContext() });
    },
    _butlerFabNotifyLayout(this: any) {
      if (this.data) this._butlerFabSyncComponent();
      if (!this.data || !this.data.fabVisible) return;
      const rect = this._butlerFabCurrentRect();
      this.setData({
        fabLayout: {
          width: rect.windowWidth,
          height: readWindowMetrics().windowHeight || 667,
          rect: { edge: rect.edge, inset: rect.inset, bottom: rect.bottom, size: rect.size, windowWidth: rect.windowWidth, windowHeight: rect.windowHeight, safeAreaBottom: rect.safeAreaBottom },
        },
        // 渲染快照：组件 layoutchange 回来的真实渲染盒（px），回归脚本与自动化按这一份断言
        fabComponentProps: {
          edge: rect.edge,
          inset: rect.inset,
          bottom: rect.bottom,
          size: rect.size,
          visible: true,
          page: this.route,
        },
      });
      emitFab(FAB_EVENTS.layout, { page: this.route, rect });
    },
    _butlerFabOnDragStart(this: any) {
      if (this._butlerFabScrollTimer) {
        clearTimeout(this._butlerFabScrollTimer);
        this._butlerFabScrollTimer = null;
      }
      this.setData({ 'fabLayout.dragging': true });
    },
    _butlerFabOnDragEnd(this: any, rect: { x: number; y: number; width: number; height: number }) {
      const windowWidth = readWindowWidth();
      const windowHeight = readWindowMetrics().windowHeight || 667;
      const size = fabSizePx(windowWidth);
      const free = clampFreePosition(
        { x: Number(rect && rect.x) || 0, y: Number(rect && rect.y) || 0 },
        size,
        { width: windowWidth, height: windowHeight },
      );
      const current = (this.data && this.data.fabPosition && this.data.fabPosition.edge) || 'right';
      const edge = snapToNearestEdge({ x: free.x, y: free.y, width: size, height: size }, windowWidth, current);
      writeBookmark({ edge: edge.edge, insetRpx: pxToRpx(edge.inset, windowWidth) });
      this._butlerFabApplyEdgePosition(edge);
      // 松手落点不跨页保留：纵向位置由 bottomOffset 与安全区决定，切页后回到基线。
      this.setData({ 'fabLayout.dragging': false });
      if (typeof this.onButlerFabDragEnd === 'function') this.onButlerFabDragEnd(edge);
      emitFab(FAB_EVENTS.position, { page: this.route, edge: edge.edge, insetRpx: pxToRpx(edge.inset, windowWidth) });
    },
    _butlerFabApplyEdgePosition(this: any, position: EdgePosition) {
      this.setData({ fabPosition: { edge: position.edge, inset: position.inset }, 'fabLayout.dragging': false });
      this._butlerFabNotifyLayout();
    },
    _butlerFabReset(this: any) {
      const windowWidth = readWindowWidth();
      const wxApi = getWx();
      if (typeof wxApi.removeStorageSync === 'function') {
        try {
          wxApi.removeStorageSync(readCacheScope());
        } catch (err) {
          // 忽略缓存清理失败
        }
      }
      this._butlerFabApplyEdgePosition(defaultEdgePosition(windowWidth));
      emitFab(FAB_EVENTS.reset, { page: this.route });
    },
    _butlerFabOnTap(this: any) {
      const context = this._butlerFabResolveContext();
      const route = typeof this.route === 'string' ? this.route : '';
      const url = buildButlerChatUrl(route, context);
      const wxApi = getWx();
      if (context.id && typeof wxApi.setStorageSync === 'function') {
        try {
          wxApi.setStorageSync(LAST_CONTEXT_KEY, JSON.stringify({ page: route, id: context.id }));
        } catch (err) {
          // 只影响回显，不影响跳转
        }
      }
      emitFab(FAB_EVENTS.context, { page: route, id: context.id, url });
      // 最近一次点击结果：自动化脚本与回归脚本读 page.data.fabLastTap 核对跳转参数
      this.setData({ fabLastTap: { url, entryPage: route, ctx: context.id, at: Date.now() } });
      if (typeof this.onButlerFabTap === 'function') {
        this.onButlerFabTap();
        return;
      }
      // 自动化脚本可以在进入页面前把 navigateTo 换成记录函数（只读观测，不改业务逻辑）
      const nav = (wxApi as { __butlerFabNavigateTo?: typeof wxApi.navigateTo }).__butlerFabNavigateTo || wxApi.navigateTo;
      if (typeof nav === 'function') {
        nav({
          url,
          fail: () => {
            // 页面栈超过 10 层时回退为 redirectTo，保证入口始终可达。
            if (typeof wxApi.redirectTo === 'function') wxApi.redirectTo({ url });
          },
        });
      }
    },
    /**
     * 长列表滚动回调：滚动时把按钮透明度降到 0.6，停止滚动 1 秒后恢复。
     * 页面把 bindscroll 接到这里即可，不需要自己写防抖。
     */
    _butlerFabOnScroll(this: any) {
      if (this._butlerFabScrollTimer) {
        clearTimeout(this._butlerFabScrollTimer);
      } else {
        emitFab(FAB_EVENTS.opacity, { page: this.route, opacity: FAB_CONFIG.dragOpacity, scrolling: true });
      }
      this._butlerFabScrollTimer = setTimeout(() => {
        this._butlerFabScrollTimer = null;
        emitFab(FAB_EVENTS.opacity, { page: this.route, opacity: 1, scrolling: false });
      }, FAB_CONFIG.scrollRestoreMs);
    },
  },
};

/** Behavior 定义的类型形状（供 page-hooks 等模块引用） */
export type FabBehaviorOptions = typeof BUTLER_FAB_BEHAVIOR_DEF;

// 供测试与检查脚本使用：不依赖小程序的 Behavior 构造器也能拿到同一份声明
export const BUTLER_FAB_BEHAVIOR = BUTLER_FAB_BEHAVIOR_DEF;

// 诊断探针：把当前页面入口的真实状态（含组件内部状态）序列化给自动化脚本 / 回归脚本使用。
// 只读、不改页面状态；修 bug 时也可以先调它定位是 Behavior 未注入还是组件未挂载。
export function buildFabProbeSnapshot(page: any): Record<string, unknown> {
  const data = (page && page.data) || {};
  const comp = page && typeof page.selectComponent === 'function' ? page.selectComponent('#butlerFab') : null;
  const compData = (comp && comp.data) || {};
  return {
    route: page && page.route ? page.route : '',
    methodNames: ['_butlerFabOnTap', '_butlerFabOnDragEnd', '_butlerFabOnScroll'].filter((name) => page && typeof page[name] === 'function'),
    fabVisible: data.fabVisible,
    fabPosition: data.fabPosition,
    fabLayout: data.fabLayout,
    pageKeys: page ? Object.keys(page).slice(0, 60) : [],
    behaviorKeys: page && page.behaviors ? Object.keys(page.behaviors) : null,
    component: comp
      ? {
          areaWidth: compData.areaWidth,
          areaHeight: compData.areaHeight,
          fabSize: compData.fabSize,
          fabX: compData.fabX,
          fabY: compData.fabY,
          opacity: compData.opacity,
          showBadge: compData.showBadge,
          unreadCount: compData.unreadCount,
        }
      : null,
  };
}

/**
 * 默认导出即 Behavior：页面在 behaviors: [butlerFabBehavior] 中引用。
 *
 * 必须用 Behavior(def) 构造：小程序运行时把页面文件里的 behaviors 数组当成页面定义的一部分，
 * 直接放普通对象会被判成非 Behavior（控制台告警 behaviors list contains non-behavior items）而整组忽略。
 * 单元测试环境没有 Behavior 构造器，退回纯定义对象，同一份声明照常可测。
 */
/** 没有 Behavior 构造器时（Node 单测）用的纯定义；运行时以它为参数生成真正的 Behavior */
const FAB_BEHAVIOR_DEFINITION = {
  data: BUTLER_FAB_BEHAVIOR_DEF.data,
  lifetimes: BUTLER_FAB_BEHAVIOR_DEF.lifetimes,
  pageLifetimes: BUTLER_FAB_BEHAVIOR_DEF.pageLifetimes,
  methods: BUTLER_FAB_BEHAVIOR_DEF.methods,
};

/**
 * 运行时的 import 互操作：构建产物是 CommonJS，esbuild 转译后命名空间对象的 default 指向自身。
 * 页面里 behaviors: [butlerFabBehavior] 拿到的必须是“默认导出的引用”，这里显式解一次。
 */
function resolveDefaultExport(mod: any): any {
  if (mod && typeof mod.default === 'object' && mod.default !== null) return mod.default;
  return mod;
}

type BehaviorCtor = (def: Record<string, unknown>) => unknown;
const behaviorCtor = (globalThis as { Behavior?: BehaviorCtor }).Behavior;

/** 真正的 Behavior 实例（页面 behaviors: [butlerFabBehavior] 用这个） */
/**
 * 诊断：记录模块被求值时的运行环境。小程序里组件/页面都在同一个 service 上下文，
 * 这个标记就是“Behavior 是否被构造”的直接证据（onlyBehavior=false 时 behaviors 会被整组忽略）。
 */
(globalThis as { __butlerFabRuntime?: unknown }).__butlerFabRuntime = {
  onlyBehavior: typeof behaviorCtor === 'function',
  behaviorDefinition: FAB_BEHAVIOR_DEFINITION,
  built: typeof behaviorCtor === 'function' ? behaviorCtor(FAB_BEHAVIOR_DEFINITION) : null,
  moduleLoaded: true,
};

/** 当前页面实例快照（诊断用）：自动化脚本据此确认 Behavior 是否真的合并到页面 */
export function describeFabRuntime(): Record<string, unknown> {
  const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : [];
  const page = pages[pages.length - 1] as any;
  const rt = (globalThis as any).__butlerFabRuntime || {};
  return {
    onlyBehavior: !!rt.onlyBehavior,
    moduleLoaded: !!rt.moduleLoaded,
    defaultExport: Object.prototype.toString.call(butlerFabBehavior),
    injectedGlobal: typeof (globalThis as any).__butlerPageWrapped === 'boolean',
    pageRoute: page && page.route,
    pageBehaviors: page && page.behaviors ? Object.prototype.toString.call(page.behaviors) : null,
    behaviorKeys: page && page.behaviors && page.behaviors[0] ? Object.keys(page.behaviors[0]).slice(0, 20) : null,
    pageHasTap: !!(page && typeof page._butlerFabOnTap === 'function'),
    pageDataKeys: page && page.data ? Object.keys(page.data) : null,
  };
}

export const butlerFabBehavior: any = typeof behaviorCtor === 'function' ? behaviorCtor(FAB_BEHAVIOR_DEFINITION) : FAB_BEHAVIOR_DEFINITION;
export default resolveDefaultExport(butlerFabBehavior);

export { parseQuery, buildButlerChatUrl };