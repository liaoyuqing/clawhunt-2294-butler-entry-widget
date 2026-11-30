import behavior from '../../behaviors/butler-fab-behavior';

// 我的：站内导航到电子票 / 员工扫码（这两页在排除名单里，不显示管家入口）。
Page({
  behaviors: [behavior],
  /** 组件布局回报：记录真实渲染盒，便于回归脚本核对（绘制本身由组件负责） */
  onFabLayout(e: { detail: Record<string, unknown> }) {
    this.setData({ fabComponentProps: { ...(e && e.detail ? e.detail : {}), page: this.route } });
  },
  data: {
    member: { displayName: '示例会员', orgName: '示例科技（虚构）' },
  },
  goTicket() {
    (globalThis as { wx?: { navigateTo?: (opt: unknown) => void } }).wx?.navigateTo?.({ url: '/pages/ticket/ticket' });
  },
  goStaffScan() {
    (globalThis as { wx?: { navigateTo?: (opt: unknown) => void } }).wx?.navigateTo?.({ url: '/pages/staff/scan' });
  },
  goPrivacy() {
    (globalThis as { wx?: { navigateTo?: (opt: unknown) => void } }).wx?.navigateTo?.({ url: '/pages/auth/privacy' });
  },
});
