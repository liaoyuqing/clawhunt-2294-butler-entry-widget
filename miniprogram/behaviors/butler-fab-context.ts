/**
 * 页面上下文：点击管家悬浮按钮时，页面通过 getButlerContext() 只回传一个 id
 * （例如活动详情页回传 activityId），组件据此拼出 pages/butler/chat?entry_page=<page>&ctx=<id>。
 */
export interface ButlerContextPayload {
  /** 当前业务实体的 id；没有实体上下文的页面返回空串 */
  id: string;
}

export function buildButlerChatUrl(entryPage: string, context: ButlerContextPayload | null | undefined): string {
  const page = String(entryPage || '').replace(/^\/+/, '');
  const ctxId = context && typeof context.id === 'string' ? context.id.trim() : '';
  const query: string[] = ['entry_page=' + encodeURIComponent(page)];
  // ctx 为空时只传 entry_page，避免把字符串 "undefined" 传给对话页。
  if (ctxId) query.push('ctx=' + encodeURIComponent(ctxId));
  return 'pages/butler/chat?' + query.join('&');
}

/** 把 chat? 的查询串还原成对象，供单元测试与对话页复用 */
export function parseQuery(query: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!query) return out;
  const body = query.replace(/^\?/, '');
  body.split('&').forEach((pair) => {
    if (!pair) return;
    const idx = pair.indexOf('=');
    const key = idx === -1 ? pair : pair.slice(0, idx);
    const rawValue = idx === -1 ? '' : pair.slice(idx + 1);
    try {
      out[decodeURIComponent(key)] = decodeURIComponent(rawValue);
    } catch (err) {
      out[key] = rawValue;
    }
  });
  return out;
}

/** 页面本地缓存里记录的“上次带上下文进入对话页”的业务 id，用于对话页回显活动标题等 */
export const LAST_CONTEXT_KEY = 'butler_last_context_id';
