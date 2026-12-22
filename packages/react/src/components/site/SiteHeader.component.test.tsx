import { act, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setTheme } from "../../lib/theme";
import SiteHeader from "./SiteHeader";

afterEach(() => {
  document.body.style.overflow = "";
});

describe("SiteHeader", () => {
  it("使用宿主标签，打开移动抽屉聚焦首项，Escape 关闭并归还焦点", () => {
    document.body.style.overflow = "auto";

    const { container } = render(
      <SiteHeader
        items={[
          { label: "Library", href: "/library", active: true },
          { label: "Writer", href: "/writer" },
        ]}
        navigationLabel="主导航"
        menuLabel="站点菜单"
        showTheme={false}
      />,
    );

    const activeDesktopLink = container.querySelector(
      ".mw-site-header__link.active",
    )!;
    expect(activeDesktopLink.getAttribute("aria-current")).toBe("page");

    const burger = container.querySelector<HTMLButtonElement>(
      "button.mw-site-header__burger",
    )!;
    expect(burger.getAttribute("aria-label")).toBe("站点菜单");

    fireEvent.click(burger);
    const drawer = container.querySelector(".mw-site-header__drawer")!;
    expect(drawer.getAttribute("role")).toBe("dialog");
    expect(drawer.getAttribute("aria-label")).toBe("站点菜单");
    expect(drawer.querySelector("nav")?.getAttribute("aria-label")).toBe("主导航");
    expect(document.body.style.overflow).toBe("hidden");
    expect((document.activeElement as HTMLElement)?.textContent).toBe("Library");
    expect(document.body.querySelector(".mw-site-header__scrim")).not.toBeNull();

    act(() => {
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    expect(container.querySelector(".mw-site-header__drawer")).toBeNull();
    expect(document.body.style.overflow).toBe("auto");
    expect(document.activeElement).toBe(burger);
  });

  it("菜单内 Tab 在首尾循环，支持主题切换、语言切换与动作区", () => {
    setTheme("light", { animate: false });
    const onToggleLang = vi.fn();

    const { container } = render(
      <SiteHeader
        items={[
          { label: "Library", href: "/library" },
          { label: "Writer", href: "/writer" },
        ]}
        showTheme={false}
        showLang
        langLabel="EN"
        langTitle="切换语言"
        onToggleLang={onToggleLang}
        actions={<a href="/login" className="desktop-action">登录</a>}
      />,
    );

    expect(container.querySelector(".desktop-action")?.textContent).toBe("登录");
    fireEvent.click(container.querySelector(".mw-site-header__lang")!);
    expect(onToggleLang).toHaveBeenCalledTimes(1);

    fireEvent.click(container.querySelector("button.mw-site-header__burger")!);
    const focusables = Array.from(
      container.querySelectorAll<HTMLElement>(
        '.mw-site-header__drawer a[href], .mw-site-header__drawer button:not([disabled])',
      ),
    );
    const first = focusables[0]!;
    const last = focusables.at(-1)!;
    last.focus();

    act(() => {
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Tab", bubbles: true }),
      );
    });
    expect(document.activeElement).toBe(first);

    act(() => {
      document.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Tab",
          shiftKey: true,
          bubbles: true,
        }),
      );
    });
    expect(document.activeElement).toBe(last);

    const themeView = render(<SiteHeader showTheme />);
    const themeBtn = themeView.container.querySelector<HTMLButtonElement>(
      ".mw-site-header__theme-btn",
    )!;
    expect(themeBtn.getAttribute("data-theme-state")).toBe("light");
    fireEvent.click(themeBtn);
    expect(themeBtn.getAttribute("data-theme-state")).toBe("dark");
    setTheme("light", { animate: false });
  });

  it("支持桌面端二级下拉、mobileBarActions 与移动端分组收起", () => {
    const onNavSelect = vi.fn();
    const { container } = render(
      <SiteHeader
        items={[
          {
            label: "产品",
            children: [
              { label: "检索与轻消化", href: "#search", desc: "多源检索" },
              { label: "在线体验案例", href: "#case", badge: "免登录" },
            ],
          },
          { label: "定价", href: "#pricing" },
        ]}
        onNavSelect={onNavSelect}
        mobileBarActions={<a href="/start" className="mw-btn mw-btn--filled mw-btn--primary">免费开始</a>}
      />,
    );

    expect(container.querySelector(".mw-site-header__mobile-bar-actions .mw-btn")).not.toBeNull();
    const trigger = container.querySelector<HTMLButtonElement>(".mw-site-header__dropdown-trigger")!;
    expect(container.querySelector(".mw-site-header")?.classList.contains("mw-frost")).toBe(false);
    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(document.body.querySelectorAll(".mw-site-header__dropdown-item")).toHaveLength(2);
    expect(document.body.querySelector(".mw-site-header__dropdown")?.classList.contains("mw-frost")).toBe(true);
    expect(document.body.querySelector(".mw-site-header__dropdown")?.classList.contains("mw-frost--thick")).toBe(false);

    fireEvent.click(document.body.querySelectorAll(".mw-site-header__dropdown-item")[1]!);
    expect(onNavSelect).toHaveBeenCalledTimes(1);
    expect(document.body.querySelector(".mw-site-header__dropdown")).toBeNull();

    fireEvent.click(container.querySelector("button.mw-site-header__burger")!);
    expect(container.querySelectorAll(".mw-site-header__drawer-sublink")).toHaveLength(2);
    fireEvent.click(container.querySelector(".mw-site-header__drawer-group-btn")!);
    expect(container.querySelectorAll(".mw-site-header__drawer-sublink")).toHaveLength(0);
  });

  it("含多分组 children 时渲染双栏超级菜单至 body、继承 data-theme 与外链安全属性", () => {
    const { container } = render(
      <div data-theme="dark">
        <SiteHeader
          items={[
            {
              label: "产品",
              children: [
                { label: "文献检索与精读", href: "/product/literature", group: "核心工作台" },
                { label: "芒果降 AI", href: "https://rewrite.example.com", group: "生态与在线体验", external: true },
              ],
            },
          ]}
        />
      </div>,
    );

    fireEvent.click(container.querySelector(".mw-site-header__dropdown-trigger")!);
    const bridge = document.body.querySelector<HTMLElement>(".mw-site-header__dropdown-bridge");
    expect(bridge).not.toBeNull();
    expect(bridge?.getAttribute("data-theme")).toBe("dark");
    expect(document.body.querySelector(".mw-site-header__dropdown--mega")).not.toBeNull();
    expect(document.body.querySelectorAll(".mw-site-header__dropdown-col")).toHaveLength(2);
    const ext = document.body.querySelectorAll(".mw-site-header__dropdown-item")[1]!;
    expect(ext.getAttribute("target")).toBe("_blank");
    expect(ext.getAttribute("rel")).toContain("noopener");
  });
});
