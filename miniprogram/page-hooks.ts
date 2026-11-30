import { butlerFabBehavior, buildFabProbeSnapshot } from './behaviors/butler-fab-behavior';

/**
 * 注入用的就是模块里那份 Behavior 实例本身。
 * 构建产物是 CommonJS：`exports.default = resolveDefaultExport(exports.butlerFabBehavior)`，
 * 在没有 Behavior 构造器的单测环境里两者是同一个纯定义对象，在真机里是同一个构造结果——
 * 统一取具名导出，避免经过一层包装对象导致页面拿到的 behaviors 项不是 Behavior。
 */
const behavior: any = butlerFabBehavior;

/** 诊断入口的实现（顶层函数，便于在调试器里直接调用） */
function butlerFabProbe(this: unknown): Record<string, unknown> {
  return buildFabProbeSnapshot(this);
}

/**
 * 全局注入点：App.onLaunch 里执行一次 injectFabBehavior()，
 * 之后每个 Page() 都会被自动追加 behaviors: ['butlerFabBehavior']，页面代码里不需要再写一遍。
 *
 * 两段式接入（README 有完整写法）：
 *   1) 自动注入：任何 Page() 都带上 fabVisible / fabPosition / fabLayout 与全套方法；
 *   2) 页面模板放 <butler-fab> 承载；有实体上下文的页面实现 getButlerContext()。
 * 页面若同时显式写了 behaviors: ['butlerFabBehavior']，注入逻辑按引用去重，不会重复生效。
 */
type BehaviorLike = unknown;

let installed = false;
let sameBehaviors: (a: BehaviorLike, b: BehaviorLike) => boolean = (a, b) => a === b;

/** 仅测试用：替换“两个 Behavior 是否相同”的判定（线上按引用比较） */
export function setBehaviorsComparator(fn: ((a: BehaviorLike, b: BehaviorLike) => boolean) | null): void {
  sameBehaviors = fn || ((a, b) => a === b);
}

function mergeBehaviors(options: Record<string, unknown>): Record<string, unknown> {
  const existing: BehaviorLike[] = Array.isArray(options.behaviors) ? (options.behaviors as BehaviorLike[]) : [];
  if (existing.some((item) => sameBehaviors(item, behavior))) return options;
  return { ...options, behaviors: [behavior, ...existing] };
}

/** 诊断入口名：自动化脚本通过它一次拿到页面与组件状态（只读） */
export const FAB_PROBE_METHOD = '__butlerFabProbe';

function withProbe(options: Record<string, unknown>): Record<string, unknown> {
  const merged = mergeBehaviors(options || {});
  if (typeof merged[FAB_PROBE_METHOD] === 'function') return merged;
  return { ...merged, [FAB_PROBE_METHOD]: butlerFabProbe };
}

export function injectFabBehavior(): void {
  if (installed) return;
  const g = globalThis as { Page?: (options: Record<string, unknown>) => unknown };
  if (typeof g.Page !== 'function') return;
  const rawPage = g.Page;
  g.Page = function pageWithButlerFab(this: unknown, options: Record<string, unknown>) {
    return rawPage.call(this, withProbe(options || {}));
  } as typeof g.Page;
  // 调试器 / 自动化脚本可以直接 getApp().__butlerInjected 判断注入是否生效
  (g as { __butlerPageWrapped?: boolean }).__butlerPageWrapped = true;
  installed = true;
}

/** 仅测试用：还原 Page 构造器 */
export function __resetFabInjection(): void {
  installed = false;
  sameBehaviors = (a, b) => a === b;
}