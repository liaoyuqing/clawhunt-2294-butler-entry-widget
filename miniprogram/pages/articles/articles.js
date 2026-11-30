var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
const butler_fab_behavior_1 = __importDefault(require("../../behaviors/butler-fab-behavior"));
// 知识库文章列表：长列表滚动，用于观察按钮透明度变化。
Page({
    behaviors: [butler_fab_behavior_1.default],
    /** 组件布局回报：记录真实渲染盒，便于回归脚本核对（绘制本身由组件负责） */
    onFabLayout(e) {
        this.setData({ fabComponentProps: { ...(e && e.detail ? e.detail : {}), page: this.route } });
    },
    data: {
        articles: [
            { id: 'art_01', title: '会员权益使用指引', tag: '入门' },
            { id: 'art_02', title: '活动报名与签到流程', tag: '操作' },
            { id: 'art_03', title: '商机流转规范', tag: '流程' },
            { id: 'art_04', title: '空间分时预订规则', tag: '操作' },
            { id: 'art_05', title: '企业资料变更须知', tag: '流程' },
            { id: 'art_06', title: '隐私与数据使用说明', tag: '合规' },
        ],
    },
});
