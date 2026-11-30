exports.FAB_EXCLUSIONS = void 0;
exports.normalizePagePath = normalizePagePath;
exports.findExclusion = findExclusion;
exports.isExcludedPage = isExcludedPage;
exports.FAB_EXCLUSIONS = [
    { kind: '管家对话页', path: 'pages/butler/chat' },
    { kind: '隐私首次授权页', path: 'pages/auth/privacy' },
    { kind: '电子票页', path: 'pages/ticket/ticket' },
    { kind: '员工扫码页', path: 'pages/staff/scan' },
];
function normalizePagePath(input) {
    const cut = input.split('?')[0];
    const trimmed = cut.replace(/^\/+/, '').replace(/\/+$/, '');
    return trimmed.replace(/\.(html|wxml|js|ts)$/, '');
}
function findExclusion(pagePath) {
    const target = normalizePagePath(pagePath);
    return exports.FAB_EXCLUSIONS.find((item) => item.path === target) || null;
}
function isExcludedPage(pagePath) {
    return findExclusion(pagePath) !== null;
}
