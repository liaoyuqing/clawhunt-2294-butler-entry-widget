// 管家对话页（排除名单第 1 类）：页面不接入 butlerFabBehavior，也不放 <butler-fab>。
// 入口参数由 <butler-fab> 点击时传入：entry_page 表示来源页面，ctx 表示来源页面的业务 id。
Page({
    data: {
        entryPage: '',
        contextId: '',
        lastUserText: '这个活动适合什么规模的企业参加？',
        lastAnswer: '该活动按行业分组，每组 4 至 6 家企业，适合 20 至 200 人的会员企业。',
    },
    onLoad(query) {
        // 参数来自悬浮入口：pages/butler/chat?entry_page=<page>&ctx=<id>
        this.setData({
            entryPage: query.entry_page ? decodeURIComponent(query.entry_page) : '',
            contextId: query.ctx ? decodeURIComponent(query.ctx) : '',
        });
    },
});
