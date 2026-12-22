<script setup lang="ts">
import DocPage from "../../kit/DocPage.vue";
import DocSection from "../../kit/DocSection.vue";
import Specimen from "../../kit/Specimen.vue";
import Swatch from "../../kit/Swatch.vue";
import { t, type Bi } from "../../i18n";

interface SwatchRow {
  token: string;
  name: Bi;
  desc?: Bi;
}

const surfaces: SwatchRow[] = [
  { token: "--bg-canvas", name: { zh: "画布", en: "Canvas" }, desc: { zh: "壳底，浮岛之间露出的那层", en: "The shell base, showing between floating islands" } },
  { token: "--bg-surface", name: { zh: "纸面", en: "Paper" }, desc: { zh: "页面与工作区的默认底", en: "The default base for pages and workspaces" } },
  { token: "--bg-raised", name: { zh: "抬起面", en: "Raised" }, desc: { zh: "卡片、分组卡、表格", en: "Cards, grouped cards, tables" } },
  { token: "--bg-sunken", name: { zh: "凹陷面", en: "Sunken" }, desc: { zh: "代码块、只读井", en: "Code blocks, read-only wells" } },
  { token: "--bg-inverse", name: { zh: "反色", en: "Inverse" }, desc: { zh: "极少数强对比块", en: "Rare strong-contrast blocks" } },
];
const texts: SwatchRow[] = [
  { token: "--text-primary", name: { zh: "主要", en: "Primary" } },
  { token: "--text-secondary", name: { zh: "次要", en: "Secondary" } },
  { token: "--text-tertiary", name: { zh: "三级", en: "Tertiary" } },
  { token: "--text-disabled", name: { zh: "禁用（豁免）", en: "Disabled (exempt)" } },
  { token: "--text-accent", name: { zh: "强调 / 链接", en: "Accent / link" } },
];
const fills: SwatchRow[] = [
  { token: "--fill-subtle", name: { zh: "静息底", en: "Resting" } },
  { token: "--fill-default", name: { zh: "hover", en: "hover" } },
  { token: "--fill-strong", name: { zh: "按下", en: "Pressed" } },
  { token: "--fill-selected", name: { zh: "选中", en: "Selected" } },
];
const borders: SwatchRow[] = [
  { token: "--border-subtle", name: { zh: "分隔线", en: "Separator" } },
  { token: "--border-default", name: { zh: "控件边", en: "Control border" } },
  { token: "--border-strong", name: { zh: "hover / 强调", en: "hover / emphasis" } },
];
const solids: SwatchRow[] = [
  { token: "--accent-solid", name: { zh: "实心主色（静息）", en: "Solid accent (rest)" }, desc: { zh: "品牌亮橙 #f97316 · 配白字品牌例外", en: "Brand bright orange #f97316 · brand exemption with white text" } },
  { token: "--accent-solid-hover", name: { zh: "实心主色（悬停）", en: "Solid accent (hover)" }, desc: { zh: "品牌亮橙悬停 #fb8a3d · 配白字品牌例外", en: "Brand orange hover #fb8a3d · brand exemption with white text" } },
  { token: "--accent-solid-pressed", name: { zh: "实心主色（按下）", en: "Solid accent (pressed)" }, desc: { zh: "品牌亮橙按下 #ea580c · 配白字品牌例外", en: "Brand orange pressed #ea580c · brand exemption with white text" } },
  { token: "--accent", name: { zh: "品牌亮橙（强调 / 装饰）", en: "Brand bright orange (accent / decorative)" }, desc: { zh: "图标、圆点、边框、激活指示器", en: "Icons, dots, borders, active indicators" } },
  { token: "--wechat-solid", name: { zh: "微信实心（静息）", en: "WeChat solid (rest)" }, desc: { zh: "配 --text-on-wechat 5.02:1", en: "With --text-on-wechat 5.02:1" } },
  { token: "--wechat-solid-hover", name: { zh: "微信实心（悬停）", en: "WeChat solid (hover)" }, desc: { zh: "配 --text-on-wechat 7.13:1", en: "With --text-on-wechat 7.13:1" } },
  { token: "--wechat-solid-pressed", name: { zh: "微信实心（按下）", en: "WeChat solid (pressed)" }, desc: { zh: "配 --text-on-wechat 9.11:1", en: "With --text-on-wechat 9.11:1" } },
];
const solidOnText: Array<{ token: string; on: string; label: Bi }> = [
  { token: "--text-on-accent", on: "--accent-solid", label: { zh: "白字压 --accent-solid", en: "On --accent-solid" } },
  { token: "--text-on-accent", on: "--accent-solid-hover", label: { zh: "白字压 --accent-solid-hover", en: "On --accent-solid-hover" } },
  { token: "--text-on-accent", on: "--accent-solid-pressed", label: { zh: "白字压 --accent-solid-pressed", en: "On --accent-solid-pressed" } },
  { token: "--text-on-danger", on: "--danger", label: { zh: "白字压 --danger", en: "On --danger" } },
  { token: "--text-on-wechat", on: "--wechat-solid", label: { zh: "白字压 --wechat-solid", en: "On --wechat-solid" } },
  { token: "--text-on-wechat", on: "--wechat-solid-hover", label: { zh: "白字压 --wechat-solid-hover", en: "On --wechat-solid-hover" } },
];
const frostBgs: SwatchRow[] = [
  { token: "--frost-bg-clear", name: { zh: "常规霜 · Clear", en: "Regular frost · Clear" }, desc: { zh: "alpha 0.895 (t=0.35)", en: "alpha 0.895 (t=0.35)" } },
  { token: "--frost-bg", name: { zh: "常规霜 · Balanced", en: "Regular frost · Balanced" }, desc: { zh: "alpha 0.922 (t=0.62)", en: "alpha 0.922 (t=0.62)" } },
  { token: "--frost-bg-tinted", name: { zh: "常规霜 · Tinted", en: "Regular frost · Tinted" }, desc: { zh: "alpha 0.945 (t=0.85)", en: "alpha 0.945 (t=0.85)" } },
  { token: "--frost-bg-thick-clear", name: { zh: "厚霜 · Clear", en: "Thick frost · Clear" }, desc: { zh: "alpha 0.928 (t=0.35)", en: "alpha 0.928 (t=0.35)" } },
  { token: "--frost-bg-thick", name: { zh: "厚霜 · Balanced", en: "Thick frost · Balanced" }, desc: { zh: "alpha 0.9496 (t=0.62)", en: "alpha 0.9496 (t=0.62)" } },
  { token: "--frost-bg-thick-tinted", name: { zh: "厚霜 · Tinted", en: "Thick frost · Tinted" }, desc: { zh: "alpha 0.968 (t=0.85)", en: "alpha 0.968 (t=0.85)" } },
  { token: "--frost-fallback", name: { zh: "实底回退（Solid）", en: "Opaque fallback (Solid)" }, desc: { zh: "降透明 / 高对比 / lowfx", en: "Reduced transparency / forced colors / lowfx" } },
];
const status = ["accent", "danger", "success", "warning", "info"] as const;
const statusName: Record<(typeof status)[number], Bi> = {
  accent: { zh: "强调", en: "Accent" },
  danger: { zh: "危险", en: "Danger" },
  success: { zh: "成功", en: "Success" },
  warning: { zh: "警告", en: "Warning" },
  info: { zh: "信息", en: "Info" },
};
const mango = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const paper = [0, 50, 100, 200, 300, 400, 500, 600, 700, 800, 900];
const carbon = [50, 100, 200, 300, 700, 750, 800, 850, 900, 950];

