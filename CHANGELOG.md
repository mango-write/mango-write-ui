# 更新日志

参照 Keep a Changelog 组织;版本号以 `package.json` 为准。组件库当前处于 0.x,接口在 1.0 前可能有小幅调整。

## 0.3.2

### 修复

- **SelectButton 缩放容器内默认右侧选中偏移**：`attachRailLens` 改用不受父级 `transform: scale()` 影响的无缩放布局坐标（`offsetLeft`/`offsetTop`/`offsetWidth`/`offsetHeight` + `clientLeft`/`clientTop`），修复挂载在带入场缩放动画的 `Dialog` / `Popover` 中且默认选中右侧选项时液态玻璃胶囊偏左留白的问题。
- **深色模式霜面顶栏刺眼白框**：`frost-core` 深色态描边对齐 `var.css` 暖墨发丝线（10% 区间），`frost-engine` 下调深色态全边 `uBezelShine` 并在 `.mw-site-header` 等贴边全宽顶栏上关闭四边白框、仅保留底部 `--border-subtle` 发丝线，消除深色下 `.dev-topbar.mw-frost` 与 `.mw-site-header` 的白色外框。

## 0.3.1

### 修复

- **SelectButton 全程液态玻璃与切换稳定性**：静止态与切换态统一由 WebGL2 液态玻璃胶囊承接（支持 iOS 26 对角弧面高光、落位微光、按住/拖拽萌发透镜 `bud` 与深色主题 `--mw-select-button-thumb` 适配）；修复 `border-box` 偏移与负过冲导致的切换下沉弹跳，并保持透镜位于原生 DOM 文字下方彻底消除动画结尾文字粗细跳动。
- **Slider 全模式液态玻璃与双端层级修复**：`attachSliderLens` 扩展支持单柄/双端（`range`）及水平/纵向（`vertical`）全四种模式，固定双端左柄画布层级在轨道之上避免被进度条遮挡；同步补齐 Vue `Slider` 指针拖动步长吸附（`snapToStep`）与 React 端行为一致。
- **ToggleSwitch / Checkbox / RadioButton 精度与校验态修复**：扣减 `clientLeft`/`clientTop` 消除 `1px` 边框控件画布偏心；修复 `liquid` 档下未选中态 `data-invalid` 红框丢失；收束 `computePressedLens` 负过冲并优化静止态珠光质感与未选边框清晰度；`liquid` 档就绪时跳过隐藏 DOM 手柄的冗余 `rAF` 弹簧循环。
- **HoverCard、SiteHeader 下拉与 TabList 纵向对齐**：对齐 Vue / React 两端 `HoverCard` 为厚霜配置（`mw-frost mw-frost--thick` + `variant: "thick"`）；`SiteHeader` 桌面下拉面板升级为厚霜材质；`TabList` 纵向指示条扣除 `inset-block` 与 CSS 降级态保持高度一致。

## 0.3.0

### 新增

- **WebGL2 液态玻璃霜与三级降级运行时**：在 `@mango-write/ui-core` 新增无头状态机（`frost-core`、`lens-core`、`motion-core`）与共享 WebGL2 运行时（`runtime/*`），高端桌面端默认呈现边缘光学折射与磨砂模糊，低性能设备 / 无 WebGL2 / 小程序端自动无缝降级为轻量 CSS 霜或实底，并支持全局 `--frost-opacity` 与 `clear | balanced | tinted` 三档预设。
- **统一动效原语（`Reveal` / `Swap`）与组件接入**：`@mango-write/ui-vue` 与 `@mango-write/ui-react` 同步新增 `Reveal` / `Swap` 弹簧过渡组件与 `frost` / `motion` 运行时绑定，全量浮层、选择器、表单与站点组件统一接入新霜面与弹簧动效。
- **小程序端主题与霜面同步**：`@mango-write/ui-mp` 的 `MpThemeProvider` 与 WXSS Token 管线同步支持全局霜面预设与主题色阶。

## 0.2.0

### 新增

- **平级四包 Monorepo 架构**：将组件库重整为 `@mango-write/ui-core`、`@mango-write/ui-vue`、`@mango-write/ui-react` 与 `@mango-write/ui-mp` 四个独立子包，共享统一的「纸与霜（Paper & Frost）」设计 Token、静态 CSS、无头状态机（`headless/*`）与双语国际化词典（`locale`）。
- **React 桌面组件库（`@mango-write/ui-react`）**：新增与 `@mango-write/ui-vue` 100% 桌面组件及子路径对等的 React 18/19 实现，基于 Radix UI、`@tanstack/react-table` 与 `lucide-react`，覆盖全部 54 个桌面组件入口、命令式反馈宿主（`ConfirmProvider` / `ConfirmHost`、`NotifyProvider` / `ToastHost`）与按需子路径导出。
- **移动端与微信小程序组件库（`@mango-write/ui-mp`）**：新增面向移动 H5 与微信小程序（`uni-app` Vue 3）的触控组件库及 WXSS Token 编译管线，包含导航、表单、浮层、反馈与工作流领域套件（`MpNavBar`、`MpTabBar`、`MpSheet`、`MpActionSheet`、`MpPicker`、`MpCalendar`、`MpToastHost`、`MpVoicePill`、`MpDiffHunkCard`、`MpMarkdownStream` 等）。
- **管理后台与领域组件套件**：桌面端新增 `admin/*` 管理后台页面壳（`AdminListPage`、`AdminConfigPage`、`AdminDetailPage`、`AdminBoardPage`、`AdminBoardSection`、`ConfigSection`、`ConfigRow`、`StatBar`、`StatCard`）与扩展的选择器、表格及反馈能力。
- **双框架与跨端交互展示站**：全部 54 个桌面组件文档页均配备实时可交互的 `UsagePlayground`，支持 `Vue` / `React` 双框架实时渲染预览与 SFC / TSX 代码生成切换，新增移动端独立预览入口（`/mp.html`）与双框架机器可读文档（`llms.txt`、`llms-full.txt`、`api/*.md`）。

