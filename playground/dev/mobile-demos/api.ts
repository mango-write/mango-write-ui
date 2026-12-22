import type {
  MpActionSheetProps,
  MpBackButtonProps,
  MpButtonProps,
  MpCellGroupProps,
  MpCellProps,
  MpComposerProps,
  MpEmptyProps,
  MpFilterChipProps,
  MpInputProps,
  MpPageHeaderProps,
  MpSearchBarProps,
  MpSelectSheetProps,
  MpSheetProps,
  MpTabBarProps,
} from "@mango-write/ui-mp";
import type { MpApiRow } from "../kit/MpDocPage.vue";

type MpApiName<Props> = keyof Props | `#${string}` | "search" | "select" | "submit";

function props<Props>(rows: readonly (MpApiRow & { name: MpApiName<Props> })[]): readonly MpApiRow[] {
  return rows;
}

const button = props<MpButtonProps>([
  { name: "label", type: "string", description: { zh: "按钮文本，也可使用默认插槽。", en: "Button text, or use the default slot." } },
  { name: "size", type: '"sm" | "md" | "lg"', defaultValue: '"md"', description: { zh: "36 / 44 / 48px 交互尺寸。", en: "36 / 44 / 48px interactive sizes." } },
  { name: "variant", type: '"filled" | "tinted" | "outlined" | "text"', defaultValue: '"filled"', description: { zh: "与桌面端一致的动作视觉变体。", en: "Visual variant aligned with desktop Button." } },
  { name: "severity", type: '"primary" | "secondary" | "danger" | "contrast" | "info" | "success" | "warn"', defaultValue: '"primary"', description: { zh: "与桌面端一致的动作语义（状态色自动退为 tinted）。", en: "Action severity aligned with desktop Button." } },
  { name: "fluid", type: "boolean", defaultValue: "false", description: { zh: "撑满父容器宽度（兼容旧名 block）。", en: "Expands to 100% width (compatible with legacy block)." } },
  { name: "loading", type: "boolean", defaultValue: "false", description: { zh: "显示矢量加载图标并阻断重复动作。", en: "Shows a vector spinner and blocks repeat actions." } },
]);

