<script lang="ts">
export interface SiteNavChild {
  label: string;
  href: string;
  desc?: string;
  badge?: string;
  group?: string;
  external?: boolean;
}

export interface SiteNavItem {
  label: string;
  href?: string;
  active?: boolean;
  external?: boolean;
  children?: SiteNavChild[];
}
</script>

<script setup lang="ts">
// 站点壳顶栏：write landing 与 rewrite 营销站共用。霜面固定栏 + 品牌 slot +
// 右侧 nav（支持扁平链接与二级下拉）+ 语言/主题切换 + 动作区；移动端提供
// 顶栏主按钮槽（#mobile-bar-actions）与三段式纸霜抽屉。不依赖 vue-router /
// pinia / i18n，链接为裸 <a href>，文案与动作均由 props/slots 注入。
import { computed, nextTick, onMounted, onUnmounted, ref, watch, type CSSProperties } from "vue";
import { ChevronDown, Globe, Menu, Moon, Sun, X } from "lucide-vue-next";

import AppLogo from "../AppLogo.vue";
import { useUiI18n } from "../../lib/i18n.js";
import { useThemePreference } from "../../lib/theme";
import { vFrostSurface } from "../../lib/frost.js";

defineOptions({ name: "MwSiteHeader", inheritAttrs: false });

const emit = defineEmits<{
  (e: "toggle-lang"): void;
  (e: "nav-select", payload: { event: MouseEvent; href: string; item: SiteNavItem; child?: SiteNavChild }): void;
}>();

const props = withDefaults(
  defineProps<{
    items?: SiteNavItem[];
    homeHref?: string;
    showTheme?: boolean;
    themeLabel?: string;
    showLang?: boolean;
    langLabel?: string;
    langTitle?: string;
    navigationLabel?: string;
    menuLabel?: string;
    /** 品牌链接的无障碍名。两个产品站品牌名不同，别写死。 */
    brandLabel?: string;
  }>(),
  {
    items: () => [],
    homeHref: "/",
    showTheme: true,
    themeLabel: undefined,
    showLang: false,
    langLabel: "",
    langTitle: undefined,
    navigationLabel: undefined,
    menuLabel: undefined,
    brandLabel: "MangoWrite",
  },
);

const { t } = useUiI18n();
const resolvedThemeLabel = computed(() => props.themeLabel ?? t("common.site.themeLabel"));
const resolvedLangTitle = computed(() => props.langTitle ?? t("common.site.langTitle"));
const resolvedNavigationLabel = computed(
  () => props.navigationLabel ?? t("common.site.navigationLabel"),
);
const resolvedMenuLabel = computed(() => props.menuLabel ?? t("common.site.menuLabel"));

const { resolved: themeResolved, setTheme } = useThemePreference();

function toggleLang() {
  emit("toggle-lang");
}

// 切换只有浅/深两档；「跟随系统」只是从未手动选择时的默认（lib/theme.ts 的
// preference 缺省值），不进 UI——一旦点过就固定在手动档。
function toggleTheme(event?: MouseEvent) {
  setTheme(themeResolved.value === "dark" ? "light" : "dark", event);
}

const scrolled = ref(false);
const menuOpen = ref(false);
const openDropdown = ref<string | null>(null);
const mobileExpanded = ref<Record<string, boolean>>({});
const headerEl = ref<HTMLElement | null>(null);
const burgerRef = ref<HTMLButtonElement | null>(null);
const drawerRef = ref<HTMLDivElement | null>(null);
const dropdownBridgeRef = ref<HTMLDivElement | null>(null);
const dropdownEl = ref<HTMLDivElement | null>(null);
const dropdownTheme = ref<string | undefined>(undefined);
const dropdownBridgeStyle = ref<CSSProperties>({});
let previousOverflow = "";
let dropdownCloseTimer: ReturnType<typeof setTimeout> | null = null;
let dropdownHoverOpenedAt = 0;

const activeDropdownEntry = computed(() => {
  if (!openDropdown.value) return null;
  for (let idx = 0; idx < props.items.length; idx += 1) {
    const item = props.items[idx]!;
    if (!item.children?.length) continue;
    const key = itemKey(item, idx);
    if (key === openDropdown.value) {
      return { item, key, groups: groupedChildren(item.children) };
    }
  }
  return null;
});

function itemKey(item: SiteNavItem, index: number): string {
  return item.href ?? `group:${item.label}:${index}`;
}

