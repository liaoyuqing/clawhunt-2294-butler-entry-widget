import { execFileSync } from 'node:child_process';
const project = process.cwd();
const cli = (fn) => {
  const line = ['-c', 'automator', 'automation_evaluate', '--project', '"' + project + '"', '--fn-source', '"' + String(fn).replace(/"/g, '\\"') + '"'].join(' ');
  const out = execFileSync('wechatide ' + line, { encoding: 'utf8', shell: true, maxBuffer: 32 * 1024 * 1024 });
  return JSON.parse(out.slice(out.indexOf('{'))).result.result;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
console.log('CACHE', JSON.stringify(cli('function () { var p = getCurrentPages().pop(); var c = p.selectComponent("#butlerFab"); var snap = globalThis.__butler_unread_snapshot_fetch; return { count: c.data.unreadCount, badge: c.data.showBadge, hasSync: typeof c._syncUnreadFromCache }; }')));
await sleep(300);
console.log('SYNC', JSON.stringify(cli('function () { var p = getCurrentPages().pop(); var c = p.selectComponent("#butlerFab"); c._syncUnreadFromCache(); return { count: c.data.unreadCount, badge: c.data.showBadge }; }')));