import { installFabBridge, FAB_EVENTS, describeFabRuntime, type FabHost, type FabMessage } from './behaviors/butler-fab-behavior';
import { markAppShow, readUnreadOnce } from './services/butler-client';
import { injectFabBehavior } from './page-hooks';

/**
 * 小程序入口。
 * 1) 在 App 维度安装组件 -> 页面消息桥：页面（宿主 Behavior）投递位置/透明度/上下文，
 *    组件通过桥订阅；页面跳转后组件随页面销毁，新页面的组件读同一份缓存，位置即跨页保持。
 * 2) 小程序回到前台（App.onShow）只调用一次 GET /api/mini/butler/unread；
 *    在 Page.onShow 之前完成，页面上的按钮据此决定是否显示红点。
 */
const bridge = {
  handler: null as ((msg: FabMessage) => void) | null,
  on(handler: (msg: FabMessage) => void) {
    this.handler = handler;
  },
  off(handler: (msg: FabMessage) => void) {
    if (this.handler === handler) this.handler = null;
  },
  emit(msg: FabMessage) {
    if (this.handler) this.handler(msg);
  },
};

const fabHost: FabHost = {
  notify(eventType, payload) {
    bridge.emit({ type: eventType, payload });
  },
};

installFabBridge(fabHost);

App({
  onLaunch() {
    // 全局注入 butlerFabBehavior：此后每个 Page() 都自动带上管家入口的行为（可在页面里重复声明，自动去重）。
    injectFabBehavior();
    // 冷启动也视为“回到前台”，与紧随其后的 onShow 合并：readUnreadOnce 去重后只发一次请求。
    void readUnreadOnce();
  },
  onShow() {
    markAppShow();
    // 回到前台：只发一次 GET /api/mini/butler/unread；结果广播给所有页面上的管家入口
    void readUnreadOnce().then((outcome) => {
      bridge.emit({ type: FAB_EVENTS.unread, payload: outcome as unknown as Record<string, unknown> });
    });
  },
  fabHost,
  /** 诊断：只读返回管家入口注入是否生效（自动化脚本 getApp().describeFabRuntime() 直接调用） */
  describeFabRuntime,
});

export { FAB_EVENTS };