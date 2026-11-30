import { execFileSync } from 'node:child_process';
const project = process.cwd();
const cli = (fn) => {
  const line = ['-c', 'automator', 'automation_evaluate', '--project', '"' + project + '"', '--fn-source', '"' + String(fn).replace(/"/g, '\\"') + '"'].join(' ');
  const out = execFileSync('wechatide ' + line, { encoding: 'utf8', shell: true, maxBuffer: 32 * 1024 * 1024 });
  const body = out.slice(out.indexOf('{'));
  return JSON.parse(body).result.result;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
console.log('A', JSON.stringify(cli('function () { var app = getApp(); return { hasHost: !!app.fabHost, keys: Object.keys(app) }; }')));
await sleep(400);
console.log('B', JSON.stringify(cli('function () { var app = getApp(); var seen = []; app.fabHost.notify("butler-fab:unread", { ok: true, unread: 5 }); var c = getCurrentPages().pop().selectComponent("#butlerFab"); return { afterBroadcast: c ? { badge: c.data.showBadge, count: c.data.unreadCount } : null, saw: seen }; }')));