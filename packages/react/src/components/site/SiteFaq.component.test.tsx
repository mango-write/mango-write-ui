import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import SiteFaq from "./SiteFaq";

describe("SiteFaq", () => {
  const items = [
    { q: "问题一？", a: "回答一。" },
    { q: "问题二？", a: "回答二。" },
  ];

  it("默认收起全部条目并渲染标题与 footer", () => {
    const { container } = render(
      <SiteFaq title="常见问题" items={items} footer={<a href="/help">更多帮助</a>} />,
    );
    expect(container.querySelector(".mw-site-faq__title")?.textContent).toBe("常见问题");
    const details = Array.from(container.querySelectorAll<HTMLDetailsElement>(".mw-site-faq__item"));
    expect(details).toHaveLength(2);
    expect(details.every((el) => !el.open)).toBe(true);
    expect(container.querySelector(".mw-site-faq__footer a")?.textContent).toBe("更多帮助");
  });

  it("defaultOpenIndex 控制默认展开条目", () => {
    const { container } = render(<SiteFaq title="FAQ" items={items} defaultOpenIndex={0} />);
    const details = Array.from(container.querySelectorAll<HTMLDetailsElement>(".mw-site-faq__item"));
    expect(details[0]?.open).toBe(true);
    expect(details[1]?.open).toBe(false);
  });
});
