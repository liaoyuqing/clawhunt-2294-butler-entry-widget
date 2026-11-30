var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
const butler_fab_behavior_1 = __importDefault(require("../../behaviors/butler-fab-behavior"));
const butler_fab_geometry_1 = require("../../behaviors/butler-fab-geometry");
/**
 * 活动详情：
 * 1) getButlerContext() 只回传活动 id，点管家时跳 pages/butler/chat?entry_page=&ctx=<活动id>；
 * 2) 页面底部有固定报名栏（112rpx + 安全区），用 bottomOffset 把按钮抬到报名栏之上，避免遮挡。
 */
const SIGNUP_BAR_RPX = 112;
const SIGNUP_BAR_GAP_RPX = 12;
const FAB_SIZE_RPX = 112;
const DEFAULT_BOTTOM_RPX = 160;
Page({
    behaviors: [butler_fab_behavior_1.default],
    /** 组件布局回报：记录真实渲染盒，便于回归脚本核对（绘制本身由组件负责） */
    onFabLayout(e) {
        this.setData({ fabComponentProps: { ...(e && e.detail ? e.detail : {}), page: this.route } });
    },
    data: {
        // 目录页 scroll-top 用：静态值 0，避免滚动状态回写
        scrollTopState: 0,
        event: {
            id: 'evt_8f21c0d4',
            title: '产业资源对接 · 会员专场',
            summary: '面向会员企业的资源对接闭门会，按行业分组进行一对一面谈。',
            agenda: '19:00 签到 · 19:30 分组对谈 · 21:00 自由交流',
            priceYuan: '0.00',
            signed: 18,
        },
        activityId: 'evt_8f21c0d4',
        fabBottomOffset: SIGNUP_BAR_RPX + SIGNUP_BAR_GAP_RPX,
        /** 给“不遮挡报名栏”断言用的实测值（px，距窗口底） */
        fabBottomDistance: 0,
        signupBarTopFromBottom: 0,
    },
    onLoad() {
        const { windowWidth } = (0, butler_fab_geometry_1.readWindowMetrics)();
        const width = windowWidth || 375;
        const offsetRpx = SIGNUP_BAR_RPX + SIGNUP_BAR_GAP_RPX;
        this.setData({
            fabBottomOffset: offsetRpx,
            // 按钮底边距窗口底 = 160rpx(默认) + bottomOffset；必须 >= 报名栏高度 112rpx
            fabBottomDistance: (0, butler_fab_geometry_1.rpxToPx)(DEFAULT_BOTTOM_RPX + offsetRpx, width),
            signupBarTopFromBottom: (0, butler_fab_geometry_1.rpxToPx)(SIGNUP_BAR_RPX, width),
        });
    },
    /**
     * 不遮挡取证：页面测报名栏（页面节点），组件测按钮（组件节点），合并成一条断言数据。
     * 页面无法直接选择组件内部节点，小程序里组件节点是隔离的，所以必须各测各的再合并。
     */
    measureSignupClearance() {
        const page = this;
        return new Promise(function (resolve) {
            wx.createSelectorQuery()
                .select('.signup-bar')
                .boundingClientRect()
                .exec(function (barRes) {
                const bar = (barRes && barRes[0]) || null;
                const fab = page.selectComponent('#butlerFab');
                if (!fab || typeof fab.measureRendered !== 'function') {
                    resolve({ ok: false, reason: 'component-missing', bar });
                    return;
                }
                fab.measureRendered().then(function (measured) {
                    const gap = measured && measured.fab && bar ? Math.round((bar.top - measured.fab.bottom) * 100) / 100 : null;
                    resolve({
                        ok: !!(measured && measured.fab && bar),
                        bar: bar,
                        fab: measured.fab,
                        badge: measured.badge,
                        button: measured.button,
                        window: measured.window,
                        gapPx: gap,
                        barHeightPx: bar ? Math.round(bar.height * 100) / 100 : null,
                        windowHeight: measured && measured.window ? measured.window.windowHeight : null,
                    });
                });
            });
        });
    },
    getButlerContext() {
        return { id: this.data.activityId };
    },
    onSignup() {
        // 报名接口由报名工单提供，这里只做本地提示
        globalThis.wx?.showToast?.({ title: '报名已提交', icon: 'success' });
    },
});
