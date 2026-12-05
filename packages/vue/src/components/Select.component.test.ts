import { afterEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick, ref } from "vue";
import { mountUiComponent } from "../test-utils/mount.js";
import Select from "./Select.vue";

let mounted: ReturnType<typeof mountUiComponent> | null = null;

afterEach(() => {
  mounted?.unmount();
  mounted = null;
  document.body.innerHTML = "";
});

function mountSelect(props: Record<string, unknown> = {}, slots: Record<string, any> = {}) {
  mounted = mountUiComponent(Select, {
    attachTo: document.body,
    props: {
      options: [
        { label: "Alpha", value: "a" },
        { label: "Beta", value: "b" },
        { label: "Gamma", value: "c" },
      ],
      optionLabel: "label",
      optionValue: "value",
      ...props,
    },
    slots,
  });
  return mounted;
}

describe("Select", () => {
  it("暴露 combobox/listbox 无障碍属性与 FormField 联动状态", async () => {
    const wrapper = mountSelect({
      modelValue: "a",
      inputId: "topic-select",
      ariaLabel: "选择主题",
      ariaDescribedby: "topic-hint",
      invalid: true,
      required: true,
      "data-testid": "topic-trigger",
    });

    const trigger = wrapper.get('[role="combobox"]');
    expect(trigger.classes()).toContain("mw-select");
    expect(trigger.classes()).toContain("mw-control");
    expect(trigger.attributes("id")).toBe("topic-select");
    expect(trigger.attributes("aria-label")).toBe("选择主题");
    expect(trigger.attributes("aria-describedby")).toBe("topic-hint");
    expect(trigger.attributes("aria-invalid")).toBe("true");
    expect(trigger.attributes("aria-required")).toBe("true");
    expect(trigger.attributes("data-invalid")).toBe("true");
    expect(trigger.attributes("data-testid")).toBe("topic-trigger");
    expect(trigger.attributes("aria-expanded")).toBe("false");

    await trigger.trigger("click");
    await nextTick();

    expect(wrapper.emitted("before-show")).toHaveLength(1);
    expect(trigger.attributes("aria-expanded")).toBe("true");
    const listbox = document.body.querySelector('[role="listbox"]');
    expect(listbox).not.toBeNull();
    expect(trigger.attributes("aria-controls")).toBe(listbox?.getAttribute("id"));
  });

  it("支持 0、false、空串与对象作为合法非空值，清空产出 null", async () => {
    const objOption = { id: 1, name: "Object One" };
    const falsyOptions = [
      { label: "Zero", val: 0 },
      { label: "FalseBool", val: false },
      { label: "EmptyStr", val: "" },
      { label: "ObjectVal", val: objOption },
    ];

    const wrapper = mountSelect({
      modelValue: 0,
      options: falsyOptions,
      optionLabel: "label",
      optionValue: "val",
      placeholder: "请选择",
      showClear: true,
    });

    expect(wrapper.find(".mw-select__label").text()).toBe("Zero");
    expect(wrapper.find("button.mw-select__clear").exists()).toBe(true);

    await wrapper.setProps({ modelValue: false });
    expect(wrapper.find(".mw-select__label").text()).toBe("FalseBool");
    expect(wrapper.find("button.mw-select__clear").exists()).toBe(true);

    await wrapper.setProps({ modelValue: "" });
    expect(wrapper.find(".mw-select__label").text()).toBe("EmptyStr");
    expect(wrapper.find("button.mw-select__clear").exists()).toBe(true);

    await wrapper.setProps({ modelValue: objOption });
    expect(wrapper.find(".mw-select__label").text()).toBe("ObjectVal");

    await wrapper.get("button.mw-select__clear").trigger("click");
    expect(wrapper.emitted("update:modelValue")?.at(-1)).toEqual([null]);
    expect(wrapper.emitted("change")?.at(-1)?.[0]).toMatchObject({ value: null });
  });

  it("支持键盘 ArrowDown/ArrowUp/Home/End/Enter/Escape 完整导航并跳过禁用项", async () => {
    const wrapper = mountSelect({
      modelValue: null,
      options: [
        { label: "First", value: 1 },
        { label: "Disabled", value: 2, disabled: true },
        { label: "Third", value: 3 },
        { label: "Fourth", value: 4 },
      ],
      optionLabel: "label",
      optionValue: "value",
      optionDisabled: "disabled",
    });

    const trigger = wrapper.get('[role="combobox"]');
    await trigger.trigger("keydown", { key: "ArrowDown" });
    await nextTick();
    expect(trigger.attributes("aria-expanded")).toBe("true");
    expect(trigger.attributes("aria-activedescendant")).toContain("-option-0");

    // 跳过 index 1 (disabled) 到 index 2
    await trigger.trigger("keydown", { key: "ArrowDown" });
    expect(trigger.attributes("aria-activedescendant")).toContain("-option-2");

    await trigger.trigger("keydown", { key: "End" });
    expect(trigger.attributes("aria-activedescendant")).toContain("-option-3");

    await trigger.trigger("keydown", { key: "Home" });
    expect(trigger.attributes("aria-activedescendant")).toContain("-option-0");

    await trigger.trigger("keydown", { key: "ArrowDown" });
    await trigger.trigger("keydown", { key: "Enter" });
    await nextTick();

    expect(wrapper.emitted("update:modelValue")?.at(-1)).toEqual([3]);
    expect(wrapper.emitted("change")?.at(-1)?.[0]).toMatchObject({ value: 3 });
    expect(trigger.attributes("aria-expanded")).toBe("false");

    // Space 打开，Escape 关闭
    await trigger.trigger("keydown", { key: " " });
    await nextTick();
    expect(trigger.attributes("aria-expanded")).toBe("true");

    await trigger.trigger("keydown", { key: "Escape" });
    await nextTick();
    expect(trigger.attributes("aria-expanded")).toBe("false");
  });

  it("支持面板内 filter 过滤、函数型访问器及自定义插槽", async () => {
    const wrapper = mountSelect(
      {
        modelValue: "a",
        filter: true,
        filterPlaceholder: "搜索选项",
        optionLabel: (opt: { label: string }) => opt.label.toUpperCase(),
        optionValue: (opt: { value: string }) => opt.value,
      },
      {
        header: () => h("div", { class: "custom-header" }, "Header Slot"),
        value: ({ value }: { value: string }) => h("span", { class: "custom-value" }, `VAL:${value}`),
        option: ({ option, selected }: { option: { label: string }; selected: boolean }) =>
          h("span", { class: "custom-opt" }, `${option.label}:${selected}`),
        empty: () => h("span", { class: "custom-empty" }, "Nothing Here"),
      },
    );

    expect(wrapper.find(".custom-value").text()).toBe("VAL:a");

    await wrapper.get('[role="combobox"]').trigger("click");
    await nextTick();

    expect(document.body.querySelector(".custom-header")?.textContent).toBe("Header Slot");
    expect(document.body.querySelectorAll(".custom-opt")).toHaveLength(3);

    const filterInput = document.body.querySelector<HTMLInputElement>(".mw-select__filter-input");
    expect(filterInput).not.toBeNull();
    filterInput!.value = "gam";
    filterInput!.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();

    expect(wrapper.emitted("filter")?.at(-1)?.[0]).toMatchObject({ value: "gam" });
    const visibleOptions = document.body.querySelectorAll('[role="option"]');
    expect(visibleOptions).toHaveLength(1);
    expect(visibleOptions[0]?.textContent).toContain("Gamma:false");

    filterInput!.value = "zzz";
    filterInput!.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();
    expect(document.body.querySelector(".custom-empty")?.textContent).toBe("Nothing Here");
  });

  it("disabled、readonly 与 loading 时不展开浮层且隐藏清除按钮", async () => {
    const wrapper = mountSelect({
      modelValue: "a",
      showClear: true,
      disabled: true,
    });

    expect(wrapper.find("button.mw-select__clear").exists()).toBe(false);
    await wrapper.get('[role="combobox"]').trigger("click");
    await nextTick();
    expect(document.body.querySelector('[role="listbox"]')).toBeNull();

    await wrapper.setProps({ disabled: false, readonly: true });
    expect(wrapper.find("button.mw-select__clear").exists()).toBe(false);
    await wrapper.get('[role="combobox"]').trigger("click");
    await nextTick();
    expect(document.body.querySelector('[role="listbox"]')).toBeNull();

    await wrapper.setProps({ readonly: false, loading: true });
    expect(wrapper.find(".mw-select__spinner").exists()).toBe(true);
    await wrapper.get('[role="combobox"]').trigger("click");
    await nextTick();
    expect(document.body.querySelector('[role="listbox"]')).toBeNull();
  });

  it("支持 editable 可编辑触发器输入", async () => {
    const Host = defineComponent({
      setup() {
        const val = ref<string | null>("a");
        return () =>
          h(Select, {
            modelValue: val.value,
            "onUpdate:modelValue": (v: string | null) => {
              val.value = v;
            },
            options: [{ label: "Alpha", value: "a" }],
            optionLabel: "label",
            optionValue: "value",
            editable: true,
            inputId: "editable-select",
          });
      },
    });

    mounted = mountUiComponent(Host, { attachTo: document.body });
    const input = mounted.get("input#editable-select");
    expect((input.element as HTMLInputElement).value).toBe("Alpha");

    await input.setValue("Custom Value");
    expect((input.element as HTMLInputElement).value).toBe("Custom Value");
  });

  it("fit 宽度按最宽候选项锁定，切换选择不变化，options 变化才重算", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      measureText: (text: string) => ({ width: text.length * 10 }),
      letterSpacing: "0px",
    } as unknown as CanvasRenderingContext2D);

    const wrapper = mountSelect({
      modelValue: "a",
      options: [
        { label: "Alpha", value: "a" },
        { label: "Beta", value: "b" },
        { label: "Widest Option Value", value: "w" },
      ],
    });

    const fitOf = () =>
      (wrapper.get('[role="combobox"]').element as HTMLElement).style.getPropertyValue("--mw-select-fit-text");
    await nextTick();
    // 最宽候选 19 字 × 10px = 190 → ceil + 2 slack
    expect(fitOf()).toBe("192px");

    await wrapper.get('[role="combobox"]').trigger("click");
    await nextTick();
    document.body.querySelector<HTMLElement>('[role="option"][aria-selected="true"]')?.click();
    await nextTick();
    expect(fitOf()).toBe("192px");

    await wrapper.setProps({ options: [{ label: "Alpha", value: "a" }, { label: "Beta", value: "b" }] });
    await nextTick();
    await nextTick();
    expect(fitOf()).toBe("52px");
  });

  it("无 canvas 环境降级为不锁定 fit 宽度且不报错", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);

    const wrapper = mountSelect({ modelValue: "a" });
    await nextTick();
    expect(
      (wrapper.get('[role="combobox"]').element as HTMLElement).style.getPropertyValue("--mw-select-fit-text"),
    ).toBe("0px");
  });

  it("multiple + display=chip + filterMode=panel 支持多选不关面板、自定义 #chip/#footer 与清空", async () => {
    const wrapper = mountSelect(
      {
        modelValue: ["a"],
        multiple: true,
        display: "chip",
        filter: true,
        showClear: true,
      },
      {
        chip: ({ label, remove }: { label: string; remove: () => void }) =>
          h("span", { class: "custom-chip" }, [
            label,
            h("button", { type: "button", class: "custom-chip-x", onClick: remove }, "x"),
          ]),
        footer: ({ close }: { close: () => void }) =>
          h("button", { type: "button", class: "custom-footer-close", onClick: close }, "Done"),
      },
    );

    expect(wrapper.findAll(".mw-select__tags .custom-chip")).toHaveLength(1);

    await wrapper.get('[role="combobox"]').trigger("click");
    await nextTick();
    const opts = document.body.querySelectorAll<HTMLElement>('[role="option"]');
    expect(opts).toHaveLength(3);
    opts[1].click();
    await nextTick();
    expect(wrapper.emitted("update:modelValue")?.at(-1)).toEqual([["a", "b"]]);
    // 多选默认不关闭面板
    expect(document.body.querySelector('[role="listbox"]')).not.toBeNull();

    // #footer 提供的 close() 可关闭面板
    document.body.querySelector<HTMLButtonElement>(".custom-footer-close")?.click();
    await nextTick();
    expect(wrapper.get('[role="combobox"]').attributes("aria-expanded")).toBe("false");

    await wrapper.get(".custom-chip-x").trigger("click");
    expect(wrapper.emitted("update:modelValue")?.at(-1)).toEqual([[]]);
  });

  it("支持分组 options（Antd 风格）与 allowCreate 新建条目", async () => {
    const wrapper = mountSelect({
      modelValue: [],
      multiple: true,
      filter: true,
      allowCreate: true,
      options: [
        {
          label: "Group 1",
          options: [
            { label: "One", value: "1" },
            { label: "Two", value: "2" },
          ],
        },
        {
          label: "Group 2",
          options: [{ label: "Three", value: "3" }],
        },
      ],
    });

    await wrapper.get('[role="combobox"]').trigger("click");
    await nextTick();
    expect(document.body.querySelectorAll(".mw-select__group-label")).toHaveLength(2);
    expect(document.body.querySelectorAll('[role="option"]')).toHaveLength(3);

    const filterInput = document.body.querySelector<HTMLInputElement>(".mw-select__filter-input")!;
    filterInput.value = "BrandNew";
    filterInput.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();

    const createRow = document.body.querySelector<HTMLElement>(".mw-select__option--create");
    expect(createRow?.textContent).toContain("BrandNew");
    createRow?.click();
    await nextTick();
    expect(wrapper.emitted("create")?.at(-1)).toEqual(["BrandNew"]);
    expect(wrapper.emitted("update:modelValue")?.at(-1)).toEqual([["BrandNew"]]);
  });

  it("defineExpose 暴露 show()/hide()/toggle()，hideList 隐藏空列表区", async () => {
    const wrapper = mountSelect(
      { modelValue: null, options: [], hideList: true },
      { header: () => h("div", { class: "year-body" }, "Custom Panel") },
    );

    const vm = wrapper.vm as unknown as { show: () => void; hide: () => void };
    vm.show();
    await nextTick();
    expect(document.body.querySelector(".year-body")?.textContent).toBe("Custom Panel");
    expect(document.body.querySelector('[role="listbox"]')).toBeNull();

    vm.hide();
    await nextTick();
    expect(wrapper.get('[role="combobox"]').attributes("aria-expanded")).toBe("false");
    expect(wrapper.emitted("hide")).toHaveLength(1);
  });

  it("插槽内按钮按 Enter 不误提交高亮选项，IME 组合输入不提前查询或提交", async () => {
    const onHeaderClick = vi.fn();
    const wrapper = mountSelect(
      { modelValue: null, filter: true },
      {
        header: () =>
          h("button", { type: "button", class: "slot-btn", onClick: onHeaderClick }, "Shortcut"),
      },
    );

    await wrapper.get('[role="combobox"]').trigger("click");
    await nextTick();

    const btn = document.body.querySelector<HTMLButtonElement>(".slot-btn")!;
    const enterEvt = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    btn.dispatchEvent(enterEvt);
    await nextTick();
    expect(enterEvt.defaultPrevented).toBe(false);
    expect(wrapper.emitted("update:modelValue")).toBeUndefined();

    const filterInput = document.body.querySelector<HTMLInputElement>(".mw-select__filter-input")!;
    filterInput.dispatchEvent(new Event("compositionstart", { bubbles: true }));
    filterInput.value = "zh";
    filterInput.dispatchEvent(new Event("input", { bubbles: true }));
    const imeEnter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    filterInput.dispatchEvent(imeEnter);
    await nextTick();
    expect(wrapper.emitted("search")).toBeUndefined();
    expect(wrapper.emitted("update:modelValue")).toBeUndefined();

    filterInput.value = "Alpha";
    filterInput.dispatchEvent(new Event("compositionend", { bubbles: true }));
    await nextTick();
    expect(wrapper.emitted("search")?.at(-1)).toEqual(["Alpha"]);
  });

  it("受控 open 拒绝打开不误发 show，multiple+inline+comma/value 保留键盘与搜索入口", async () => {
    const controlled = mountSelect({ modelValue: null, open: false });
    await controlled.get('[role="combobox"]').trigger("click");
    await nextTick();
    expect(controlled.emitted("update:open")?.at(-1)).toEqual([true]);
    expect(controlled.emitted("show")).toBeUndefined();

    const commaInline = mountSelect({
      modelValue: ["a"],
      multiple: true,
      filter: true,
      filterMode: "inline",
      display: "comma",
    });
    const trigger = commaInline.get('[role="combobox"]');
    expect(trigger.attributes("tabindex")).toBe("0");
    await trigger.trigger("click");
    await nextTick();
    expect(document.body.querySelector(".mw-select__filter-input")).not.toBeNull();
  });

  it("allowCreate 按未过滤全量候选去重，hideList 隐藏 ARIA 引用并忽略回车提交", async () => {
    const wrapper = mountSelect({
      modelValue: [],
      multiple: true,
      filter: true,
      allowCreate: true,
      optionFilter: (opt: any, q: string) => opt.value === "b" && opt.label.toLowerCase().includes(q),
    });
    await wrapper.get('[role="combobox"]').trigger("click");
    await nextTick();

    const filterInput = document.body.querySelector<HTMLInputElement>(".mw-select__filter-input")!;
    filterInput.value = "  alpha  ";
    filterInput.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();
    expect(document.body.querySelector(".mw-select__option--create")).toBeNull();

    const hiddenList = mountSelect({ modelValue: null, hideList: true });
    const combobox = hiddenList.get('[role="combobox"]');
    expect(combobox.attributes("aria-controls")).toBeUndefined();
    await combobox.trigger("click");
    await nextTick();
    await combobox.trigger("keydown", { key: "Enter" });
    await nextTick();
    expect(hiddenList.emitted("update:modelValue")).toBeUndefined();
  });

  it("嵌套 Select 即使挂在父层前面的容器中也不会在点击时误关父面板", async () => {
    const earlierHost = document.createElement("div");
    earlierHost.id = "earlier-portal-host";
    document.body.prepend(earlierHost);
    try {
      const wrapper = mountSelect(
        { modelValue: null, hideList: true },
        {
          header: () =>
            h(Select, {
              modelValue: null,
              options: [
                { label: "Alpha", value: "a" },
                { label: "Beta", value: "b" },
              ],
              optionLabel: "label",
              optionValue: "value",
              appendTo: "#earlier-portal-host",
              class: "child-select",
            }),
        },
      );

      await wrapper.get('[role="combobox"]').trigger("click");
      await nextTick();
      const childTrigger = document.body.querySelector<HTMLElement>(".child-select")!;
      childTrigger.click();
      await nextTick();

      const childPanel = earlierHost.querySelector<HTMLElement>("[data-mw-select-panel]")!;
      expect(childPanel).not.toBeNull();
      const childOpt = childPanel.querySelector<HTMLElement>('[role="option"]')!;
      childOpt.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      await nextTick();
      expect(wrapper.get('[role="combobox"]').attributes("aria-expanded")).toBe("true");
    } finally {
      earlierHost.remove();
    }
  });
});
