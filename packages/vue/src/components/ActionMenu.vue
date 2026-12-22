<script setup lang="ts">
import {
  computed,
  nextTick,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  ref,
  useAttrs,
  watch,
  type Directive,
  type StyleValue,
} from "vue";
import { ChevronRight } from "lucide-vue-next";
import { vTooltip as vMwTooltip } from "../lib/tooltip";
import { useOverlayLayer } from "../lib/overlay-layer.js";
import { vFrostSurface } from "../lib/frost.js";
import type { ActionMenuItem } from "./action-menu";

defineOptions({
  name: "MwActionMenu",
  inheritAttrs: false,
});

export interface ActionMenuProps {
  items: ActionMenuItem[];
  open?: boolean;
  appendTo?: string | HTMLElement;
}

const props = withDefaults(defineProps<ActionMenuProps>(), {
  open: undefined,
  appendTo: "body",
});

const emit = defineEmits<{
  "update:open": [value: boolean];
  show: [];
  hide: [];
}>();

const vTooltip = vMwTooltip as unknown as Directive<HTMLElement, string | undefined>;
const attrs = useAttrs();

const VIEWPORT_PADDING = 8;

const internalOpen = ref<boolean>(props.open ?? false);
const menuRef = ref<HTMLElement | null>(null);
const submenuRef = ref<HTMLElement | null>(null);
const triggerEl = ref<HTMLElement | null>(null);
const position = ref<{ x: number; y: number }>({ x: VIEWPORT_PADDING, y: VIEWPORT_PADDING });
const submenuPosition = ref<{ x: number; y: number }>({ x: VIEWPORT_PADDING, y: VIEWPORT_PADDING });

const focusedIndex = ref<number>(-1);
const activeSubmenuIndex = ref<number | null>(null);
const submenuFocusedIndex = ref<number>(-1);

const itemRefs = new Map<number, HTMLButtonElement>();
const subItemRefs = new Map<number, HTMLButtonElement>();

function setItemRef(index: number, el: HTMLButtonElement | null) {
  if (el) {
    itemRefs.set(index, el);
  } else {
    itemRefs.delete(index);
  }
}

function setSubItemRef(index: number, el: HTMLButtonElement | null) {
  if (el) {
    subItemRefs.set(index, el);
  } else {
    subItemRefs.delete(index);
  }
}

function isItemVisible(item: ActionMenuItem): boolean {
  if (item.visible === undefined) return true;
  return typeof item.visible === "function" ? Boolean(item.visible()) : Boolean(item.visible);
}

function isItemDisabled(item: ActionMenuItem): boolean {
  return typeof item.disabled === "function" ? Boolean(item.disabled()) : Boolean(item.disabled);
}

function resolveLabel(item: ActionMenuItem): string {
  if (typeof item.label === "function") return item.label();
  return item.label ?? "";
}

function getSubItems(item: ActionMenuItem): ActionMenuItem[] {
  const raw = item.children ?? item.items;
  if (!Array.isArray(raw)) return [];
  return raw.filter(isItemVisible);
}

function hasSubmenu(item: ActionMenuItem): boolean {
  return !isItemDisabled(item) && getSubItems(item).length > 0;
}

const visibleItems = computed<ActionMenuItem[]>(() =>
  (props.items ?? []).filter(isItemVisible),
);

const activeParentItem = computed<ActionMenuItem | undefined>(() =>
  activeSubmenuIndex.value !== null ? visibleItems.value[activeSubmenuIndex.value] : undefined,
);
const activeSubItems = computed<ActionMenuItem[]>(() =>
  activeParentItem.value && hasSubmenu(activeParentItem.value)
    ? getSubItems(activeParentItem.value)
    : [],
);

const deactivated = ref(false);
const isOpen = computed<boolean>(
  () => !deactivated.value && (props.open !== undefined ? props.open : internalOpen.value),
);
const isSubmenuOpen = computed<boolean>(
  () => isOpen.value && activeSubmenuIndex.value !== null && activeSubItems.value.length > 0,
);
const layer = useOverlayLayer(() => isOpen.value);
const submenuLayer = useOverlayLayer(() => isSubmenuOpen.value);

