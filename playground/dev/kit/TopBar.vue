<script setup lang="ts">
// 展示站统一顶栏,首页与文档壳共用:霜面贴边栏 + 品牌回首页 + 区域切换 +
// 语言切换 + LLM 接入 + 主题档位 + 产品入口 + GitHub。文档壳经 #append 注入
// 版本号与搜索入口,首页留空。
import { computed } from "vue";
import { useRoute } from "vue-router";
import { Moon, PenLine, Settings, Sun, WandSparkles } from "lucide-vue-next";
import {
  AppLogo,
  Button,
  Popover,
  SelectButton,
  setFrostExperimental,
  setFrostOpacity,
  setFrostPreset,
  setFrostTier,
  setMotionTempo,
  useFrostConfig,
  useThemePreference,
  type FrostPreset,
  type FrostTierPreference,
  type MotionTempo,
} from "@mango-write/ui-vue";
import { vFrostSurface } from "@mango-write/ui-vue/lib/frost";
import { FRAMEWORK_OPTIONS, desktopFramework, setDesktopFramework } from "../framework";
import { locale, setLocale, t } from "../i18n";

const githubUrl = "https://github.com/mango-write/mango-write-ui";
// 根相对路径:dev 由 vite 中间件伺服产物,线上随部署域名走(见 vite.playground.config.ts)。
const llmsUrl = "/llms.txt";
const foundationsEntry = "/foundations/overview";
const desktopEntry = "/getting-started/installation";
const mobileEntry = "/mobile/installation";

const route = useRoute();
// 顶栏四栏一级导航:首页 / 设计语言 / 桌面端组件 / 移动端组件,按当前路由归属高亮。
const isLanding = computed(() => route.meta.landing === true);
const activeSection = computed(() => {
  if (isLanding.value) return "landing";
  if (route.meta.section) return route.meta.section;
  if (route.path.startsWith("/foundations")) return "foundations";
  if (route.path.startsWith("/mobile")) return "mobile";
  return "desktop";
});

const s = {
  brandHome: { zh: "MangoWrite UI 首页", en: "MangoWrite UI home" },
  mainNav: { zh: "主导航", en: "Main navigation" },
  home: { zh: "首页", en: "Home" },
  design: { zh: "设计语言", en: "Design Language" },
  desktopDocs: { zh: "桌面端组件", en: "Desktop" },
  mobileDocs: { zh: "移动端组件", en: "Mobile" },
  llms: { zh: "LLM 接入", en: "LLM docs" },
  theme: { zh: "切换深浅色主题", en: "Toggle color theme" },
  deai: { zh: "降 AI", en: "Rewrite" },
  research: { zh: "科研平台", en: "Research platform" },
  gh: { zh: "GitHub 仓库", en: "GitHub repository" },
  lang: { zh: "切换中英文", en: "Switch language" },
  frameworkSwitch: { zh: "切换桌面组件框架", en: "Switch desktop framework" },
  frostBtn: { zh: "霜材质与动效设置", en: "Frost material & motion" },
  frostTitle: { zh: "全局霜材质", en: "Global Frost Material" },
  frostOpacity: { zh: "不透明度", en: "Opacity" },
  presetClear: { zh: "通透", en: "Clear" },
  presetBalanced: { zh: "均衡", en: "Balanced" },
  presetTinted: { zh: "实感", en: "Tinted" },
  tierLabel: { zh: "渲染档位", en: "Render tier" },
  tierAuto: { zh: "自动", en: "Auto" },
  tierLiquid: { zh: "液态", en: "Liquid" },
  tierLightweight: { zh: "轻霜", en: "Light" },
  tierSolid: { zh: "实底", en: "Solid" },
  tempoLabel: { zh: "动效节拍", en: "Motion tempo" },
  tempoDefault: { zh: "标准", en: "Default" },
  tempoQuick: { zh: "高效", en: "Quick" },
  pullLabel: { zh: "按钮果冻拉伸 (实验)", en: "Button pull (exp)" },
  pullOff: { zh: "关闭", en: "Off" },
  pullOn: { zh: "开启", en: "On" },
} as const;

const frostCfg = useFrostConfig();
const frostPresets: Array<{ value: FrostPreset; label: { zh: string; en: string } }> = [
  { value: "clear", label: s.presetClear },
  { value: "balanced", label: s.presetBalanced },
  { value: "tinted", label: s.presetTinted },
];
const frostTiers: Array<{ value: FrostTierPreference; label: { zh: string; en: string } }> = [
  { value: "auto", label: s.tierAuto },
  { value: "liquid", label: s.tierLiquid },
  { value: "lightweight", label: s.tierLightweight },
  { value: "solid", label: s.tierSolid },
];
const motionTempos: Array<{ value: MotionTempo; label: { zh: string; en: string } }> = [
  { value: "default", label: s.tempoDefault },
  { value: "quick", label: s.tempoQuick },
];

