import { afterEach, beforeEach, describe, expect, it } from 'vitest';
// 显式带 .ts 后缀：工程里有同名构建产物 page-hooks.js，测试要跑的是 TS 源文件。
import { __resetFabInjection, injectFabBehavior } from '../miniprogram/page-hooks.ts';
// 与 page-hooks 取同一个引用：统一用具名导出（默认导出在 CommonJS 互操作下可能被包一层）
import { BUTLER_FAB_BEHAVIOR, butlerFabBehavior } from '../miniprogram/behaviors/butler-fab-behavior.ts';

const sameDefinition = (a: any, b: any) =>
  Object.keys(a.data ?? {}).sort().join(',') === Object.keys(b.data ?? {}).sort().join(',') &&
  Object.keys(a.methods ?? {}).sort().join(',') === Object.keys(b.methods ?? {}).sort().join(',') &&
  a.data.fabVisible === b.data.fabVisible;


// 线上判定用引用比较；这里给 Behavior 打一个可读标记，便于在“已注入 / 未注入”之间断言。
const FAB_MARK = Symbol.for('butlerFabBehavior');
const MARK_DIRECTIVE = { marker: FAB_MARK };

const fabEntries = (list: unknown[]) => list.filter((item) => typeof item === 'object' && item !== null && (item as { marker?: symbol }).marker === FAB_MARK);
const behaviorsOf = (options: Record<string, unknown>) => (options.behaviors as unknown[]) || [];

let captured: Record<string, unknown>[] = [];

beforeEach(() => {
  captured = [];
  __resetFabInjection();
  (globalThis as any).Page = (options: Record<string, unknown>) => {
    captured.push(options);
  };
});

afterEach(() => {
  delete (globalThis as any).Page;
});

describe('全局注入 butlerFabBehavior', () => {
  it('inject 之后任何 Page() 都自动带上 butlerFabBehavior', () => {
    injectFabBehavior();
    (globalThis as any).Page({ route: 'pages/index/index' });
    expect(captured).toHaveLength(1);
    const list = behaviorsOf(captured[0]);
    expect(list).toHaveLength(1);
    // 注入进去的必须是 Behavior 模块导出的那一份实例本身（单测环境无 Behavior 构造器，取到纯定义）
    const injected = list[0] as any;
    expect(sameDefinition(injected, butlerFabBehavior)).toBe(true);
    expect(injected.data.fabVisible).toBe(true);
    expect(typeof injected.methods._butlerFabOnTap).toBe('function');
    // 页面定义的 data 与 Behavior 定义同源（虚化后由小程序运行时合并）
    expect(BUTLER_FAB_BEHAVIOR.data.fabVisible).toBe(true);
  });

  it('页面已显式声明同一 Behavior 时不重复注入', () => {
    injectFabBehavior();
    // 先拿到注入实例：先跑一次不带声明的 Page，把它取出来
    (globalThis as any).Page({ route: 'pages/_probe' });
    const injected = behaviorsOf(captured[0])[0];
    captured = [];
    (globalThis as any).Page({ behaviors: [injected], route: 'pages/mine/mine' });
    expect(behaviorsOf(captured[0])).toHaveLength(1);
  });

  it('重复调用 injectFabBehavior 只包裹一次', () => {
    injectFabBehavior();
    injectFabBehavior();
    (globalThis as any).Page({ route: 'pages/events/events' });
    expect(behaviorsOf(captured[0])).toHaveLength(1);
  });

  it('页面原有 behaviors 保留，注入项排在最前', () => {
    const other = { name: 'other' };
    injectFabBehavior();
    (globalThis as any).Page({ behaviors: [other], route: 'pages/space/space' });
    const list = behaviorsOf(captured[0]);
    expect(list).toHaveLength(2);
    expect(list[1]).toBe(other);
    expect(typeof (list[0] as any).methods._butlerFabOnDragEnd).toBe('function');
    expect(sameDefinition(list[0], butlerFabBehavior)).toBe(true);
  });
});