const teleportDisabled = computed(() => props.appendTo === "self");
const teleportTarget = computed(() =>
  props.appendTo && props.appendTo !== "self" ? props.appendTo : "body",
);

const rootClass = computed(() => ["mw-action-menu", "mw-frost", attrs.class]);
const rootAttrs = computed(() => {
  const { class: _class, style: _style, ...rest } = attrs;
  return rest;
});

const floatingStyle = computed<StyleValue>(() => [
  {
    left: `${position.value.x}px`,
    top: `${position.value.y}px`,
  },
  layer.layerZ.value ? { zIndex: layer.layerZ.value } : undefined,
  attrs.style as StyleValue,
]);

const submenuFloatingStyle = computed<StyleValue>(() => [
  {
    left: `${submenuPosition.value.x}px`,
    top: `${submenuPosition.value.y}px`,
  },
  submenuLayer.layerZ.value
    ? { zIndex: submenuLayer.layerZ.value }
    : layer.layerZ.value
      ? { zIndex: layer.layerZ.value }
      : undefined,
]);

function clampToViewport(x: number, y: number, menuEl?: HTMLElement | null): { x: number; y: number } {
  const vw = typeof window !== "undefined" && window.innerWidth > 0 ? window.innerWidth : 1024;
  const vh = typeof window !== "undefined" && window.innerHeight > 0 ? window.innerHeight : 768;
  const rect = menuEl?.getBoundingClientRect();
  const width = rect && rect.width > 0 ? rect.width : 200;
  const height = rect && rect.height > 0 ? rect.height : 0;
  const maxX = Math.max(VIEWPORT_PADDING, vw - width - VIEWPORT_PADDING);
  const maxY = Math.max(VIEWPORT_PADDING, vh - height - VIEWPORT_PADDING);
  return {
    x: Math.min(Math.max(VIEWPORT_PADDING, x), maxX),
    y: Math.min(Math.max(VIEWPORT_PADDING, y), maxY),
  };
}

function resolveAnchorElement(
  event?: Event | null,
  target?: HTMLElement | null,
): HTMLElement | null {
  if (target instanceof HTMLElement) return target;
  if (event?.currentTarget instanceof HTMLElement) return event.currentTarget;
  if (event?.target instanceof HTMLElement) return event.target;
  if (
    typeof document !== "undefined" &&
    document.activeElement instanceof HTMLElement &&
    document.activeElement !== document.body
  ) {
    return document.activeElement;
  }
  return null;
}

function computeCoordinates(
  event?: Event | null,
  target?: HTMLElement | null,
): { x: number; y: number } {
  if (
    !target &&
    event instanceof MouseEvent &&
    (event.type === "contextmenu" || event.clientX > 0 || event.clientY > 0)
  ) {
    return clampToViewport(event.clientX, event.clientY, menuRef.value);
  }

  const anchor =
    target instanceof HTMLElement
      ? target
      : event?.currentTarget instanceof HTMLElement
        ? event.currentTarget
        : event?.target instanceof HTMLElement
          ? event.target
          : null;

  if (anchor) {
    const rect = anchor.getBoundingClientRect();
    return clampToViewport(rect.left, rect.bottom + 4, menuRef.value);
  }

  if (event instanceof MouseEvent) {
    return clampToViewport(event.clientX, event.clientY, menuRef.value);
  }

  return clampToViewport(VIEWPORT_PADDING, VIEWPORT_PADDING, menuRef.value);
}

let listenersAttached = false;

function addGlobalListeners() {
  if (listenersAttached || typeof document === "undefined" || typeof window === "undefined") {
    return;
  }
  listenersAttached = true;
  document.addEventListener("pointerdown", onDocumentPointerDown, true);
  document.addEventListener("mousedown", onDocumentPointerDown, true);
  document.addEventListener("keydown", onDocumentKeydown);
  window.addEventListener("scroll", onWindowScroll, true);
  window.addEventListener("resize", onWindowResize);
}

