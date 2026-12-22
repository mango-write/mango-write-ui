import { mount } from "@vue/test-utils";
import { h, nextTick } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountUiComponent } from "../test-utils/mount.js";
import HoverCard from "./HoverCard.vue";

let mounted: ReturnType<typeof mountUiComponent> | null = null;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (callback: (time: number) => void) => {
    callback(0);
    return 0;
  });
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    disconnect() {}
  });
});

afterEach(() => {
  mounted?.unmount();
  mounted = null;
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function mountCard(interactive: boolean) {
  mounted = mountUiComponent(HoverCard, {
    attachTo: document.body,
    props: { interactive, label: "详细信息", showDelay: 0, hideDelay: 0 },
    slots: {
      default: () => "Anchor",
      content: () => (interactive ? h("button", { type: "button" }, "Action") : "Plain help"),
    },
    global: { stubs: { transition: false } },
  });
  const anchor = mounted.get(".mw-hovercard");
  await anchor.trigger("mouseenter");
  await vi.runAllTimersAsync();
  await nextTick();
  return { wrapper: mounted, anchor };
}

describe("HoverCard", () => {
  it("非交互内容保持 tooltip 与 describedby，且使用 regular 霜", async () => {
    const { anchor } = await mountCard(false);
    const panel = document.body.querySelector(".mw-hovercard__panel");
    expect(panel?.classList.contains("mw-frost")).toBe(true);
    expect(panel?.classList.contains("mw-frost--thick")).toBe(false);
    expect(panel?.getAttribute("role")).toBe("tooltip");
    expect(anchor.attributes("aria-describedby")).toBe(panel?.id);
    expect(anchor.attributes("aria-haspopup")).toBeUndefined();
  });

  it("未传 label 时通过统一词典提供默认无障碍名称（无 vue-i18n 插件亦可运行）", async () => {
    mounted = mount(HoverCard, {
      attachTo: document.body,
      props: { interactive: true, showDelay: 0, hideDelay: 0 },
      slots: {
        default: () => "Anchor",
        content: () => h("button", { type: "button" }, "Action"),
      },
      global: { stubs: { transition: false } },
    });
    await mounted.get(".mw-hovercard").trigger("mouseenter");
    await vi.runAllTimersAsync();
    await nextTick();
    const panel = document.body.querySelector(".mw-hovercard__panel");
    expect(panel?.getAttribute("aria-label")).toBe("详情");
  });

  it("交互内容使用命名 dialog，Tab 进入且 Escape 归还焦点", async () => {
    const { anchor } = await mountCard(true);
    const panel = document.body.querySelector(".mw-hovercard__panel");
    expect(panel?.getAttribute("role")).toBe("dialog");
    expect(panel?.getAttribute("aria-label")).toBe("详细信息");
    expect(anchor.attributes("aria-describedby")).toBeUndefined();

    await anchor.trigger("keydown", { key: "Tab" });
    expect((document.activeElement as HTMLElement).textContent).toBe("Action");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await nextTick();
    expect(document.body.querySelector(".mw-hovercard__panel")).toBeNull();
    expect(document.activeElement).toBe(anchor.element);
  });
});
