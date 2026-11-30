exports.MIN_INSET_RPX = exports.EDGE_MARGIN_RPX = void 0;
exports.pxPerRpx = pxPerRpx;
exports.rpxToPx = rpxToPx;
exports.pxToRpx = pxToRpx;
exports.fabSizePx = fabSizePx;
exports.defaultBottomPx = defaultBottomPx;
exports.defaultEdgePosition = defaultEdgePosition;
exports.sanitizeBottomOffset = sanitizeBottomOffset;
exports.computeFabRect = computeFabRect;
exports.clampFreePosition = clampFreePosition;
exports.snapToNearestEdge = snapToNearestEdge;
exports.readWindowMetrics = readWindowMetrics;
const butler_fab_1 = require("../config/butler-fab");
exports.EDGE_MARGIN_RPX = butler_fab_1.FAB_CONFIG.edgeMarginRpx;
/** 拖动边界：按钮外沿距窗口边缘的最小留白 */
exports.MIN_INSET_RPX = exports.EDGE_MARGIN_RPX;
function pxPerRpx(windowWidth) {
    const width = Number.isFinite(windowWidth) && windowWidth > 0 ? windowWidth : 375;
    return width / 750;
}
function rpxToPx(rpx, windowWidth) {
    return Math.round(rpx * pxPerRpx(windowWidth) * 100) / 100;
}
function pxToRpx(px, windowWidth) {
    return Math.round((px / pxPerRpx(windowWidth)) * 100) / 100;
}
function fabSizePx(windowWidth) {
    return rpxToPx(butler_fab_1.FAB_CONFIG.fabSizeRpx, windowWidth);
}
/** 底部 tabBar 与安全区之上 160rpx 的位置（从窗口底部量起，单位 px） */
function defaultBottomPx(windowWidth, bottomOffsetRpx = 0) {
    // 默认 160rpx；bottomOffset 同样以 rpx 计，页面按固定栏高度把按钮再往上抬。
    return rpxToPx(butler_fab_1.FAB_CONFIG.bottomOffsetRpx + sanitizeBottomOffset(bottomOffsetRpx), windowWidth);
}
function defaultEdgePosition(windowWidth) {
    return { edge: 'right', inset: rpxToPx(butler_fab_1.FAB_CONFIG.defaultRightRpx, windowWidth) };
}
/** 页面传入的 bottomOffset 必须是非负的有限数，否则按 0 处理（不静默放大） */
function sanitizeBottomOffset(value) {
    const num = Number(value);
    if (!Number.isFinite(num) || num < 0)
        return 0;
    return num;
}
/**
 * 计算按钮矩形。
 * 横向：吸附左/右边缘 + 距边 inset；
 * 纵向：默认 bottom = 160rpx + bottomOffset，且不允许越过安全区上边界；
 * 当页面底部有固定栏（报名栏）时，页面通过 bottomOffset 把按钮抬高到固定栏之上。
 */
function computeFabRect(input) {
    const windowWidth = input.windowWidth;
    const size = fabSizePx(windowWidth);
    const bottom = defaultBottomPx(windowWidth, sanitizeBottomOffset(input.bottomOffsetRpx));
    const rect = {
        edge: input.position.edge === 'left' ? 'left' : 'right',
        inset: Math.max(exports.MIN_INSET_RPX, Math.min(pxToRpx(input.position.inset, windowWidth), 750 - butler_fab_1.FAB_CONFIG.fabSizeRpx - exports.MIN_INSET_RPX)),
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
        const maxBottom = Math.max(0, usableHeight - size - exports.MIN_INSET_RPX);
        rect.bottom = Math.min(rect.bottom, maxBottom);
    }
    return rect;
}
function clampFreePosition(pos, size, bounds) {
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
function snapToNearestEdge(rect, windowWidth, currentEdge) {
    const centerX = rect.x + rect.width / 2;
    const distanceLeft = centerX;
    const distanceRight = windowWidth - centerX;
    let edge;
    if (Math.abs(distanceLeft - distanceRight) < 0.5 && currentEdge) {
        edge = currentEdge;
    }
    else {
        edge = distanceLeft <= distanceRight ? 'left' : 'right';
    }
    const inset = edge === 'left' ? Math.max(0, rect.x) : Math.max(0, windowWidth - (rect.x + rect.width));
    return { edge, inset: Math.round(inset * 100) / 100 };
}
/** 读取 window 尺寸与安全区；开发者工具/真机均支持 getWindowInfo，旧基础库回退 getSystemInfoSync */
function readWindowMetrics() {
    const wxApi = globalThis.wx;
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
