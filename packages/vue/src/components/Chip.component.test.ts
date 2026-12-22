import { createI18n, type I18nOptions } from "vue-i18n";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { Tag } from "lucide-vue-next";
import { mountUiComponent } from "../test-utils/mount.js";
import { uiMessages } from "../locale/index.js";
import Chip from "./Chip.vue";

describe("Chip", () => {
  it("renders label, icon, or image", () => {
    const wrapper = mountUiComponent(Chip, {
      props: { label: "Biology", icon: Tag },
    });

    expect(wrapper.find(".mw-chip").exists()).toBe(true);
    expect(wrapper.find(".mw-chip__label").text()).toBe("Biology");
    expect(wrapper.find("svg.mw-chip__icon").exists()).toBe(true);
    expect(wrapper.find(".mw-chip__remove").exists()).toBe(false);
  });

  it("emits remove when removable icon is clicked", async () => {
    const wrapper = mountUiComponent(Chip, {
      props: { label: "Filter", removable: true },
    });

    const removeBtn = wrapper.find(".mw-chip__remove");
    expect(removeBtn.exists()).toBe(true);
    expect(removeBtn.attributes("aria-label")).toBe("移除");

    await removeBtn.trigger("click");
    expect(wrapper.emitted("remove")).toHaveLength(1);
    expect(wrapper.find(".mw-chip").exists()).toBe(false);
  });

  it("supports i18n locale switching for remove button aria-label", async () => {
    const i18n = createI18n({
      legacy: false,
      locale: "en-US",
      messages: { "en-US": uiMessages["en-US"], "zh-CN": uiMessages["zh-CN"] },
    } as unknown as I18nOptions);
    const { mount } = await import("@vue/test-utils");
    const wrapper = mount(Chip, {
      props: { label: "Filter", removable: true },
      global: { plugins: [i18n] },
    });
    expect(wrapper.get(".mw-chip__remove").attributes("aria-label")).toBe("Remove");
    (i18n.global.locale as unknown as { value: string }).value = "zh-CN";
    await nextTick();
    expect(wrapper.get(".mw-chip__remove").attributes("aria-label")).toBe("移除");
  });

  it("supports #default and #removeicon slots", async () => {
    const wrapper = mountUiComponent({
      components: { Chip },
      template: `
        <Chip removable>
          <span class="custom-chip-body">Custom Body</span>
          <template #removeicon="{ removeCallback }">
            <button type="button" class="custom-remove" @click="removeCallback">x</button>
          </template>
        </Chip>
      `,
    });

    expect(wrapper.find(".custom-chip-body").text()).toBe("Custom Body");
    await wrapper.find(".custom-remove").trigger("click");
    expect(wrapper.find(".mw-chip").exists()).toBe(false);
  });
});