### 变更

- **纯静态 CSS 体系**：桌面组件样式收敛为 `@mango-write/ui-core` 提供的纯静态 `tokens.css`、`base.css`、`components.css` 与 `theme.css`，移除宿主对 PrimeVue 与 Tailwind CSS 编译扫描的运行时/构建期强耦合。
- **按需子路径与导出对称门禁**：`@mango-write/ui-vue`、`@mango-write/ui-react` 与 `@mango-write/ui-mp` 均采用 `preserveModules` 构建，并通过导出表对称性、CSS Token 硬编码扫描与展示站双语棘轮门禁。

## v0.1.0 - 2026-11-05

### 新增

- 展示站首页:favicon、SEO 收录(robots/sitemap/预渲染快照)、顶部 GitHub 与产品入口
- LLM 产物:`llms.txt` 入口索引、`llms-full.txt` 整库单文件、`api/<slug>.md` 单组件文档,构建期从接口元数据生成
- 站内搜索(Ctrl+K):目录与接口元数据同源
- 快速上手页(安装依赖 → Vite 配置 → 样式引入 → 主题初始化 → 第一个组件)
- 12 个核心组件页附可复制示例代码(CodeBlock)
- 组件详情页交互式 playground(`UsagePlayground`):47 个组件可在线调整 props 实时预览(纸/霜双底面),按当前配置生成使用代码并一键复制;配置声明单源在 `dev/usage/entries`,与预览渲染同一条数据路径,替换原 12 个组件的纯文本示例(CodeBlock 保留给安装页/首页)
- 50 个组件的接口元数据单源(`dev/api/entries`),页面表格与 LLM 产物同源渲染
- 展示站全站中英双语:顶栏「中 / EN」切换(localStorage 记忆 + 浏览器语言默认,预渲染快照天然落在 zh),页面文案内联 `{ zh, en }` + `t()` 取词——61 篇文档页、首页、Doc 套件、api 数据、搜索与组件内置文案全部双语;文档目录与页首 lead 单源迁到 `dev/registry-data.ts`(gen-llms 直读,`<code>` 不再正则解析页面);llms 产物保持中文;`dev/i18n.ts` 是机制唯一入口,裸中文由 `scripts/check-dev-locale.mjs` 棘轮拦截(`dev/usage/` 控件标签双语化落地后收进扫描)

### 变更

- 展示站首页改版:真组件霜卡拼贴(含深色对照卡与滑块→进度条实时联动)、50 组件清单霜带三行跑马灯(中行反向错位)、可交互试驾区、LLM 产物墨色舞台、特性演示卡与三行接入指引
- 展示站路由去掉历史 `/dev/ui` 前缀,文档路由根化(`/getting-started/*`、`/foundations/*`、`/components/*`),未知路径回落首页
- 展示站统一顶栏(以首页为准):文档壳复用首页 header(品牌回首页/主题档位/产品入口/GitHub),搜索与版本号收进档位左侧;文档壳画布改首页同款纸面,目录改霜面圆角栏(胶囊态),内容区从工作台镜面纸改纸卡
- 顶栏改主产品工作台同款浮岛:离边留 gutter、四角圆,与下方岛同缝 8px;首页滚动时内容从岛底穿过,底霜调薄一档(`color-mix` 45%)让影子透出来
- 顶栏品牌改「图形标 + 字样」组合:logo 换方形 mark(`AppLogo mark-only`),「MangoWrite UI」字样用自托管 Nunito 圆角体(public/fonts,OFL 许可随附)以 mark 同款 accent 色绘制,行盒与 mark 同高垂直居中,不再复用带中文的全标 SVG
- 顶栏新增「首页 / 组件文档」切换胶囊(当前区高亮,与目录栏一套 hover/选中语言);组件文档落快速上手入口,窄屏收起版本号与搜索钮为其让位
- 顶栏新增 LLM 接入:首位「LLM 接入」实心钮直达 llms.txt(根相对,随部署域名),科研平台随之降为描边次级,窄屏收主题档位为其让位(主题回落系统档);首页 hero 在「快速上手 / GitHub」旁新增一键复制 Prompt 给 LLM(指向 llms-full.txt,贴进模型对话即用),复制有轻提示反馈
- 展示站 dev 伺服 LLM 产物:vite 中间件按需重跑 gen-llms(`/llms.txt`、`/llms-full.txt`、`/api/*.md` 此前只在 build:playground 生成,dev 里全 404)
- 50 个组件页的手写接口表改由 `ApiTable` 从元数据渲染,不再随页面手写漂移

### 修复

- 文档壳顶栏 logo 改链首页,此前落在文档页回不去
- Popover 面板样式改按类名交付:scope id 被 reka popper 定位 wrapper 截流,面板一度裸奔(无底色/内边距/圆角),与 Select 系面板同法
- portal 浮层接入动态层级,后开者恒在上(overlay-layer)
- Select 触发器宽度按最宽候选锁定,切换选择不再漂移
- 工具条档 SearchableMultiSelect 定宽,chip 增减不再漂移
