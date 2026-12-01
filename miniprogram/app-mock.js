// 本地 mock 拦截层（交付随工程入库，不是构建产物；scripts/clean.mjs 不会删它）。
// 未联调阶段把 /api/mini/butler/unread 的响应在本地回填，小程序回到前台的那一次请求不出网。
// 对接网关时：构建前设置环境变量 BUTLER_API_BASE，app-meta.json 的 useMock 变 false，
// build.mjs 不再把本文件挂到 app.js 顶部，请求直接走 wx.request。
var MOCK_RESPONSES = {
  '/api/mini/butler/unread': { statusCode: 200, data: { data: { unread: 2 } } }
};

function installRequestMock() {
  if (typeof wx === 'undefined' || typeof wx.request !== 'function') return;
  if (wx.__butlerFabMockInstalled) return;
  wx.__butlerFabMockInstalled = true;
  wx.__butlerFabMockHits = 0;
  var rawRequest = wx.request;
  wx.request = function (options) {
    var opts = options || {};
    var url = String(opts.url || '');
    var match = null;
    for (var key in MOCK_RESPONSES) {
      if (url.indexOf(key) >= 0) { match = key; break; }
    }
    if (!match) return rawRequest.call(wx, opts);
    // 用定时器模拟一次异步网络往返，回调语义与真实 wx.request 一致
    wx.__butlerFabMockHits += 1;
    var timer = setTimeout(function () {
      var mock = MOCK_RESPONSES[match];
      if (typeof opts.success === 'function') opts.success({ statusCode: mock.statusCode, data: mock.data, header: {} });
      if (typeof opts.complete === 'function') opts.complete();
    }, 30);
    return {
      abort: function () {
        clearTimeout(timer);
        if (typeof opts.fail === 'function') opts.fail({ errMsg: 'request:fail abort' });
      }
    };
  };
}

installRequestMock();
