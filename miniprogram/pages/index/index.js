var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
const butler_fab_behavior_1 = __importDefault(require("../../behaviors/butler-fab-behavior"));
// 首页：tab 页。behaviors 里的 butlerFabBehavior 统一注入位置/吸附/缓存/跳转；
// 长列表的 scroll-view 把 bindscroll 接到 _butlerFabOnScroll，滚动时按钮透明度 0.6、停 1 秒恢复。
Page({
    behaviors: [butler_fab_behavior_1.default],
    /** 组件布局回报：记录真实渲染盒，便于回归脚本核对（绘制本身由组件负责） */
    onFabLayout(e) {
        this.setData({ fabComponentProps: { ...(e && e.detail ? e.detail : {}), page: this.route } });
    },
    data: {
        cards: [
            { id: 'c1', title: '本周会员沙龙', body: '周三 19:00 · 多功能厅 A，还有 6 个名额' },
            { id: 'c2', title: '资源对接', body: '3 条新商机等待你确认匹配度' },
        ],
    },
});
