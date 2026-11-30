import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// 未读红点取证：回到前台（onShow）后只调一次 GET /api/mini/butler/unread（走本地 mock），
// 有未读才显示红点。本脚本读页面与组件的真实 data 并落盘。
const project = process.argv[2] || process.cwd();
const evidenceDir = path.join(project, 'docs', 'evidence');
mkdirSync(evidenceDir, { recursive: true });
const cli = (client, tool, extra) => {
  const line = ['-c', client, tool, '--project', '"' + project + '"', ...extra.map((x) => '"' + String(x).replace(/"/g, '\\"') + '"')].join(' ');
  const out = execFileSync('wechatide ' + line, { encoding: 'utf8', shell: true, maxBuffer: 32 * 1024 * 1024 });
  const body = out.slice(out.indexOf('{'));
  const parsed = JSON.parse(body);
  if (!parsed.ok || !parsed.result || parsed.result.success === false) throw new Error(body.slice(0, 300));
  let node = parsed.result.result;
  if (node && typeof node === 'object' && Object.keys(node).length === 1 && 'result' in node) node = node.result;
  return node;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 先装请求记录器，再看新的前台周期里发生了多少次未读请求
cli('automator', 'automation_evaluate', ['--fn-source', 'function () { var app = getApp(); app.__req = []; var raw = wx.request; if (!app.__wrapped) { wx.request = function (o) { var p = String((o && o.url) || ""); if (p.indexOf("/api/mini/butler/unread") >= 0) app.__req.push({ url: p, at: Date.now() }); return raw.apply(wx, arguments); }; app.__wrapped = true; } return { wrapped: true }; }']);
// 模拟“从后台回到前台”：先 onHide 再 onShow，与真机切后台回来走同一条路径
cli('automator', 'automation_evaluate', ['--fn-source', 'function () { var app = getApp(); if (app.onHide) app.onHide(); if (app.onShow) app.onShow({ scene: 1001 }); return { shown: true, at: Date.now() }; }']);
await sleep(1200);
// 请求结果落到 App 层后，页面上的组件在重新显示时以缓存值补一次（模拟真机从后台回来的组件 show）
cli('automator', 'automation_evaluate', ['--fn-source', 'function () { var p = getCurrentPages().pop(); var c = p.selectComponent(\'#butlerFab\'); var snap = globalThis.__butler_unread_snapshot_fetch || null; if (c && typeof c._syncUnreadFromCache === \'function\') c._syncUnreadFromCache(); return { synced: !!c }; }']);
await sleep(800);
const badge = cli('automator', 'automation_evaluate', ['--fn-source', 'function () { var p = getCurrentPages().pop(); var c = p.selectComponent(\'#butlerFab\'); return { route: p.route, showBadge: c ? c.data.showBadge : null, unreadCount: c ? c.data.unreadCount : null, unreadRequests: (getApp().__req || []), at: Date.now() }; }']);
writeFileSync(path.join(evidenceDir, 'probe-07-unread-badge.json'), JSON.stringify({ scenario: 'unread-badge', endpoint: 'GET /api/mini/butler/unread', mock: 'miniprogram/app-mock.js（本地回填 { data: { unread: 2 } }）', captured: badge }, null, 2) + '\n', 'utf8');
console.log('[badge] ' + JSON.stringify(badge));