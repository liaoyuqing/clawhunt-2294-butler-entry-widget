import { execFileSync } from 'node:child_process';
const project = process.cwd();
const cli = (fn) => {
  const line = ['-c', 'automator', 'automation_evaluate', '--project', '"' + project + '"', '--fn-source', '"' + String(fn).replace(/"/g, '\\"') + '"'].join(' ');
  const out = execFileSync('wechatide ' + line, { encoding: 'utf8', shell: true, maxBuffer: 32 * 1024 * 1024 });
  return JSON.parse(out.slice(out.indexOf('{'))).result.result;
};
console.log('S', JSON.stringify(cli('function () { var p = getCurrentPages().pop(); var c = p.selectComponent("#butlerFab"); var app = getApp(); var res = app.__req || null; return { debug: c.readUnreadDebug(), reqCount: res ? (Array.isArray(res) ? res.length : 1) : 0, desc: typeof app.onShow }; }')));