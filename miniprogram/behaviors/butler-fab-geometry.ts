import { FAB_CONFIG } from '../config/butler-fab';

/** 安全区信息，单位 px；由页面从 wx.getWindowInfo()/wx.getSystemInfoSync() 读取后传入 */
export interface SafeAreaBox {
  width: number;
  height: number;
  top?: number;
  bottom?: number;
  left?: number;
}

export interface WindowMetrics {
  windowWidth: number;
  windowHeight: number;
  safeArea?: SafeAreaBox | null;
  /** 系统状态栏高度，用于把 safeArea.top 换算成“窗口内可用底部边界” */
  statusBarHeight?: number;
}

export interface EdgePosition {
  edge: 'left' | 'right';
  /** 距按钮所贴边缘的距离，px */
  inset: number;
}

export interface LayoutBookmark {
  edge: 'left' | 'right';
  /** 归一化到 rpx 的距边距离；不随同机型分辨率变化 */
  insetRpx: number;
}

export const EDGE_MARGIN_RPX = FAB_CONFIG.edgeMarginRpx;
/** 拖动边界：按钮外沿距窗口边缘的最小留白 */
export const MIN_INSET_RPX = EDGE_MARGIN_RPX;

export function pxPerRpx(windowWidth: number): number {
  const width = Number.isFinite(windowWidth) && windowWidth > 0 ? windowWidth : 375;
  return width / 750;
}

export function rpxToPx(rpx: number, windowWidth: number): number {
  return Math.round(rpx * pxPerRpx(windowWidth) * 100) / 100;
}

export function pxToRpx(px: number, windowWidth: number): number {
  return Math.round((px / pxPerRpx(windowWidth)) * 100) / 100;
}

export function fabSizePx(windowWidth: number): number {
  return rpxToPx(FAB_CONFIG.fabSizeRpx, windowWidth);
}

/** 底部 tabBar 与安全区之上 160rpx 的位置（从窗口底部量起，单位 px） */
export function defaultBottomPx(windowWidth: number, bottomOffsetRpx: number = 0): number {
  // 默认 160rpx；bottomOffset 同样以 rpx 计，页面按固定栏高度把按钮再往上抬。
  return rpxToPx(FAB_CONFIG.bottomOffsetRpx + sanitizeBottomOffset(bottomOffsetRpx), windowWidth);
}

export function defaultEdgePosition(windowWidth: number): EdgePosition {
  return { edge: 'right', inset: rpxToPx(FAB_CONFIG.defaultRightRpx, windowWidth) };
}

/** 页面传入的 bottomOffset 必须是非负的有限数，否则按 0 处理（不静默放大） */
export function sanitizeBottomOffset(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return num;
}

export interface FabRect {
  edge: 'left' | 'right';
  /** 距所贴窗口边缘的横向距离，px */
  inset: number;
  /** 按钮底边距窗口底部距离，px */
  bottom: number;
  size: number;
  windowWidth: number;
  /** 参照窗口高度（px），交付与复核都用它换算出“距窗口底部占窗口高度的比例” */
  windowHeight: number;
  /** 安全区下沿在屏幕坐标系里的位置（px）；没有安全区信息时为 0 */
  safeAreaBottom: number;
}

/**
 * 计算按钮矩形。
 * 横向：吸附左/右边缘 + 距边 inset；
 * 纵向：默认 bottom = 160rpx + bottomOffset，且不允许越过安全区上边界；
 * 当页面底部有固定栏（报名栏）时，页面通过 bottomOffset 把按钮抬高到固定栏之上。
 */