function onOpacityInput(event: Event) {
  const raw = Number((event.target as HTMLInputElement).value);
  setFrostOpacity(raw / 100);
}

const { resolved: themeResolved, setTheme } = useThemePreference();

function toggleTheme(event: MouseEvent) {
  setTheme(themeResolved.value === "dark" ? "light" : "dark", event);
}

const languageShort = computed(() => (locale.value === "zh-CN" ? "中" : "EN")); // i18n-allow 本名示人

function toggleLocale() {
  setLocale(locale.value === "zh-CN" ? "en-US" : "zh-CN");
}
</script>

<template>
  <header
    v-frost-surface="{ variant: 'regular', choices: false }"
    data-mw-frost-flat=""
    class="dev-topbar mw-frost"
  >
    <RouterLink to="/" class="dev-topbar__brand" :aria-label="t(s.brandHome)">
      <AppLogo mark-only />
      <span class="dev-topbar__name">MangoWrite UI</span>
    </RouterLink>
    <nav class="dev-topbar__nav" :aria-label="t(s.mainNav)">
      <RouterLink to="/" class="dev-topbar__navlink" :class="{ 'is-active': activeSection === 'landing' }">
        {{ t(s.home) }}
      </RouterLink>
      <RouterLink
        :to="foundationsEntry"
        class="dev-topbar__navlink"
        :class="{ 'is-active': activeSection === 'foundations' }"
      >
        {{ t(s.design) }}
      </RouterLink>
      <RouterLink
        :to="desktopEntry"
        class="dev-topbar__navlink"
        :class="{ 'is-active': activeSection === 'desktop' }"
      >
        {{ t(s.desktopDocs) }}
      </RouterLink>
      <RouterLink
        :to="mobileEntry"
        class="dev-topbar__navlink"
        :class="{ 'is-active': activeSection === 'mobile' }"
      >
        {{ t(s.mobileDocs) }}
      </RouterLink>
    </nav>
    <span class="dev-topbar__spacer" />
    <SelectButton
      v-if="activeSection === 'desktop'"
      class="dev-topbar__fw"
      size="sm"
      :model-value="desktopFramework"
      :options="FRAMEWORK_OPTIONS"
      option-label="label"
      option-value="value"
      :allow-empty="false"
      :aria-label="t(s.frameworkSwitch)"
      @update:model-value="(val) => val && setDesktopFramework(val)"
    />
    <slot name="append" />
    <Button
      class="dev-topbar__llms"
      :href="llmsUrl"
      target="_blank"
      rel="noreferrer"
      size="sm"
      rounded
      variant="outlined"
      severity="secondary"
      :label="t(s.llms)"
    />
    <Popover align="end" :side-offset="8" :aria-label="t(s.frostBtn)">
      <template #trigger>
        <button
          type="button"
          class="dev-topbar__icon-btn"
          :aria-label="t(s.frostBtn)"
          :title="t(s.frostBtn)"
        >
          <Settings class="dev-topbar__frost-icon" aria-hidden="true" />
        </button>
      </template>
      <div class="dev-frost-panel">
        <div class="dev-frost-panel__head">
          <span class="dev-frost-panel__title">{{ t(s.frostTitle) }}</span>
          <span class="dev-frost-panel__badge">{{ frostCfg.resolvedTier }}</span>
        </div>
        <div class="dev-frost-panel__section">
          <div class="dev-frost-panel__row">
            <span class="dev-frost-panel__label">{{ t(s.frostOpacity) }}</span>
            <span class="dev-frost-panel__val mw-tabular">{{ Math.round(frostCfg.opacity * 100) }}%</span>
          </div>
          <input
            type="range"
            class="dev-frost-panel__slider"
            min="0"
            max="100"
            step="1"
            :value="Math.round(frostCfg.opacity * 100)"
            :aria-label="t(s.frostOpacity)"
            @input="onOpacityInput"
          />
          <div class="dev-frost-panel__pills">
            <button
              v-for="p in frostPresets"
              :key="p.value"
              type="button"
              class="dev-frost-panel__pill"
              :class="{ 'is-active': frostCfg.preset === p.value }"
              @click="setFrostPreset(p.value)"
            >{{ t(p.label) }}</button>
          </div>
        </div>
        <div class="dev-frost-panel__section">
          <span class="dev-frost-panel__label">{{ t(s.tierLabel) }}</span>
          <div class="dev-frost-panel__pills">
            <button
              v-for="tr in frostTiers"
              :key="tr.value"
              type="button"
              class="dev-frost-panel__pill"
              :class="{ 'is-active': frostCfg.tierPreference === tr.value }"
              @click="setFrostTier(tr.value)"
            >{{ t(tr.label) }}</button>
          </div>
        </div>
        <div class="dev-frost-panel__section">
          <span class="dev-frost-panel__label">{{ t(s.tempoLabel) }}</span>
          <div class="dev-frost-panel__pills">
            <button
              v-for="tp in motionTempos"
              :key="tp.value"
              type="button"
              class="dev-frost-panel__pill"
              :class="{ 'is-active': frostCfg.tempo === tp.value }"
              @click="setMotionTempo(tp.value)"
            >{{ t(tp.label) }}</button>
          </div>
        </div>
        <div class="dev-frost-panel__section">
          <div class="dev-frost-panel__row">
            <span class="dev-frost-panel__label">{{ t(s.pullLabel) }}</span>
            <button
              type="button"
              class="dev-frost-panel__pill"
              :class="{ 'is-active': frostCfg.experimental.pull }"
              @click="setFrostExperimental({ pull: !frostCfg.experimental.pull })"
            >{{ frostCfg.experimental.pull ? t(s.pullOn) : t(s.pullOff) }}</button>
          </div>
        </div>
      </div>
    </Popover>
    <button
      type="button"
      class="dev-topbar__icon-btn dev-topbar__lang"
      :aria-label="t(s.lang)"
      :title="t(s.lang)"
      @click="toggleLocale"
    >{{ languageShort }}</button>
    <button
      type="button"
      class="dev-topbar__icon-btn dev-topbar__theme-btn"
      :data-theme-state="themeResolved"
      :aria-label="t(s.theme)"
      :title="t(s.theme)"
      @click="toggleTheme($event)"
    >
      <span class="dev-topbar__theme-stage" aria-hidden="true">
        <Sun class="dev-topbar__theme-icon dev-topbar__theme-icon--sun" />
        <Moon class="dev-topbar__theme-icon dev-topbar__theme-icon--moon" />
      </span>
    </button>
    <Button
      class="dev-topbar__product dev-topbar__product--deai"
      href="https://rewrite.mangowrite.com"
      target="_blank"
      rel="noreferrer"
      size="sm"
      rounded
      severity="contrast"
      :icon="WandSparkles"
      :label="t(s.deai)"
    />
    <Button
      class="dev-topbar__product dev-topbar__product--write"
      href="https://mangowrite.com"
      target="_blank"
      rel="noreferrer"
      size="sm"
      rounded
      severity="primary"
      :icon="PenLine"
      :label="t(s.research)"
    />
    <a class="dev-topbar__icon-btn dev-topbar__gh" :href="githubUrl" target="_blank" rel="noreferrer" :aria-label="t(s.gh)">
      <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true">
        <path
          d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"
        />
      </svg>
    </a>
  </header>
