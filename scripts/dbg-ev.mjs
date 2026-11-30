import { execFileSync } from 'node:child_process';
const project = process.cwd();
const cli = (fn) => {
  const line = ['-c', 'automator', 'automation_evaluate', '--project', '"' + project + '"', '--fn-source', '"' + String(fn).replace(/"/g, '\\"') + '"'].join(' ');
  const out = execFileSync('wechatide ' + line, { encoding: 'utf8', shell: true, maxBuffer: 32 * 1024 * 1024 });
  return JSON.parse(out.slice(out.indexOf('{'))).result.result;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
console.log('P1', JSON.stringify(cli('function () { var p = getCurrentPages().pop(); return { route: p.route, has: typeof p.measureSignupClearance, keys: Object.keys(p).slice(0,5) }; }')));
await sleep(500);
console.log('P2', JSON.stringify(cli('function () { var p = getCurrentPages().pop(); return p.measureSignupClearance(); }')));
await sleep(500);
console.log('P3', JSON.stringify(cli('function () { var p = getCurrentPages().pop(); var c = p.selectComponent("#butlerFab"); return { c: !!c, m: c ? typeof c.measureRendered : null }; }')));