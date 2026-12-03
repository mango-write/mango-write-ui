import { afterEach, describe, expect, it } from "vitest";
import { mountUiComponent } from "../../test-utils/mount.js";
import SiteHero from "./SiteHero.vue";

let mounted: { unmount(): void } | null = null;
afterEach(() => {
  mounted?.unmount();
  mounted = null;
});

describe("SiteHero", () => {
  it("渲染光晕、主句、强调词、副标题与插槽内容", () => {
    mounted = mountUiComponent(SiteHero, {
      attachTo: document.body,
      props: {
        eyebrow: "AI 科研伙伴",
        title: "读得深，写得快",
        accent: "每一步都有出处",
        subtitle: "从文献到成稿的完整工作台。",
      },
      slots: {
        actions: '<a class="test-cta" href="/start">开始</a>',
        stage: '<div class="test-stage">Stage</div>',
      },
    });
    expect(document.querySelector(".mw-site-hero__glow")).not.toBeNull();
    expect(document.querySelector(".mw-site-hero__eyebrow")?.textContent).toBe("AI 科研伙伴");
    expect(document.querySelector(".mw-site-hero__title")?.textContent).toContain("读得深，写得快");
    expect(document.querySelector(".mw-site-hero__accent")?.textContent).toBe("每一步都有出处");
    expect(document.querySelector(".mw-site-hero__sub")?.textContent).toBe("从文献到成稿的完整工作台。");
    expect(document.querySelector(".test-cta")?.textContent).toBe("开始");
    expect(document.querySelector(".test-stage")?.textContent).toBe("Stage");
  });

  it("glow=false 与 compact=true 生效", () => {
    mounted = mountUiComponent(SiteHero, {
      attachTo: document.body,
      props: { title: "Pricing", glow: false, compact: true },
    });
    expect(document.querySelector(".mw-site-hero__glow")).toBeNull();
    expect(document.querySelector(".mw-site-hero--compact")).not.toBeNull();
  });
});
