# Mango 公开站点设计规范 ·「展台」（Site）

> 本文定义 `@mango-write/ui` 在**免登录公开站点**（Write 落地页 `/about`、定价、下载、浏览器插件、帮助、更新日志、法律文档；Rewrite 营销站新页面同样遵循）的专属设计规范。
> 跨端色彩、材质与动效总纲见 [`DESIGN.md`](DESIGN.md)；站内工作台见 [`DESIGN-DESKTOP.md`](DESIGN-DESKTOP.md)。本文只写站点**不同于**工作台的部分，其余一律继承核心规范。
> 原语实现：站点布局 token 在 [`packages/core/src/base.css`](packages/core/src/base.css)「营销站原语」段，样式类在 [`packages/core/src/styles/components/site-kit.css`](packages/core/src/styles/components/site-kit.css)，组件为 `site/SiteHeader|SiteHero|SiteFaq|SiteFooter`。

## 1. 一句话

**纸面是展台，产品是展品，橙色只给下一步。** 站点不靠插画和渐变取胜：大留白的暖纸面上，用衬线大标题讲清价值，用真实产品画面（舞台）给出证据，每屏只留一个下一步动作。

工作台追求「高密度、低噪点」，站点追求「低密度、强层级」。两者共用同一套语义色、材质、圆角与动效，只在**排版尺度、留白与页面骨架**上分叉。

## 2. 五条原则（冲突时按序取舍）

1. **价值主张 → 证据 → 单一 CTA**：每个页面、每个章节都按这个顺序组织。证据优先用真实产品画面或可核实的数字，不用抽象插画。
2. **两种密度，各守边界**：叙事层（标题、导语、卡片）用站点尺度；舞台层（`demo/*` 产品演示）照搬工作台密度，让访客看到的就是真实产品。站点尺度不得进入工作台，工作台的小字号也不得溢出舞台。
3. **一屏一个主动作**：实心橙色主按钮（`Button` 默认 `severity="primary"`）在同一视口内至多一个；其余动作降级为 `severity="secondary"` 次按钮或 `.mw-site-link` 箭头链接。
4. **从原型起步，不从空白起步**：新页面必须选 §3 的一种页面原型，用 §6 的原语拼装；页面私有 CSS 只写这个页面独有的内容布局。
5. **同一个事实只写一次样式**：标题、卡片、按钮、步骤、提示条等通用外观只在 `site-kit.css` 定义；页面里出现第二份相似 CSS 即视为违规。

## 3. 页面原型

| 原型 | 适用 | 骨架（自上而下） | 内容宽度 |
|---|---|---|---|
| **Landing** | 首页、产品专题页 | `SiteHero`（完整档 + `#stage` 舞台）→ 叙事章节 ×N（`mw-site-section` + `mw-site-section-head`）→ 收尾 CTA（`mw-site-cta`）→ `SiteFaq` | `wide` |
| **Product** | 下载、浏览器插件、单一能力落地 | `SiteHero compact` → 主动作卡（根据用户状态给出唯一主按钮）→ 支撑卡片 / 步骤（`mw-site-steps`）→ `SiteFaq` | `prose` 或 `content` |
| **Index** | 帮助中心、更新日志、案例列表 | `SiteHero compact`（可带搜索）→ 卡片流或时间线 → 收尾 CTA（`mw-site-cta--inline`） | `content` |
| **Document** | 隐私、条款、单篇帮助文档 | 返回链接（可选）→ 文档卡（`mw-site-card` 内衬线标题 + `.mw-md` 正文）→ 生效日期 | `prose` |

所有原型都装在同一个页面外壳里：`SiteHeader` + `<main class="mw-site-page__main">` + `SiteFooter`（Write 侧由 `apps/web` 的 `SitePageLayout` 统一封装，含 CTA 文案与埋点 placement，页面不得再自行复制 Header 插槽）。

## 4. 布局

| Token | 值 | 用途 |
|---|---|---|
| `--site-w-prose` | `760px` | Document 正文、Product 单列流程 |
| `--site-w-content` | `1080px` | Index 卡片流、Product 多卡网格 |
| `--site-w-wide` | `1180px` | Landing 叙事章节、收尾 CTA |
| `--site-chrome` | `1240px` | Header / Footer / Hero 舞台 |
| `--site-gutter` | `24px` → 移动 `16px` | 页面左右安全边距 |
| `--site-section-y` | `96px` → 移动 `64px` | 章节上下节奏（相邻章节可用 `--tight` 减半） |
| `--site-stack` | `48px` → 移动 `32px` | 同一页面内大块之间的纵向间距 |

