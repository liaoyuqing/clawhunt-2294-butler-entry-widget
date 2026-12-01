#!/usr/bin/env node
/**
 * 构建脚本：TypeScript -> 小程序可直接运行的 CommonJS。
 * 1) 用 TypeScript 编译器转译 miniprogram 下所有 .ts（不打包、不改路径，保持小程序模块粒度）；
 * 2) 为每个页面生成页面级 .json（全局注册 butler-fab，devtools 解析更稳）；
 * 3) 生成 app-meta.json（接口基址与 mock 开关，只从环境变量 BUTLER_API_BASE 读）；
 * 4) 复制 mock 拦截层，并在 app.js 开头 require，使小程序回到前台时的那一次请求走本地 mock。
 */
import ts from 'typescript';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const srcRoot = path.join(root, 'miniprogram');

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') continue;
      walk(full, out);
    } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) {
      out.push(full);
    }
  }
  return out;
}

let compiled = 0;
for (const file of walk(srcRoot)) {
  const source = fs.readFileSync(file, 'utf8');
  // 小程序运行时不使用 exports 对象：各文件的导出统一挂到 module.exports，
  // 页面/组件里的 Page()/Component()/App() 直接执行即可。
  const out = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
      verbatimModuleSyntax: false,
      moduleDetection: ts.ModuleDetectionKind.Force,
    },
    fileName: file,
  });
  let code = out.outputText
    .replace(/Object\.defineProperty\(exports, "__esModule", \{ value: true \}\);\n?/g, '')
    .replace(/^"use strict";\n/m, '');
  fs.writeFileSync(file.replace(/\.ts$/, '.js'), code, 'utf8');
  compiled += 1;
}

// 组件声明文件（{ "component": true }）是源码的一部分，不走构建产物忽略规则
const componentJson = path.join(srcRoot, 'components', 'butler-fab', 'butler-fab.json');
if (fs.existsSync(componentJson)) fs.writeFileSync(componentJson, fs.readFileSync(componentJson, 'utf8'), 'utf8');

const appJson = JSON.parse(fs.readFileSync(path.join(srcRoot, 'app.json'), 'utf8'));
const fabComponent = appJson.globalComponents && appJson.globalComponents['butler-fab'];
let pageJsonCount = 0;
for (const page of appJson.pages) {
  const jsonPath = path.join(srcRoot, page + '.json');
  let existing = {};
  if (fs.existsSync(jsonPath)) {
    try {
      existing = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    } catch (err) {
      existing = {};
    }
  }
  const next = { ...existing };
  const using = { ...(next.usingComponents || {}) };
  if (fabComponent && !using['butler-fab']) {
    using['butler-fab'] = fabComponent;
    pageJsonCount += 1;
  }
  next.usingComponents = using;
  fs.writeFileSync(jsonPath, JSON.stringify(next, null, 2) + '\n', 'utf8');
}

const apiBase = process.env.BUTLER_API_BASE || '';
const meta = { apiBase, useMock: apiBase === '' };
fs.writeFileSync(path.join(srcRoot, 'app-meta.json'), JSON.stringify(meta, null, 2) + '\n', 'utf8');

const mockSrc = path.join(srcRoot, 'app-mock.js');
const appJs = path.join(srcRoot, 'app.js');
const APP_MOCK_HEAD = [
  "// 构建产物：mock 开关打开时先装接口拦截层，再执行 app.js -- mock-boot",
  "require('./app-mock.js');",
].join('\n');
if (fs.existsSync(appJs)) {
  // 每次构建都重写 app.js 头部：先剥掉上次注入的 mock 引导，再按本次开关决定是否装回。
  const body = fs.readFileSync(appJs, 'utf8');
  const clean = body.includes('-- mock-boot') ? body.slice(body.indexOf('-- mock-boot') + '-- mock-boot'.length).replace(/^\r?\n/, '') : body;
  const wantMock = fs.existsSync(mockSrc) && meta.useMock;
  const next = wantMock ? APP_MOCK_HEAD + '\n' + clean : clean;
  if (next !== body) fs.writeFileSync(appJs, next, 'utf8');
}

console.log('[build] ts files compiled      :', compiled);
console.log('[build] page json generated     :', pageJsonCount);
console.log('[build] unread endpoint mode    :', meta.useMock ? 'mock' : 'remote');