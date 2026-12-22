import { createI18n, type I18nOptions } from "vue-i18n";
import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { h, nextTick } from "vue";
import { uiMessages } from "../locale/index.js";
import DatePicker from "./DatePicker.vue";
import Dialog from "./Dialog.vue";

describe("DatePicker", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("renders formatted modelValue and updates via calendar day click", async () => {
    const initial = new Date(2026, 4, 10); // 2026-05-10
    const wrapper = mount(DatePicker, {
      attachTo: document.body,
      props: {
        modelValue: initial,
        dateFormat: "yy-mm-dd",
        showIcon: true,
        inputId: "test-dp",
        ariaLabel: "Publish date",
      },
    });

    const input = wrapper.find("input.mw-date-picker__input");
    expect(input.attributes("id")).toBe("test-dp");
    expect(input.attributes("aria-label")).toBe("Publish date");
    expect((input.element as HTMLInputElement).value).toBe("2026-05-10");

    await wrapper.find(".mw-date-picker__dropdown").trigger("click");
    await nextTick();

    const dayBtn = document.body.querySelector<HTMLButtonElement>('[data-date="2026-05-15"]');
    expect(dayBtn).not.toBeNull();
    dayBtn!.click();
    await nextTick();

    const emitted = wrapper.emitted("update:modelValue");
    expect(emitted).toBeTruthy();
    const selectedDate = emitted![0]![0] as Date;
    expect(selectedDate).toBeInstanceOf(Date);
    expect(selectedDate.getFullYear()).toBe(2026);
    expect(selectedDate.getMonth()).toBe(4);
    expect(selectedDate.getDate()).toBe(15);
    expect(wrapper.emitted("date-select")?.[0]?.[0]).toBeInstanceOf(Date);

    wrapper.unmount();
  });

  it("parses direct text input in YYYY-MM-DD and YYYY-MM-DD HH:mm formats", async () => {
    const wrapper = mount(DatePicker, {
      attachTo: document.body,
      props: {
        modelValue: null,
        showTime: true,
      },
    });

    const input = wrapper.find("input.mw-date-picker__input");
    await input.setValue("2026-08-21 14:35");
    await nextTick();

    const emitted = wrapper.emitted("update:modelValue");
    expect(emitted).toBeTruthy();
    const parsed = emitted![emitted!.length - 1]![0] as Date;
    expect(parsed.getFullYear()).toBe(2026);
    expect(parsed.getMonth()).toBe(7);
    expect(parsed.getDate()).toBe(21);
    expect(parsed.getHours()).toBe(14);
    expect(parsed.getMinutes()).toBe(35);

    wrapper.unmount();
  });

  it("closes the nested month picker first on Escape", async () => {
    const wrapper = mount(DatePicker, { attachTo: document.body, props: { showIcon: true } });
    await wrapper.get(".mw-date-picker__dropdown").trigger("click");
    const panel = document.body.querySelector<HTMLElement>(".mw-date-picker__panel")!;
    const trigger = panel.querySelector<HTMLButtonElement>(".mw-calendar__switcher-btn")!;
    trigger.click();
    await nextTick();

    const year = panel.querySelector<HTMLInputElement>(".mw-calendar__switcher-year input")!;
    year.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    await nextTick();

    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.body.contains(panel)).toBe(true);
    trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    await nextTick();
    expect(document.body.contains(panel)).toBe(false);
    wrapper.unmount();
  });

  it("enforces minDate and maxDate constraints on calendar days", async () => {
    const minDate = new Date(2026, 4, 10);
    const maxDate = new Date(2026, 4, 20);
    const wrapper = mount(DatePicker, {
      attachTo: document.body,
      props: {
        modelValue: new Date(2026, 4, 15),
        minDate,
        maxDate,
        showIcon: true,
      },
    });

    await wrapper.find(".mw-date-picker__dropdown").trigger("click");
    await nextTick();

    const beforeMin = document.body.querySelector<HTMLButtonElement>('[data-date="2026-05-09"]');
    const inBounds = document.body.querySelector<HTMLButtonElement>('[data-date="2026-05-12"]');
    const afterMax = document.body.querySelector<HTMLButtonElement>('[data-date="2026-05-21"]');

    expect(beforeMin?.disabled).toBe(true);
    expect(inBounds?.disabled).toBe(false);
    expect(afterMax?.disabled).toBe(true);

    beforeMin?.click();
    await nextTick();
    expect(wrapper.emitted("update:modelValue")).toBeUndefined();

    wrapper.unmount();
  });

  it("supports range selection mode and hideOnRangeSelection", async () => {
    const wrapper = mount(DatePicker, {
      attachTo: document.body,
      props: {
        modelValue: [new Date(2026, 4, 10), null],
        selectionMode: "range",
        hideOnRangeSelection: true,
        showIcon: true,
      },
    });

    await wrapper.find(".mw-date-picker__dropdown").trigger("click");
    await nextTick();

    const endBtn = document.body.querySelector<HTMLButtonElement>('[data-date="2026-05-18"]');
    expect(endBtn).not.toBeNull();
    endBtn!.click();
    await nextTick();

    const emitted = wrapper.emitted("update:modelValue");
    expect(emitted).toBeTruthy();
    const range = emitted![0]![0] as Array<Date | null>;
    expect(range[0]?.getDate()).toBe(10);
    expect(range[1]?.getDate()).toBe(18);
    expect(document.body.querySelector(".mw-date-picker__panel")).toBeNull();

    wrapper.unmount();
  });

  it("supports showTime and timeOnly spinners and showClear / showButtonBar", async () => {
    const initial = new Date(2026, 4, 10, 9, 30, 0, 0);
    const wrapper = mount(DatePicker, {
      attachTo: document.body,
      props: {
        modelValue: initial,
        showTime: true,
        showClear: true,
        showButtonBar: true,
        showIcon: true,
      },
    });

    await wrapper.find(".mw-date-picker__dropdown").trigger("click");
    await nextTick();

    const incHour = document.body.querySelector<HTMLButtonElement>(
      'button[aria-label="增加小时"]',
    );
    const incMin = document.body.querySelector<HTMLButtonElement>(
      'button[aria-label="增加分钟"]',
    );
    expect(incHour).not.toBeNull();
    expect(incMin).not.toBeNull();

    incHour!.click();
    await nextTick();
    incMin!.click();
    await nextTick();

    const emitted = wrapper.emitted("update:modelValue")!;
    const lastDate = emitted[emitted.length - 1]![0] as Date;
    expect(lastDate.getHours()).toBe(10);
    expect(lastDate.getMinutes()).toBe(31);

    const clearBtn = wrapper.find(".mw-date-picker__clear");
    expect(clearBtn.exists()).toBe(true);
    await clearBtn.trigger("click");

    expect(wrapper.emitted("clear")).toBeTruthy();
    expect(wrapper.emitted("clear-click")).toBeTruthy();
    expect(wrapper.emitted("update:modelValue")!.slice(-1)[0]).toEqual([null]);

    wrapper.unmount();
  });

  it("selects a day without dismissing a mask-dismissible Dialog", async () => {
    const wrapper = mount(Dialog, {
      attachTo: document.body,
      props: { open: true, title: "赠送会员", dismissableMask: true, appendTo: "self" },
      slots: {
        default: () =>
          h(DatePicker, {
            modelValue: new Date(2026, 4, 10),
            showIcon: true,
          }),
      },
    });
    await nextTick();
    expect(document.body.style.pointerEvents).toBe("none");

    await wrapper.find(".mw-date-picker__dropdown").trigger("click");
    await nextTick();

    const panel = document.body.querySelector<HTMLElement>(".mw-date-picker__panel")!;
    expect(panel).not.toBeNull();
    expect(panel.style.pointerEvents).toBe("auto");

    await new Promise((resolve) => setTimeout(resolve, 0));
    const day = panel.querySelector<HTMLButtonElement>('[data-date="2026-05-15"]')!;
    day.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "mouse" }));
    await nextTick();
    expect(wrapper.emitted("update:open")).toBeUndefined();
    day.click();
    await nextTick();
    expect(wrapper.findComponent(DatePicker).emitted("update:modelValue")?.[0]?.[0]).toEqual(
      new Date(2026, 4, 15),
    );
    expect(wrapper.emitted("update:open")).toBeUndefined();
    expect(panel.isConnected).toBe(false);

    await wrapper.find(".mw-date-picker__dropdown").trigger("click");
    await wrapper.get("input").trigger("keydown", { key: "Escape" });
    expect(document.querySelector(".mw-date-picker__panel")).toBeNull();
    expect(wrapper.emitted("update:open")).toBeUndefined();

    await wrapper.get(".mw-dialog__overlay").trigger("pointerdown");
    await wrapper.get(".mw-dialog__overlay").trigger("click");
    expect(wrapper.emitted("update:open")?.[0]).toEqual([false]);

    wrapper.unmount();
  });

  it("keeps dropdown calendar compact without stretching to fluid trigger width", async () => {
    const wrapper = mount(DatePicker, {
      attachTo: document.body,
      props: {
        modelValue: new Date(2026, 4, 10),
        fluid: true,
        showIcon: true,
      },
    });

    await wrapper.find(".mw-date-picker__dropdown").trigger("click");
    await nextTick();

    const panel = document.body.querySelector<HTMLElement>(".mw-date-picker__panel");
    expect(panel).not.toBeNull();
    expect(panel!.style.minWidth).toBe("");
    expect(panel!.querySelector(".mw-calendar--plain")).not.toBeNull();

    wrapper.unmount();
  });

  it("接入统一浮层栈、IME 组词期间不抢 Escape，关闭后回焦触发器且不重复弹开", async () => {
    const wrapper = mount(Dialog, {
      attachTo: document.body,
      props: { open: true, title: "日期弹窗", appendTo: "self" },
      slots: {
        default: () =>
          h(DatePicker, {
            modelValue: new Date(2026, 4, 10),
            showIcon: true,
            showTime: true,
            inputId: "dp-in-dialog",
          }),
      },
    });
    await nextTick();

    const dialogEl = document.body.querySelector<HTMLElement>(".mw-dialog")!;
    const dialogZMatch = dialogEl.style.zIndex.match(/calc\(var\(--z-overlay\)\s*\+\s*(\d+)\)/);
    expect(dialogZMatch).not.toBeNull();
    const dialogSlot = Number(dialogZMatch![1]);

    await wrapper.find(".mw-date-picker__dropdown").trigger("click");
    await nextTick();

    const panel = document.body.querySelector<HTMLElement>(".mw-date-picker__panel")!;
    expect(panel.hasAttribute("data-dismissable-layer")).toBe(true);
    const panelZMatch = panel.style.zIndex.match(/calc\(var\(--z-overlay\)\s*\+\s*(\d+)\)/);
    expect(panelZMatch).not.toBeNull();
    expect(Number(panelZMatch![1])).toBeGreaterThan(dialogSlot);

    // 焦点移入面板内部按钮后，IME 组词期间 Escape 不关闭面板
    const nextHourBtn = panel.querySelector<HTMLButtonElement>('button[aria-label="增加小时"]')!;
    nextHourBtn.focus();
    nextHourBtn.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", isComposing: true, bubbles: true, cancelable: true }),
    );
    await nextTick();
    expect(document.body.querySelector(".mw-date-picker__panel")).not.toBeNull();

    // 非组词期按 Escape：关闭 DatePicker（不穿透关 Dialog），精准回焦 input 且不因 focus 重开面板
    nextHourBtn.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    await nextTick();
    expect(document.body.querySelector(".mw-date-picker__panel")).toBeNull();
    expect(wrapper.emitted("update:open")).toBeUndefined();
    expect(document.activeElement).toBe(document.getElementById("dp-in-dialog"));

    wrapper.unmount();
  });

  it("分流输入属性至 input 并响应式跟随 locale / vue-i18n 切换", async () => {
    const i18n = createI18n({
      legacy: false,
      locale: "zh-CN",
      messages: { "zh-CN": uiMessages["zh-CN"], "en-US": uiMessages["en-US"] },
    } as unknown as I18nOptions);
    const wrapper = mount(DatePicker, {
      attachTo: document.body,
      props: {
        modelValue: new Date(2026, 4, 10),
        showTime: true,
        showIcon: true,
        size: "sm",
        invalid: true,
        readonly: true,
      },
      attrs: {
        class: "custom-dp-root",
        style: "width: 260px",
        name: "publishDate",
        "data-testid": "dp-input",
      },
      global: { plugins: [i18n] },
    });

    const root = wrapper.get(".mw-date-picker");
    const input = wrapper.get("input.mw-date-picker__input");
    expect(root.classes()).toContain("custom-dp-root");
    expect(root.classes()).toContain("mw-size-sm");
    expect(root.attributes("name")).toBeUndefined();
    expect(root.attributes("data-invalid")).toBe("");
    expect(root.attributes("data-readonly")).toBe("");
    expect(input.attributes("name")).toBe("publishDate");
    expect(input.attributes("data-testid")).toBe("dp-input");
    expect(input.attributes("data-invalid")).toBe("");
    expect(input.attributes("data-readonly")).toBe("");

    await wrapper.setProps({ readonly: false });
    await wrapper.find(".mw-date-picker__dropdown").trigger("click");
    await nextTick();
    expect(document.body.querySelector('button[aria-label="增加小时"]')).not.toBeNull();

    (i18n.global.locale as unknown as { value: string }).value = "en-US";
    await nextTick();
    expect(document.body.querySelector('button[aria-label="Next hour"]')).not.toBeNull();
    expect(document.body.querySelector('button[aria-label="Previous month"]')).not.toBeNull();

    wrapper.unmount();
  });
});