function groupedChildren(children: SiteNavChild[]): Array<{ group: string | null; items: SiteNavChild[] }> {
  const groups: Array<{ group: string | null; items: SiteNavChild[] }> = [];
  for (const child of children) {
    const g = child.group ?? null;
    const existing = groups.find((entry) => entry.group === g);
    if (existing) existing.items.push(child);
    else groups.push({ group: g, items: [child] });
  }
  return groups;
}

function isMobileGroupOpen(key: string): boolean {
  return mobileExpanded.value[key] ?? true;
}

function toggleMobileGroup(key: string) {
  mobileExpanded.value = { ...mobileExpanded.value, [key]: !isMobileGroupOpen(key) };
}

function clearDropdownTimer() {
  if (dropdownCloseTimer !== null) {
    clearTimeout(dropdownCloseTimer);
    dropdownCloseTimer = null;
  }
}

function openDesktopDropdown(key: string) {
  clearDropdownTimer();
  if (openDropdown.value !== key) {
    dropdownHoverOpenedAt = Date.now();
  }
  openDropdown.value = key;
}

function scheduleCloseDropdown() {
  clearDropdownTimer();
  dropdownCloseTimer = setTimeout(() => {
    openDropdown.value = null;
  }, 120);
}

function toggleDesktopDropdown(key: string) {
  clearDropdownTimer();
  if (openDropdown.value === key) {
    if (Date.now() - dropdownHoverOpenedAt < 250) return;
    openDropdown.value = null;
  } else {
    dropdownHoverOpenedAt = 0;
    openDropdown.value = key;
  }
}

function closeDesktopDropdown(restoreFocus = false) {
  const closedKey = openDropdown.value;
  clearDropdownTimer();
  openDropdown.value = null;
  if (restoreFocus && closedKey) {
    const trigger = Array.from(
      headerEl.value?.querySelectorAll<HTMLButtonElement>("[data-dropdown-key]") ?? [],
    ).find((el) => el.dataset.dropdownKey === closedKey);
    trigger?.focus();
  }
}

function onNavClick(event: MouseEvent, item: SiteNavItem, child?: SiteNavChild) {
  const href = child?.href ?? item.href ?? "";
  emit("nav-select", { event, href, item, child });
  closeDesktopDropdown();
  if (menuOpen.value) closeDrawer();
}

function updateDropdownPosition() {
  const entry = activeDropdownEntry.value;
  if (!entry || typeof window === "undefined") return;
  const header = headerEl.value;
  const trigger = Array.from(
    header?.querySelectorAll<HTMLButtonElement>("[data-dropdown-key]") ?? [],
  ).find((el) => el.dataset.dropdownKey === entry.key);

  const themedAncestor = header?.closest<HTMLElement>("[data-theme]");
  dropdownTheme.value = themedAncestor?.getAttribute("data-theme") ?? undefined;

  const headerComputed = header ? getComputedStyle(header) : null;
  const rawDropdownW = headerComputed?.getPropertyValue("--mw-site-header-dropdown-w").trim();
  const rawMegaW = headerComputed?.getPropertyValue("--mw-site-header-mega-w").trim();
  const chrome = header?.querySelector<HTMLElement>(".mw-site-header__inner");
  const measuredChromeH = chrome?.getBoundingClientRect().height ?? 0;
  const chromeH = measuredChromeH > 0 ? Math.round(measuredChromeH) : 64;

  const isMega = entry.groups.length >= 2;
  const vw = window.innerWidth > 0 ? window.innerWidth : 1280;
  const panelRect = dropdownEl.value?.getBoundingClientRect();
  const panelW =
    dropdownEl.value && dropdownEl.value.offsetWidth > 0
      ? dropdownEl.value.offsetWidth
      : panelRect && panelRect.width > 0
        ? panelRect.width
        : isMega
          ? 560
          : 288;

  const triggerRect = trigger?.getBoundingClientRect();
  const top = triggerRect ? Math.round(triggerRect.bottom) : chromeH;
  const rawLeft = triggerRect
    ? isMega
      ? triggerRect.left + triggerRect.width * 0.5 - panelW * 0.34
      : triggerRect.left
    : 16;
  const maxLeft = Math.max(16, vw - panelW - 16);
  const left = Math.round(Math.min(Math.max(16, rawLeft), maxLeft));

  dropdownBridgeStyle.value = {
    left: `${left}px`,
    top: `${top}px`,
    "--mw-site-header-h": `${chromeH}px`,
    "--mw-site-header-chrome": `${chromeH}px`,
    "--mw-site-header-dropdown-w": rawDropdownW || "calc(var(--shell-sidebar-w) + var(--space-16))",
    "--mw-site-header-mega-w":
      rawMegaW || "calc(var(--shell-sidebar-w) * 2 + var(--space-20) + var(--space-10))",
  } as CSSProperties;
}

