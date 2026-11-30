import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// 单页取证：node scripts/shot-index.mjs <页面路径> <输出名>
// 打开页面 → 等待渲染 → 读取页面/组件状态 → 截图。
const args = process.argv.slice(2);
const page = args[0] || 'pages/index/index';
const name = args[1] || 'shot-page';
const project = args[2] || process.cwd();
const cli = (client, tool, extra) => {
  const line = ['-c', client, tool, '--project', '"' + project + '"', ...extra.map((x) => '"' + String(x).replace(/"/g, '\\"') + '"')].join(' ');
  const out = execFileSync('wechatide ' + line, { encoding: 'utf8', shell: true, maxBuffer: 32 * 1024 * 1024 });
  const body = out.slice(out.indexOf('{'));
  const parsed = JSON.parse(body);
  if (!parsed.ok || !parsed.result || parsed.result.success === false) throw new Error(body.slice(0, 300));
  return parsed.result;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
cli('compiler', 'simulator_open_page', ['--page', page]);
await sleep(5000);
const shot = cli('compiler', 'simulator_screenshot', []);
writeFileSync(path.join(project, 'docs', 'evidence', name + '.jpg'), readFileSync(shot.path));
console.log('[shot] ' + name + ' -> ' + page);