- 容器一律用 `.mw-site-container`（默认 `content`），加 `--prose` / `--wide` 修饰，不在页面里写 `max-width` 数字。
- 断点只用两个：`≤ 960px`（平板：多栏折叠为单栏、侧栏变横向胶囊）与 `≤ 640px`（手机：边距、节奏、卡片内边距收紧）。
- Hero 顶部留白由 `SiteHero` 统一处理（已扣除固定 Header 高度），页面不得再给 `main` 写 `padding-top: 96/112/120px`。不用 `SiteHero` 的页面（Document）用 `.mw-site-page__main--plain`。

## 5. 排版阶梯

站点只用下面五级文字，每一级都直接对应一个类名：

| 级别 | 类名 | 字体 | 字号 | 字重 / 行高 | 用途 |
|---|---|---|---|---|---|
| Display | `SiteHero` 标题 | 衬线 | 完整档 `32 → 54px`，紧凑档 `24 → 44px`（`clamp`） | bold / `--leading-tight` | 每页唯一 `h1` |
| Section | `.mw-site-section-head__title` | 衬线 | `28 → 40px` | bold / `1.18` | 章节 `h2` |
| Block | `.mw-site-block-title` | 无衬线 | `--type-title-lg-size`（20px） | semibold / `--tracking-title` | 页内分组标题、主动作卡标题 |
| Card | `.mw-site-card__title` | 无衬线 | `--type-title-size`（16px） | semibold | 卡片标题、步骤标题 |
| Lead / Body | `__lead` / `.mw-site-card__body` | 无衬线 | Lead `--type-body-lg-size`（16px）· Body `--type-body-size`（14px） | regular / `--leading-relaxed` | 导语 / 正文说明 |

- **衬线只给 Display 与 Section**（以及 Document 正文标题）。卡片和控件一律无衬线，避免中文衬线小字发虚。
- **强调词**：标题里需要点亮的短语用 `__accent`（品牌渐变文字，`--accent-pressed → --accent-hover`），每个标题至多一处。
- **Eyebrow**：标题上方的小标签统一用强调色胶囊（`SiteHero` eyebrow / `.mw-site-eyebrow`），不再使用灰色描边胶囊。
- 辅助说明用 `.mw-site-note`（`--type-body-sm-size` + `--text-tertiary`）；禁止写死 `px` 字号，禁止用 `!important` 覆盖字号或颜色。

## 6. 原语词表

| 原语 | 类名 / 组件 | 说明 |
|---|---|---|
| 页面外壳 | `.mw-site-page` · `__main` · `__main--plain` | 画布底色、`100dvh`、横向裁切、footer 贴底 |
| 章节 | `.mw-site-section` · `--tight` · `--flush-top` · `--divided` | 统一纵向节奏；紧跟紧凑 Hero 的第一个章节用 `--flush-top`；`--divided` 加顶部发丝线；章节后紧跟 `SiteFaq` 时 FAQ 自动去掉顶部留白 |
| 容器 | `.mw-site-container` · `--prose` · `--wide` · `.mw-site-stack` | 见 §4；`stack` 让容器内大块按 `--site-stack` 纵向排列 |
| 章节标题区 | `.mw-site-section-head` · `--start` · `__eyebrow` · `__title` · `__accent` · `__lead` | 默认居中；左对齐用 `--start` |
| 首屏 | `SiteHero`（`compact` 用于非首页） | eyebrow / 标题 + 强调词 / 导语 / `#actions` / `#stage` |
| 卡片 | `.mw-site-card` · `--flat` · `--interactive` · `--highlight` | 抬起纸卡 `--radius-2xl`；可点卡用 `--interactive`；主动作卡用 `--highlight`（顶部强调色光晕） |
| 卡片内部 | `__icon` · `__title` · `__body` · `__actions` · `__meta` | 图标砖 `44px`、内部纵向 `gap 12px` |
| 网格 | `.mw-site-grid` · `--2` · `--3` | 卡片网格，`≤960px` 自动单栏 |
| 按钮 | `Button`（`class="mw-btn--hero"`） | `48px`，只用于 Hero 与居中收尾 CTA；复用 `Button` 组件与 `--accent-solid*` / `--text-on-accent` 配色 |
| | `Button`（`size="lg"` / 默认） | `40px` 用于卡片内、页内与 `--inline` 收尾 CTA；默认 `md`（`32px`）用于 Header 与辅助动作 |
| | `.mw-site-link` · `--muted` | 文字链接 + 右箭头，悬停箭头右移 |
| 标签 | `Tag`（`rounded`） | 版本号、推荐、最新与状态胶囊；主按钮内短标用 `Button` 的 `badge` prop |
| 步骤 | `.mw-site-steps`（`<ol>`）· `__title` · `__body` | 带序号圆点 + 竖向连线，适合安装 / 升级流程 |
| 代码与地址 | `.mw-site-code` · `--block` | 等宽、可整段选中；配复制按钮用 `.mw-site-code-row` |
| 状态提示 | `Message` · `.mw-site-status-dot` | 只有这里出现状态色，主体仍是纸面 |
| 收尾 CTA | `.mw-site-cta` · `--inline` · `__title` · `__accent` · `__sub` · `__actions` · `__links` | 页面最后一个大动作；`--inline` 为左文右钮的紧凑版 |
| 常见问题 | `SiteFaq` | 页面末尾，标题与 Section 同级 |

