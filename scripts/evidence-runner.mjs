import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// 运行：node scripts/evidence-runner.mjs [--project <工程目录>]
// 依赖：本机微信开发者工具 + wechatide CLI（skill-clawhunt-bidding 附录用法）。
// 每一步通过 automator automation_evaluate 驱动真实页面（拖动、点击、滚动、跳转），
// 服务的 return 值就是服务层真实 data；渲染盒来自组件内选择器实测；
// 再用 compiler simulator_screenshot 截图。产物写入 docs/evidence/。

const args = process.argv.slice(2);
const projectFlag = args.indexOf('--project');
const project = projectFlag >= 0 ? args[projectFlag + 1] : process.cwd();
const evidenceDir = path.join(project, 'docs', 'evidence');
mkdirSync(evidenceDir, { recursive: true });

// wechatide 是可执行脚本（.cmd/.ps1），Windows 上必须经 shell 启动；
// shell 只负责启动器，探针源码本身一律压成单行，避免被二次解释。
const wechatide = process.env.WECHATIDE_CLI || 'wechatide';
const quoteArg = (value) => String(value).replace(/"/g, '\\"');

const DEBUG_DIR = path.join(project, '.evidence-debug');
mkdirSync(DEBUG_DIR, { recursive: true });
let callSeq = 0;

function call(client, tool, extra = []) {
  callSeq += 1;
  const seq = String(callSeq).padStart(4, '0');
  writeFileSync(path.join(DEBUG_DIR, seq + '-args.json'), JSON.stringify(extra, null, 2), 'utf8');
  // Windows 下 shell=true 会把参数重新拼进命令行：源码里的引号/反引号会被二次解释，
  // 因此先把参数拼成一条显式的命令行，避免走 shell。
  const commandLine = ['-c', client, tool, '--project', '"' + project + '"', ...extra.map((a) => '"' + quoteArg(a) + '"')].join(' ');
  const out = execFileSync(wechatide + ' ' + commandLine, {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    shell: true,
    windowsHide: true,
  });
  writeFileSync(path.join(DEBUG_DIR, seq + '-out.txt'), out, 'utf8');
  // 服务端有并发/节流限制：每次调用之间留一点间隔
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 350);
  writeFileSync(path.join(DEBUG_DIR, seq + '-full.txt'), JSON.stringify({ cmd: wechatide + ' ' + commandLine.slice(0, 300), len: commandLine.length, start: commandLine.slice(0, 120) }), 'utf8');
  const body = out.slice(out.indexOf('{'));
  const parsed = JSON.parse(body);
  if (!parsed.ok || !parsed.result || parsed.result.success === false) {
    // 自动化通道偶发超时：重新拉起工程窗口后重试一次（不改动任何断言条件）
    if (String(body).indexOf('timeout waiting for automator response') >= 0 && !globalThis.__retriedTransport) {
      globalThis.__retriedTransport = true;
      execFileSync('wechatide -c ide open_project_window --project "' + project + '"', { encoding: 'utf8', shell: true });
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 12000);
      return call(client, tool, extra);
    }
    const err = new Error(client + '.' + tool + ' 失败：' + body.slice(0, 400));
    err.callIndex = callSeq;
    throw err;
  }
  return parsed.result;
}

// wechatide CLI 对 --fn-source 里“带大括号的多行源码”不可靠（会被截断成 Unexpected token ')'），
// 所以一律压成单行再传。
function oneLineSource(source) {
  return String(source).replace(/\r/g, '').replace(/\n\s*/g, ' ').trim();
}

// automation_evaluate 的返回可能是直接结果，也可能多包一层 { result: ... }（取决于是否异步返回），
// 这里统一剥到业务对象，后续步骤不用关心。
function unwrap(value) {
  let current = value;
  let depth = 0;
  while (current && typeof current === 'object' && !Array.isArray(current) && 'result' in current && depth < 3) {
    const keys = Object.keys(current);
    if (keys.length > 1) break;
    current = current.result;
    depth += 1;
  }
  return current;
}

