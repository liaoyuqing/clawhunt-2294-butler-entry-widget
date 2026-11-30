#!/usr/bin/env node
/**
 * 页面接入检查（AC1）。
 *
 * 扫描 miniprogram/app.json 的 pages 全量，对每一页判断：
 *   通过 = 页面 ts 里有 behaviors: ['butlerFabBehavior']（允许在 autoInjection:true 的工程里由
 *          page-hooks.injectFabBehavior 自动追加）；且页面 wxml 里放了自定义组件 <butler-fab>；
 *   排除 = 命中 behaviors/butler-fab-exclusions.ts 的 4 类排除名单（精确路径匹配，不做目录前缀豁免）；
 *   未接入 = 两者都不满足，计入“未接入且不在排除名单中的页面”。
 *
 * 输入：miniprogram/app.json（--app <path> 可指向别的工程做对照）
 * 输出：逐页判定表 + 一行 SUMMARY JSON；未接入数为 0 退出码 0，否则退出码 1。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const defaultRoot = path.resolve(here, '..', 'miniprogram');

export function loadExclusions(srcRoot = defaultRoot) {
  const file = path.join(srcRoot, 'behaviors', 'butler-fab-exclusions.ts');
  const text = fs.readFileSync(file, 'utf8');
  const list = [];
  const re = /\{\s*kind:\s*'([^']+)'\s*,\s*path:\s*'([^']+)'\s*\}/g;
  let m;
  while ((m = re.exec(text)) !== null) list.push({ kind: m[1], path: m[2] });
  return list;
}

function readIfExists(file) {
  if (!fs.existsSync(file)) return null;
  return fs.readFileSync(file, 'utf8');
}

export function inspectPage(page, srcRoot = defaultRoot) {
  const base = path.join(srcRoot, page);
  const ts = readIfExists(base + '.ts');
  const wxml = readIfExists(base + '.wxml');
  const flatTs = (ts || '').replace(/\s+/g, ' ');
  // 页面里写的是 behaviors: [behavior]（behavior 由 '../../behaviors/butler-fab-behavior' 导入），
  // 因此两种写法都要识别：直接写 butlerFabBehavior，或把默认导入绑定到某个标识符再放进 behaviors 数组。
  const importMatch = /import\s+([A-Za-z_$][\w$]*)\s+from\s+['"][^'"]*behaviors\/butler-fab-behavior['"]/.exec(flatTs);
  const boundName = importMatch ? importMatch[1] : 'butlerFabBehavior';
  const behavior =
    new RegExp('behaviors\\s*:\\s*\\[[^\\]]*\\b' + boundName + '\\b').test(flatTs) ||
    /behaviors\s*:\s*[[{][^\]]*butlerFabBehavior/.test(flatTs);
  const injectHelper = /injectFabBehavior\s*\(/.test(flatTs);
  const componentTag = /<butler-fab[\s/>]/.test(wxml || '');
  return {
    page,
    hasTs: ts !== null,
    hasWxml: wxml !== null,
    behavior,
    injectHelper,
    component: componentTag,
  };
}

export function runCheck(srcRoot = defaultRoot) {
  const appJsonPath = path.join(srcRoot, 'app.json');
  const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));
  const globalFab = appJson.globalComponents && appJson.globalComponents['butler-fab'];
  const exclusions = loadExclusions(srcRoot);
  const excludedPaths = new Set(exclusions.map((item) => item.path));
  const excludedKinds = new Map(exclusions.map((item) => [item.path, item.kind]));
  const rows = (appJson.pages || []).map((page) => {
    const info = inspectPage(page, srcRoot);
    let status;
    if (excludedPaths.has(page)) status = 'excluded';
    else if (info.behavior && info.component) status = 'adopted';
    else if (info.injectHelper && info.component) status = 'adopted-auto';
    else status = 'missing';
    return { ...info, status, exclusionKind: excludedKinds.get(page) || '' };
  });
  return {
    appJsonPath,
    globalFabRegistered: Boolean(globalFab),
    exclusions,
    rows,
    missing: rows.filter((row) => row.status === 'missing'),
    adopted: rows.filter((row) => row.status === 'adopted' || row.status === 'adopted-auto'),
    excluded: rows.filter((row) => row.status === 'excluded'),
  };
}

function pad(value, width) {
  return String(value).padEnd(width, ' ');
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  // 直接跑本脚本时先编译一次 TypeScript：检查脚本判的是 .ts 源码，
  // 而小程序运行需要同目录的 .js 产物。构建是幂等的，已经编译过再跑一遍也只会覆盖同名文件。
  if (process.argv.indexOf('--no-build') === -1) {
    try {
      await import('node:child_process').then(({ execFileSync }) =>
        execFileSync(process.execPath, [path.join(here, 'build.mjs')], { stdio: 'inherit', cwd: path.resolve(here, '..') }),
      );
    } catch (err) {
      console.error('[check-adoption] 构建失败，先修复 scripts/build.mjs 再检查：', err && err.message ? err.message : err);
      process.exit(2);
    }
  }
  const appArgIndex = process.argv.indexOf('--app');
  const srcRoot = appArgIndex > -1 ? path.resolve(process.argv[appArgIndex + 1]) : defaultRoot;
  const result = runCheck(srcRoot);
  console.log('[check-adoption] app.json            =', path.relative(process.cwd(), result.appJsonPath));
  console.log('[check-adoption] global butler-fab   =', result.globalFabRegistered ? 'registered' : 'MISSING');
  console.log('[check-adoption] scanned pages       =', result.rows.length);
  console.log('');
  console.log(pad('page', 36) + pad('behaviors', 11) + pad('inject', 8) + pad('component', 11) + pad('status', 14) + 'exclusion');
  for (const row of result.rows) {
    console.log(
      pad(row.page, 36) +
        pad(row.behavior ? 'yes' : 'no', 11) +
        pad(row.injectHelper ? 'yes' : 'no', 8) +
        pad(row.component ? 'yes' : 'no', 11) +
        pad(row.status, 14) +
        (row.exclusionKind || '-'),
    );
  }
  console.log('');
  console.log('[check-adoption] adopted  =', result.adopted.length);
  console.log('[check-adoption] excluded =', result.excluded.length, '(' + result.excluded.map((row) => row.exclusionKind).join(' / ') + ')');
  console.log('[check-adoption] missing  =', result.missing.length);
  for (const row of result.missing) console.log('  - ' + row.page);
  console.log('[check-adoption] SUMMARY ' + JSON.stringify({
    scanned: result.rows.length,
    adopted: result.adopted.length,
    excluded: result.excluded.length,
    missing_not_excluded: result.missing.length,
    missing_pages: result.missing.map((row) => row.page),
  }));
  process.exit(result.missing.length === 0 ? 0 : 1);
}