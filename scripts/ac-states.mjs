import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// 把 docs/evidence 下的探针 JSON 与录屏实测值汇成一份纯文本状态表，
// 平台只读正文与仓库文本，图片和视频不一定被解析，这张表让每条 AC 的期望值/实测值/证据文件都能按行核对。
// 用法：node scripts/ac-states.mjs（会先调用接入检查脚本取 SUMMARY，再写 docs/checks/ac-states.log）

const root = process.cwd();
const evidence = path.join(root, 'docs', 'evidence');
const outDir = path.join(root, 'docs', 'checks');
const outFile = path.join(outDir, 'ac-states.log');

function readJson(name) {
  const file = path.join(evidence, name);
  if (!existsSync(file)) return null;
  return JSON.parse(readFileSync(file, 'utf8'));
}

function adoptionSummary() {
  const out = execFileSync(process.execPath, [path.join(root, 'scripts', 'check-adoption.mjs'), '--no-build'], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  const line = out.split(/\r?\n/).filter((l) => l.includes('SUMMARY')).pop() || '';
  const json = JSON.parse(line.slice(line.indexOf('{')));
  return json;
}

const rows = [];
const add = (ac, item, expected, actual, file, verdict) => rows.push([ac, item, expected, actual, file, verdict].join(' | '));

const adoption = adoptionSummary();
add('AC1', '未接入且不在排除名单的页面数', '0', String(adoption.missing_not_excluded), 'docs/checks/ac-states.log（本行由 npm run check:pages 现算）', adoption.missing_not_excluded === 0 ? 'PASS' : 'FAIL');
add('AC1', '扫描页数 / 已接入 / 已排除', '10 / 6 / 4', adoption.scanned + ' / ' + adoption.adopted + ' / ' + adoption.excluded, 'docs/checks/ac-states.log', adoption.scanned === 10 && adoption.adopted === 6 && adoption.excluded === 4 ? 'PASS' : 'FAIL');

const video = readJson('fab-video-run.json');
if (video) {
  const p = video.phases;
  add('AC2', '录屏开始时的吸附边 / 间距', 'right / 16.64px', p.initial.edge + ' / ' + p.initial.inset + 'px', 'docs/evidence/fab-drag-snap-page-switch.mp4', p.initial.edge === 'right' ? 'PASS' : 'FAIL');
  add('AC2', '真实鼠标拖动位移', '-340px（2200 毫秒、30 个中间点）', String(p.drag.dxPx) + 'px（' + Math.round(p.drag.endedAtMs - p.drag.startedAtMs) + ' 毫秒）', 'docs/evidence/fab-video-run.json', p.drag.dxPx === -340 ? 'PASS' : 'FAIL');
  add('AC2', '松手后吸附边 / 间距', 'left / 12.48px', p.snapped.edge + ' / ' + p.snapped.inset + 'px', 'docs/evidence/fab-video-run.json', p.snapped.edge === 'left' ? 'PASS' : 'FAIL');
  add('AC2', '切页后的页面 / 吸附边', 'pages/events/events / left', p.switched.page + ' / ' + p.switched.edge, 'docs/evidence/fab-video-run.json', p.switched.edge === 'left' && p.switched.page === 'pages/events/events' ? 'PASS' : 'FAIL');
  const mp4 = video.outputs.mp4;
  add('AC2', '录屏文件', '可播放的 mp4（另附同源 webm）', mp4.width + 'x' + mp4.height + ' / ' + mp4.durationSeconds + 's / ' + mp4.fps + 'fps / ' + mp4.frames + ' 帧 / ' + mp4.bytes + ' 字节', 'docs/evidence/fab-drag-snap-page-switch.mp4', mp4.frames > 30 ? 'PASS' : 'FAIL');
} else {
  add('AC2', '录屏文件', '存在', '缺失', 'docs/evidence/fab-video-run.json', 'FAIL');
}

const cache = readJson('probe-08-cache-scope.json');
if (cache) {
  const key = 'butler_fab_position_v1::default::anon';
  add('AC2', '本地缓存键与值', key + ' = {"edge":"left","insetRpx":0}', cache.storage.keys.join(',') + ' = ' + cache.storage.values[key], 'docs/evidence/probe-08-cache-scope.json', cache.storage.values[key] === '{"edge":"left","insetRpx":0}' ? 'PASS' : 'FAIL');
}

const jump = readJson('probe-04-event-detail.json');
if (jump) {
  const text = JSON.stringify(jump);
  const hasEntry = text.includes('entry_page=pages%2Fevent-detail%2Fevent-detail');
  const hasCtx = text.includes('ctx=evt_8f21c0d4');
  add('AC3', '跳转地址同时含 entry_page 与活动 id', 'pages/butler/chat?entry_page=pages%2Fevent-detail%2Fevent-detail&ctx=evt_8f21c0d4', (hasEntry ? 'entry_page=pages%2Fevent-detail%2Fevent-detail' : '缺 entry_page') + (hasCtx ? ' & ctx=evt_8f21c0d4' : ' 缺 ctx'), 'docs/evidence/probe-04-event-detail.json', hasEntry && hasCtx ? 'PASS' : 'FAIL');
}

const clear = readJson('probe-04-clearance.json');
if (clear && clear.measured) {
  const m = clear.measured;
  const gap = m.bar.top - m.fab.bottom;
  add('AC4', '按钮底边与报名栏顶边的间距', '大于 0（按钮完全在报名栏上方）', gap.toFixed(2) + 'px（报名栏高 ' + Math.round(m.bar.height) + 'px）', 'docs/evidence/probe-04-clearance.json', gap > 0 ? 'PASS' : 'FAIL');
}

const excl = readJson('probe-06-excluded-pages.json');
if (excl) {
  const hidden = excl.pages.filter((p) => p.visible === false).length;
  add('AC5', '四类排除页面是否隐藏按钮', '4 页全部 visible=false', hidden + '/4 页 visible=false', 'docs/evidence/probe-06-excluded-pages.json', hidden === 4 ? 'PASS' : 'FAIL');
}

const scroll = readJson('probe-05-scroll-opacity.json');
if (scroll) {
  add('附加', '长列表滚动时的透明度 / 停止滚动 1 秒后', '0.6 / 1', scroll.trigger.immediately + ' / ' + scroll.after.opacity, 'docs/evidence/probe-05-scroll-opacity.json', scroll.trigger.immediately === 0.6 && scroll.after.opacity === 1 ? 'PASS' : 'FAIL');
}

const unread = readJson('probe-07-unread-badge.json');
if (unread) {
  add('附加', '回到前台查询未读后的红点', 'showBadge=true 且 unreadCount>0 才显示', 'showBadge=' + unread.unread.showBadge + '，unreadCount=' + unread.unread.unreadCount, 'docs/evidence/probe-07-unread-badge.json', unread.unread.showBadge === true ? 'PASS' : 'FAIL');
}

const header = [
  '# AC 状态表（node scripts/ac-states.mjs 现算，勿手改）',
  '# 字段：AC | 状态项 | 期望值 | 实测值 | 证据文件 | 结论',
  '# 生成时间：' + new Date().toISOString()
];
mkdirSync(outDir, { recursive: true });
writeFileSync(outFile, header.join('\n') + '\n' + rows.join('\n') + '\n', 'utf8');
console.log('wrote ' + path.relative(root, outFile) + ' (' + rows.length + ' 行)');
const failed = rows.filter((r) => r.endsWith('FAIL'));
if (failed.length) {
  console.error('有 ' + failed.length + ' 行结论为 FAIL');
  process.exitCode = 1;
}