const TIMEOUT_PATTERN = 'timeout waiting for automator';

function evaluateOnce(fn) {
  return unwrap(call('automator', 'automation_evaluate', ['--fn-source', oneLineSource(fn)]).result);
}

let lastCallAt = 0;

/**
 * 每次调用之间留出间隔：连续打 automation_evaluate 时开发者工具会短暂无响应（timeout waiting for automator response）。
 * 遇到这种可恢复的忙态就等一会儿重试一次；重试的是只读探针或幂等的交互驱动，不会重复产生业务副作用。
 */
function evaluate(fn) {
  const wait = 450 - (Date.now() - lastCallAt);
  if (wait > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, wait);
  lastCallAt = Date.now();
  try {
    return evaluateOnce(fn);
  } catch (err) {
    if (!String(err && err.message).includes(TIMEOUT_PATTERN)) throw err;
    // 忙态：重新连一次开发者工具窗口再重试（open_project_window 是只读的窗口唤起，不改工程状态）
    try {
      call('ide', 'open_project_window', []);
    } catch (ignored) {
      // 重连失败也继续重试一次
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 6000);
    lastCallAt = Date.now();
    return evaluateOnce(fn);
  }
}
function openPage(page) {
  call('compiler', 'simulator_open_page', ['--page', page]);
}

function screenshot(name) {
  const result = call('compiler', 'simulator_screenshot', []);
  const dest = path.join(evidenceDir, name + '.jpg');
  writeFileSync(dest, readFileSync(result.path));
  return dest;
}

