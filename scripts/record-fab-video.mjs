import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

// 一条命令重录 AC2 的屏幕录制：
//   node scripts/record-fab-video.mjs
// 依赖：本机微信开发者工具已打开本工程（窗口名 butler-fab-demo）、Python 3 + mss/Pillow/opencv、ffmpeg。
// 录制的是开发者工具模拟器窗口里的小程序画面（逐帧抓屏），拖动与切页都是真实鼠标事件，
// 因此画面里的位移、吸附与跨页保持都和真机同一套事件通路，不是合成动画。

const args = process.argv.slice(2);
const argValue = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

const project = path.resolve(argValue('--project', process.cwd()));
const fps = Number(argValue('--fps', '15'));
const outDir = path.resolve(project, argValue('--out', 'docs/evidence'));
const keepFrames = args.includes('--keep-frames');
const pythonBin = process.env.PYTHON || 'python';
const ffmpeg = process.env.FFMPEG || 'E:\\my_project\\视频仓库\\sentrysearch\\vendor\\ffmpeg\\ffmpeg.exe';
const wechatide = process.env.WECHATIDE_CLI || 'wechatide';
const windowTitle = process.env.WECHATIDE_WINDOW || 'butler-fab-demo';

// 模拟器窗口里那块手机屏幕在窗口内的位置（本机 100% 缩放下实测，窗口尺寸变化时脚本会直接报错而不是拍歪）
const CROP = { x: 76, y: 220, width: 439, height: 950 };
const WINDOW_SIZE = { width: 591, height: 1368 };
// 手机屏幕内两个固定落点（逻辑 390 宽，屏幕像素 439 宽，比例 1.126）
const TAB_EVENTS = { x: 167, y: 905 };  // 底部 tabBar「活动」
const FAB_LEFT_CENTER = { x: 47, y: 721 }; // 贴左边缘时按钮圆心

const framesDir = path.join(project, '.video-frames');
const scriptDir = path.join(project, 'scripts');
const captureScript = path.join(scriptDir, 'fab-video-capture.py');

function call(client, tool, extra = []) {
  const commandLine = ['-c', client, tool, '--project', '"' + project + '"', ...extra.map((a) => '"' + String(a).replace(/"/g, '\\"') + '"')].join(' ');
  const out = execFileSync(wechatide + ' ' + commandLine, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, shell: true, windowsHide: true });
  const body = out.slice(out.indexOf('{'));
  const parsed = JSON.parse(body);
  if (!parsed.ok || !parsed.result || parsed.result.success === false) {
    throw new Error(client + '.' + tool + ' 失败：' + body.slice(0, 300));
  }
  return parsed.result;
}

function evaluate(source) {
  const oneLine = String(source).replace(/\r/g, '').replace(/\n\s*/g, ' ').trim();
  const result = call('automator', 'automation_evaluate', ['--fn-source', oneLine]).result;
  let value = result;
  let depth = 0;
  while (value && typeof value === 'object' && !Array.isArray(value) && 'result' in value && depth < 3) {
    const keys = Object.keys(value);
    if (keys.length > 1) break;
    value = value.result;
    depth += 1;
  }
  return value;
}

function readState() {
  return evaluate(
    'function () { var p = getCurrentPages().pop(); var c = p.selectComponent("#butlerFab"); return { route: p.route, edge: c ? c.data.edge : null, inset: c ? Number(c.data.inset.toFixed(2)) : null, bottom: c ? Number(c.data.bottom.toFixed(2)) : null, fabX: c ? Number(c.data.fabX.toFixed(2)) : null, fabY: c ? Number(c.data.fabY.toFixed(2)) : null, size: c ? Number(c.data.fabSize.toFixed(2)) : null, areaWidth: c ? c.data.areaWidth : null, areaHeight: c ? c.data.areaHeight : null, cache: (function () { try { var info = wx.getStorageInfoSync() || {}; var keys = (info.keys || []).filter(function (k) { return k.indexOf("butler_fab_position_v1") === 0; }); var out = {}; keys.forEach(function (k) { out[k] = wx.getStorageSync(k); }); return out; } catch (e) { return null; } })() }; }'
  );
}

function resetToDefault() {
  evaluate('function () { try { wx.clearStorageSync(); } catch (e) {} return { cleared: true }; }');
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 400);
  evaluate('function () { wx.reLaunch({ url: "/pages/index/index" }); return { relaunched: true }; }');
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1600);
}

