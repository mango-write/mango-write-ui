import { nextTick } from "vue";
import { afterEach, describe, expect, it } from "vitest";

import { mountUiComponent } from "../../test-utils/mount.js";
import SiteHeader from "./SiteHeader.vue";

let mounted: ReturnType<typeof mountUiComponent> | null = null;

afterEach(() => {
  mounted?.unmount();
  mounted = null;
  document.body.innerHTML = "";
  document.body.style.overflow = "";
});

describe("SiteHeader mobile navigation", () => {
  it("使用宿主标签，打开聚焦首项，Escape 关闭并归还焦点", async () => {
    document.body.style.overflow = "auto";
    mounted = mountUiComponent(SiteHeader, {
      attachTo: document.body,
      props: {
        items: [
          { label: "Library", href: "/library" },
          { label: "Writer", href: "/writer" },
        ],
        navigationLabel: "主导航",
        menuLabel: "站点菜单",
        showTheme: false,
      },
    });
    const burger = mounted.get("button.mw-site-header__burger");
    expect(burger.attributes("aria-label")).toBe("站点菜单");

    await burger.trigger("click");
    await nextTick();
    const drawer = mounted.get(".mw-site-header__drawer");
    expect(drawer.attributes("role")).toBe("dialog");
    expect(drawer.attributes("aria-label")).toBe("站点菜单");
    expect(drawer.get("nav").attributes("aria-label")).toBe("主导航");
    expect(document.body.style.overflow).toBe("hidden");
    expect((document.activeElement as HTMLElement).textContent).toBe("Library");

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await nextTick();
    expect(mounted.find(".mw-site-header__drawer").exists()).toBe(false);
    expect(document.body.style.overflow).toBe("auto");
    expect(document.activeElement).toBe(burger.element);
  });

  it("菜单内 Tab 在首尾循环", async () => {
    mounted = mountUiComponent(SiteHeader, {
      attachTo: document.body,
      props: {
        items: [
          { label: "Library", href: "/library" },
          { label: "Writer", href: "/writer" },
        ],
        showTheme: false,
      },
    });
    await mounted.get("button.mw-site-header__burger").trigger("click");
    await nextTick();
    const links = mounted.findAll(".mw-site-header__drawer-link");
    (links.at(-1)?.element as HTMLElement).focus();

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    expect(document.activeElement).toBe(links[0]?.element);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true }));
    expect(document.activeElement).toBe(links.at(-1)?.element);
  });

  it("支持桌面端二级下拉菜单、Escape 收起与移动端分组展开", async () => {
    mounted = mountUiComponent(SiteHeader, {
      attachTo: document.body,
      props: {
        items: [
          {
            label: "产品",
            children: [
              { label: "检索与轻消化", href: "#search", desc: "多源检索与逐字证据" },
              { label: "在线体验案例", href: "#case", badge: "免登录" },
            ],
          },
          { label: "定价", href: "#pricing" },
        ],
        showLang: true,
        langLabel: "EN",
        langTitle: "切换语言",
      },
      slots: {
        "mobile-bar-actions": '<a href="/start" class="mw-btn mw-btn--filled mw-btn--primary">免费开始</a>',
      },
    });

    expect(mounted.find(".mw-site-header__mobile-bar-actions .mw-btn").exists()).toBe(true);

    const trigger = mounted.get(".mw-site-header__dropdown-trigger");
    expect(trigger.attributes("aria-expanded")).toBe("false");
    await trigger.trigger("click");
    await nextTick();
    expect(trigger.attributes("aria-expanded")).toBe("true");
    const bridge = document.body.querySelector<HTMLElement>(".mw-site-header__dropdown-bridge");
    expect(bridge).not.toBeNull();
    expect(bridge!.parentElement).toBe(document.body);
    const dropdown = bridge!.querySelector<HTMLElement>(".mw-site-header__dropdown");
    expect(dropdown?.classList.contains("mw-frost")).toBe(true);
    expect(dropdown?.classList.contains("mw-frost--thick")).toBe(false);
    expect(bridge!.querySelectorAll(".mw-site-header__dropdown-item")).toHaveLength(2);
    expect(bridge!.querySelector(".mw-site-header__dropdown-badge")?.textContent).toBe("免登录");

    bridge!.querySelectorAll<HTMLElement>(".mw-site-header__dropdown-item")[1]!.click();
    await nextTick();
    expect(mounted.emitted("nav-select")?.length).toBe(1);
    expect(document.body.querySelector(".mw-site-header__dropdown")).toBeNull();

    await trigger.trigger("click");
    await nextTick();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await nextTick();
    expect(document.body.querySelector(".mw-site-header__dropdown")).toBeNull();

    await mounted.get("button.mw-site-header__burger").trigger("click");
    await nextTick();
    expect(mounted.get(".mw-site-header").classes()).toContain("mw-frost");
    expect(mounted.get(".mw-site-header__drawer").classes()).not.toContain("mw-frost");
    expect(mounted.findAll(".mw-site-header__drawer-sublink")).toHaveLength(2);
    const groupBtn = mounted.get(".mw-site-header__drawer-group-btn");
    await groupBtn.trigger("click");
    await nextTick();
    expect(mounted.findAll(".mw-site-header__drawer-sublink")).toHaveLength(0);
  });

  it("含多分组 children 时渲染双栏超级菜单与外链安全属性", async () => {
    mounted = mountUiComponent(SiteHeader, {
      attachTo: document.body,
      props: {
        items: [
          {
            label: "产品",
            children: [
              { label: "文献检索与精读", href: "/product/literature", group: "核心工作台" },
              { label: "妙记 · 田野调查", href: "/product/minutes", group: "核心工作台", badge: "社科特色" },
              { label: "芒果降 AI", href: "https://rewrite.example.com", group: "生态与在线体验", external: true },
            ],
          },
        ],
      },
    });

    await mounted.get(".mw-site-header__dropdown-trigger").trigger("click");
    await nextTick();
    const dropdown = document.body.querySelector(".mw-site-header__dropdown--mega");
    expect(dropdown).not.toBeNull();
    expect(document.body.querySelectorAll(".mw-site-header__dropdown-col")).toHaveLength(2);
    const ext = document.body.querySelectorAll(".mw-site-header__dropdown-item")[2]!;
    expect(ext.getAttribute("target")).toBe("_blank");
    expect(ext.getAttribute("rel")).toContain("noopener");
  });

  it("A10: 顶栏静止无霜、吸顶才挂 CSS regular，且 Teleport 下拉透传宽度、chrome 高与最近 [data-theme]", async () => {
    const themedHost = document.createElement("div");
    themedHost.setAttribute("data-theme", "dark");
    document.body.appendChild(themedHost);

    mounted = mountUiComponent(SiteHeader, {
      attachTo: themedHost,
      props: {
        items: [
          {
            label: "产品",
            children: [{ label: "文献检索", href: "/search" }],
          },
        ],
      },
    });

    const header = mounted.get("header.mw-site-header");
    expect(header.classes()).not.toContain("mw-frost");
    expect(header.attributes("data-mw-frost-host")).toBeUndefined();

    Object.defineProperty(window, "scrollY", { value: 48, configurable: true });
    document.dispatchEvent(new Event("scroll"));
    await nextTick();
    expect(header.classes()).toContain("scrolled");
    expect(header.classes()).toContain("mw-frost");

    await mounted.get(".mw-site-header__dropdown-trigger").trigger("click");
    await nextTick();
    const bridge = document.body.querySelector<HTMLElement>(".mw-site-header__dropdown-bridge");
    expect(bridge).not.toBeNull();
    expect(bridge!.getAttribute("data-theme")).toBe("dark");
    expect(bridge!.style.getPropertyValue("--mw-site-header-h")).toBeTruthy();
    expect(bridge!.style.getPropertyValue("--mw-site-header-dropdown-w")).toBeTruthy();
    expect(bridge!.style.left).toMatch(/px$/);
    expect(bridge!.style.top).toMatch(/px$/);

    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
  });
});
