var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
exports.FAB_PROBE_METHOD = void 0;
exports.setBehaviorsComparator = setBehaviorsComparator;
exports.injectFabBehavior = injectFabBehavior;
exports.__resetFabInjection = __resetFabInjection;
const butler_fab_behavior_1 = __importStar(require("./behaviors/butler-fab-behavior"));
/** 诊断入口的实现（顶层函数，便于在调试器里直接调用） */
function butlerFabProbe() {
    return (0, butler_fab_behavior_1.buildFabProbeSnapshot)(this);
}
let installed = false;
let sameBehaviors = (a, b) => a === b;
/** 仅测试用：替换“两个 Behavior 是否相同”的判定（线上按引用比较） */
function setBehaviorsComparator(fn) {
    sameBehaviors = fn || ((a, b) => a === b);
}
function mergeBehaviors(options) {
    const existing = Array.isArray(options.behaviors) ? options.behaviors : [];
    if (existing.some((item) => sameBehaviors(item, butler_fab_behavior_1.default)))
        return options;
    return { ...options, behaviors: [butler_fab_behavior_1.default, ...existing] };
}
/** 诊断入口名：自动化脚本通过它一次拿到页面与组件状态（只读） */
exports.FAB_PROBE_METHOD = '__butlerFabProbe';
function withProbe(options) {
    const merged = mergeBehaviors(options || {});
    if (typeof merged[exports.FAB_PROBE_METHOD] === 'function')
        return merged;
    return { ...merged, [exports.FAB_PROBE_METHOD]: butlerFabProbe };
}
function injectFabBehavior() {
    if (installed)
        return;
    const g = globalThis;
    if (typeof g.Page !== 'function')
        return;
    const rawPage = g.Page;
    g.Page = function pageWithButlerFab(options) {
        return rawPage.call(this, withProbe(options || {}));
    };
    // 调试器 / 自动化脚本可以直接 getApp().__butlerInjected 判断注入是否生效
    g.__butlerPageWrapped = true;
    installed = true;
}
/** 仅测试用：还原 Page 构造器 */
function __resetFabInjection() {
    installed = false;
    sameBehaviors = (a, b) => a === b;
}
