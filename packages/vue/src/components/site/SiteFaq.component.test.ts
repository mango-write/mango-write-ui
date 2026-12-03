import { afterEach, describe, expect, it } from "vitest";
import { mountUiComponent } from "../../test-utils/mount.js";
import SiteFaq from "./SiteFaq.vue";

let mounted: { unmount(): void } | null = null;
afterEach(() => {
  mounted?.unmount();
  mounted = null;
});

describe("SiteFaq", () => {
  const items = [
    { q: "问题一？", a: "回答一。" },
    { q: "问题二？", a: "回答二。" },
  ];

  it("默认收起全部条目并渲染标题与底部插槽", () => {
    mounted = mountUiComponent(SiteFaq, {
      attachTo: document.body,
      props: { title: "常见问题", items },
      slots: { footer: '<a class="test-more" href="/help">更多帮助</a>' },
    });
    expect(document.querySelector(".mw-site-faq__title")?.textContent).toBe("常见问题");
    const details = Array.from(document.querySelectorAll<HTMLDetailsElement>(".mw-site-faq__item"));
    expect(details).toHaveLength(2);
    expect(details.every((el) => !el.open)).toBe(true);
    expect(document.querySelector(".test-more")?.textContent).toBe("更多帮助");
  });

  it("defaultOpenIndex 控制默认展开条目", () => {
    mounted = mountUiComponent(SiteFaq, {
      attachTo: document.body,
      props: { title: "FAQ", items, defaultOpenIndex: 0 },
    });
    const details = Array.from(document.querySelectorAll<HTMLDetailsElement>(".mw-site-faq__item"));
    expect(details[0]?.open).toBe(true);
    expect(details[1]?.open).toBe(false);
  });
});
