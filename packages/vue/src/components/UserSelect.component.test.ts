import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import UserSelect from "./UserSelect.vue";
import type { UserSelectOption } from "./user-select";
import { mountUiComponent } from "../test-utils/mount";
import { vTooltip } from "../lib/tooltip";

const users: UserSelectOption[] = [
  { id: "u-zhang", name: "张三", email: "zhang.san@mango.write", avatar: null },
  { id: "u-li", name: "李四", email: "li.si@mango.write", avatar: null },
  { id: "u-wang", name: "张三", email: "zhang.san+2@mango.write", avatar: null },
];

async function openPanel(wrapper: ReturnType<typeof mountUiComponent>) {
  await wrapper.find(".mw-select__inline-input").trigger("focus");
  await nextTick();
}

function panelOptions(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[role="option"]'));
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("UserSelect", () => {
  it("选中项渲染 UserChip，移除按 id 发 update:modelValue", async () => {
    const wrapper = mountUiComponent(UserSelect, {
      props: { modelValue: ["u-zhang"], users },
    });
    await nextTick();
    await nextTick();

    const chip = wrapper.find(".mw-user-select__chip");
    expect(chip.find(".mw-user-chip__tag").exists()).toBe(true);
    expect(chip.text()).toContain("张三");
    expect(chip.find(".mw-user-chip").attributes("tabindex")).toBeUndefined();

    const removeBtn = wrapper.find("button.mw-user-select__remove");
    expect(removeBtn.exists()).toBe(true);
    expect(removeBtn.attributes("type")).toBe("button");
    expect(removeBtn.attributes("aria-label")).toBe("移除 张三");
    await removeBtn.trigger("click");
    expect(wrapper.emitted("update:modelValue")?.[0]).toEqual([[]]);
  });

  it("选项展示头像、名字和邮箱且使用语义类，点选按 id 发值", async () => {
    const wrapper = mountUiComponent(UserSelect, { props: { modelValue: [], users } });
    await openPanel(wrapper);

    const options = panelOptions();
    expect(options).toHaveLength(3);
    expect(options[0].querySelector(".mw-user-select__option")).not.toBeNull();
    expect(options[0].querySelector(".mw-user-chip__avatar-only")).not.toBeNull();
    expect(options[0].textContent).toContain("zhang.san@mango.write");
    expect(options[0].innerHTML).not.toContain("tw:");

    options[1].click();
    await nextTick();
    expect(wrapper.emitted("update:modelValue")?.[0]).toEqual([["u-li"]]);
  });

  it("未挂载 vue-i18n 插件时使用统一词典回退不崩溃", () => {
    const emptyWrapper = mount(UserSelect, {
      props: { modelValue: [], users },
      global: { directives: { tooltip: vTooltip } },
    });
    expect(emptyWrapper.find(".mw-select__inline-input").attributes("placeholder")).toBe("搜索并选择用户");
    emptyWrapper.unmount();

    const wrapper = mount(UserSelect, {
      props: { modelValue: ["u-zhang"], users },
      global: { directives: { tooltip: vTooltip } },
    });
    expect(wrapper.find("button.mw-user-select__remove").attributes("aria-label")).toBe("移除 张三");
    wrapper.unmount();
  });

  it("按名字和邮箱过滤，默认空态由 UI 文案提供", async () => {
    const wrapper = mountUiComponent(UserSelect, { props: { modelValue: [], users } });
    await openPanel(wrapper);
    const input = wrapper.find(".mw-select__inline-input");

    await input.setValue("zhang.san+2");
    await nextTick();
    expect(panelOptions()).toHaveLength(1);

    await input.setValue("张三");
    await nextTick();
    expect(panelOptions()).toHaveLength(2);

    await input.setValue("nobody");
    await nextTick();
    expect(panelOptions()).toHaveLength(0);
    expect(document.querySelector(".mw-select__empty")?.textContent?.trim()).toBe("没有可选用户");
  });

  it("disabled 与自定义 emptyMessage 分别生效", async () => {
    const disabled = mountUiComponent(UserSelect, {
      props: { modelValue: [], users: [], disabled: true, emptyMessage: "暂无可选用户" },
    });
    expect(disabled.find(".mw-select__inline-input").attributes("disabled")).toBeDefined();

    const empty = mountUiComponent(UserSelect, {
      props: { modelValue: [], users: [], emptyMessage: "暂无可选用户" },
    });
    await openPanel(empty);
    expect(document.querySelector(".mw-select__empty")?.textContent?.trim()).toBe("暂无可选用户");
  });

  it("同名用户按 id 区分并正确折叠", async () => {
    const proto = Element.prototype as unknown as Record<string, unknown>;
    const rectDesc = Object.getOwnPropertyDescriptor(proto, "getBoundingClientRect");
    Object.defineProperty(proto, "getBoundingClientRect", {
      configurable: true,
      value(this: Element) {
        if (this.classList.contains("mw-select__tags")) return { width: 170 };
        if (this.classList.contains("mw-select__chip--more")) return { width: 34 };
        return { width: 80 };
      },
    });

    try {
      const wrapper = mountUiComponent(UserSelect, {
        props: { modelValue: ["u-zhang", "u-wang"], users },
      });
      await nextTick();
      await nextTick();

      expect(wrapper.findAll(".mw-select__tags .mw-user-select__chip")).toHaveLength(1);
      expect(wrapper.find(".mw-select__chip--more").text()).toBe("+1");
      expect(wrapper.findAll(".mw-select__measure .mw-user-select__chip")).toHaveLength(2);
    } finally {
      if (rectDesc) Object.defineProperty(proto, "getBoundingClientRect", rectDesc);
      else delete proto.getBoundingClientRect;
    }
  });

  it("已选 id 不在候选列表时安全降级展示且可移除", async () => {
    const wrapper = mountUiComponent(UserSelect, {
      props: { modelValue: ["stale-id"], users: [] },
    });
    await nextTick();
    expect(wrapper.find(".mw-user-select__chip").text()).toContain("stale-id");
    await wrapper.get("button.mw-user-select__remove").trigger("click");
    expect(wrapper.emitted("update:modelValue")?.at(-1)).toEqual([[]]);
  });
});
