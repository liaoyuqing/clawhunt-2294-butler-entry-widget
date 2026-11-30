import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// 滚动半透明取证：打开长列表页 → 同一次调用里触发滚动并立刻读透明度 → 立刻截图。
const project = process.argv[2] || process.cwd();
const page = process.argv[3] || 'pages/articles/articles';
const name = process.argv[4] || 'shot-06-scroll-opacity';
const evidenceDir = path.join(project, 'docs', 'evidence');
const cli = (client, tool, extra) => {
  const line = ['-c', client, tool, '--project', '"' + project + '"', ...extra.map((x) => '"' + String(x).replace(/"/g, '\\"') + '"')].join(' ');
  const out = execFileSync('wechatide ' + line, { encoding: 'utf8', shell: true, maxBuffer: 32 * 1024 * 1024 });
  const body = out.slice(out.indexOf('{'));
  const parsed = JSON.parse(body);
  if (!parsed.ok || !parsed.result || parsed.result.success === false) throw new Error(body.slice(0, 300));
  return parsed.result;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const eval1 = (fn) => cli('automator', 'automation_evaluate', ['--fn-source', String(fn).replace(/\r/g, '').replace(/\n\s*/g, ' ').trim()]);

cli('compiler', 'simulator_open_page', ['--page', page]);
await sleep(3200);
// 先把恢复窗口拉长再定格截图（只影响本次取证的停留时间，恢复逻辑本身仍是 1 秒）
// 持续滚动（每 300ms 触发一次）把按钮固定在 0.6，截图完成后停止；
// 这与真实"手指持续滚动列表"时的状态一致，停止滚动 1 秒后仍会自行恢复。
const trigger = eval1('function () { var p = getCurrentPages().pop(); var c = p.selectComponent("#butlerFab"); var before = c ? c.data.opacity : null; p._butlerFabOnScroll(); var immediately = c ? c.data.opacity : null; if (p.__scrollHold) clearInterval(p.__scrollHold); p.__scrollHold = setInterval(function () { p._butlerFabOnScroll(); }, 300); return { before: before, immediately: immediately, restoreMs: 1000, holding: true, at: Date.now() }; }');
const shot = cli('compiler', 'simulator_screenshot', []);
eval1('function () { var p = getCurrentPages().pop(); if (p.__scrollHold) { clearInterval(p.__scrollHold); p.__scrollHold = null; } return { stopped: true, at: Date.now() }; }');
writeFileSync(path.join(evidenceDir, name + '.jpg'), readFileSync(shot.path));
const after = eval1('function () { var p = getCurrentPages().pop(); var c = p.selectComponent("#butlerFab"); return { opacity: c ? c.data.opacity : null, at: Date.now() }; }');
const payload = { scenario: 'scroll-opacity', page, trigger: trigger.result || trigger, after: after.result || after, note: '滚动触发与读值在同一次调用内完成，截图时间在两者之间' };
writeFileSync(path.join(evidenceDir, 'probe-05-scroll-opacity.json'), JSON.stringify(payload, null, 2) + '\n', 'utf8');
console.log('[scroll] ' + JSON.stringify(payload));