function removeGlobalListeners() {
  if (!listenersAttached || typeof document === "undefined" || typeof window === "undefined") {
    return;
  }
  listenersAttached = false;
  document.removeEventListener("pointerdown", onDocumentPointerDown, true);
  document.removeEventListener("mousedown", onDocumentPointerDown, true);
  document.removeEventListener("keydown", onDocumentKeydown);
  window.removeEventListener("scroll", onWindowScroll, true);
  window.removeEventListener("resize", onWindowResize);
}

function resetMenuState() {
  cancelSubmenuSwitchTimer();
  lastPointer = null;
  prevPointer = null;
  focusedIndex.value = -1;
  activeSubmenuIndex.value = null;
  submenuFocusedIndex.value = -1;
  itemRefs.clear();
  subItemRefs.clear();
}

function computeSubmenuPosition() {
  if (activeSubmenuIndex.value === null) return;
  const parentEl = itemRefs.get(activeSubmenuIndex.value) ?? menuRef.value;
  if (!parentEl || typeof window === "undefined") return;
  const parentRect = parentEl.getBoundingClientRect();
  const subEl = submenuRef.value;
  const subRect = subEl?.getBoundingClientRect();
  const subW =
    subEl && subEl.offsetWidth > 0
      ? subEl.offsetWidth
      : subRect && subRect.width > 0
        ? subRect.width
        : 200;
  const subH =
    subEl && subEl.offsetHeight > 0
      ? subEl.offsetHeight
      : subRect && subRect.height > 0
        ? subRect.height
        : 0;
  const vw = window.innerWidth > 0 ? window.innerWidth : 1024;
  const vh = window.innerHeight > 0 ? window.innerHeight : 768;
  const gap = 4;
  const fitsRight = parentRect.right + gap + subW <= vw - VIEWPORT_PADDING;
  const fitsLeft = parentRect.left - gap - subW >= VIEWPORT_PADDING;
  const preferredX =
    fitsRight || !fitsLeft ? parentRect.right + gap : parentRect.left - subW - gap;
  const preferredY = parentRect.top - 4;
  const maxX = Math.max(VIEWPORT_PADDING, vw - subW - VIEWPORT_PADDING);
  const maxY = Math.max(VIEWPORT_PADDING, vh - subH - VIEWPORT_PADDING);
  submenuPosition.value = {
    x: Math.round(Math.min(Math.max(VIEWPORT_PADDING, preferredX), maxX)),
    y: Math.round(Math.min(Math.max(VIEWPORT_PADDING, preferredY), maxY)),
  };
}

watch(
  isSubmenuOpen,
  (open) => {
    if (!open) return;
    computeSubmenuPosition();
    void nextTick(() => {
      computeSubmenuPosition();
    });
  },
  { flush: "sync" },
);

watch(
  () => props.open,
  (val) => {
    if (val !== undefined) {
      internalOpen.value = val;
    }
  },
  { flush: "sync" },
);

watch(
  isOpen,
  (next, prev) => {
    if (next && !prev) {
      addGlobalListeners();
      emit("show");
      void nextTick(() => {
        position.value = clampToViewport(position.value.x, position.value.y, menuRef.value);
        menuRef.value?.focus();
      });
    } else if (!next && prev) {
      removeGlobalListeners();
      resetMenuState();
      emit("hide");
    }
  },
  { flush: "sync" },
);

function setOpen(next: boolean) {
  if (next === isOpen.value && props.open !== undefined) {
    return;
  }
  internalOpen.value = next;
  emit("update:open", next);
}

function show(event: Event, target?: HTMLElement | null) {
  triggerEl.value = resolveAnchorElement(event, target);
  position.value = computeCoordinates(event, target);
  focusedIndex.value = -1;
  activeSubmenuIndex.value = null;
  submenuFocusedIndex.value = -1;

  if (isOpen.value) {
    void nextTick(() => {
      position.value = clampToViewport(position.value.x, position.value.y, menuRef.value);
      menuRef.value?.focus();
    });
    return;
  }

  setOpen(true);
}

function hide() {
  if (!isOpen.value && !internalOpen.value) {
    removeGlobalListeners();
    return;
  }
  setOpen(false);
}