function rowLabel(row: SwatchRow): Bi {
  return row.desc ? { zh: `${row.name.zh} · ${row.desc.zh}`, en: `${row.name.en} · ${row.desc.en}` } : row.name;
}

const s = {
  surfacesTitle: { zh: "面", en: "Surfaces" },
  surfacesDesc: {
    zh: "从低到高。深色下层级靠亮度递增表达，阴影只负责分离。",
    en: "Low to high. In the dark theme, layers climb via brightness; shadows only separate.",
  },
  textsTitle: { zh: "文字", en: "Text" },
  textsDesc: {
    zh: "比值为在纸面上的实测对比度；primary / secondary / tertiary / accent 均 ≥ 4.5:1（单测锁死）。",
    en: "Ratios are measured contrast on paper; primary / secondary / tertiary / accent all reach ≥ 4.5:1 (locked by unit tests).",
  },
  fillsTitle: { zh: "填充与边框", en: "Fills & borders" },
  fillsDesc: {
    zh: "全部是墨色的半透明叠层：纸面与霜面上读感一致，霜面不会被打断。",
    en: "All are translucent overlays of ink: they read the same on paper and frost, so the frost is never interrupted.",
  },
  solidsTitle: { zh: "实心动作色与微信域色", en: "Solid actions & domain solids" },
  solidsDesc: {
    zh: "深浅实心主操作统一 Button，--accent-solid / -hover / -pressed 保持品牌亮橙（#f97316 / #fb8a3d / #ea580c）配白字 --text-on-accent（#ffffff，品牌视觉例外）；微信域实心动作使用 --wechat-solid* 配 --text-on-wechat。",
    en: "Solid primary actions unify on Button: --accent-solid / -hover / -pressed keep brand bright orange (#f97316 / #fb8a3d / #ea580c) with white --text-on-accent (#ffffff, brand exemption); WeChat solid actions pair --wechat-solid* with --text-on-wechat.",
  },
  frostTitle: { zh: "霜面底色阶（--frost-bg*）", en: "Frost surfaces (--frost-bg*)" },
  frostDesc: {
    zh: "对应 clear (0.35) / balanced (0.62) / tinted (0.85) 三档预设，保证双主题下常规霜与厚霜的正文可读性。",
    en: "Calibrated across clear (0.35) / balanced (0.62) / tinted (0.85) presets to guarantee AA legibility for both regular and thick frost.",
  },
  statusTitle: { zh: "强调与状态", en: "Accent & status" },
  statusDesc: {
    zh: "普通链接用 --text-accent；每种语义四件套（实色圆点/图标、subtle 底、border 边、text 文字）永远配图标或文字。",
    en: "Ordinary links use --text-accent; each semantic four-piece set (solid dot/icon, subtle fill, border, text) always pairs with an icon or text.",
  },
  paletteTitle: { zh: "色板", en: "Palette" },
  paletteDesc: {
    zh: "原料层，组件不直接使用。芒果橙是唯一品牌色；纸与炭是浅深两套暖中性。",
    en: "The raw layer; components never use it directly. Mango orange is the only brand color; paper and carbon are warm neutrals for light and dark.",
  },
} as const;
</script>

