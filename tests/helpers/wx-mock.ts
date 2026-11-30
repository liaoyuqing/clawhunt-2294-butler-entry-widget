/** 小程序运行时的最小替身：storage / 窗口信息 / 跳转 / 请求，用于把 Behavior 放进 Node 里跑 */
export interface WxMockOptions {
  windowWidth?: number;
  windowHeight?: number;
  storage?: Record<string, string>;
  unread?: number;
}

export interface WxMock {
  storage: Record<string, string>;
  calls: {
    navigateTo: string[];
    redirectTo: string[];
    request: { url: string; header: Record<string, string> }[];
  };
  wx: any;
}

export function installWxMock(options: WxMockOptions = {}): WxMock {
  const storage: Record<string, string> = { ...(options.storage || {}) };
  const calls: WxMock['calls'] = { navigateTo: [], redirectTo: [], request: [] };
  const wx = {
    getStorageSync(key: string) {
      return storage[key] ?? '';
    },
    setStorageSync(key: string, value: string) {
      storage[key] = value;
    },
    removeStorageSync(key: string) {
      delete storage[key];
    },
    getWindowInfo() {
      return {
        windowWidth: options.windowWidth ?? 375,
        windowHeight: options.windowHeight ?? 667,
        statusBarHeight: 20,
        safeArea: { top: 20, bottom: (options.windowHeight ?? 667) - 34, width: options.windowWidth ?? 375, height: (options.windowHeight ?? 667) - 54 },
      };
    },
    navigateTo(arg: { url: string }) {
      calls.navigateTo.push(arg.url);
    },
    redirectTo(arg: { url: string }) {
      calls.redirectTo.push(arg.url);
    },
    request(arg: { url: string; header?: Record<string, string>; success?: (res: unknown) => void }) {
      calls.request.push({ url: arg.url, header: arg.header || {} });
      if (arg.success) arg.success({ statusCode: 200, data: { data: { unread: options.unread ?? 0 } } });
    },
  };
  (globalThis as any).wx = wx;
  return { storage, calls, wx };
}

export interface PageLike {
  route: string;
  properties: Record<string, unknown>;
  data: Record<string, any>;
  setData(patch: Record<string, any>): void;
  [key: string]: any;
}

/** 把 Behavior 声明实例化到一个假页面对象上（页面方法优先，缺省走 Behavior 默认实现） */
export function createPage(def: any, route: string, properties: Record<string, unknown> = {}): PageLike {
  const page: PageLike = {
    route,
    properties: { bottomOffset: 0, ...properties },
    data: JSON.parse(JSON.stringify(def.data || {})),
    setData(patch: Record<string, any>) {
      for (const key of Object.keys(patch)) {
        if (key.indexOf('.') === -1) {
          page.data[key] = patch[key];
        } else {
          const parts = key.split('.');
          let cursor: any = page.data;
          for (let i = 0; i < parts.length - 1; i += 1) {
            cursor[parts[i]] = cursor[parts[i]] || {};
            cursor = cursor[parts[i]];
          }
          cursor[parts[parts.length - 1]] = patch[key];
        }
      }
    },
  };
  for (const [name, fn] of Object.entries(def.methods || {})) {
    page[name] = (fn as Function).bind(page);
  }
  return page;
}
