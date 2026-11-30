# butler-fab 管家悬浮入口（组件实现说明）

全局组件，`app.json` 的 `globalComponents` 注册为 `butler-fab`；真正驱动它的是 `behaviors/butler-fab-behavior.ts` 的 `butlerFabBehavior`（页面统一注入，见仓库根目录 README 的接入写法）。

## 数据流

1. 页面 `attached` / `pageLifetimes.show` / 拖动吸附 / 滚动变化 → Behavior 的 `_butlerFabSyncComponent` 把 `{ visible, edge, inset, bottom, bottomOffsetRpx, entryPage }` 写进页面 data.fabComponent；
2. 页面 wxml 把这份数据整体绑定给 `<butler-fab ... bind:dragend bind:fabtap>`；
3. 组件在 `attached` 与 observers 里读 `wx.getWindowInfo()` 换算本机窗口，`_setLayout` 得到 movable-view 的 x/y；
4. `_broadcastMetrics` 触发 `layoutchange` 事件，页面记到 `fabLayout` 并回写渲染快照 `fabComponentProps`。

## 可断言面

- `movable-view` 的行内 `width/height`（112rpx 换算后的 px；375 宽窗口 = 56px）；
- 红点节点 `.fab-badge` 只在 `unreadCount > 0` 时出现；
- `data-ctx` 标记节点承载当前页 `getButlerContext()` 返回的 id（只渲染 id，不参与业务）。