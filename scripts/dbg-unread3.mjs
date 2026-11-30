import { execFileSync } from 'node:child_process';
const project = process.cwd();
const cli = (fn) => {
  const line = ['-c', 'automator', 'automation_evaluate', '--project', '"' + project + '"', '--fn-source', '"' + String(fn).replace(/"/g, '\\"') + '"'].join(' ');
  const out = execFileSync('wechatide ' + line, { encoding: 'utf8', shell: true, maxBuffer: 32 * 1024 * 1024 });
  return JSON.parse(out.slice(out.indexOf('{'))).result.result;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
console.log('D', JSON.stringify(cli('function () { var p = getCurrentPages().pop(); var c = p.selectComponent("#butlerFab"); var raw = wx.request; wx.request = function (o) { if (String(o.url).indexOf("unread") >= 0) { setTimeout(function () { o.success({ statusCode: 200, data: { data: { unread: 3 } } }); }, 20); return { abort: function () {} }; } return raw.apply(wx, arguments); }; getApp().onShow(); return { triggered: true, before: c.data.unreadCount }; }')));
await sleep(1500);
console.log('E', JSON.stringify(cli('function () { var p = getCurrentPages().pop(); var c = p.selectComponent("#butlerFab"); return { count: c.data.unreadCount, badge: c.data.showBadge }; }')));