export const mobileApi = {
  installation: [
    { name: "theme", type: '"light" | "dark" | "system"', defaultValue: '"light"', description: { zh: "主题偏好与解析后的作用域。", en: "Theme preference and resolved scope." } },
    { name: "MpIcon.name", type: "MpIconName", description: { zh: "统一矢量图标名称，不使用 Unicode 模拟。", en: "Unified vector icon name; never Unicode substitutes." } },
  ],
  navbar: [
    ...props<MpBackButtonProps>([
      { name: "ariaLabel", type: "string", defaultValue: '"返回"', description: { zh: "沉浸式二级页左上角 44×44px 霜面返回圆钮的无障碍名称。", en: "Accessible label for the top-left 44×44px frost back button on custom-nav pages." } },
      { name: "contained", type: "boolean", defaultValue: "false", description: { zh: "在预览容器内使用绝对定位。", en: "Uses absolute positioning inside a preview container." } },
    ]),
    ...props<MpPageHeaderProps>([
      { name: "capsuleSafe", type: "boolean", defaultValue: "false", description: { zh: "沉浸式页为左上返回圆钮与右上微信系统胶囊预留顶部净空。", en: "Reserves top clearance for MpBackButton and the native WeChat capsule." } },
      { name: "#eyebrow", type: "slot", description: { zh: "标题上方的空间切换或上下文胶囊插槽。", en: "Context or space-switcher chip slot above the title." } },
    ]),
    { name: "MpPageHeader.hasEyebrow / hasTrailing", type: "boolean", defaultValue: "undefined", description: { zh: "微信小程序条件具名插槽显式开关（覆盖静态 $slots 判空）。", en: "Explicit boolean flags for conditional #eyebrow / #trailing slots in mp-weixin." } },
    ...props<MpTabBarProps>([
      { name: "items", type: "readonly MpTabBarItem[]", description: { zh: "一级目的地、矢量图标与可选通知计数。", en: "Destinations, vector icons, and optional notification counts." } },
      { name: "collapsed", type: "boolean", defaultValue: "false", description: { zh: "收折为左侧 56×56px 霜面圆钮，释放同轨空间给 #composer。", en: "Collapses into a 56×56px frost orb on the left, yielding the rail to #composer." } },
      { name: "hasAction", type: "boolean", defaultValue: "undefined", description: { zh: "条件挂载 #action 插槽时的运行时布尔开关。", en: "Runtime boolean flag when #action is mounted conditionally." } },
      { name: "hasComposer", type: "boolean", defaultValue: "undefined", description: { zh: "条件挂载 #composer 插槽时的运行时布尔开关。", en: "Runtime boolean flag when #composer is mounted conditionally." } },
      { name: "#action", type: "slot", description: { zh: "未收折时右侧同轨并排的主操作圆钮或胶囊插槽。", en: "Trailing primary action orb/pill on the same bottom rail when expanded." } },
      { name: "#composer", type: "slot", description: { zh: "收折态右侧同轨展开的内联输入器插槽。", en: "Inline composer occupying the rail when collapsed." } },
    ]),
  ],
  cell: [
    ...props<MpCellGroupProps>([
      { name: "grouped", type: "boolean", defaultValue: "true", description: { zh: "默认以 20px 圆角纸卡（--bg-raised）承载列表行。", en: "Renders rows inside a 20px rounded paper card (--bg-raised) by default." } },
      { name: "flush", type: "boolean", defaultValue: "false", description: { zh: "切换为无边框半透明叠层行，专供厚霜抽屉（如 MpSelectSheet）内嵌列表使用。", en: "Switches to borderless translucent rows for thick-frost sheets like MpSelectSheet." } },
    ]),
    ...props<MpCellProps>([
      { name: "title", type: "string", description: { zh: "完整内容标题，不与时间争夺横向轨道。", en: "Full content title, not squeezed against timestamps." } },
      { name: "subtitle", type: "string", description: { zh: "最多两行的摘要，长英文与 DOI 可断行。", en: "Two-line summary with wrapping for English and DOIs." } },
      { name: "clickable", type: "boolean", defaultValue: "false", description: { zh: "启用按钮角色与键盘操作。", en: "Enables button semantics and keyboard actions." } },
      { name: "selectable", type: "boolean", defaultValue: "false", description: { zh: "使用 option 与 aria-selected 选择语义。", en: "Uses option and aria-selected semantics." } },
    ]),
    { name: "MpCellGroup.hasHeader / hasFooter", type: "boolean", defaultValue: "undefined", description: { zh: "条件具名插槽（#header / #footer）的运行时布尔开关，避免 mp-weixin 静态占位。", en: "Runtime boolean flags for conditional #header / #footer slots in mp-weixin." } },
    { name: "MpCell.hasLead / hasMeta / hasEnd", type: "boolean", defaultValue: "undefined", description: { zh: "条件具名插槽（#lead / #meta / #end）的运行时布尔开关。", en: "Runtime boolean flags for conditional #lead / #meta / #end slots." } },
  ],
  button,
  input: [
    ...props<MpInputProps>([
      { name: "modelValue", type: "string", defaultValue: '""', description: { zh: "单行绑定值，支持组合输入与微信软键盘 @confirm 提交。", en: "Single-line value with IME composition support and WeChat @confirm handling." } },
      { name: "clearable", type: "boolean", defaultValue: "false", description: { zh: "非空且可编辑时显示真实清空动作。", en: "Shows a working clear action when editable and non-empty." } },
    ]),
    { name: "MpInput / MpTextarea.readonly", type: "boolean", defaultValue: "false", description: { zh: "只读态使用 --control-bg-readonly 并阻断写入，保留可聚焦可读。", en: "Readonly state applies --control-bg-readonly and blocks writes while keeping content readable." } },
    ...props<MpSearchBarProps>([
      { name: "clearable", type: "boolean", defaultValue: "true", description: { zh: "控制搜索清空按钮。", en: "Controls the search clear button." } },
      { name: "search", type: "(value: string) => void", description: { zh: "回车或微信软键盘确认键（@confirm）且非组合输入时去重提交搜索。", en: "Emits deduplicated search on Enter or WeChat @confirm outside composition." } },
    ]),
  ],
  filters: props<MpFilterChipProps>([
    { name: "selected", type: "boolean", defaultValue: "false", description: { zh: "选择状态，同步 aria-pressed。", en: "Selected state synchronized with aria-pressed." } },
    { name: "disabled", type: "boolean", defaultValue: "false", description: { zh: "禁用并阻止点击。", en: "Disables interaction." } },
  ]),
  empty: [
    ...props<MpEmptyProps>([
      { name: "status", type: '"empty" | "error"', defaultValue: '"empty"', description: { zh: "空数据或错误恢复；加载使用 MpLoading。", en: "Empty or error recovery; use MpLoading for loading." } },
      { name: "#action", type: "slot", description: { zh: "真实渲染的下一步动作。", en: "A rendered next action." } },
    ]),
    { name: "hasAction", type: "boolean", defaultValue: "undefined", description: { zh: "条件挂载 #action 插槽时的运行时布尔开关（规避 mp-weixin 静态插槽占位）。", en: "Runtime boolean flag when #action is mounted conditionally in mp-weixin." } },
  ],
  sheet: [
    ...props<MpSheetProps>([
      { name: "open", type: "boolean", defaultValue: "false", description: { zh: "受控展开状态。", en: "Controlled open state." } },
      { name: "contained", type: "boolean", defaultValue: "false", description: { zh: "限制在相对定位预览容器内。", en: "Confines the sheet to a positioned preview." } },
    ]),
    { name: "MpSheet.hasHeader / hasFooter", type: "boolean", defaultValue: "undefined", description: { zh: "条件具名插槽（#header / #footer）的运行时布尔开关。", en: "Runtime boolean flags for conditional #header / #footer slots." } },
    ...props<MpSelectSheetProps>([
      { name: "modelValue", type: "unknown", description: { zh: "当前单选值，0、false 和空字符串均为合法值。", en: "Selected value; 0, false, and empty string are valid." } },
      { name: "options", type: "readonly unknown[]", description: { zh: "单选选项，支持 label/value/disabled 访问器。", en: "Options with label/value/disabled accessors." } },
    ]),
  ],
  "action-sheet": props<MpActionSheetProps>([
    { name: "options", type: "readonly MpActionSheetOption[]", description: { zh: "动作列表，支持 danger 与 disabled。", en: "Actions with danger and disabled states." } },
    { name: "select", type: "(option, value) => void", description: { zh: "选择动作后触发并关闭。", en: "Emits the selected action and closes." } },
  ]),
  feedback: [
    { name: "useMpConfirm().ask", type: "(options) => Promise<boolean>", description: { zh: "确认 true，其余关闭方式 false；支持 dismissableMask / closeOnEscape / defaultFocus。", en: "Resolves true on accept and false otherwise; honors dismissableMask, closeOnEscape, and defaultFocus." } },
    { name: "MpConfirmHost.service", type: "MpConfirmService", description: { zh: "可选显式确认服务，跨 uni-app 页面边界时与页面调用共用（默认经 globalThis 兜底）。", en: "Optional explicit confirm service shared across uni-app page boundaries (with globalThis fallback)." } },
    { name: "useMpNotify()", type: "info / success / warn / error", description: { zh: "单条最新通知，支持关闭与自动消失。", en: "Latest-only toast with close and timeout." } },
    { name: "MpToastHost.service", type: "MpNotifyService", description: { zh: "可选显式服务，跨 uni-app 页面边界时与页面通知共用。", en: "Optional explicit service shared with the page across uni-app boundaries." } },
    { name: "MpMessage.from", type: '"user" | "assistant"', description: { zh: "问答消息角色与排版。", en: "Message role and typography." } },
  ],
  patterns: props<MpComposerProps>([
    { name: "modelValue", type: "string", defaultValue: '""', description: { zh: "输入内容。", en: "Composer value." } },
    { name: "inline", type: "boolean", defaultValue: "false", description: { zh: "嵌入 MpTabBar #composer 同轨渲染，不外包独立固定底栏。", en: "Renders inline inside MpTabBar #composer without a standalone fixed wrapper." } },
    { name: "submit", type: "(value: string) => void", description: { zh: "非空时通过发送动作或 Enter 提交。", en: "Submits non-empty text via send or Enter." } },
    { name: "offsetBottom", type: "string", description: { zh: "独立挂载时的底部偏移。", en: "Bottom offset when mounted standalone." } },
  ]),
} as const;