function toggle(event: Event, target?: HTMLElement | null) {
  if (isOpen.value) {
    hide();
  } else {
    show(event, target);
  }
}

function activateLeafItem(event: Event, item: ActionMenuItem) {
  item.command?.({ originalEvent: event, item });
  if (typeof item.url === "string" && item.url && typeof window !== "undefined") {
    window.open(
      item.url,
      typeof item.target === "string" ? item.target : "_self",
      item.target === "_blank" ? "noopener,noreferrer" : undefined,
    );
  }
  hide();
}

let lastPointer: { x: number; y: number } | null = null;
let prevPointer: { x: number; y: number } | null = null;
let submenuSwitchTimer: ReturnType<typeof setTimeout> | null = null;

function cancelSubmenuSwitchTimer() {
  if (submenuSwitchTimer !== null) {
    clearTimeout(submenuSwitchTimer);
    submenuSwitchTimer = null;
  }
}

function onMenuMouseMove(event: MouseEvent) {
  prevPointer = lastPointer;
  lastPointer = { x: event.clientX, y: event.clientY };
}

function pointInTriangle(
  p: { x: number; y: number },
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number },
): boolean {
  const sign = (p1: { x: number; y: number }, p2: { x: number; y: number }, p3: { x: number; y: number }) =>
    (p1.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p3.y);
  const d1 = sign(p, a, b);
  const d2 = sign(p, b, c);
  const d3 = sign(p, c, a);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

function isMovingTowardSubmenu(currentPoint: { x: number; y: number }): boolean {
  const origin = prevPointer ?? lastPointer;
  if (!origin || !submenuRef.value) return false;
  const rect = submenuRef.value.getBoundingClientRect();
  if (rect.width <= 0 && rect.height <= 0) return false;
  const pad = 8;
  const isOnRight = rect.left >= origin.x;
  const edgeX = isOnRight ? rect.left : rect.right;
  const topCorner = { x: edgeX, y: rect.top - pad };
  const bottomCorner = { x: edgeX, y: rect.bottom + pad };
  return pointInTriangle(currentPoint, origin, topCorner, bottomCorner);
}

function applyRowHover(index: number, item: ActionMenuItem) {
  focusedIndex.value = index;
  submenuFocusedIndex.value = -1;
  if (hasSubmenu(item)) {
    activeSubmenuIndex.value = index;
  } else {
    activeSubmenuIndex.value = null;
  }
}

function onRowMouseEnter(event: MouseEvent, index: number, item: ActionMenuItem) {
  cancelSubmenuSwitchTimer();
  if (
    activeSubmenuIndex.value !== null &&
    activeSubmenuIndex.value !== index &&
    isMovingTowardSubmenu({ x: event.clientX, y: event.clientY })
  ) {
    submenuSwitchTimer = setTimeout(() => {
      submenuSwitchTimer = null;
      applyRowHover(index, item);
    }, 160);
    return;
  }
  applyRowHover(index, item);
}

function onSubRowMouseEnter(subIndex: number) {
  submenuFocusedIndex.value = subIndex;
}

function onItemClick(event: MouseEvent, index: number, item: ActionMenuItem) {
  if (isItemDisabled(item)) {
    event.preventDefault();
    return;
  }
  if (getSubItems(item).length > 0) {
    activeSubmenuIndex.value = index;
    return;
  }
  activateLeafItem(event, item);
}

function onSubItemClick(event: MouseEvent, subItem: ActionMenuItem) {
  if (isItemDisabled(subItem)) {
    event.preventDefault();
    return;
  }
  activateLeafItem(event, subItem);
}

function getNavigableIndices(list: ActionMenuItem[]): number[] {
  const indices: number[] = [];
  for (let i = 0; i < list.length; i += 1) {
    const entry = list[i];
    if (!entry.separator && !isItemDisabled(entry)) {
      indices.push(i);
    }
  }
  if (indices.length > 0) return indices;
  for (let i = 0; i < list.length; i += 1) {
    if (!list[i].separator) {
      indices.push(i);
    }
  }
  return indices;
}

function findMovedIndex(
  list: ActionMenuItem[],
  current: number,
  direction: "next" | "prev" | "first" | "last",
): number {
  const indices = getNavigableIndices(list);
  if (indices.length === 0) return -1;
  if (direction === "first") return indices[0];
  if (direction === "last") return indices[indices.length - 1];

  const pos = indices.indexOf(current);
  if (direction === "next") {
    if (pos === -1) return indices[0];
    return indices[(pos + 1) % indices.length];
  }
  if (pos === -1) return indices[indices.length - 1];
  return indices[(pos - 1 + indices.length) % indices.length];
}

function focusRootItem(index: number) {
  focusedIndex.value = index;
  if (activeSubmenuIndex.value !== null && activeSubmenuIndex.value !== index) {
    activeSubmenuIndex.value = null;
    submenuFocusedIndex.value = -1;
  }
  void nextTick(() => {
    itemRefs.get(index)?.focus();
  });
}

function focusSubItem(subIndex: number) {
  submenuFocusedIndex.value = subIndex;
  void nextTick(() => {
    subItemRefs.get(subIndex)?.focus();
  });
}

function onMenuKeydown(event: KeyboardEvent) {
  if (!isOpen.value) return;

  const inSubmenu = activeSubmenuIndex.value !== null && submenuFocusedIndex.value >= 0;
  const activeParent =
    activeSubmenuIndex.value !== null ? visibleItems.value[activeSubmenuIndex.value] : undefined;
  const subList = activeParent ? getSubItems(activeParent) : [];

  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    const restoreTarget = triggerEl.value;
    hide();
    if (
      restoreTarget &&
      typeof restoreTarget.focus === "function" &&
      typeof document !== "undefined" &&
      document.contains(restoreTarget)
    ) {
      restoreTarget.focus();
    }
    return;
  }

  if (event.key === "ArrowDown") {
    event.preventDefault();
    event.stopPropagation();
    if (inSubmenu && subList.length > 0) {
      const nextSub = findMovedIndex(subList, submenuFocusedIndex.value, "next");
      if (nextSub >= 0) focusSubItem(nextSub);
      return;
    }
    const nextIdx = findMovedIndex(visibleItems.value, focusedIndex.value, "next");
    if (nextIdx >= 0) focusRootItem(nextIdx);
    return;
  }

  if (event.key === "ArrowUp") {
    event.preventDefault();
    event.stopPropagation();
    if (inSubmenu && subList.length > 0) {
      const prevSub = findMovedIndex(subList, submenuFocusedIndex.value, "prev");
      if (prevSub >= 0) focusSubItem(prevSub);
      return;
    }
    const prevIdx = findMovedIndex(visibleItems.value, focusedIndex.value, "prev");
    if (prevIdx >= 0) focusRootItem(prevIdx);
    return;
  }

  if (event.key === "Home") {
    event.preventDefault();
    event.stopPropagation();
    if (inSubmenu && subList.length > 0) {
      const firstSub = findMovedIndex(subList, submenuFocusedIndex.value, "first");
      if (firstSub >= 0) focusSubItem(firstSub);
      return;
    }
    const firstIdx = findMovedIndex(visibleItems.value, focusedIndex.value, "first");
    if (firstIdx >= 0) focusRootItem(firstIdx);
    return;
  }

  if (event.key === "End") {
    event.preventDefault();
    event.stopPropagation();
    if (inSubmenu && subList.length > 0) {
      const lastSub = findMovedIndex(subList, submenuFocusedIndex.value, "last");
      if (lastSub >= 0) focusSubItem(lastSub);
      return;
    }
    const lastIdx = findMovedIndex(visibleItems.value, focusedIndex.value, "last");
    if (lastIdx >= 0) focusRootItem(lastIdx);
    return;
  }

  if (event.key === "ArrowRight") {
    const idx =
      focusedIndex.value >= 0
        ? focusedIndex.value
        : findMovedIndex(visibleItems.value, -1, "first");
    const currentItem = idx >= 0 ? visibleItems.value[idx] : undefined;
    if (currentItem && hasSubmenu(currentItem)) {
      event.preventDefault();
      event.stopPropagation();
      focusedIndex.value = idx;
      activeSubmenuIndex.value = idx;
      const children = getSubItems(currentItem);
      const firstSub = findMovedIndex(children, -1, "first");
      if (firstSub >= 0) {
        focusSubItem(firstSub);
      }
    }
    return;
  }

  if (event.key === "ArrowLeft") {
    if (activeSubmenuIndex.value !== null) {
      event.preventDefault();
      event.stopPropagation();
      const parentIdx = activeSubmenuIndex.value;
      activeSubmenuIndex.value = null;
      submenuFocusedIndex.value = -1;
      focusedIndex.value = parentIdx;
      void nextTick(() => {
        itemRefs.get(parentIdx)?.focus();
      });
    }
    return;
  }

  if (event.key === "Enter" || event.key === " ") {
    if (inSubmenu && subList.length > 0) {
      const subItem = subList[submenuFocusedIndex.value];
      if (subItem && !subItem.separator) {
        event.preventDefault();
        event.stopPropagation();
        if (!isItemDisabled(subItem)) {
          activateLeafItem(event, subItem);
        }
      }
      return;
    }

    const idx = focusedIndex.value;
    const item = idx >= 0 ? visibleItems.value[idx] : undefined;
    if (!item || item.separator) return;
    event.preventDefault();
    event.stopPropagation();
    if (isItemDisabled(item)) return;

    if (getSubItems(item).length > 0) {
      activeSubmenuIndex.value = idx;
      const firstSub = findMovedIndex(getSubItems(item), -1, "first");
      if (firstSub >= 0) {
        focusSubItem(firstSub);
      }
      return;
    }

    activateLeafItem(event, item);
  }
}