<template>
  <DocPage>
    <DocSection :title="s.surfacesTitle" :desc="s.surfacesDesc">
      <Specimen layout="stack">
        <Swatch v-for="row in surfaces" :key="row.token" :token="row.token" :label="rowLabel(row)" />
      </Specimen>
    </DocSection>

    <DocSection :title="s.textsTitle" :desc="s.textsDesc">
      <Specimen layout="stack">
        <Swatch v-for="row in texts" :key="row.token" :token="row.token" :label="row.name" text />
      </Specimen>
    </DocSection>

    <DocSection :title="s.fillsTitle" :desc="s.fillsDesc">
      <Specimen :surfaces="['paper', 'frost']">
        <div class="tint-row">
          <div v-for="row in fills" :key="row.token" class="tint" :style="{ background: `var(${row.token})` }">
            <b>{{ t(row.name) }}</b><code>{{ row.token }}</code>
          </div>
          <div v-for="row in borders" :key="row.token" class="tint" :style="{ boxShadow: `inset 0 0 0 1px var(${row.token})` }">
            <b>{{ t(row.name) }}</b><code>{{ row.token }}</code>
          </div>
        </div>
      </Specimen>
    </DocSection>

    <DocSection :title="s.solidsTitle" :desc="s.solidsDesc">
      <Specimen layout="stack">
        <Swatch v-for="row in solids" :key="row.token" :token="row.token" :label="rowLabel(row)" />
        <Swatch v-for="row in solidOnText" :key="`${row.token}-${row.on}`" :token="row.token" :on="row.on" :label="row.label" text />
      </Specimen>
    </DocSection>

    <DocSection :title="s.frostTitle" :desc="s.frostDesc">
      <Specimen :surfaces="['canvas']" layout="stack">
        <Swatch v-for="row in frostBgs" :key="row.token" :token="row.token" :label="rowLabel(row)" />
      </Specimen>
    </DocSection>

    <DocSection :title="s.statusTitle" :desc="s.statusDesc">
      <Specimen :surfaces="['paper', 'frost']" layout="stack">
        <div v-for="st in status" :key="st" class="status-row">
          <span class="status-row__name">{{ t(statusName[st]) }}</span>
          <span class="status-dot" :style="{ background: `var(--${st})` }" />
          <span
            class="status-pill"
            :style="{
              background: `var(--${st}-subtle)`,
              boxShadow: `inset 0 0 0 1px var(--${st}-border)`,
              color: st === 'accent' ? 'var(--text-accent)' : `var(--${st}-text)`,
            }"
          >subtle · border · text</span>
        </div>
      </Specimen>
    </DocSection>

    <DocSection :title="s.paletteTitle" :desc="s.paletteDesc">
      <div class="palette">
        <div class="palette__row">
          <span class="palette__name">mango</span>
          <span v-for="n in mango" :key="n" class="palette__chip" :style="{ background: `var(--palette-mango-${n})` }" :title="`--palette-mango-${n}`">{{ n }}</span>
        </div>
        <div class="palette__row">
          <span class="palette__name">paper</span>
          <span v-for="n in paper" :key="n" class="palette__chip" :style="{ background: `var(--palette-paper-${n})` }" :title="`--palette-paper-${n}`">{{ n }}</span>
        </div>
        <div class="palette__row">
          <span class="palette__name">carbon</span>
          <span v-for="n in carbon" :key="n" class="palette__chip" :style="{ background: `var(--palette-carbon-${n})` }" :title="`--palette-carbon-${n}`">{{ n }}</span>
        </div>
      </div>
    </DocSection>
  </DocPage>
