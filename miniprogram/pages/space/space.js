var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
const butler_fab_behavior_1 = __importDefault(require("../../behaviors/butler-fab-behavior"));
// 空间分时：金额在数据层以「分」存整数，展示时换算成元（只用虚构数据）。
Page({
    behaviors: [butler_fab_behavior_1.default],
    /** 组件布局回报：记录真实渲染盒，便于回归脚本核对（绘制本身由组件负责） */
    onFabLayout(e) {
        this.setData({ fabComponentProps: { ...(e && e.detail ? e.detail : {}), page: this.route } });
    },
    data: {
        slots: [
            { id: 'slot_01', room: '多功能厅 A', priceFen: 38000 },
            { id: 'slot_02', room: '会议室 B', priceFen: 12000 },
            { id: 'slot_03', room: '空中花园', priceFen: 26000 },
        ],
    },
    onLoad() {
        this.setData({
            slots: this.data.slots.map((slot) => ({ ...slot, priceYuan: (slot.priceFen / 100).toFixed(2) })),
        });
    },
});
