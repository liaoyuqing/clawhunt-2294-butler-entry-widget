exports.markAppShow = markAppShow;
exports.readUnreadOnce = readUnreadOnce;
exports.getCachedUnread = getCachedUnread;
exports.__resetUnreadState = __resetUnreadState;
exports.normalizeUnread = normalizeUnread;
const butler_fab_1 = require("../config/butler-fab");
const butler_session_1 = require("./butler-session");
let appShownAt = 0;
let lastRequestAt = 0;
let inflight = null;
let cached = { ok: false, unread: 0, source: 'mock', reason: 'pending' };
const REQUEST_TIMEOUT_MS = 8000;
function getWx() {
    return globalThis.wx || {};
}
function readAppMeta() {
    try {
        // app-meta.json 由 scripts/build.mjs 生成；缺失时按 mock 处理（离线可跑）。
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const meta = require('../app-meta.json');
        return { apiBase: String(meta.apiBase || ''), useMock: meta.useMock !== false };
    }
    catch (err) {
        return { apiBase: '', useMock: true };
    }
}
/** 由 App.onShow 调用：记录前台时刻，用于“每次回到前台最多一次”的判定 */
function markAppShow(now = Date.now()) {
    appShownAt = now;
}
/** wx.request 不可用（单元测试 / 非小程序环境）时返回 mock 结论，方便纯逻辑测试 */
function requestUnread() {
    const wxApi = getWx();
    if (typeof wxApi.request !== 'function') {
        return Promise.resolve({ ok: true, unread: 0, source: 'mock' });
    }
    const meta = readAppMeta();
    const source = meta.useMock || !meta.apiBase ? 'mock' : 'remote';
    const url = (meta.apiBase || 'mock://local') + butler_fab_1.FAB_CONFIG.unreadEndpoint;
    const token = (0, butler_session_1.readSessionToken)();
    return new Promise((resolve) => {
        wxApi.request?.({
            url,
            method: 'GET',
            timeout: REQUEST_TIMEOUT_MS,
            header: token ? { authorization: 'Bearer ' + token } : {},
            success: (res) => {
                const status = Number(res && res.statusCode);
                if (status >= 200 && status < 300)
                    resolve({ ok: true, unread: normalizeUnread(res.data), source });
                else
                    resolve({ ok: false, unread: 0, source, reason: 'http_' + status });
            },
            fail: (err) => resolve({ ok: false, unread: 0, source, reason: err && err.errMsg ? err.errMsg : 'request_failed' }),
        });
    });
}
/**
 * 回到前台后调用一次未读接口。
 * onLaunch 与紧随其后的 onShow 属于同一次前台周期：复用同一个请求/结果，页面里再调用不会重复发。
 * 从小程序后台切回（又一次 onShow）会重新发一次。
 */
function readUnreadOnce(options = {}) {
    const now = options.now ?? Date.now();
    const sameForegroundCycle = appShownAt > 0 && lastRequestAt >= appShownAt;
    if (!options.force && sameForegroundCycle) {
        return inflight || Promise.resolve(cached);
    }
    lastRequestAt = now;
    inflight = requestUnread().then((outcome) => {
        inflight = null;
        cached = outcome;
        if (typeof getWx().emit === 'function')
            getWx().emit?.('butlerUnreadUpdated', outcome);
        return outcome;
    });
    return inflight;
}
function getCachedUnread() {
    return cached;
}
/** 仅测试用：重置模块级状态 */
function __resetUnreadState() {
    appShownAt = 0;
    lastRequestAt = 0;
    inflight = null;
    cached = { ok: false, unread: 0, source: 'mock', reason: 'pending' };
}
function normalizeUnread(body) {
    const record = body && typeof body === 'object' ? body : {};
    const data = record.data && typeof record.data === 'object' ? record.data : record;
    const raw = data.unread;
    const num = Number(raw);
    return Number.isFinite(num) && num > 0 ? Math.floor(num) : 0;
}