</template>

<style scoped>
/* 主产品工作台同款「浮岛」顶栏:离边留 gutter、四角圆,与下方岛同缝(8px)。
   首页滚动时内容从岛底穿过——真玻璃把底霜调薄一档,影子才透得出来。 */
.dev-topbar {
  position: sticky;
  top: var(--space-2);
  z-index: var(--z-sticky);
  margin: var(--space-2) var(--space-2) 0;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2-5) var(--space-4);
  border-radius: var(--radius-card);
  background-color: color-mix(in srgb, var(--frost-bg) 45%, transparent);
}

.dev-topbar__brand {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--text-primary);
  text-decoration: none;
}

/* 字样行盒钉 mark 高(--size-sm-h)垂直居中,字级取 headline(24px,cap≈0.6 图高),
   700 字重贴 logo 字形的笔画粗细。圆角字形来自自托管 Nunito(OFL),加载失败落
   ui-rounded(Safari)再落系统 sans;色取 mark 同款 accent。 */
.dev-topbar__name {
  font-family: "Nunito", ui-rounded, var(--font-sans);
  font-size: var(--type-headline-size);
  line-height: var(--size-sm-h);
  font-weight: var(--weight-bold);
  color: var(--accent);
  white-space: nowrap;
}

/* 区域切换胶囊,同目录栏(dev-nav__item)一套语言:hover 浮起、当前区 selected 填充。 */
.dev-topbar__nav {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}

.dev-topbar__navlink {
  display: inline-flex;
  align-items: center;
  height: var(--size-sm-h);
  padding: 0 var(--space-2-5);
  border-radius: var(--radius-full);
  color: var(--text-secondary);
  font-size: var(--type-body-sm-size);
  text-decoration: none;
  white-space: nowrap;
}

.dev-topbar__navlink:hover {
  background: var(--fill-default);
  color: var(--text-primary);
}

.dev-topbar__navlink.is-active {
  background: var(--fill-selected);
  color: var(--text-primary);
  font-weight: var(--weight-medium);
}

.dev-topbar__spacer {
  flex: 1;
}

.dev-topbar__fw {
  flex-shrink: 0;
}

