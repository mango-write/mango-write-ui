import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import MpBottomActionBar from "./components/MpBottomActionBar.vue";
import MpComposer from "./components/MpComposer.vue";
import MpFormField from "./components/MpFormField.vue";
import MpInput from "./components/MpInput.vue";
import MpMessage from "./components/MpMessage.vue";
import MpNotice from "./components/MpNotice.vue";
import MpSectionHeader from "./components/MpSectionHeader.vue";

describe("@mango-write/ui-mp patterns", () => {
  it("connects labels, hints, and errors to the real input", () => {
    const wrapper = mount({
      components: { MpFormField, MpInput },
      template: `<MpFormField input-id="title" label="标题" hint="帮助" error="必填" required><template #default="{ inputId, describedBy, invalid, required }"><MpInput :input-id="inputId" :aria-describedby="describedBy" :invalid="invalid" :required="required" /></template></MpFormField>`,
    });
    const input = wrapper.find("input");
    expect(wrapper.find("label").attributes("for")).toBe("title");
    expect(input.attributes("aria-invalid")).toBe("true");
    expect(input.attributes("required")).toBeDefined();
    const ids = input.attributes("aria-describedby")?.split(" ") ?? [];
    expect(ids).toHaveLength(2);
    for (const id of ids) expect(wrapper.find(`#${id}`).exists()).toBe(true);
  });

  it("submits non-empty composer values, moves frost to MpBottomActionBar inner, tracks focus, and dedupes confirm+click", async () => {
    const composer = mount(MpComposer, { props: { modelValue: "", contained: true } });
    expect(composer.find(".mw-mp-bottom-action__inner").classes()).toContain("mw-frost");
    expect(composer.find(".mw-mp-composer").classes()).not.toContain("mw-frost");
    expect(composer.find('[data-testid="mp-composer-submit"]').attributes("disabled")).toBeDefined();

    await composer.find("input").trigger("focus");
    expect(composer.find(".mw-mp-composer").classes()).toContain("is-focused");
    await composer.find("input").trigger("blur");
    expect(composer.find(".mw-mp-composer").classes()).not.toContain("is-focused");

    await composer.setProps({ modelValue: "总结实验结论" });
    await composer.find("input").trigger("confirm", { detail: { value: "总结实验结论" } });
    await composer.find('[data-testid="mp-composer-submit"]').trigger("click");
    expect(composer.emitted("submit")).toEqual([["总结实验结论"]]);

    const inlineComposer = mount(MpComposer, { props: { modelValue: "生成大纲", inline: true } });
    expect(inlineComposer.classes()).toContain("mw-mp-composer--inline");
    expect(inlineComposer.classes()).not.toContain("mw-frost");
    await inlineComposer.find('[data-testid="mp-composer-submit"]').trigger("click");
    expect(inlineComposer.emitted("submit")?.[0]).toEqual(["生成大纲"]);
  });

  it("renders MpBottomActionBar, MpSectionHeader, and notice icon host wrapper cleanly", () => {
    const bar = mount(MpBottomActionBar, {
      props: { contained: true, offsetBottom: "16px" },
      slots: { default: "<button>保存</button>" },
    });
    expect(bar.classes()).toContain("mw-mp-bottom-action--contained");
    expect(bar.attributes("style")).toContain("bottom: 16px");
    expect(bar.find(".mw-mp-bottom-action__inner").classes()).toContain("mw-frost");

    const section = mount(MpSectionHeader, {
      props: { title: "本周文献", meta: "12 篇" },
      slots: { end: "<button id='section-more' type='button'>更多</button>" },
    });
    expect(section.find(".mw-mp-section-header__title").text()).toBe("本周文献");
    expect(section.find(".mw-mp-section-header__meta").text()).toBe("12 篇");
    expect(section.find("#section-more").exists()).toBe(true);
  });

  it("distinguishes inline notices and user/assistant message geometry", () => {
    const notice = mount(MpNotice, { props: { title: "来源已保留", severity: "success" } });
    expect(notice.classes()).toContain("mw-mp-notice--success");
    expect(notice.find(".mw-mp-notice__icon").exists()).toBe(true);
    const warnNotice = mount(MpNotice, { props: { title: "注意", severity: "warn" } });
    expect(warnNotice.classes()).toContain("mw-mp-notice--warning");
    const user = mount(MpMessage, { props: { from: "user", text: "问题" } });
    const assistant = mount(MpMessage, { props: { from: "assistant", text: "回答" } });
    expect(user.classes()).toContain("mw-mp-message--user");
    expect(assistant.classes()).toContain("mw-mp-message--assistant");
  });
});
