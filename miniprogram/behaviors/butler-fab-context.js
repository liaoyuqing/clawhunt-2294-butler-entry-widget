exports.LAST_CONTEXT_KEY = void 0;
exports.buildButlerChatUrl = buildButlerChatUrl;
exports.parseQuery = parseQuery;
function buildButlerChatUrl(entryPage, context) {
    const page = String(entryPage || '').replace(/^\/+/, '');
    const ctxId = context && typeof context.id === 'string' ? context.id.trim() : '';
    const query = ['entry_page=' + encodeURIComponent(page)];
    // ctx 为空时只传 entry_page，避免把字符串 "undefined" 传给对话页。
    if (ctxId)
        query.push('ctx=' + encodeURIComponent(ctxId));
    return 'pages/butler/chat?' + query.join('&');
}
/** 把 chat? 的查询串还原成对象，供单元测试与对话页复用 */
function parseQuery(query) {
    const out = {};
    if (!query)
        return out;
    const body = query.replace(/^\?/, '');
    body.split('&').forEach((pair) => {
        if (!pair)
            return;
        const idx = pair.indexOf('=');
        const key = idx === -1 ? pair : pair.slice(0, idx);
        const rawValue = idx === -1 ? '' : pair.slice(idx + 1);
        try {
            out[decodeURIComponent(key)] = decodeURIComponent(rawValue);
        }
        catch (err) {
            out[key] = rawValue;
        }
    });
    return out;
}
/** 页面本地缓存里记录的“上次带上下文进入对话页”的业务 id，用于对话页回显活动标题等 */
exports.LAST_CONTEXT_KEY = 'butler_last_context_id';
