/**
 * 管家悬浮按钮的视觉与行为参数（与 config/butler-fab.json 同值，供 TS 侧直接 import）。
 * rpx 与设计稿一致：按钮 112rpx、默认距右 32rpx、默认距底部（tabBar 之上）160rpx。
 */
export const FAB_CONFIG = {
  fabSizeRpx: 112,
  defaultRightRpx: 32,
  bottomOffsetRpx: 160,
  edgeMarginRpx: 24,
  dragOpacity: 0.6,
  scrollRestoreMs: 1000,
  storageKey: 'butler_fab_position_v1',
  unreadEndpoint: '/api/mini/butler/unread',
  chatPagePath: 'pages/butler/chat',
} as const;

export type FabConfig = typeof FAB_CONFIG;