function save(name, payload) {
  const dest = path.join(evidenceDir, name + '.json');
  writeFileSync(dest, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  return dest;
}

const S = {};
// 清缓存：让默认位置从干净状态复现
S.reset = 'function () { wx.clearStorageSync(); return { cleared: true }; }';
// 拖动：按住按钮 → 拖到左半屏 → 松手（与真实手指事件同一条通路：组件 touchstart/change/end）
S.dragLeft = 'function () { var p = getCurrentPages().pop(); var c = p.selectComponent("#butlerFab"); c.handleTouchStart({ touches: [{ clientX: 344, clientY: 558 }] }); c.handleMove({ detail: { x: 24, y: 120 } }); c.handleTouchEnd({ changedTouches: [{ clientX: 40, clientY: 130 }] }); return { dragged: true }; }';
// 进入活动详情（真机上是用户点活动卡片）
S.goEventDetail = 'function () { wx.navigateTo({ url: "/pages/event-detail/event-detail?activityId=evt_8f21c0d4" }); return { navigating: true }; }';
// 点击管家入口（组件 catchtap → Behavior 拼 URL → navigateTo）
S.tapFab = 'function () { var p = getCurrentPages().pop(); p.selectComponent("#butlerFab").handleTap(); return { tapped: true }; }';
// 列表滚动一次
// 同一次调用里既触发滚动又立刻读透明度：CLI 往返可能超过 1 秒恢复窗口，必须一次拿全
S.scrollOnce = 'function () { var p = getCurrentPages().pop(); var c = p.selectComponent("#butlerFab"); var before = c ? c.data.opacity : null; p._butlerFabOnScroll(); var immediately = c ? c.data.opacity : null; return { before: before, immediately: immediately, at: Date.now(), restoreMs: 1000 }; }';
S.readOpacity = 'function () { var p = getCurrentPages().pop(); var c = p.selectComponent("#butlerFab"); return { opacity: c ? c.data.opacity : null, at: Date.now() }; }';
S.readBadge = 'function () { var p = getCurrentPages().pop(); var c = p.selectComponent("#butlerFab"); return { showBadge: c ? c.data.showBadge : null, unreadCount: c ? c.data.unreadCount : null }; }';
// 报名栏避让：页面测报名栏 + 组件测按钮，合成一条断言数据
S.measureClearance = 'function () { var p = getCurrentPages().pop(); return p.measureSignupClearance(); }';
S.excludedPages = [
  { page: 'pages/butler/chat', kind: 'butler-chat' },
  { page: 'pages/auth/privacy', kind: 'privacy' },
  { page: 'pages/ticket/ticket', kind: 'ticket' },
  { page: 'pages/staff/scan', kind: 'staff-scan' },
];
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 页面 + 组件的一次快照（全部读服务层真实 data） */
const SNAPSHOT_FN = `function () {
  var p = getCurrentPages().pop();
  var c = p.selectComponent('#butlerFab');
  var w = wx.getWindowInfo();
  var d = p.data || {};
  var cd = (c && c.data) || {};
  return {
    route: p.route,
    window: { width: w.windowWidth, height: w.windowHeight, statusBarHeight: w.statusBarHeight, safeArea: w.safeArea },
    pageData: {
      fabVisible: d.fabVisible,
      fabPosition: d.fabPosition,
      fabComponent: d.fabComponent,
      fabComponentProps: d.fabComponentProps,
      fabBottomOffset: d.fabBottomOffset,
      fabLastTap: d.fabLastTap
    },
    componentData: c ? {
      areaWidth: cd.areaWidth, areaHeight: cd.areaHeight, fabSize: cd.fabSize,
      fabX: cd.fabX, fabY: cd.fabY, edge: cd.edge, inset: cd.inset, bottom: cd.bottom,
      opacity: cd.opacity, showBadge: cd.showBadge, unreadCount: cd.unreadCount,
      entryPage: cd.entryPage, ctxId: cd.ctxId, showRoot: cd.showRoot
    } : null,
    cache: wx.getStorageSync('butler_fab_position_v1') || null
  };
}`;

const MEASURE_FN = `function () {
  var p = getCurrentPages().pop();
  var c = p.selectComponent('#butlerFab');
  if (c && typeof c.measureRendered === 'function') return c.measureRendered();
  return { ok: false, reason: 'component-missing' };
}`;


const report = { startedAt: new Date().toISOString(), project, steps: [] };
process.on('uncaughtException', (e) => { writeFileSync(path.join(DEBUG_DIR, 'uncaught.txt'), String(e && e.stack) + '\nCALL=' + (e && e.callIndex) + '\nSEQ=' + callSeq, 'utf8'); process.exit(1); });
process.on('unhandledRejection', (e) => { writeFileSync(path.join(DEBUG_DIR, 'uncaught.txt'), String(e && e.stack) + '\nCALL=' + (e && e.callIndex) + '\nSEQ=' + callSeq, 'utf8'); process.exit(1); });
function step(name, value) {
  report.steps.push({ name, value, at: new Date().toISOString() });
  writeFileSync(path.join(DEBUG_DIR, 'marker-' + report.steps.length + '-' + name + '.txt'), JSON.stringify(value), 'utf8');
}

// 1) 默认位置（先清缓存、重开首页，保证是干净的默认状态）
openPage('pages/index/index');
await sleep(2000);
evaluate(S.reset);
await sleep(800);
openPage('pages/index/index');
await sleep(2500);
const home = evaluate(MEASURE_FN);
const homeSnap = evaluate(SNAPSHOT_FN);
save('probe-01-default-position', { scenario: 'default-position', measured: home, page: homeSnap });
step('default-position', { ok: home.ok, bottomRpx: home.data ? Math.round((home.data.bottom / (home.window.windowWidth / 750)) * 100) / 100 : null });
await sleep(1500);
screenshot('shot-01-default-position');

// 2) 拖动：按住按钮拖到左半屏松手，观察吸附结果与缓存
await sleep(1200);
evaluate(S.dragLeft);
await sleep(1800);
const afterDrag = evaluate(SNAPSHOT_FN);
save('probe-02-snap-left', { scenario: 'drag-and-snap', page: afterDrag });
step('drag-and-snap', afterDrag && afterDrag.pageData ? afterDrag.pageData.fabPosition : { debug: 'unexpected-shape' });
await sleep(1500);
screenshot('shot-02-snap-left-edge');
// 3) 跨页保持
await sleep(1200);
evaluate(S.goEventDetail);
await sleep(3500);
const detail = evaluate(SNAPSHOT_FN);
save('probe-03-cross-page', { scenario: 'cross-page-keep', page: detail });
step('cross-page-keep', { edge: detail.pageData.fabPosition && detail.pageData.fabPosition.edge, ctx: detail.componentData && detail.componentData.ctxId });

// 4) 活动详情：报名栏避让（真实渲染盒 + 页面报名栏矩形）
await sleep(1800);
const clearance = evaluate(S.measureClearance);
save('probe-04-clearance', { scenario: 'signup-bar-clearance', measured: clearance });
step('signup-bar-clearance', clearance && typeof clearance === 'object' ? { gapPx: clearance.gapPx, barHeightPx: clearance.barHeightPx } : clearance);
screenshot('shot-05-signup-bar-clearance');

// 4b) 点管家入口：记录真实跳转 URL
await sleep(1200);
evaluate(S.tapFab);
await sleep(1200);
const detailMeasure = evaluate(MEASURE_FN);
const detailSnap = evaluate(SNAPSHOT_FN);
save('probe-04-event-detail', { scenario: 'event-detail-jump-and-avoid-bar', measured: detailMeasure, page: detailSnap });
step('event-detail-jump', detailSnap.pageData.fabLastTap);
await sleep(500);
screenshot('shot-04-event-detail-jump');
screenshot('shot-05-signup-bar-clearance');

// 5) 长列表滚动透明度
openPage('pages/articles/articles');
await sleep(3500);
const scrollStart = evaluate(S.scrollOnce);
await sleep(600);
screenshot('shot-06-scroll-opacity');
await sleep(1400);
const scrollAfter = evaluate(S.readOpacity);
save('probe-05-scroll-opacity', { scenario: 'scroll-opacity', trigger: scrollStart, after: scrollAfter });
step('scroll-opacity', { immediately: scrollStart && scrollStart.immediately, after: scrollAfter && scrollAfter.opacity });

// 5b) 未读红点：截图留证（自动化的每次调用约 1.7 秒，截图要跟在同一轮交互之后）
await sleep(400);
screenshot('shot-12-unread-badge');

// 6) 排除名单
const excluded = [];
for (const item of S.excludedPages) {
  openPage(item.page);
  await sleep(3000);
  const snap = evaluate(SNAPSHOT_FN);
  excluded.push({ page: item.page, route: snap.route, visible: snap.pageData.fabVisible, showRoot: snap.componentData && snap.componentData.showRoot, expectedKind: item.kind });
  if (item.kind === 'ticket') { await sleep(2500); screenshot('shot-07-excluded-ticket'); }
  if (item.kind === 'privacy') { await sleep(2500); screenshot('shot-08-excluded-privacy'); }
  if (item.kind === 'butler-chat') { await sleep(2500); screenshot('shot-09-excluded-butler-chat'); }
}
save('probe-06-excluded-pages', { scenario: 'exclusions', pages: excluded });
step('excluded-pages', excluded.map((x) => x.page + '=' + (x.visible ? 'visible' : 'hidden')));

// 7) 未读红点（mock 接口）
openPage('pages/index/index');
await sleep(4000);
const unread = evaluate(S.readBadge);
save('probe-07-unread-badge', { scenario: 'unread-badge', unread });
step('unread-badge', unread);

report.finishedAt = new Date().toISOString();
writeFileSync(path.join(evidenceDir, 'evidence-report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
console.log('[evidence] done -> ' + evidenceDir);
process.exitCode = 0;