function onDocumentKeydown(event: KeyboardEvent) {
  if (!isOpen.value) return;
  if (
    event.target instanceof Node &&
    (menuRef.value?.contains(event.target) || submenuRef.value?.contains(event.target))
  ) {
    return;
  }
  onMenuKeydown(event);
}

function onDocumentPointerDown(event: Event) {
  if (!isOpen.value) return;
  const target = event.target as Node | null;
  if (target && (menuRef.value?.contains(target) || submenuRef.value?.contains(target))) {
    return;
  }
  hide();
}

function onWindowScroll(event: Event) {
  if (!isOpen.value) return;
  const target = event.target as Node | null;
  if (target && (menuRef.value?.contains(target) || submenuRef.value?.contains(target))) {
    return;
  }
  hide();
}

function onWindowResize() {
  if (!isOpen.value) return;
  hide();
}

onDeactivated(() => {
  if (isOpen.value) hide();
  deactivated.value = true;
  removeGlobalListeners();
  resetMenuState();
  triggerEl.value = null;
});

onActivated(() => {
  deactivated.value = false;
});

onBeforeUnmount(() => {
  removeGlobalListeners();
  resetMenuState();
  triggerEl.value = null;
});

defineExpose({
  show,
  hide,
  toggle,
});
</script>

<template>
  <Teleport :to="teleportTarget" :disabled="teleportDisabled">
    <Transition name="mw-action-menu">
    <div
      v-if="isOpen"
      ref="menuRef"
      v-frost-surface="{ variant: 'regular', motion: 'grow', open: isOpen }"
      v-bind="rootAttrs"
      :class="rootClass"
      :style="floatingStyle"
      role="menu"
      tabindex="-1"
      @mousemove="onMenuMouseMove"
      @keydown="onMenuKeydown"
    >
      <template v-for="(item, index) in visibleItems" :key="item.key ?? index">
        <div
          v-if="item.separator"
          role="separator"
          class="mw-action-menu__separator"
        />
        <div
          v-else
          class="mw-action-menu__row"
          :class="[
            isItemDisabled(item) && 'mw-action-menu__row--disabled',
            activeSubmenuIndex === index && 'mw-action-menu__row--expanded',
            item.class,
          ]"
          :style="item.style"
          @mouseenter="onRowMouseEnter($event, index, item)"
        >
          <button
            :ref="(el) => setItemRef(index, el as HTMLButtonElement | null)"
            type="button"
            role="menuitem"
            class="mw-action-menu__item"
            :class="[
              item.danger && 'mw-action-menu__item--danger',
              isItemDisabled(item) && 'mw-action-menu__item--disabled',
            ]"
            :aria-disabled="isItemDisabled(item) || undefined"
            :aria-haspopup="getSubItems(item).length > 0 ? 'menu' : undefined"
            :aria-expanded="
              getSubItems(item).length > 0 && !isItemDisabled(item)
                ? activeSubmenuIndex === index
                : undefined
            "
            :data-disabled="isItemDisabled(item) ? '' : undefined"
            :data-danger="item.danger ? '' : undefined"
            :data-highlighted="focusedIndex === index ? '' : undefined"
            :tabindex="focusedIndex === index ? 0 : -1"
            v-tooltip.top="item.tooltip"
            @focus="focusedIndex = index"
            @click="onItemClick($event, index, item)"
          >
            <slot name="icon" :item="item">
              <component
                :is="item.icon"
                v-if="item.icon"
                class="mw-action-menu__icon"
                aria-hidden="true"
              />
            </slot>
            <span class="mw-action-menu__label">{{ resolveLabel(item) }}</span>
            <span v-if="item.shortcut" class="mw-action-menu__shortcut">{{ item.shortcut }}</span>
            <span
              v-if="getSubItems(item).length > 0"
              class="mw-action-menu__submenu-caret"
              aria-hidden="true"
            >
              <ChevronRight aria-hidden="true" />
            </span>
          </button>
        </div>
      </template>
    </div>
    </Transition>
  </Teleport>

  <Teleport :to="teleportTarget" :disabled="teleportDisabled">
    <Transition name="mw-action-menu">
      <div
        v-if="isSubmenuOpen"
        ref="submenuRef"
        role="menu"
        v-frost-surface="{ variant: 'regular', motion: 'grow', open: isSubmenuOpen }"
        class="mw-action-menu mw-action-menu__submenu mw-frost"
        :style="submenuFloatingStyle"
        tabindex="-1"
        @mouseenter="cancelSubmenuSwitchTimer()"
        @keydown="onMenuKeydown"
      >
        <template
          v-for="(subItem, subIndex) in activeSubItems"
          :key="subItem.key ?? `sub-${subIndex}`"
        >
          <div
            v-if="subItem.separator"
            role="separator"
            class="mw-action-menu__separator"
          />
          <div
            v-else
            class="mw-action-menu__row"
            :class="[
              isItemDisabled(subItem) && 'mw-action-menu__row--disabled',
              subItem.class,
            ]"
            :style="subItem.style"
            @mouseenter="onSubRowMouseEnter(subIndex)"
          >
            <button
              :ref="(el) => setSubItemRef(subIndex, el as HTMLButtonElement | null)"
              type="button"
              role="menuitem"
              class="mw-action-menu__item"
              :class="[
                subItem.danger && 'mw-action-menu__item--danger',
                isItemDisabled(subItem) && 'mw-action-menu__item--disabled',
              ]"
              :aria-disabled="isItemDisabled(subItem) || undefined"
              :data-disabled="isItemDisabled(subItem) ? '' : undefined"
              :data-danger="subItem.danger ? '' : undefined"
              :data-highlighted="submenuFocusedIndex === subIndex ? '' : undefined"
              :tabindex="submenuFocusedIndex === subIndex ? 0 : -1"
              v-tooltip.top="subItem.tooltip"
              @focus="submenuFocusedIndex = subIndex"
              @click="onSubItemClick($event, subItem)"
            >
              <slot name="icon" :item="subItem">
                <component
                  :is="subItem.icon"
                  v-if="subItem.icon"
                  class="mw-action-menu__icon"
                  aria-hidden="true"
                />
              </slot>
              <span class="mw-action-menu__label">{{ resolveLabel(subItem) }}</span>
              <span v-if="subItem.shortcut" class="mw-action-menu__shortcut">{{
                subItem.shortcut
              }}</span>
            </button>
          </div>
        </template>
      </div>
    </Transition>
  </Teleport>
</template>
