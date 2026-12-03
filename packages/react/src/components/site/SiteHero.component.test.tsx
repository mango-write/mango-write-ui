import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import SiteHero from "./SiteHero";

describe("SiteHero", () => {
  it("渲染光晕、主句、强调词、副标题与插槽内容", () => {
    const { container } = render(
      <SiteHero
        eyebrow="AI 科研伙伴"
        title="读得深，写得快"
        accent="每一步都有出处"
        subtitle="从文献到成稿的完整工作台。"
        actions={<a href="/start">开始</a>}
        stage={<div className="test-stage">Stage</div>}
      />,
    );
    expect(container.querySelector(".mw-site-hero__glow")).not.toBeNull();
    expect(container.querySelector(".mw-site-hero__eyebrow")?.textContent).toBe("AI 科研伙伴");
    expect(container.querySelector(".mw-site-hero__title")?.textContent).toContain("读得深，写得快");
    expect(container.querySelector(".mw-site-hero__accent")?.textContent).toBe("每一步都有出处");
    expect(container.querySelector(".mw-site-hero__sub")?.textContent).toBe("从文献到成稿的完整工作台。");
    expect(container.querySelector(".mw-site-hero__actions a")?.textContent).toBe("开始");
    expect(container.querySelector(".test-stage")?.textContent).toBe("Stage");
  });

  it("glow=false 与 compact=true 生效", () => {
    const { container } = render(<SiteHero title="Pricing" glow={false} compact />);
    expect(container.querySelector(".mw-site-hero__glow")).toBeNull();
    expect(container.querySelector(".mw-site-hero--compact")).not.toBeNull();
  });
});
