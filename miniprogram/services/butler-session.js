exports.readSessionToken = readSessionToken;
/**
 * 会话令牌只从本地缓存读取（由登录/授权工单写入），代码里不出现任何硬编码凭据。
 * 未联调时返回空串，mock 模式不校验令牌。
 */
function readSessionToken() {
    const wxApi = globalThis.wx;
    if (!wxApi || typeof wxApi.getStorageSync !== 'function')
        return '';
    try {
        return String(wxApi.getStorageSync('member_access_token') || '');
    }
    catch (err) {
        return '';
    }
}
