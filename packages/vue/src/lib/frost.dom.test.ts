import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick, ref, withDirectives } from "vue";
import { mount } from "@vue/test-utils";
import { attachRailIndicator, attachToastSwipe } from "@mango-write/ui-core/runtime/motion";
import { attachRailLens, attachSliderLens, attachSwitchLens } from "@mango-write/ui-core/runtime/lens";
import Reveal from "../components/Reveal.vue";
import Swap from "../components/Swap.vue";
import {
  FROST_PRESET_OPACITY,
  getFrostConfig,
  initFrost,
  resetFrostController,
  setFrostOpacity,
  setFrostPreset,
  setFrostTier,
  setMotionTempo,
  vFrostSurface,
} from "./frost.js";

describe("vue/lib/frost global controller", () => {
  beforeEach(() => {
    resetFrostController();
    document.documentElement.className = "";
    delete document.documentElement.dataset.frostTier;
    delete document.documentElement.dataset.frostPreset;
    delete document.documentElement.dataset.motionTempo;
    document.documentElement.style.removeProperty("--frost-opacity");
    localStorage.clear();
  });

  afterEach(() => {
    resetFrostController();
  });

  it("syncs global opacity, presets, and tempo to documentElement", () => {
    const initial = initFrost();
    expect(initial.opacity).toBe(FROST_PRESET_OPACITY.balanced);
    expect(initial.preset).toBe("balanced");
    expect(document.documentElement.dataset.frostPreset).toBe("balanced");
    expect(document.documentElement.style.getPropertyValue("--frost-opacity")).toBe("0.62");

    const clear = setFrostPreset("clear");
    expect(clear.opacity).toBe(0.35);
    expect(document.documentElement.dataset.frostPreset).toBe("clear");
    expect(document.documentElement.style.getPropertyValue("--frost-opacity")).toBe("0.35");

    const custom = setFrostOpacity(0.51);
    expect(custom.preset).toBeNull();
    expect(document.documentElement.dataset.frostPreset).toBeUndefined();
    expect(document.documentElement.style.getPropertyValue("--frost-opacity")).toBe("0.51");

    setMotionTempo("quick");
    expect(document.documentElement.dataset.motionTempo).toBe("quick");
    setMotionTempo("default");
    expect(document.documentElement.dataset.motionTempo).toBeUndefined();
  });

  it("degrades immediately to solid when html.mw-lowfx is toggled on", async () => {
    initFrost({ defaultTier: "lightweight" });
    setFrostTier("lightweight");
    expect(getFrostConfig().resolvedTier).toBe("lightweight");

    document.documentElement.classList.add("mw-lowfx");
    await Promise.resolve();
    expect(getFrostConfig().resolvedTier).toBe("solid");
    expect(document.documentElement.dataset.frostTier).toBe("solid");
  });

  it("unwraps Reka popper wrapper so Floating UI transform is never clobbered", () => {
    initFrost({ defaultTier: "lightweight" });
    const WrapperComp = defineComponent({
      setup() {
        return () =>
          withDirectives(
            h(
              "div",
              {
                "data-reka-popper-content-wrapper": "",
                style: "position: fixed; left: 0px; top: 0px; transform: translate(640px, 56px);",
              },
              [h("div", { class: "mw-popover mw-frost" }, "panel")],
            ),
            [[vFrostSurface, { motion: "morph", open: true, side: "bottom" }]],
          );
      },
    });
    const mounted = mount(WrapperComp, { attachTo: document.body });
    const popper = mounted.element as HTMLElement;
    const panel = popper.querySelector<HTMLElement>(".mw-popover.mw-frost")!;
    expect(popper.style.transform).toContain("translate(640px, 56px)");
    expect(popper.hasAttribute("data-mw-motion")).toBe(false);
    expect(panel.getAttribute("data-mw-motion")).toBe("entering");
    expect(panel.style.transform).toBe("");
    mounted.unmount();
  });

  it("keeps data-mw-motion=open after spring settle so CSS enter keyframes never replay", async () => {
    initFrost({ defaultTier: "lightweight" });
    setMotionTempo("quick");
    const openRef = ref(true);
    const Host = defineComponent({
      setup() {
        return () =>
          withDirectives(
            h("div", { class: "mw-popover mw-frost", "data-state": openRef.value ? "open" : "closed" }, "panel"),
            [[vFrostSurface, { motion: "morph", open: openRef.value, side: "bottom" }]],
          );
      },
    });
    const mounted = mount(Host, { attachTo: document.body });
    const panel = mounted.element as HTMLElement;
    expect(panel.getAttribute("data-mw-motion")).toBe("entering");

    // 超过 quick open deadline (250ms) 后弹簧落稳，保留 data-mw-motion="open" 阻止 CSS 二次入场
    await new Promise((r) => setTimeout(r, 340));
    expect(panel.getAttribute("data-mw-motion")).toBe("open");
    expect(panel.style.opacity).toBe("");

    // 关闭时立即移除 data-mw-motion，交回宿主 CSS 退场动画
    openRef.value = false;
    await nextTick();
    expect(panel.hasAttribute("data-mw-motion")).toBe(false);
    mounted.unmount();
  });

  it("renders Swap and Reveal primitives with accessible state transitions", async () => {
    const keyRef = ref("idle");
    const openRef = ref(false);
    const Host = defineComponent({
      setup() {
        return () =>
          h("div", [
            h(Swap, { activeKey: keyRef.value }, () => keyRef.value),
            h(Reveal, { open: openRef.value }, () => "details"),
          ]);
      },
    });
    const wrapper = mount(Host, { attachTo: document.body });
    expect(wrapper.find(".mw-swap").attributes("data-swap-key")).toBe("idle");
    expect(wrapper.find(".mw-reveal-box").attributes("data-state")).toBe("closed");
    expect((wrapper.find(".mw-reveal-box").element as HTMLElement).inert).toBe(true);

    keyRef.value = "saved";
    openRef.value = true;
    await nextTick();
    expect(wrapper.find(".mw-swap").attributes("data-swap-key")).toBe("saved");
    expect(wrapper.find(".mw-reveal-box").attributes("data-state")).toBe("open");
    expect((wrapper.find(".mw-reveal-box").element as HTMLElement).inert).toBe(false);
    wrapper.unmount();
  });

  it("animates rise (Dialog/ConfirmHost) via transform so CSS translate -50% centering is preserved", () => {
    initFrost({ defaultTier: "lightweight" });
    const Host = defineComponent({
      setup() {
        return () =>
          withDirectives(
            h("div", { class: "mw-dialog mw-frost--thick", "data-state": "open" }, "dialog"),
            [[vFrostSurface, { variant: "thick", motion: "rise", open: true }]],
          );
      },
    });
    const mounted = mount(Host, { attachTo: document.body });
    const el = mounted.element as HTMLElement;
    expect(el.style.translate).toBe("");
    expect(el.style.transform).toContain("translate3d");
    mounted.unmount();
  });

  it("rebinds mw-lowfx observer when initFrost switches to a custom rootEl", async () => {
    initFrost({ defaultTier: "lightweight" });
    const customRoot = document.createElement("div");
    document.body.appendChild(customRoot);
    initFrost({ defaultTier: "lightweight", rootEl: () => customRoot });
    expect(getFrostConfig().resolvedTier).toBe("lightweight");

    customRoot.classList.add("mw-lowfx");
    await Promise.resolve();
    expect(getFrostConfig().resolvedTier).toBe("solid");
    expect(customRoot.dataset.frostTier).toBe("solid");
    customRoot.remove();
  });

  it("preserves caller inline transform, opacity, and filter after popup spring settles", async () => {
    initFrost({ defaultTier: "lightweight" });
    setMotionTempo("quick");
    const Host = defineComponent({
      setup() {
        return () =>
          withDirectives(
            h(
              "div",
              {
                class: "mw-popover mw-frost",
                style: "transform: rotate(7deg); opacity: 0.8; filter: contrast(1.2);",
              },
              "panel",
            ),
            [[vFrostSurface, { motion: "grow", open: true, side: "bottom" }]],
          );
      },
    });
    const mounted = mount(Host, { attachTo: document.body });
    const panel = mounted.element as HTMLElement;
    await new Promise((r) => setTimeout(r, 340));
    expect(panel.getAttribute("data-mw-motion")).toBe("open");
    expect(panel.style.transform).toBe("rotate(7deg)");
    expect(panel.style.opacity).toBe("0.8");
    expect(panel.style.filter).toBe("contrast(1.2)");
    mounted.unmount();
  });

  it("does not hijack switch drag gestures when frost tier is lightweight", () => {
    initFrost({ defaultTier: "lightweight" });
    const sw = document.createElement("button");
    document.body.appendChild(sw);
    const onToggle = vi.fn();
    const handle = attachSwitchLens(sw, { initialChecked: false, onToggle });

    sw.dispatchEvent(new PointerEvent("pointerdown", { button: 0, pointerId: 1, clientX: 4, clientY: 10 }));
    window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: 46, clientY: 10 }));
    window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1, clientX: 50, clientY: 10 }));

    expect(onToggle).not.toHaveBeenCalled();
    handle.destroy();
    sw.remove();
  });

  it("recovers toast swipe gesture when pointer releases outside card before 6px threshold", () => {
    vi.useFakeTimers();
    const card = document.createElement("div");
    document.body.appendChild(card);
    const onDismiss = vi.fn();
    const stop = attachToastSwipe(card, { onDismiss });

    // 第一次按下但未移满 6px 便在窗口外松手
    card.dispatchEvent(new PointerEvent("pointerdown", { button: 0, pointerId: 1, clientX: 10, clientY: 10 }));
    window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1, clientX: 12, clientY: 10 }));

    // 第二次完整横滑应正常触发关闭
    card.dispatchEvent(new PointerEvent("pointerdown", { button: 0, pointerId: 2, clientX: 10, clientY: 10 }));
    card.dispatchEvent(new PointerEvent("pointermove", { pointerId: 2, clientX: 130, clientY: 10 }));
    window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 2, clientX: 130, clientY: 10 }));
    vi.advanceTimersByTime(150);

    expect(onDismiss).toHaveBeenCalledTimes(1);
    stop();
    card.remove();
    vi.useRealTimers();
  });

  it("clears all rail lens datasets on disable/destroy and ignores pointer gestures in lightweight tier", () => {
    initFrost({ defaultTier: "lightweight" });
    const rail = document.createElement("div");
    rail.className = "mw-select-button";
    const btnA = document.createElement("button");
    btnA.className = "mw-select-button__item mw-select-button__item--active";
    btnA.dataset.state = "checked";
    const btnB = document.createElement("button");
    btnB.className = "mw-select-button__item";
    btnB.dataset.state = "unchecked";
    rail.append(btnA, btnB);
    document.body.appendChild(rail);

    const onClickB = vi.fn();
    btnB.addEventListener("click", onClickB);

    const handle = attachRailLens(rail, {
      activeSelector: '.mw-select-button__item--active, .mw-select-button__item[data-state="checked"]',
    });

    btnB.dispatchEvent(new PointerEvent("pointerdown", { button: 0, pointerId: 1, clientX: 60, clientY: 14, bubbles: true }));
    window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1, clientX: 60, clientY: 14 }));
    btnB.click();
    expect(onClickB).toHaveBeenCalledTimes(1);

    rail.dataset.mwLensActive = "1";
    rail.dataset.mwLensMoving = "1";
    rail.dataset.mwLensTraveling = "1";
    handle.setDisabled(true);
    expect(rail.dataset.mwLensActive).toBeUndefined();
    expect(rail.dataset.mwLensMoving).toBeUndefined();
    expect(rail.dataset.mwLensTraveling).toBeUndefined();

    handle.destroy();
    rail.remove();
  });

  it("supports range and vertical mode transitions in attachSliderLens without leaking canvases", () => {
    initFrost({ defaultTier: "lightweight" });
    const slider = document.createElement("div");
    slider.className = "mw-slider";
    const track = document.createElement("div");
    track.className = "mw-slider__track";
    const h1 = document.createElement("span");
    h1.className = "mw-slider__handle";
    slider.append(track, h1);
    document.body.appendChild(slider);

    const handle = attachSliderLens(slider, {
      initialFraction: 0.7,
      initialStartFraction: 0.2,
      range: true,
      orientation: "horizontal",
      enabled: true,
      ticks: [0, 50, 100],
    });
    handle.setFraction(0.8, 0.3);
    handle.setMode({ range: false, orientation: "vertical" });
    handle.setMode({ range: true, orientation: "vertical" });
    handle.setEnabled(false);
    handle.destroy();
    expect(slider.querySelectorAll("canvas").length).toBe(0);
    slider.remove();
  });

  it("insets vertical TabList underline indicator to match CSS ::after inset-block", () => {
    const rail = document.createElement("div");
    rail.className = "mw-tab-list";
    rail.setAttribute("aria-orientation", "vertical");
    const tab = document.createElement("button");
    tab.className = "mw-tab";
    tab.dataset.state = "active";
    tab.dataset.orientation = "vertical";
    Object.defineProperty(tab, "offsetWidth", { value: 120 });
    Object.defineProperty(tab, "offsetHeight", { value: 36 });
    Object.defineProperty(tab, "offsetLeft", { value: 0 });
    Object.defineProperty(tab, "offsetTop", { value: 10 });
    rail.appendChild(tab);
    document.body.appendChild(rail);

    const handle = attachRailIndicator(rail, {
      mode: "underline",
      activeSelector: '.mw-tab[data-state="active"]',
    });
    const ind = rail.querySelector<HTMLElement>(".mw-tab-list__indicator");
    expect(ind?.style.translate).toBe("0px 14.00px");
    expect(Number.parseFloat(ind?.style.height ?? "")).toBe(28);

    handle.destroy();
    rail.remove();
  });
});
