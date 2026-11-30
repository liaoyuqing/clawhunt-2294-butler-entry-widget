# 构建产物目录

`npm run build`（scripts/build.mjs）把所有 TypeScript 转成 CommonJS 的 .js，并生成：

- 每个页面的页面级 .json：`usingComponents: {"butler-fab": "/components/butler-fab/butler-fab"}`
- `app-meta.json`：编译期注入的接口基址与 mock 开关（`BUTLER_API_BASE` 为空即 mock）
- `app-mock.js`：`wx.request` 的本地拦截层，回填 `/api/mini/butler/unread` 的 mock 响应

产物已在仓库中，开发者工具导入 `miniprogram/` 目录即可运行；改源码后重跑 `npm run build`。