watch(
  activeDropdownEntry,
  (entry) => {
    if (!entry) return;
    updateDropdownPosition();
    void nextTick(() => {
      updateDropdownPosition();
      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(updateDropdownPosition);
      }
    });
  },
  { flush: "sync" },
);

// 抽屉挂在 fixed 头部下面，视口剩余高度得量了顶栏才知道；打开时量一次并写成
// CSS 变量（顶栏高度在 980/560 两档断点会变）。
function remeasureDrawerMax() {
  const chrome = headerEl.value?.querySelector(".mw-site-header__inner");
  if (chrome && menuOpen.value) {
    const h = `${chrome.getBoundingClientRect().height}px`;
    headerEl.value?.style.setProperty("--mw-site-header-h", h);
    headerEl.value?.style.setProperty("--mw-site-header-chrome", h);
  }
  if (openDropdown.value) {
    updateDropdownPosition();
  }
}

function drawerFocusables(): HTMLElement[] {
  return Array.from(
    drawerRef.value?.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ) ?? [],
  );
}

function toggleDrawer() {
  if (menuOpen.value) {
    closeDrawer();
    return;
  }
  closeDesktopDropdown();
  previousOverflow = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  menuOpen.value = true;
  nextTick(() => {
    remeasureDrawerMax();
    (drawerFocusables()[0] ?? drawerRef.value)?.focus();
  });
}

function closeDrawer() {
  if (!menuOpen.value) return;
  menuOpen.value = false;
  document.body.style.overflow = previousOverflow;
  nextTick(() => burgerRef.value?.focus());
}

// landing 页是自滚动容器（#app 是 fixed shell），window 不滚——捕获阶段监听
// 才能同时覆盖 window 与容器滚动。
function onScroll(e: Event) {
  const el = e.target as HTMLElement | Document;
  const top = el === document ? window.scrollY : (el as HTMLElement).scrollTop;
  if (top > 20) scrolled.value = true;
  else if (window.scrollY <= 20) scrolled.value = false;
  if (openDropdown.value) updateDropdownPosition();
}

function onDocumentPointerDown(e: Event) {
  if (!openDropdown.value) return;
  const target = e.target as Node | null;
  if (
    target &&
    (headerEl.value?.contains(target) || dropdownBridgeRef.value?.contains(target))
  ) {
    return;
  }
  closeDesktopDropdown();
}

function onKeyDown(e: KeyboardEvent) {
  if (e.key === "Escape") {
    if (openDropdown.value) {
      closeDesktopDropdown(true);
      return;
    }
    if (menuOpen.value) {
      closeDrawer();
      return;
    }
  }
  if (!menuOpen.value || e.key !== "Tab") return;
  const focusables = drawerFocusables();
  const first = focusables[0];
  const last = focusables.at(-1);
  if (!first || !last) return;
  if (e.shiftKey && (document.activeElement === first || document.activeElement === drawerRef.value)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (document.activeElement === last || document.activeElement === drawerRef.value)) {
    e.preventDefault();
    first.focus();
  }
}

onMounted(() => {
  document.addEventListener("scroll", onScroll, true);
  document.addEventListener("keydown", onKeyDown);
  document.addEventListener("pointerdown", onDocumentPointerDown);
  window.addEventListener("resize", remeasureDrawerMax);
});
onUnmounted(() => {
  clearDropdownTimer();
  document.removeEventListener("scroll", onScroll, true);
  document.removeEventListener("keydown", onKeyDown);
  document.removeEventListener("pointerdown", onDocumentPointerDown);
  window.removeEventListener("resize", remeasureDrawerMax);
  if (menuOpen.value) document.body.style.overflow = previousOverflow;
});
</script>

