import { execFileSync } from 'node:child_process';
const project = process.cwd();
const cli = (fn) => {
  const line = ['-c', 'automator', 'automation_evaluate', '--project', '"' + project + '"', '--fn-source', '"' + String(fn).replace(/"/g, '\\"') + '"'].join(' ');
  const out = execFileSync('wechatide ' + line, { encoding: 'utf8', shell: true, maxBuffer: 32 * 1024 * 1024 });
  return JSON.parse(out.slice(out.indexOf('{'))).result.result;
};
const line = ['execFileSync'];
console.log('C', JSON.stringify(cli('function () { var p = getCurrentPages().pop(); var c = p.selectComponent("#butlerFab"); var before = { badge: c.data.showBadge, count: c.data.unreadCount }; c._handleMessage({ type: "butler-fab:unread", payload: { ok: true, unread: 4 } }); var after = { badge: c.data.showBadge, count: c.data.unreadCount }; return { before: before, after: after, hasOnUnread: typeof c._onUnread }; }')));