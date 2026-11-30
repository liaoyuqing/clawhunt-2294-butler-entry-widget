/**
 * 页面上下文：点击管家悬浮按钮时，页面通过 getButlerContext() 只回传一个 id
 * （例如活动详情页回传 activityId），组件据此拼出 pages/butler/chat?entry_page=<page>&ctx=<id>。
 */
export interface ButlerContextPayload {
  /** 当前业务实体的 id；没有实体上下文的页面返回空串 */
  id: string;
}

/**
 * entry_page 白名单校验：只接受小程序内部页面路径，形如 pages/<段>(/<段>)*，段只允许
 * 字母、数字、下划线与连字符。任何站外地址、双斜杠、.. 回溯、空白或非法字符都退化为空串，
 * 保证拼接结果永远是小程序内部路由，不会被当成外部跳转或被注入额外查询参数。
 */
export function sanitizeEntryPage(input: unknown): string {
  const raw = String(input == null ? '' : input).replace(/^\/+/, '');
  const INTERNAL_PATH = /^pages\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/;
  return INTERNAL_PATH.test(raw) ? raw : '';
}

/** 对话页路由（拼地址与断言只引用这一处） */
export const BUTLER_CHAT_ROUTE = 'pages/butler/chat';

/** 页面没有实体上下文时，ctx 用空串占位，保证 entry_page 与 ctx 两个参数始终成对出现 */
export const EMPTY_CTX = '';

/**
 * 拼对话页地址：pages/butler/chat?entry_page=<page>&ctx=<id>。
 * 两个参数都做 encodeURIComponent，页面路径里的斜杠会被编码成 %2F，
 * 对话页统一用 decodeURIComponent 还原，避免路径被当成多级 query 切坏。
 */
export function buildButlerChatUrl(entryPage: string, context: ButlerContextPayload | null | undefined): string {
  const page = sanitizeEntryPage(entryPage);
  const ctxId = context && typeof context.id === 'string' ? context.id.trim() : EMPTY_CTX;
  const query: string[] = ['entry_page=' + encodeURIComponent(page), 'ctx=' + encodeURIComponent(ctxId)];
  return BUTLER_CHAT_ROUTE + '?' + query.join('&');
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