## 7. 颜色、面与图标

- **面**：页面底 `--bg-canvas`；卡片 `--bg-raised` + `--border-subtle` + `--shadow-raised`；卡片内凹陷区（代码块、图标砖）`--bg-sunken`；`NotFoundPage` 同样采用纯抬起纸面（`--bg-raised` + `--shadow-raised`）。**站点流内纯纸，吸顶条（CSS regular）与临时浮层例外**：`SiteHeader` 默认静息态为纯纸（`--bg-surface`），仅吸顶滚动（`.scrolled`）或移动抽屉展开时启用 CSS regular 霜（不注册 WebGL 画布）；桌面二级下拉（Portal 至 `body`）与 `SiteFooter` 二维码浮卡展开时显示 CSS regular 霜（`.mw-frost`）。
- **按钮与基础控件**：全站按钮、标签、分段切换、输入框、状态提示、头像一律复用 `@mango-write/ui` 基础组件（`Button` / `Tag` / `SelectButton` / `InputText` / `Message` / `Avatar`）。深浅实心主操作统一 `Button`，实心主色 `--accent-solid` / `--accent-solid-hover` / `--accent-solid-pressed` 采用品牌亮橙（`#f97316` / `#fb8a3d` / `#ea580c`）配白字 `--text-on-accent`（`#ffffff`，品牌视觉例外），普通链接用 `--text-accent`（浅 `#c2410c` / 深 `#fdba74`）；不另造平行纯 CSS 控件。
- **强调色出场位置**：主按钮、标题强调词、eyebrow、图标砖前景、`--highlight` 卡的光晕（≤ 14% 混合）。正文链接用 `--text-accent`。
- **状态色**只出现在 `Message`、`Tag` 与状态圆点里，不给整张卡上色边框。
- 只引用语义 token（`--bg-*` / `--text-*` / `--accent*` / `--border-*` / `--type-*`）；**禁止旧名 `--color-*`、`--font-family-*`**（⑥ Legacy 层）。
- 图标统一 `lucide`：链接箭头 `14px`、按钮内 `16px`、图标砖 `20px`；装饰性图标加 `aria-hidden`。

## 8. 动效

- 进场只用 `v-reveal`（滚动进入时淡入上移）与 Hero 的依次入场（`mw-hero-stagger`）；舞台演示的编排由 `storyDirector` 负责，叙事层不另造动画。
- 悬停：按钮上移 `1–2px` + 阴影加深；可点卡边框转 `--accent-border`；箭头链接箭头右移 `2px`。时长 `--duration-fast` / `--duration-base`，曲线 `--ease-standard`。
- **禁止 `transition: all`**；`prefers-reduced-motion` 下去掉位移，只保留颜色变化。

## 9. 新页面检查清单

1. 选定原型（§3），在 `apps/web/src/app/router.ts` 注册，并用 `SitePageLayout` 包裹。
2. 首屏用 `SiteHero`（非首页加 `compact`），每页只有一个 `h1`。
3. 章节标题用 `mw-site-section-head`，卡片用 `mw-site-card`，按钮/标签/提示条/输入等基础控件复用 `@mango-write/ui` 组件，不新写同类 CSS。
4. 亮 / 暗两种主题 × 桌面 / 移动各截图核对一次。
5. 通过主仓 `pnpm ui:check` 的站点守卫：站点页面不得引用 ⑥ Legacy token、不得写死 `px` 字号，`pages/*` 必须经 `SitePageLayout` 渲染。
