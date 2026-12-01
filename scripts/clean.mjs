#!/usr/bin/env node
// 清掉构建产物：ts 编译出来的 js、页面级 json、app.js 里的 mock 启动行、组件 json 由 build 重建。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcRoot = path.join(root, 'miniprogram');

let removed = 0;
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') continue;
      walk(full);
      continue;
    }
    // app-mock.js 是手写的交付文件（本地 mock 拦截层），不是 ts 构建产物，必须保留
    const isHandwritten = entry.name === 'app-mock.js';
    const isPageJson = full.includes(path.sep + 'pages' + path.sep) && entry.name.endsWith('.json');
    const isArtifact = entry.name.endsWith('.js') || entry.name.endsWith('.js.map') || entry.name.endsWith('.d.ts') || isPageJson;
    if (isArtifact && !isHandwritten) {
      fs.rmSync(full, { force: true });
      removed += 1;
    }
  }
}


// 组件声明 json 是源码的一部分，清完立刻从备份语义上确认它还在（build 会重写）
const componentJson = path.join(srcRoot, 'components', 'butler-fab', 'butler-fab.json');
if (!fs.existsSync(componentJson)) {
  fs.writeFileSync(componentJson, JSON.stringify({ component: true, styleIsolation: 'apply-shared', usingComponents: {} }, null, 2) + '\n', 'utf8');
}

console.log('[clean] removed build artifacts:', removed);