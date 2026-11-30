import { execFileSync } from 'node:child_process';
const project = process.cwd();
const cli = (fn) => {
  const line = ['-c', 'automator', 'automation_evaluate', '--project', '"' + project + '"', '--fn-source', '"' + String(fn).replace(/"/g, '\\"') + '"'].join(' ');
  const out = execFileSync('wechatide ' + line, { encoding: 'utf8', shell: true, maxBuffer: 32 * 1024 * 1024 });
  return JSON.parse(out.slice(out.indexOf('{'))).result.result;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
console.log('T1', JSON.stringify(cli('function () { var p = getCurrentPages().pop(); var c = p.selectComponent("#butlerFab"); getApp().onHide(); getApp().onShow(); return { before: c.readUnreadDebug() }; }')));
await sleep(1800);
console.log('T2', JSON.stringify(cli('function () { var p = getCurrentPages().pop(); var c = p.selectComponent("#butlerFab"); return { debug: c.readUnreadDebug(), data: { badge: c.data.showBadge, count: c.data.unreadCount } }; }')));