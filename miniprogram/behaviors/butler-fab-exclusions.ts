/**
 * 管家悬浮入口的排除名单（4 类页面）。
 * 只有这 4 类页面允许不接入；新增页面必须接入 butlerFabBehavior，
 * 否则 scripts/check-adoption.mjs 会把页面列为“未接入且不在排除名单”。
 *
 * 匹配规则：按去掉前导斜杠、去掉 query 的页面路径精确匹配（不做目录级前缀豁免，
 * 避免把同一目录下的新页面顺带放进白名单）。
 */
export interface FabExclusion {
  /** 类别说明（README 与检查输出直接引用） */
  kind: string;
  /** 精确页面路径 */
  path: string;
}

export const FAB_EXCLUSIONS: readonly FabExclusion[] = [
  { kind: '管家对话页', path: 'pages/butler/chat' },
  { kind: '隐私首次授权页', path: 'pages/auth/privacy' },
  { kind: '电子票页', path: 'pages/ticket/ticket' },
  { kind: '员工扫码页', path: 'pages/staff/scan' },
];

export function normalizePagePath(input: string): string {
  const cut = input.split('?')[0];
  const trimmed = cut.replace(/^\/+/, '').replace(/\/+$/, '');
  return trimmed.replace(/\.(html|wxml|js|ts)$/, '');
}

export function findExclusion(pagePath: string): FabExclusion | null {
  const target = normalizePagePath(pagePath);
  return FAB_EXCLUSIONS.find((item) => item.path === target) || null;
}

export function isExcludedPage(pagePath: string): boolean {
  return findExclusion(pagePath) !== null;
}