export function computeFabRect(input: {
  position: EdgePosition;
  windowWidth: number;
  windowHeight?: number;
  safeArea?: SafeAreaBox | null;
  statusBarHeight?: number;
  bottomOffsetRpx?: number;
}): FabRect {
  const windowWidth = input.windowWidth;
  const size = fabSizePx(windowWidth);
  const bottom = defaultBottomPx(windowWidth, sanitizeBottomOffset(input.bottomOffsetRpx));
  const rect: FabRect = {
    edge: input.position.edge === 'left' ? 'left' : 'right',
    inset: Math.max(MIN_INSET_RPX, Math.min(pxToRpx(input.position.inset, windowWidth), 750 - FAB_CONFIG.fabSizeRpx - MIN_INSET_RPX)),
    bottom,
    size,
    windowWidth,
    windowHeight: input.windowHeight && input.windowHeight > 0 ? input.windowHeight : 0,
    safeAreaBottom: (input.safeArea && input.safeArea.bottom) || 0,
  };
  rect.inset = rpxToPx(rect.inset, windowWidth);
  const windowHeight = input.windowHeight && input.windowHeight > 0 ? input.windowHeight : undefined;
  if (windowHeight && input.safeArea) {
    // windowHeight 以窗口左上角为原点；safeArea.top 以屏幕为原点，需要减去状态栏高度对齐
    const safeTop = Math.max(0, (input.safeArea.top ?? 0) - (input.statusBarHeight ?? 0));
    const navBar = (input.statusBarHeight ?? 0) + 44;
    const usableHeight = Math.max(0, windowHeight - Math.max(safeTop, navBar));
    const maxBottom = Math.max(0, usableHeight - size - MIN_INSET_RPX);
    rect.bottom = Math.min(rect.bottom, maxBottom);
  }
  return rect;
}

/** 拖动中的自由位置（不吸附），左上角坐标，单位 px */
export interface FreePosition {
  x: number;
  y: number;
}

export function clampFreePosition(
  pos: FreePosition,
  size: number,
  bounds: { width: number; height: number },
): FreePosition {
  const maxX = Math.max(0, bounds.width - size);
  const maxY = Math.max(0, bounds.height - size);
  return {
    x: Math.min(Math.max(0, pos.x), maxX),
    y: Math.min(Math.max(0, pos.y), maxY),
  };
}

/**
 * 松手吸附：比较按钮中心到左右两边界的距离，吸附到最近的一边。
 * 距离相同时保持当前按钮所在的一侧（既不跳变，也可复现）。
 */
export function snapToNearestEdge(
  rect: { x: number; y: number; width: number; height: number },
  windowWidth: number,
  currentEdge?: 'left' | 'right',
): EdgePosition {
  const centerX = rect.x + rect.width / 2;
  const distanceLeft = centerX;
  const distanceRight = windowWidth - centerX;
  let edge: 'left' | 'right';
  if (Math.abs(distanceLeft - distanceRight) < 0.5 && currentEdge) {
    edge = currentEdge;
  } else {
    edge = distanceLeft <= distanceRight ? 'left' : 'right';
  }
  const inset = edge === 'left' ? Math.max(0, rect.x) : Math.max(0, windowWidth - (rect.x + rect.width));
  return { edge, inset: Math.round(inset * 100) / 100 };
}

/** 读取 window 尺寸与安全区；开发者工具/真机均支持 getWindowInfo，旧基础库回退 getSystemInfoSync */
export function readWindowMetrics(): WindowMetrics {
  const wxApi = (globalThis as { wx?: any }).wx;
  if (wxApi && typeof wxApi.getWindowInfo === 'function') {
    const info = wxApi.getWindowInfo();
    return {
      windowWidth: info.windowWidth,
      windowHeight: info.windowHeight,
      safeArea: info.safeArea || null,
      statusBarHeight: info.statusBarHeight || 0,
    };
  }
  if (wxApi && typeof wxApi.getSystemInfoSync === 'function') {
    const info = wxApi.getSystemInfoSync();
    return {
      windowWidth: info.windowWidth,
      windowHeight: info.windowHeight,
      safeArea: info.safeArea || null,
      statusBarHeight: info.statusBarHeight || 0,
    };
  }
  return { windowWidth: 375, windowHeight: 667 };
}