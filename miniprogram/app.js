// 构建产物：mock 开关打开时先装接口拦截层，再执行 app.js -- mock-boot
require('./app-mock.js');
exports.FAB_EVENTS = void 0;
const butler_fab_behavior_1 = require("./behaviors/butler-fab-behavior");
Object.defineProperty(exports, "FAB_EVENTS", { enumerable: true, get: function () { return butler_fab_behavior_1.FAB_EVENTS; } });
const butler_client_1 = require("./services/butler-client");
const page_hooks_1 = require("./page-hooks");
/**
 * 小程序入口。
 * 1) 在 App 维度安装组件 -> 页面消息桥：页面（宿主 Behavior）投递位置/透明度/上下文，
 *    组件通过桥订阅；页面跳转后组件随页面销毁，新页面的组件读同一份缓存，位置即跨页保持。
 * 2) 小程序回到前台（App.onShow）只调用一次 GET /api/mini/butler/unread；
 *    在 Page.onShow 之前完成，页面上的按钮据此决定是否显示红点。
 */
const bridge = {
    handler: null,
    on(handler) {
        this.handler = handler;
    },
    off(handler) {
        if (this.handler === handler)
            this.handler = null;
    },
    emit(msg) {
        if (this.handler)
            this.handler(msg);
    },
};
const fabHost = {
    notify(eventType, payload) {
        bridge.emit({ type: eventType, payload });
    },
};
(0, butler_fab_behavior_1.installFabBridge)(fabHost);
App({
    onLaunch() {
        // 全局注入 butlerFabBehavior：此后每个 Page() 都自动带上管家入口的行为（可在页面里重复声明，自动去重）。
        (0, page_hooks_1.injectFabBehavior)();
        // 冷启动也视为“回到前台”，与紧随其后的 onShow 合并：readUnreadOnce 去重后只发一次请求。
        void (0, butler_client_1.readUnreadOnce)();
    },
    onShow() {
        (0, butler_client_1.markAppShow)();
        void (0, butler_client_1.readUnreadOnce)();
    },
    fabHost,
    /** 诊断：只读返回管家入口注入是否生效（自动化脚本 getApp().describeFabRuntime() 直接调用） */
    describeFabRuntime: butler_fab_behavior_1.describeFabRuntime,
});