function openHelper() {
  const child = spawn(pythonBin, ['-u', captureScript], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
  const pending = [];
  const lines = readline.createInterface({ input: child.stdout });
  lines.on('line', (line) => {
    const waiter = pending.shift();
    if (waiter) waiter(line);
  });
  const send = (command) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('采集助手无响应：' + JSON.stringify(command))), 120000);
      pending.push((line) => {
        clearTimeout(timer);
        try {
          resolve(JSON.parse(line));
        } catch (error) {
          reject(new Error('采集助手返回无法解析：' + line.slice(0, 200)));
        }
      });
      child.stdin.write(JSON.stringify(command) + '\n');
    });
  return { child, send };
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function probeDuration(file) {
  const ffprobe = process.env.FFPROBE || ffmpeg.replace(/ffmpeg\.exe$/i, 'ffprobe.exe');
  const out = execFileSync(ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate,nb_frames', '-show_entries', 'format=duration', '-of', 'json', file], { encoding: 'utf8', windowsHide: true });
  const parsed = JSON.parse(out);
  const stream = parsed.streams[0];
  return {
    width: stream.width,
    height: stream.height,
    fps: stream.r_frame_rate,
    frames: Number(stream.nb_frames),
    duration: Number(parsed.format.duration),
  };
}

async function main() {
  mkdirSync(outDir, { recursive: true });
  if (keepFrames) rmSync(framesDir, { recursive: true, force: true });

  console.log('[1/6] 复位到默认位置（清缓存 + 回首页）');
  resetToDefault();
  const initial = readState();
  if (initial.edge !== 'right') throw new Error('默认位置不是右边缘：' + JSON.stringify(initial));
  console.log('    ', JSON.stringify(initial));

  const helper = openHelper();
  const probe = await helper.send({ cmd: 'probe' });
  if (probe.window.width !== WINDOW_SIZE.width || probe.window.height !== WINDOW_SIZE.height) {
    throw new Error('开发者工具窗口尺寸变了（' + probe.window.width + 'x' + probe.window.height + '），请重新校准 CROP 常量');
  }
  const originX = probe.window.left + CROP.x;
  const originY = probe.window.top + CROP.y;

  console.log('[2/6] 开始抓屏', fps, 'fps');
  rmSync(framesDir, { recursive: true, force: true });
  mkdirSync(framesDir, { recursive: true });
  await helper.send({ cmd: 'start', dir: framesDir, fps, crop: [CROP.x, CROP.y, CROP.width, CROP.height] });
  await helper.send({ cmd: 'mark', name: 'phase-1', value: initial });
  sleep(2400);

  console.log('[3/6] 真实鼠标拖动到左边缘');
  const found = await helper.send({ cmd: 'detect' });
  if (!found.fab) throw new Error('画面里没找到悬浮按钮');
  const fromX = Math.round(found.fab.cx);
  const fromY = Math.round(found.fab.cy);
  const toX = Math.round(originX + FAB_LEFT_CENTER.x);
  const drag = await helper.send({ cmd: 'drag', x0: fromX, y0: fromY, x1: toX, y1: fromY, ms: 2200, steps: 30 });
  const dragged = { from: [fromX, fromY], to: [toX, fromY], dx: toX - fromX, ...drag };
  console.log('    ', JSON.stringify(dragged));

  sleep(900);
  const snapped = readState();
  await helper.send({ cmd: 'mark', name: 'phase-3', value: snapped });
  console.log('    吸附后', JSON.stringify(snapped));
  if (snapped.edge !== 'left') throw new Error('松手后没有吸附到左边缘：' + JSON.stringify(snapped));

  console.log('[4/6] 点底部 tabBar 切到活动页');
  sleep(700);
  const click = await helper.send({ cmd: 'click', x: Math.round(originX + TAB_EVENTS.x), y: Math.round(originY + TAB_EVENTS.y) });
  sleep(1100);
  const switched = readState();
  await helper.send({ cmd: 'mark', name: 'phase-4', value: switched });
  console.log('    切页后', JSON.stringify(switched));
  if (switched.route === snapped.route) throw new Error('页面没有切换：' + JSON.stringify(switched));
  sleep(2400);

  console.log('[5/6] 停止抓屏并统计帧');
  const stopped = await helper.send({ cmd: 'stop' });
  helper.child.stdin.end();
  const manifest = JSON.parse(readFileSync(stopped.manifest, 'utf8'));
  const frames = manifest.frames;
  if (frames.length < 30) throw new Error('帧数太少：' + frames.length);
  const span = (frames[frames.length - 1].t - frames[0].t) / 1000;
  const effectiveFps = (frames.length - 1) / span;
  const total = frames[frames.length - 1].t / 1000;

  const marks = manifest.marks;
  const dragStart = dragged.t_start / 1000;
  const dragEnd = dragged.t_end / 1000;
  const pageAt = click.t / 1000;

  const round1 = (value) => Number(Number(value).toFixed(1));
  const caption = {
    title: '管家悬浮入口 · 拖动吸附与跨页保持',
    lines: [
      { from: 0, to: dragStart, head: '1/4 初始位置', body: 'edge=' + initial.edge + ' inset=' + initial.inset + 'px', foot: 'page=' + initial.route },
      { from: dragStart, to: dragEnd, head: '2/4 鼠标拖动中', body: 'dx=' + dragged.dx + 'px  位置连续变化', foot: 'page=' + initial.route },
      { from: dragEnd, to: pageAt, head: '3/4 松手吸附最近边缘', body: 'edge=' + snapped.edge + ' inset=' + snapped.inset + 'px', foot: 'page=' + snapped.route },
      { from: pageAt, to: total + 1, head: '4/4 切换页面后保持', body: 'edge=' + switched.edge + ' inset=' + switched.inset + 'px', foot: 'page=' + switched.route },
    ],
  };

  console.log('[6/6] 合成 mp4 与 webm');
  const font = 'C\\:/Windows/Fonts/msyh.ttc';
  const filters = ['scale=780:-2', 'pad=780:1968:0:280:color=0x0f1620'];
  filters.push("drawtext=fontfile='" + font + "':text='" + caption.title + "':fontcolor=0xf5f8ff:fontsize=40:x=(w-text_w)/2:y=70");
  filters.push("drawtext=fontfile='" + font + "':text='微信开发者工具模拟器实拍 逐帧抓屏':fontcolor=0x8fa6c4:fontsize=26:x=(w-text_w)/2:y=140");
  caption.lines.forEach((line) => {
    const enable = "enable='between(t," + line.from.toFixed(3) + "," + line.to.toFixed(3) + ")'";
    const text = (value, size, y, color) =>
      "drawtext=fontfile='" + font + "':text='" + value + "':fontcolor=" + color + ':fontsize=' + size + ':x=36:y=' + y + ':' + enable;
    filters.push(text(line.head, 30, 178, '0xffe08a'));
    filters.push(text(line.body, 26, 216, '0xfff4d0'));
    filters.push(text(line.foot, 24, 246, '0x9fd8ff'));
  });

  const inputArgs = ['-y', '-framerate', effectiveFps.toFixed(4), '-i', path.join(framesDir, 'frame-%05d.jpg')];
  const mp4 = path.join(outDir, 'fab-drag-snap-page-switch.mp4');
  const webm = path.join(outDir, 'fab-drag-snap-page-switch.webm');

  const encode = (target, codecArgs) => {
    execFileSync(ffmpeg, [...inputArgs, '-vf', filters.join(','), ...codecArgs, '-r', String(fps), target], { stdio: 'inherit', windowsHide: true });
  };
  encode(mp4, ['-c:v', 'libx264', '-preset', 'medium', '-crf', '26', '-pix_fmt', 'yuv420p', '-movflags', '+faststart']);
  encode(webm, ['-c:v', 'libvpx-vp9', '-crf', '36', '-b:v', '0', '-row-mt', '1', '-pix_fmt', 'yuv420p', '-cpu-used', '2']);

  const summary = {
    generatedAt: new Date().toISOString(),
    capture: {
      tool: 'scripts/fab-video-capture.py（mss 逐帧抓屏 + Windows SendInput 真实鼠标事件）',
      window: windowTitle,
      crop: CROP,
      requestedFps: fps,
      frames: frames.length,
      captureSpanSeconds: round1(span),
      effectiveFps: Number(effectiveFps.toFixed(3)),
    },
    phases: {
      initial: { edge: initial.edge, inset: initial.inset, bottom: initial.bottom, page: initial.route },
      drag: { from: dragged.from, to: dragged.to, dxPx: dragged.dx, startedAtMs: round1(dragged.t_start), endedAtMs: round1(dragged.t_end) },
      snapped: { edge: snapped.edge, inset: snapped.inset, page: snapped.route },
      switched: { edge: switched.edge, inset: switched.inset, page: switched.route, clickedAtMs: round1(click.t) },
    },
    outputs: {},
  };
  for (const [name, file] of [['mp4', mp4], ['webm', webm]]) {
    const info = probeDuration(file);
    summary.outputs[name] = {
      file: path.basename(file),
      bytes: statSync(file).size,
      durationSeconds: Number(info.duration.toFixed(2)),
      width: info.width,
      height: info.height,
      fps: info.fps,
      frames: info.frames,
      sha256: sha256(file),
    };
  }
  writeFileSync(path.join(outDir, 'fab-video-run.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error) => {
  console.error('录制失败：', error && error.message ? error.message : error);
  process.exitCode = 1;
});
