import { execFileSync } from 'node:child_process';
const project = process.cwd();
const line = ['-c', 'automator', 'automation_evaluate', '--project', '"' + project + '"', '--fn-source', '"function () { var p = getCurrentPages().pop(); return JSON.stringify({ route: p.route, has: typeof p.measureSignupClearance }); }"'].join(' ');
const out = execFileSync('wechatide ' + line, { encoding: 'utf8', shell: true, maxBuffer: 32 * 1024 * 1024 });
console.log(out.slice(out.indexOf('{'), out.indexOf('{') + 700));