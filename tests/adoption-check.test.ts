import { describe, expect, it } from 'vitest';
import { FAB_EXCLUSIONS } from '../miniprogram/behaviors/butler-fab-exclusions';
// 检查脚本是 ESM（.mjs），这里直接调用它导出的 runCheck，确保测试与命令行跑的是同一份判定逻辑。
import { runCheck } from '../scripts/check-adoption.mjs';

interface CheckRow {
  page: string;
  behavior: boolean;
  component: boolean;
  status: string;
  exclusionKind: string;
}

describe('页面接入检查（AC1）', () => {
  const result = runCheck() as { rows: CheckRow[]; missing: CheckRow[]; adopted: CheckRow[]; excluded: CheckRow[]; globalFabRegistered: boolean };

  it('app.json 全局注册了 butler-fab', () => {
    expect(result.globalFabRegistered).toBe(true);
  });

  it('扫描 app.json 的全部 10 个页面', () => {
    expect(result.rows.map((row) => row.page)).toEqual([
      'pages/index/index',
      'pages/events/events',
      'pages/event-detail/event-detail',
      'pages/articles/articles',
      'pages/space/space',
      'pages/mine/mine',
      'pages/butler/chat',
      'pages/auth/privacy',
      'pages/ticket/ticket',
      'pages/staff/scan',
    ]);
  });

  it('未接入且不在排除名单中的页面数为 0', () => {
    expect(result.missing).toHaveLength(0);
    expect(result.missing.map((row) => row.page)).toEqual([]);
  });

  it('恰有 4 页被排除，与排除名单一致', () => {
    expect(result.excluded.map((row) => row.page)).toEqual(FAB_EXCLUSIONS.map((item) => item.path));
    expect(result.excluded.map((row) => row.exclusionKind)).toEqual(['管家对话页', '隐私首次授权页', '电子票页', '员工扫码页']);
  });

  it('其余 6 页都同时具备 Behavior 与 <butler-fab>', () => {
    expect(result.adopted.map((row) => row.page)).toEqual([
      'pages/index/index',
      'pages/events/events',
      'pages/event-detail/event-detail',
      'pages/articles/articles',
      'pages/space/space',
      'pages/mine/mine',
    ]);
    for (const row of result.adopted) {
      expect(row.behavior).toBe(true);
      expect(row.component).toBe(true);
    }
  });
});
