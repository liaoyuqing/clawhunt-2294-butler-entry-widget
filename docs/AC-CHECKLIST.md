# 验收自查表

逐条对照，证据文件都在 docs/evidence/ 下，复跑方式见 README 的「逐条验收证据」一节。

平台可能只读文本，所以另有一份现算的纯文本状态表 docs/checks/ac-states.log（npm run states 生成，字段为 AC、状态项、期望值、实测值、证据文件、结论，当前 13 行全部 PASS）。

| 编号 | 验收点 | 证据文件 |
| --- | --- | --- |
| AC1 | 接入检查脚本扫描 app.json 全部页面，未接入且不在排除名单的数量为 0 | docs/evidence/adoption-check 输出（npm run check:pages 的 SUMMARY）、tests/adoption-check.test.ts |
| AC2 | 拖动松手吸附最近边缘，位置写本地缓存并跨页面保持 | **录屏 docs/evidence/fab-drag-snap-page-switch.mp4**（780×1968、12.73s、15fps、191 帧，同源 webm；逐段实测值见 fab-video-run.json，重录命令 npm run record:video）；probe-01-default-position.json、probe-02-snap-left.json、probe-03-cross-page.json、shot-01-default-position.jpg、shot-02-snap-left-edge.jpg、tests/snap-and-cache.test.ts |
| AC3 | 活动详情页点击跳转参数同时包含 entry_page 与活动 id | docs/evidence/probe-04-event-detail.json、shot-04-event-detail-jump.jpg、tests/jump-and-exclusion.test.ts |
| AC4 | 带底部报名栏的页面按钮不遮挡 | docs/evidence/probe-04-clearance.json、shot-05-signup-bar-clearance.jpg |
| AC5 | 四类排除页面不显示按钮 | docs/evidence/probe-06-excluded-pages.json、shot-07/08/09 三张排除页截图、tests/jump-and-exclusion.test.ts |
