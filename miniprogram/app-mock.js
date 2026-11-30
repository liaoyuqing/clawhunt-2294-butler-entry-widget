// 由 scripts/build.mjs 复制的 mock 拦截层：未联调时本地回填未读接口响应，不发起网络请求。
var MOCK_RESPONSES = {
  '/api/mini/butler/unread': { statusCode: 200, data: { data: { unread: 2 } } }
};

function installRequestMock() {
  if (typeof wx === 'undefined' || typeof wx.request !== 'function') return;
  var rawRequest = wx.request;
  var pending = [];
  wx.request = function (options) {
    var opts = options || {};
    var match = null;
    var path = String(opts.url || '');
    for (var key in MOCK_RESPONSES) {
      if (path.indexOf(key) >= 0) { match = key; break; }
    }
    if (!match) return rawRequest.call(wx, opts);
    pending.push({ options: opts, key: match });
    // 下一轮事件循环回填，模拟异步网络
    setTimeout(function () {
      var item = pending.shift();
      if (!item) return;
      var mock = MOCK_RESPONSES[item.key];
      if (typeof item.options.success === 'function') item.options.success(mock);
    }, 30);
    return { abort: function () {} };
  };
}

installRequestMock();
