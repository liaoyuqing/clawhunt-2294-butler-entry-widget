const butler_fab_behavior_1 = require("../../behaviors/butler-fab-behavior");
const butler_fab_geometry_1 = require("../../behaviors/butler-fab-geometry");
const butler_client_1 = require("../../services/butler-client");
function firstTouch(e, key) {
    const list = (e && e[key]) || (e && e.touches) || [];
    const touch = list[0] || {};
    return { clientX: Number(touch.clientX) || 0, clientY: Number(touch.clientY) || 0 };
}
Component({
    options: {
        // 不用 virtualHost：组件根节点是真实节点，页面里 #butlerFab 才能被选中并由自动化脚本读到渲染状态。
        virtualHost: false,
        styleIsolation: 'apply-shared',
    },
    /**
     * externalClasses：页面把外层定位样式（fixed 定位）传给组件内的 movable-area（fab-area），
     * 这样 movable-view 的坐标系就是整个可见窗口，而不是组件自身那个 0 高度的宿主节点。
     * 小程序里子组件节点不允许被父级选择器直接命中，必须走 externalClasses 契约。
     */
    externalClasses: ['fab-layer'],
    properties: {
        /** 页面通过属性抬高按钮：底部有固定栏（报名栏等）时传固定栏高度 + 12rpx 间距 */
        bottomOffset: { type: Number, value: 0 },
        /**
         * 渲染快照：页面 wxml 一次绑定 display="{{fabComponent}}"（Bean)，内容是
         * { visible, edge, inset, bottom, bottomOffsetRpx, entryPage }，由 Behavior 每次变化后写入。
         * 用 Object 而不是拆成 4 个属性，页面与组件之间只有一个绑定，接入口径最省。
         */
        display: {
            type: Object,
            value: {},
        },
    },
    observers: {
        display(display) {
            if (!display)
                return;
            const visible = display.visible !== false;
            if (!visible) {
                this.setData({ showRoot: false });
                return;
            }
            this._adoptWindowMetrics();
            this._setLayout({
                edge: display.edge === 'left' ? 'left' : 'right',
                inset: Number(display.inset) || 0,
                bottom: Number(display.bottom) || 0,
                size: this.data.fabSize,
            }, { width: this.data.areaWidth, height: this.data.areaHeight });
            this.setData({
                showRoot: true,
                // 页面给了 fab-layer 外部样式类就由页面控制定位；没给时用组件内的 fixed 行内样式兜底
                layerFixed: !(display.fabLayerClass || false),
                entryPage: String(display.entryPage || ''),
                bottomOffset: Number(display.bottomOffsetRpx) || 0,
            });
        },
    },
    data: {
        areaWidth: 0,
        areaHeight: 0,
        fabSize: 56,
        fabX: 0,
        fabY: 0,
        edge: 'right',
        inset: 16,
        bottom: 80,
        dragging: false,
        opacity: 1,
        unreadCount: 0,
        showBadge: false,
        iconPath: '../../assets/butler-icon.svg',
        entryPage: '',
        /** 渲染出来的上下文 id（只读展示，不参与业务）；空串表示页面没有提供上下文 */
        ctxId: '',
        /** 根节点是否渲染（排除名单页面由 Behavior 的 visible=false 关掉） */
        showRoot: true,
        /** movable-area 铺满可见窗口（fixed）；关闭后在文档流里占位，仅供不需要覆盖窗口的场景 */
        layerFixed: true,
    },
    lifetimes: {
        attached() {
            const self = this;
            self._touch = null;
            self._lastPoint = null;
            this._onMessage = (msg) => this._handleMessage(msg);
            this._onUnread = (outcome) => {
                const count = outcome && outcome.ok ? outcome.unread : 0;
                this.setData({ unreadCount: count, showBadge: count > 0 });
                this.triggerEvent('unreadchange', { unread: count });
            };
            this._offBridge = (0, butler_fab_behavior_1.subscribeFab)(this._onMessage);
            this._onUnread((0, butler_client_1.getCachedUnread)());
            void (0, butler_client_1.readUnreadOnce)().then((outcome) => this._onUnread(outcome));
            this.triggerEvent('ready', {});
        },
        detached() {
            if (this._offBridge)
                this._offBridge();
            this._offBridge = null;
        },
    },
    methods: {
        _handleMessage(msg) {
            const payload = (msg.payload || {});
            if (msg.type === butler_fab_behavior_1.FAB_EVENTS.layout) {
                // 布局一律按本机窗口重新换算：别的页面（不同 tabBar / 安全区）广播的矩形只提供吸附与抬高量。
                const rect = (payload.rect || {});
                this._adoptWindowMetrics();
                this._setLayout(rect, { width: this.data.areaWidth, height: this.data.areaHeight });
            }
            else if (msg.type === butler_fab_behavior_1.FAB_EVENTS.opacity) {
                this.setData({ opacity: Number(payload.opacity) || 1 });
            }
            else if (msg.type === butler_fab_behavior_1.FAB_EVENTS.context) {
                // 页面的 getButlerContext() 变了（如活动详情切换了活动），把上下文同步渲染出来，
                // 调试器/自动化可以直接从渲染树读到 entry_page 与 ctx，而不只是内存状态。
                const context = (payload.context || {});
                this.setData({ ctxId: context.id ? String(context.id) : '' });
            }
        },
        /** 从 wx 窗口信息读一次尺寸：组件自己读，不依赖页面在哪个时机广播 */
        _adoptWindowMetrics() {
            const metrics = (0, butler_fab_geometry_1.readWindowMetrics)();
            const width = Number(metrics.windowWidth) || 375;
            const height = Number(metrics.windowHeight) || 667;
            if (width !== this.data.areaWidth || height !== this.data.areaHeight) {
                this.setData({ areaWidth: width, areaHeight: height });
            }
        },
        _setLayout(rect, area) {
            if (!rect)
                return;
            const windowWidth = Number(area.width) || 375;
            const windowHeight = Number(area.height) || 667;
            const size = Number(rect.size) || 56;
            const x = rect.edge === 'left' ? rect.inset : Math.max(0, windowWidth - size - rect.inset);
            const y = Math.max(0, windowHeight - size - rect.bottom);
            this.setData({
                areaWidth: windowWidth,
                areaHeight: windowHeight,
                fabSize: size,
                fabX: x,
                fabY: y,
                edge: rect.edge,
                inset: rect.inset,
                bottom: rect.bottom,
            });
            this._broadcastMetrics();
        },
        handleTouchStart(e) {
            const self = this;
            const touch = firstTouch(e, 'touches');
            self._touch = { startX: touch.clientX, startY: touch.clientY, fabX: this.data.fabX, fabY: this.data.fabY };
            self._lastPoint = null;
            this.setData({ dragging: true, opacity: 1 });
            this.triggerEvent('dragstart', {});
        },
        /** 只在 area 层拦截 touchmove，避免拖动时页面内容跟着滚；movable-view 自己处理位移 */
        handleDragMove() {
            return;
        },
        /** movable-view 的实时坐标；松手时它就是吸附前的落点 */
        handleMove(e) {
            const self = this;
            const detail = (e && e.detail) || {};
            if (Number.isFinite(detail.x) && Number.isFinite(detail.y)) {
                self._lastPoint = { x: Number(detail.x), y: Number(detail.y) };
            }
        },
        /**
         * touchend：把 movable-view 最终坐标 triggerEvent 给页面，由 butlerFabBehavior
         * 吸附最近边缘、写本地缓存并广播，其它页面随即可读到同一位置。
         */
        handleTouchEnd(e) {
            const self = this;
            const touch = firstTouch(e, 'changedTouches');
            const start = self._touch || { startX: touch.clientX, startY: touch.clientY, fabX: this.data.fabX, fabY: this.data.fabY };
            const point = self._lastPoint || {
                x: start.fabX + (touch.clientX - start.startX),
                y: start.fabY + (touch.clientY - start.startY),
            };
            self._lastPoint = null;
            self._touch = null;
            this.setData({ dragging: false });
            this.triggerEvent('dragend', { x: point.x, y: point.y, width: this.data.fabSize, height: this.data.fabSize });
        },
        /** 点击：页面 Behavior 组 pages/butler/chat?entry_page=&ctx= 并跳转 */
        handleTap() {
            this.triggerEvent('fabtap', {});
        },
        /** 在组件范围内追加一次选择器查询（页面无法直接选择组件内部节点，测量必须由组件自己发起） */
        _collect(queries) {
            const self = this;
            return new Promise((resolve) => {
                let query = null;
                try {
                    const wxApi = globalThis.wx;
                    query = typeof self.createSelectorQuery === 'function' ? self.createSelectorQuery() : wxApi && wxApi.createSelectorQuery();
                }
                catch (err) {
                    query = null;
                }
                if (!query) {
                    resolve([]);
                    return;
                }
                try {
                    query.in(self);
                    queries.forEach((apply) => apply(query));
                    query.exec((res) => resolve(res || []));
                }
                catch (err) {
                    resolve([]);
                }
            });
        },
        /** 自检：当前平台窗口尺寸（组件自己读，避免页面广播时机造成的空布局） */
        ensureLayout() {
            this._adoptWindowMetrics();
            this._broadcastMetrics();
        },
        /**
         * 实测渲染盒：用组件内选择器读 movable-view 的真实矩形（含四边坐标），
         * 供自动化脚本与回归脚本核对“按钮是否压住底部固定栏 / 是否在 tabBar 之上”。
         */
        measureRendered() {
            const self = this;
            return this._collect([
                (q) => q.select('.fab-view').boundingClientRect(),
                (q) => q.select('.fab-badge').boundingClientRect(),
                (q) => q.select('.fab-button').boundingClientRect(),
            ]).then((res) => ({
                ok: !!(res && res[0]),
                fab: (res && res[0]) || null,
                badge: (res && res[1]) || null,
                button: (res && res[2]) || null,
                window: (0, butler_fab_geometry_1.readWindowMetrics)(),
                data: { x: self.data.fabX, y: self.data.fabY, size: self.data.fabSize, bottom: self.data.bottom, opacity: self.data.opacity },
                at: Date.now(),
            }));
        },
        /** 布局后把渲染盒（px）播报给宿主，自动化脚本与回归脚本读这一份做断言 */
        _broadcastMetrics() {
            const width = Number(this.data.fabSize) || 56;
            this.triggerEvent('layoutchange', {
                edge: this.data.edge,
                inset: this.data.inset,
                bottom: this.data.bottom,
                x: this.data.fabX,
                y: this.data.fabY,
                width,
                height: width,
                areaWidth: this.data.areaWidth,
                areaHeight: this.data.areaHeight,
                opacity: this.data.opacity,
            });
        },
    },
});
