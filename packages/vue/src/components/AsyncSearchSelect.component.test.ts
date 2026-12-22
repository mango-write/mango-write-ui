import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";

import { mountUiComponent } from "../test-utils/mount.js";
import AsyncSearchSelect from "./AsyncSearchSelect.vue";
import type { AsyncSearchOption } from "./async-search-select";

const options: AsyncSearchOption[] = [
  { value: "a", label: "Alpha", description: "alpha@example.test" },
  { value: "b", label: "Beta" },
  { value: "c", label: "Gamma", avatar: "data:image/gif;base64,R0lGODlhAQABAAAAACw=" },
];

let mounted: ReturnType<typeof mountUiComponent> | null = null;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  mounted?.unmount();
  mounted = null;
  document.body.innerHTML = "";
  vi.useRealTimers();
});

function deferred() {
  let resolve!: (value: AsyncSearchOption[]) => void;
  const promise = new Promise<AsyncSearchOption[]>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function mountSelect(props: Record<string, unknown> = {}) {
  const pending: Array<ReturnType<typeof deferred>> = [];
  mounted = mountUiComponent(AsyncSearchSelect, {
    attachTo: document.body,
    props: {
      modelValue: null,
      search: vi.fn(() => {
        const d = deferred();
        pending.push(d);
        return d.promise;
      }),
      placeholder: "搜索选项",
      ...props,
    },
  });
  return { wrapper: mounted, pending };
}

function bodyOptions() {
  return document.body.querySelectorAll('[role="option"]');
}

describe("AsyncSearchSelect", () => {
  it("聚焦即取数，输入经防抖后再取数", async () => {
    const { wrapper, pending } = mountSelect();
    const input = wrapper.get("input");
    await input.trigger("focus");
    expect(pending).toHaveLength(1);
    pending[0].resolve(options);
    await flushPromises();
    expect(bodyOptions()).toHaveLength(3);

    await input.setValue("al");
    expect(pending).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(250);
    expect(pending).toHaveLength(2);
    expect((wrapper.props("search") as ReturnType<typeof vi.fn>).mock.calls.at(-1)).toEqual(["al"]);
    pending[1].resolve([options[0]]);
    await flushPromises();
    expect(bodyOptions()).toHaveLength(1);
  });

  it("过期响应不落：旧结果与 loading 都不回闪", async () => {
    const { wrapper, pending } = mountSelect();
    const input = wrapper.get("input");
    await input.trigger("focus");
    await input.setValue("first");
    await vi.advanceTimersByTimeAsync(250);
    await input.setValue("second");
    await vi.advanceTimersByTimeAsync(250);
    expect(pending).toHaveLength(3);

    pending[2].resolve([options[1]]);
    await flushPromises();
    pending[1].resolve(options);
    await flushPromises();
    expect(bodyOptions()).toHaveLength(1);
    expect(bodyOptions()[0].id).toMatch(/-option-0$/);
    expect(document.body.querySelector(".mw-select__spinner")).toBeNull();
  });

  it("键盘选择同时发 update:modelValue 与 select，收起时显示所选项", async () => {
    const { wrapper, pending } = mountSelect();
    const input = wrapper.get("input");
    await input.trigger("focus");
    pending[0].resolve(options);
    await flushPromises();

    expect(input.attributes("aria-expanded")).toBe("true");
    expect(input.attributes("aria-activedescendant")).toMatch(/-option-0$/);
    await input.trigger("keydown", { key: "ArrowDown", code: "ArrowDown" });
    expect(input.attributes("aria-activedescendant")).toMatch(/-option-1$/);
    await input.trigger("keydown", { key: "Enter", code: "Enter" });
    expect(wrapper.emitted("update:modelValue")?.at(-1)).toEqual(["b"]);
    expect(wrapper.emitted("select")?.at(-1)).toEqual([options[1]]);
    await wrapper.setProps({ modelValue: "b" });
    await flushPromises();
    expect(input.attributes("aria-expanded")).toBe("false");
    expect((input.element as HTMLInputElement).value).toBe("Beta");
  });

  it("excludeValues 把对应选项从结果里剔除", async () => {
    const { wrapper, pending } = mountSelect({ excludeValues: ["b"] });
    await wrapper.get("input").trigger("focus");
    pending[0].resolve(options);
    await flushPromises();
    expect(bodyOptions()).toHaveLength(2);
    expect(document.body.querySelector('[role="option"]')?.textContent).toContain("Alpha");
  });

  it("清除按钮发空值并作废在途响应", async () => {
    const { wrapper, pending } = mountSelect();
    const input = wrapper.get("input");
    await input.trigger("focus");
    pending[0].resolve(options);
    await flushPromises();
    await input.trigger("keydown", { key: "Enter", code: "Enter" });
    await wrapper.setProps({ modelValue: "a" });
    await flushPromises();

    const clear = wrapper.get("button.mw-select__clear");
    expect(clear.attributes("aria-label")).toBe("清除选择");
    await input.setValue("x");
    await vi.advanceTimersByTimeAsync(250);
    await clear.trigger("click");
    expect(wrapper.emitted("update:modelValue")?.at(-1)).toEqual([null]);
    await wrapper.setProps({ modelValue: null });
    await flushPromises();
    expect(wrapper.emitted("select")?.at(-1)).toEqual([null]);
    expect((input.element as HTMLInputElement).value).toBe("");

    pending[1].resolve(options);
    await flushPromises();
    expect(bodyOptions()).toHaveLength(0);
  });

  it("空结果与加载中分别呈现空态与加载文案", async () => {
    const { wrapper, pending } = mountSelect();
    const input = wrapper.get("input");
    await input.trigger("focus");
    expect(wrapper.find(".mw-select__spinner").exists()).toBe(true);

    pending[0].resolve([]);
    await flushPromises();
    expect(document.body.querySelector(".mw-select__empty")?.textContent?.trim()).toBe("无匹配项");

    await input.setValue("x");
    await vi.advanceTimersByTimeAsync(250);
    expect(document.body.querySelector(".mw-select__empty")?.textContent?.trim()).toBe("正在搜索…");
  });

  it("外部设入未见过的 modelValue 时回退显示原始值", async () => {
    const { wrapper } = mountSelect({ modelValue: "ext-1" });
    await flushPromises();
    expect((wrapper.get("input").element as HTMLInputElement).value).toBe("ext-1");
  });

  it("initialOption 命中未见过的 modelValue 时回显已知选项", async () => {
    const { wrapper } = mountSelect({
      modelValue: "ext-2",
      initialOption: { value: "ext-2", label: "李初见" },
    });
    await flushPromises();
    expect((wrapper.get("input").element as HTMLInputElement).value).toBe("李初见");
  });

  it("打字未选中就收起面板：回退已选值，不把查询串误当值", async () => {
    const { wrapper, pending } = mountSelect();
    const input = wrapper.get("input");
    await input.trigger("focus");
    pending[0].resolve(options);
    await flushPromises();
    await input.trigger("keydown", { key: "Enter", code: "Enter" });
    await wrapper.setProps({ modelValue: "a" });
    await flushPromises();

    await input.setValue("Gam");
    await vi.advanceTimersByTimeAsync(250);
    pending[1].resolve(options);
    await flushPromises();
    expect(input.attributes("aria-expanded")).toBe("true");
    await input.trigger("keydown", { key: "Escape", code: "Escape" });
    await input.trigger("blur");
    await flushPromises();
    expect(wrapper.emitted("update:modelValue")?.at(-1)).toEqual(["a"]);
    expect((input.element as HTMLInputElement).value).toBe("Alpha");
  });

  it("打字删空输入不误发清除：面板收起后回退已选值", async () => {
    const { wrapper, pending } = mountSelect();
    const input = wrapper.get("input");
    await input.trigger("focus");
    pending[0].resolve(options);
    await flushPromises();
    await input.trigger("keydown", { key: "Enter", code: "Enter" });
    await wrapper.setProps({ modelValue: "a" });
    await flushPromises();

    await input.setValue("");
    await flushPromises();
    expect(wrapper.emitted("update:modelValue") ?? []).not.toContainEqual([null]);
    expect((input.element as HTMLInputElement).value).toBe("Alpha");
  });

  it("防抖窗口内输入新词或按 Escape 关闭后，迟到的旧请求被作废且不重开面板", async () => {
    const { wrapper, pending } = mountSelect();
    const input = wrapper.get("input");

    await input.setValue("first");
    await vi.advanceTimersByTimeAsync(250);
    expect(pending).toHaveLength(1);

    // 新词在防抖窗口内即作废旧请求
    await input.setValue("second");
    pending[0].resolve([{ value: "old", label: "Old Result" }]);
    await flushPromises();
    expect(document.body.querySelectorAll('[role="option"]')).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(250);
    expect(pending).toHaveLength(2);
    await input.trigger("keydown", { key: "Escape", code: "Escape" });
    pending[1].resolve([{ value: "late", label: "Late Result" }]);
    await flushPromises();
    expect(document.body.querySelector('[role="listbox"]')).toBeNull();
  });

  it("未选中值但输入查询时支持一键清空查询且不发选择事件", async () => {
    const { wrapper } = mountSelect({ modelValue: null });
    const input = wrapper.get("input");
    await input.setValue("abc");
    await flushPromises();

    const clearBtn = wrapper.find("button.mw-select__clear");
    expect(clearBtn.exists()).toBe(true);
    await clearBtn.trigger("click");
    await flushPromises();
    expect((input.element as HTMLInputElement).value).toBe("");
    expect(wrapper.emitted("update:modelValue")).toBeUndefined();
  });

  it("未挂载 vue-i18n 插件时使用统一词典回退不崩溃", async () => {
    const wrapper = mount(AsyncSearchSelect, {
      attachTo: document.body,
      props: { modelValue: null, search: async () => [] },
    });
    const input = wrapper.get("input");
    await input.trigger("focus");
    await flushPromises();
    expect(document.body.querySelector(".mw-select__empty")?.textContent?.trim()).toBe("无匹配项");
    wrapper.unmount();
  });
});
