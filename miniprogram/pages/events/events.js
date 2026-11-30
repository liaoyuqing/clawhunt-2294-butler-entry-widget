var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
const butler_fab_behavior_1 = __importDefault(require("../../behaviors/butler-fab-behavior"));
// 活动列表：长列表滚动时悬浮按钮降到 0.6 透明度，停止 1 秒恢复（_butlerFabOnScroll）。
Page({
    behaviors: [butler_fab_behavior_1.default],
    /** 组件布局回报：记录真实渲染盒，便于回归脚本核对（绘制本身由组件负责） */
    onFabLayout(e) {
        this.setData({ fabComponentProps: { ...(e && e.detail ? e.detail : {}), page: this.route } });
    },
    data: {
        events: [
            { id: 'evt_01', title: '产业资源对接 · 会员专场', meta: '11-25 19:00 · 多功能厅 A' },
            { id: 'evt_02', title: '空间分时开放日', meta: '11-27 14:00 · 空中花园' },
            { id: 'evt_03', title: '会员企业财税沙龙', meta: '12-02 15:00 · 会议室 B' },
            { id: 'evt_04', title: '跨境合规闭门会', meta: '12-05 10:00 · 会议中心' },
            { id: 'evt_05', title: '季度会员交流会', meta: '12-12 18:30 · 宴会厅' },
            { id: 'evt_06', title: '投融资路演日', meta: '12-18 13:30 · 路演厅' },
        ],
    },
});
