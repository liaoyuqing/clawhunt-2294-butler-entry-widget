import { afterEach, beforeEach, describe, expect, it } from 'vitest';
// 显式带 .ts 后缀：工程里有同名构建产物 page-hooks.js，测试要跑的是 TS 源文件。
import { __resetFabInjection, injectFabBehavior } from '../miniprogram/page-hooks';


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
    // 注入进去的就是 behaviors/butler-fab-behavior 的默认导出（单测环境无 Behavior 构造器，取到纯定义）
    // 注入的是 behaviors/butler-fab-behavior 模块的默认导出（单测环境无 Behavior 构造器，模块对象即默认导出）
    const injected = list[0] as { BUTLER_FAB_BEHAVIOR?: any };
    expect(injected.BUTLER_FAB_BEHAVIOR.data.fabVisible).toBe(true);
    expect(typeof injected.BUTLER_FAB_BEHAVIOR.methods._butlerFabOnTap).toBe('function');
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
    expect((list[0] as { BUTLER_FAB_BEHAVIOR?: any }).BUTLER_FAB_BEHAVIOR.methods._butlerFabOnDragEnd).toBeTruthy();
  });
});