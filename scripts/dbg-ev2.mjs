import { execFileSync } from 'node:child_process';
const project = process.cwd();
const fn = process.argv[2];
const line = ['-c', 'automator', 'automation_evaluate', '--project', '"' + project + '"', '--fn-source', '"' + fn.replace(/"/g, '\\"') + '"'].join(' ');
const out = execFileSync('wechatide ' + line, { encoding: 'utf8', shell: true, maxBuffer: 32 * 1024 * 1024 });
console.log(out.slice(out.indexOf('{'), out.indexOf('{') + 1200));