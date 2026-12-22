import { createI18n, type I18nOptions } from "vue-i18n";
import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { uiMessages } from "../locale/index.js";
import Calendar from "./Calendar.vue";

function toIsoKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

describe("Calendar", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("renders month days and updates modelValue / selected on day click", async () => {
    const initial = new Date(2026, 4, 10); // 2026-05-10
    const wrapper = mount(Calendar, {
      props: {
        modelValue: initial,
        ariaLabel: "Research calendar",
      },
    });

    expect(wrapper.attributes("aria-label")).toBe("Research calendar");
    const selectedBtn = wrapper.find<HTMLButtonElement>('[data-date="2026-05-10"]');
    expect(selectedBtn.exists()).toBe(true);
    expect(selectedBtn.attributes("aria-selected")).toBe("true");

    const nextDayBtn = wrapper.find<HTMLButtonElement>('[data-date="2026-05-15"]');
    await nextDayBtn.trigger("click");

    expect(wrapper.emitted("select")?.[0]).toEqual(["2026-05-15"]);
    expect(wrapper.emitted("update:selected")?.[0]).toEqual(["2026-05-15"]);
    const updatedModel = wrapper.emitted("update:modelValue")?.[0]?.[0] as Date;
    expect(updatedModel).toBeInstanceOf(Date);
    expect(updatedModel.getFullYear()).toBe(2026);
    expect(updatedModel.getMonth()).toBe(4);
    expect(updatedModel.getDate()).toBe(15);
  });

  it("supports days activity heat levels and onlySelectableWithDays filter mode", async () => {
    const today = new Date();
    const other = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() === 1 ? 2 : today.getDate() - 1,
    );
    const emptyDay = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() <= 2 ? 3 : today.getDate() - 2,
    );

    const wrapper = mount(Calendar, {
      props: {
        days: {
          [toIsoKey(today)]: 2,
          [toIsoKey(other)]: 1,
        },
        selected: null,
        onlySelectableWithDays: true,
      },
    });

    const todayBtn = wrapper.find<HTMLButtonElement>(`[data-date="${toIsoKey(today)}"]`);
    const otherBtn = wrapper.find<HTMLButtonElement>(`[data-date="${toIsoKey(other)}"]`);
    const emptyBtn = wrapper.find<HTMLButtonElement>(`[data-date="${toIsoKey(emptyDay)}"]`);

    expect(todayBtn.attributes("data-heat")).toBe("2");
    expect(otherBtn.attributes("data-heat")).toBe("1");
    expect(emptyBtn.attributes("data-heat")).toBeUndefined();
    expect(emptyBtn.element.disabled).toBe(true);

    await emptyBtn.trigger("click");
    expect(wrapper.emitted("select")).toBeUndefined();

    await todayBtn.trigger("click");
    expect(wrapper.emitted("select")?.[0]).toEqual([toIsoKey(today)]);

    await wrapper.setProps({ selected: toIsoKey(today) });
    expect(todayBtn.classes()).toContain("mw-calendar__day--selected");
  });

  it("navigates months, emits view range, and provides back-to-today shortcut", async () => {
    const wrapper = mount(Calendar, {
      props: {
        days: {},
        selected: null,
      },
    });

    expect(wrapper.find(".mw-calendar__today-shortcut").exists()).toBe(false);

    await wrapper.find('button[aria-label="上个月"]').trigger("click");
    expect(wrapper.emitted("view")).toHaveLength(1);
    const range = wrapper.emitted("view")![0]![0] as {
      from: string;
      until: string;
      year: number;
      month: number;
    };
    const now = new Date();
    const expectedPrev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    expect(new Date(range.from).getMonth()).toBe(expectedPrev.getMonth());

    const todayShortcut = wrapper.find(".mw-calendar__today-shortcut");
    expect(todayShortcut.exists()).toBe(true);
    expect(todayShortcut.text()).toBe("回到今天");

    await todayShortcut.trigger("click");
    expect(wrapper.emitted("view")).toHaveLength(2);
    expect(wrapper.find(".mw-calendar__today-shortcut").exists()).toBe(false);
  });

  it("opens the year-month quick switcher and jumps to a chosen year/month", async () => {
    const wrapper = mount(Calendar, {
      props: {
        modelValue: new Date(2026, 4, 10),
      },
    });

    const switcherBtn = wrapper.find(".mw-calendar__switcher-btn");
    expect(switcherBtn.attributes("aria-expanded")).toBe("false");

    await switcherBtn.trigger("click");
    await nextTick();
    expect(switcherBtn.attributes("aria-expanded")).toBe("true");
    expect(wrapper.find(".mw-calendar__switcher").exists()).toBe(true);

    await wrapper.find('button[aria-label="上一年"]').trigger("click");
    const monthOptions = wrapper.findAll(".mw-calendar__month-option");
    expect(monthOptions).toHaveLength(12);

    const year = wrapper.get<HTMLInputElement>('input[aria-label="年份"]');
    expect(year.element.value).toBe("2025");
    await year.setValue("2021");
    await monthOptions[2]!.trigger("click");
    await nextTick();

    expect(wrapper.find(".mw-calendar__switcher").exists()).toBe(false);
    const viewPayload = wrapper.emitted("view")?.at(-1)?.[0] as {
      year: number;
      month: number;
    };
    expect(viewPayload.year).toBe(2021);
    expect(viewPayload.month).toBe(3);
    expect(wrapper.find('[data-date="2021-03-15"]').exists()).toBe(true);
  });

  it("customizes the visible month and day content independently of selection", async () => {
    const wrapper = mount(Calendar, {
      props: {
        selected: "2026-05-01",
        viewDate: "2026-06-01",
        hideOutsideDays: true,
        dayLabel: (cell) => `Entry date ${cell.isoDate}`,
        showTodayShortcut: "always",
      },
      slots: {
        day: ({ cell }) => `Day ${cell.day}`,
        footer: ({ date }) => `Month ${date.getMonth() + 1}`,
      },
    });

    expect(wrapper.find('[data-date="2026-05-01"]').exists()).toBe(false);
    expect(wrapper.find(".mw-calendar__day--other-month").exists()).toBe(false);
    const day = wrapper.get('[data-date="2026-06-01"]');
    expect(day.text()).toBe("Day 1");
    expect(day.attributes("aria-label")).toBe("Entry date 2026-06-01");
    expect(wrapper.text()).toContain("Month 6");

    await wrapper.get(".mw-calendar__nav .mw-calendar__today-shortcut").trigger("click");
    expect(toIsoKey(wrapper.emitted("today")?.[0]?.[0] as Date)).toBe(toIsoKey(new Date()));
    expect(wrapper.emitted("select")).toBeUndefined();
    expect(wrapper.find(".mw-calendar__today-shortcut").exists()).toBe(true);
  });

  it("supports firstDayOfWeek configuration and range/multiple selection modes", async () => {
    const wrapper = mount(Calendar, {
      props: {
        modelValue: [new Date(2026, 4, 10), new Date(2026, 4, 14)],
        selectionMode: "range",
        firstDayOfWeek: 0,
      },
    });

    const weekdays = wrapper.findAll(".mw-calendar__weekday").map((w) => w.text());
    expect(weekdays[0]).toBe("日");

    await wrapper.setProps({ firstDayOfWeek: 1 });
    const mondayFirst = wrapper.findAll(".mw-calendar__weekday").map((w) => w.text());
    expect(mondayFirst[0]).toBe("一");

    const inRangeDay = wrapper.find('[data-date="2026-05-12"]');
    expect(inRangeDay.classes()).toContain("mw-calendar__day--in-range");
  });

  it("响应 vue-i18n 动态切换中英文文案与星期标签", async () => {
    const i18n = createI18n({
      legacy: false,
      locale: "zh-CN",
      messages: { "zh-CN": uiMessages["zh-CN"], "en-US": uiMessages["en-US"] },
    } as unknown as I18nOptions);
    const wrapper = mount(Calendar, {
      props: { showTodayShortcut: "always" },
      global: { plugins: [i18n] },
    });
    expect(wrapper.find('button[aria-label="上个月"]').exists()).toBe(true);
    expect(wrapper.get(".mw-calendar__today-shortcut").text()).toBe("回到今天");

    (i18n.global.locale as unknown as { value: string }).value = "en-US";
    await nextTick();
    expect(wrapper.find('button[aria-label="Previous month"]').exists()).toBe(true);
    expect(wrapper.get(".mw-calendar__today-shortcut").text()).toBe("Back to today");
  });
});