.dev-topbar__icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: var(--size-sm-h);
  height: var(--size-sm-h);
  padding: 0;
  border: none;
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--text-secondary);
  font-family: inherit;
  cursor: pointer;
  transition:
    color var(--duration-fast) var(--ease-standard),
    background-color var(--duration-fast) var(--ease-standard);
}

.dev-topbar__icon-btn:hover {
  background: var(--fill-default);
  color: var(--text-primary);
}

.dev-topbar__frost-icon {
  width: var(--icon-md);
  height: var(--icon-md);
}

.dev-frost-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  width: 15.5rem;
}

.dev-frost-panel__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.dev-frost-panel__title {
  font-size: var(--type-body-sm-size);
  font-weight: var(--weight-semibold);
  color: var(--text-primary);
}

.dev-frost-panel__badge {
  padding: 0 var(--space-1-5);
  border-radius: var(--radius-full);
  background: var(--accent-subtle);
  color: var(--text-accent);
  font-family: var(--font-mono);
  font-size: var(--type-micro-size);
  line-height: var(--type-caption-line);
}

.dev-frost-panel__section {
  display: flex;
  flex-direction: column;
  gap: var(--space-1-5);
}

.dev-frost-panel__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.dev-frost-panel__label {
  font-size: var(--type-caption-size);
  color: var(--text-secondary);
}

.dev-frost-panel__val {
  font-size: var(--type-caption-size);
  font-weight: var(--weight-medium);
  color: var(--text-primary);
}

.dev-frost-panel__slider {
  width: 100%;
  accent-color: var(--accent);
  cursor: pointer;
}

.dev-frost-panel__pills {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
  gap: var(--space-1);
  padding: var(--space-0-5);
  border-radius: var(--radius-md);
  background: var(--fill-subtle);
  border: var(--border-width) solid var(--border-subtle);
}

.dev-frost-panel__pill {
  height: var(--size-xs-h);
  padding: 0 var(--space-1-5);
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-secondary);
  font-family: inherit;
  font-size: var(--type-caption-size);
  font-weight: var(--weight-medium);
  cursor: pointer;
  transition:
    background-color var(--duration-fast) var(--ease-standard),
    color var(--duration-fast) var(--ease-standard);
}

.dev-frost-panel__pill:hover {
  color: var(--text-primary);
}

.dev-frost-panel__pill.is-active {
  background: var(--fill-selected);
  color: var(--text-accent);
}

.dev-topbar__lang {
  font-size: var(--type-body-sm-size);
  font-weight: var(--weight-bold);
}

.dev-topbar__theme-stage {
  position: relative;
  display: inline-grid;
  place-items: center;
  width: var(--icon-lg);
  height: var(--icon-lg);
}

.dev-topbar__theme-icon {
  grid-area: 1 / 1;
  width: var(--icon-lg);
  height: var(--icon-lg);
  transition:
    transform var(--duration-slow) var(--ease-spring-pop),
    opacity var(--duration-base) var(--ease-standard);
}

.dev-topbar__theme-btn[data-theme-state="light"] .dev-topbar__theme-icon--sun {
  opacity: 1;
  transform: rotate(0deg) scale(1);
}

.dev-topbar__theme-btn[data-theme-state="light"] .dev-topbar__theme-icon--moon {
  opacity: 0;
  transform: rotate(75deg) scale(0.45);
}

.dev-topbar__theme-btn[data-theme-state="dark"] .dev-topbar__theme-icon--sun {
  opacity: 0;
  transform: rotate(-75deg) scale(0.45);
}

.dev-topbar__theme-btn[data-theme-state="dark"] .dev-topbar__theme-icon--moon {
  opacity: 1;
  transform: rotate(0deg) scale(1);
}

.dev-topbar__product {
  font-weight: var(--weight-semibold);
}

.dev-topbar__product--write {
  background: linear-gradient(135deg, var(--accent-solid-hover), var(--accent-solid));
  box-shadow: 0 6px 16px color-mix(in srgb, var(--accent-solid) 26%, transparent);
}

.dev-topbar__product--write:hover {
  box-shadow: 0 8px 20px color-mix(in srgb, var(--accent-solid) 34%, transparent);
}

@media (max-width: 1080px) {
  .dev-topbar__name {
    display: none;
  }
}

@media (max-width: 880px) {
  .dev-topbar__llms {
    display: none;
  }
}

@media (max-width: 720px) {
  .dev-topbar {
    padding: var(--space-2) var(--space-3);
  }

  .dev-topbar__product {
    display: none;
  }
}

@media (max-width: 520px) {
  .dev-topbar__navlink {
    padding: 0 var(--space-2);
  }

  .dev-topbar__gh {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .dev-topbar__icon-btn,
  .dev-topbar__theme-icon {
    transition: none;
  }
}
</style>