</template>

<style scoped>
.tint-row {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
  gap: var(--space-2);
  width: 100%;
}

.tint {
  display: grid;
  gap: var(--space-0-5);
  padding: var(--space-2-5);
  border-radius: var(--radius-md);
}

.tint b {
  font-size: var(--type-caption-size);
  font-weight: var(--weight-medium);
}

.tint code {
  color: var(--text-tertiary);
  font-size: var(--type-micro-size);
  font-family: var(--font-mono);
}

.status-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.status-row__name {
  width: 40px;
  color: var(--text-secondary);
  font-size: var(--type-caption-size);
}

.status-dot {
  width: 10px;
  height: 10px;
  border-radius: var(--radius-full);
}

.status-pill {
  padding: var(--space-0-5) var(--space-2);
  border-radius: var(--radius-sm);
  font-size: var(--type-caption-size);
  font-weight: var(--weight-medium);
}

.palette {
  display: grid;
  gap: var(--space-2);
}

.palette__row {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}

.palette__name {
  width: 64px;
  color: var(--text-secondary);
  font-family: var(--font-mono);
  font-size: var(--type-caption-size);
}

.palette__chip {
  flex: 1;
  display: grid;
  place-items: end start;
  height: 48px;
  padding: var(--space-1);
  border-radius: var(--radius-sm);
  box-shadow: inset 0 0 0 1px var(--border-subtle);
  font-family: var(--font-mono);
  font-size: var(--type-micro-size);
  color: var(--text-secondary);
  mix-blend-mode: normal;
}
</style>