<template>
  <!-- 遮罩放 header 同级而非 teleport 到 body：既避开 header backdrop-filter 的 fixed 包含块，又留在 #app isolation 栈内低于 header。 -->
  <div v-if="menuOpen" class="mw-site-header__scrim" @click="closeDrawer()" />
  <header
    ref="headerEl"
    v-bind="$attrs"
    class="mw-site-header"
    :class="{ scrolled, 'is-drawer-open': menuOpen, 'mw-frost': scrolled || menuOpen }"
  >
    <div class="mw-site-header__inner">
      <a :href="homeHref" class="mw-site-header__brand" :aria-label="brandLabel">
        <slot name="brand"><AppLogo /></slot>
      </a>

      <div class="mw-site-header__desktop">
        <nav v-if="props.items.length" class="mw-site-header__nav" :aria-label="resolvedNavigationLabel">
          <template v-for="(item, idx) in props.items" :key="itemKey(item, idx)">
            <div
              v-if="item.children?.length"
              class="mw-site-header__dropdown-wrap"
              @mouseenter="openDesktopDropdown(itemKey(item, idx))"
              @mouseleave="scheduleCloseDropdown"
            >
              <button
                type="button"
                class="mw-site-header__link mw-site-header__dropdown-trigger"
                :class="{ active: item.active || openDropdown === itemKey(item, idx) }"
                :data-dropdown-key="itemKey(item, idx)"
                :aria-expanded="openDropdown === itemKey(item, idx)"
                @click="toggleDesktopDropdown(itemKey(item, idx))"
              >
                <span>{{ item.label }}</span>
                <ChevronDown
                  class="mw-site-header__chevron"
                  :class="{ 'is-open': openDropdown === itemKey(item, idx) }"
                  aria-hidden="true"
                />
              </button>
            </div>

            <a
              v-else
              :href="item.href"
              :target="item.external ? '_blank' : undefined"
              :rel="item.external ? 'noopener noreferrer' : undefined"
              class="mw-site-header__link"
              :class="{ active: item.active }"
              :aria-current="item.active ? 'page' : undefined"
              @click="onNavClick($event, item)"
              >{{ item.label }}</a
            >
          </template>
        </nav>

        <span
          v-if="props.items.length && (showLang || showTheme || $slots.actions)"
          class="mw-site-header__divider"
          aria-hidden="true"
        />

        <div class="mw-site-header__utilities">
          <button
            v-if="showLang"
            type="button"
            class="mw-site-header__icon-btn mw-site-header__lang"
            :aria-label="resolvedLangTitle"
            :title="resolvedLangTitle"
            @click="toggleLang"
          >{{ langLabel }}</button>

          <button
            v-if="showTheme"
            type="button"
            class="mw-site-header__icon-btn mw-site-header__theme-btn"
            :data-theme-state="themeResolved"
            :aria-label="resolvedThemeLabel"
            :title="resolvedThemeLabel"
            @click="toggleTheme($event)"
          >
            <span class="mw-site-header__theme-stage" aria-hidden="true">
              <Sun class="mw-site-header__theme-icon mw-site-header__theme-icon--sun" />
              <Moon class="mw-site-header__theme-icon mw-site-header__theme-icon--moon" />
            </span>
          </button>

          <slot name="actions" />
        </div>
      </div>

      <div class="mw-site-header__mobile-bar">
        <div v-if="$slots['mobile-bar-actions']" class="mw-site-header__mobile-bar-actions">
          <slot name="mobile-bar-actions" :close-drawer="closeDrawer" />
        </div>
        <button
          ref="burgerRef"
          type="button"
          class="mw-site-header__burger"
          :class="{ 'is-open': menuOpen }"
          :aria-expanded="menuOpen"
          aria-controls="mw-site-header-drawer"
          :aria-label="resolvedMenuLabel"
          @click="toggleDrawer"
        >
          <Menu v-if="!menuOpen" aria-hidden="true" />
          <X v-else aria-hidden="true" />
        </button>
      </div>
    </div>

    <div
      v-if="menuOpen"
      id="mw-site-header-drawer"
      ref="drawerRef"
      class="mw-site-header__drawer"
      role="dialog"
      aria-modal="true"
      :aria-label="resolvedMenuLabel"
      tabindex="-1"
    >
      <nav v-if="props.items.length" class="mw-site-header__drawer-nav" :aria-label="resolvedNavigationLabel">
        <template v-for="(item, idx) in props.items" :key="itemKey(item, idx)">
          <div v-if="item.children?.length" class="mw-site-header__drawer-group">
            <button
              type="button"
              class="mw-site-header__drawer-group-btn"
              :aria-expanded="isMobileGroupOpen(itemKey(item, idx))"
              @click="toggleMobileGroup(itemKey(item, idx))"
            >
              <span>{{ item.label }}</span>
              <ChevronDown
                class="mw-site-header__chevron"
                :class="{ 'is-open': isMobileGroupOpen(itemKey(item, idx)) }"
                aria-hidden="true"
              />
            </button>
            <div v-if="isMobileGroupOpen(itemKey(item, idx))" class="mw-site-header__drawer-sublist">
              <template
                v-for="(grp, gIdx) in groupedChildren(item.children)"
                :key="grp.group ?? `mgrp-${gIdx}`"
              >
                <div v-if="grp.group" class="mw-site-header__drawer-subhead">{{ grp.group }}</div>
                <a
                  v-for="child in grp.items"
                  :key="`${child.href}:${child.label}`"
                  :href="child.href"
                  :target="child.external ? '_blank' : undefined"
                  :rel="child.external ? 'noopener noreferrer' : undefined"
                  class="mw-site-header__drawer-sublink"
                  @click="onNavClick($event, item, child)"
                >
                  <span class="mw-site-header__dropdown-head">
                    <span class="mw-site-header__drawer-sublink-title">{{ child.label }}</span>
                    <span v-if="child.badge" class="mw-site-header__dropdown-badge">{{ child.badge }}</span>
                  </span>
                  <span v-if="child.desc" class="mw-site-header__drawer-sublink-desc">{{ child.desc }}</span>
                </a>
              </template>
            </div>
          </div>

          <a
            v-else
            :href="item.href"
            :target="item.external ? '_blank' : undefined"
            :rel="item.external ? 'noopener noreferrer' : undefined"
            class="mw-site-header__drawer-link"
            :class="{ active: item.active }"
            :aria-current="item.active ? 'page' : undefined"
            @click="onNavClick($event, item)"
            >{{ item.label }}</a
          >
        </template>
      </nav>

      <div v-if="showLang || showTheme || $slots['mobile-actions']" class="mw-site-header__drawer-footer">
        <div v-if="showLang || showTheme" class="mw-site-header__drawer-prefs">
          <button
            v-if="showLang"
            type="button"
            class="mw-site-header__drawer-pref-btn mw-site-header__lang"
            :aria-label="resolvedLangTitle"
            @click="toggleLang(); closeDrawer()"
          >
            <Globe class="mw-site-header__pref-icon" aria-hidden="true" />
            <span>{{ resolvedLangTitle }}</span>
            <span class="mw-site-header__pref-pill">{{ langLabel }}</span>
          </button>

          <button
            v-if="showTheme"
            type="button"
            class="mw-site-header__drawer-pref-btn mw-site-header__theme-btn"
            :data-theme-state="themeResolved"
            :aria-label="resolvedThemeLabel"
            @click="toggleTheme($event)"
          >
            <span class="mw-site-header__theme-stage" aria-hidden="true">
              <Sun class="mw-site-header__theme-icon mw-site-header__theme-icon--sun" />
              <Moon class="mw-site-header__theme-icon mw-site-header__theme-icon--moon" />
            </span>
            <span>{{ resolvedThemeLabel }}</span>
          </button>
        </div>

        <!-- 抽屉状态只在壳内部；宿主把链接拦成 SPA 导航时（不整页重载），须自行调用 closeDrawer 收抽屉 -->
        <div v-if="$slots['mobile-actions']" class="mw-site-header__drawer-row">
          <slot name="mobile-actions" :close-drawer="closeDrawer" />
        </div>
      </div>
    </div>
  </header>

  <Teleport to="body">
    <div
      v-if="activeDropdownEntry"
      ref="dropdownBridgeRef"
      class="mw-site-header__dropdown-bridge"
      :class="{ 'is-mega': activeDropdownEntry.groups.length >= 2 }"
      :style="dropdownBridgeStyle"
      :data-theme="dropdownTheme"
      @mouseenter="clearDropdownTimer"
      @mouseleave="scheduleCloseDropdown"
    >
      <div
        ref="dropdownEl"
        v-frost-surface="{ variant: 'regular', motion: 'grow', open: Boolean(activeDropdownEntry) }"
        class="mw-site-header__dropdown mw-frost"
        :class="{ 'mw-site-header__dropdown--mega': activeDropdownEntry.groups.length >= 2 }"
      >
        <div
          v-for="(grp, gIdx) in activeDropdownEntry.groups"
          :key="grp.group ?? `col-${gIdx}`"
          class="mw-site-header__dropdown-col"
          :class="{ 'is-secondary': gIdx > 0 }"
        >
          <div v-if="grp.group" class="mw-site-header__dropdown-group">{{ grp.group }}</div>
          <a
            v-for="child in grp.items"
            :key="`${child.href}:${child.label}`"
            :href="child.href"
            :target="child.external ? '_blank' : undefined"
            :rel="child.external ? 'noopener noreferrer' : undefined"
            class="mw-site-header__dropdown-item"
            @click="onNavClick($event, activeDropdownEntry.item, child)"
          >
            <span class="mw-site-header__dropdown-head">
              <span class="mw-site-header__dropdown-title">{{ child.label }}</span>
              <span v-if="child.badge" class="mw-site-header__dropdown-badge">{{ child.badge }}</span>
            </span>
            <span v-if="child.desc" class="mw-site-header__dropdown-desc">{{ child.desc }}</span>
          </a>
        </div>
      </div>
    </div>
  </Teleport>
</template>
