import { describe, expect, it } from "vitest";
// @ts-expect-error -- 纯 JS 门禁脚本，无类型声明
import { scanA11yLabels, scanText } from "./check-dev-locale.mjs";

describe("展示站裸中文与组件无障碍标签门禁", () => {
  it("全站零裸中文（Bi 值与注释除外）", () => {
    // 直接以源码形态自检:scanText 应放过 Bi 字面量与注释,拦下裸文案。
    const biRecord = [
      "const s = {",
      '  title: { zh: "按钮", en: "Button" },',
      "  // 注释里的中文不算",
      "} as const;",
      "<!-- 注释里的中文也不算 -->",
    ].join("\n");
    expect(scanText(biRecord)).toEqual([]);

    const raw = [
      "<template>",
      '  <Button label="保存修改" />',
      "  <p>纯中文段落</p>",
      "</template>",
    ].join("\n");
    expect(scanText(raw)).toEqual([2, 3]);
  });

  it("i18n-allow 行内与块级放行", () => {
    const inline = 'const x = "终端示意" /* i18n-allow */;';
    expect(scanText(inline)).toEqual([]);

    const block = [
      "<!-- i18n-allow:start -->",
      "<pre>",
      "| 名称 | 取值 | 说明 |",
      "</pre>",
      "<!-- i18n-allow:end -->",
    ].join("\n");
    expect(scanText(block)).toEqual([]);
  });

  it("URL 与字符串内的 // 不吞掉后续代码", () => {
    const line = 'const url = "https://example.com"; // 中文注释';
    expect(scanText(line)).toEqual([]);
    const tricky = 'const a = fetch("https://x.cn"); const b = "结果";';
    expect(scanText(tricky)).toEqual([1]);
  });

  it("组件读屏无障碍标签拦截硬编码中英文并放行词典/符号/测试与 Bi 对象", () => {
    const valid = [
      "<template>",
      '  <button :aria-label="t(\'common.paginator.nextPage\')" />',
      '  <img :src="avatar" alt="" />',
      '  <button aria-label="×" />',
      '  <ProgressBar :value="75" aria-label="75%" />',
      "  <!-- aria-label=\"注释里不报\" -->",
      "</template>",
      "<script setup lang=\"ts\">",
      "const COPY = {",
      '  "zh-CN": { socialAria: "官方账号" },',
      '  en: { socialAria: "Official accounts" },',
      "};",
      'const demo = { zh: `<MpButton aria-label="记录" />`, en: `<MpButton aria-label="New" />` };',
      "</script>",
    ].join("\n");
    expect(scanA11yLabels(valid, "packages/vue/src/components/Sample.vue")).toEqual([]);

    // 测试文件自动跳过
    expect(
      scanA11yLabels('<button aria-label="Close" />', "packages/react/src/components/Sample.component.test.tsx"),
    ).toEqual([]);

    const invalid = [
      "<template>",
      '  <button aria-label="Close" />',
      '  <img src="/beian.png" alt="公安备案" />',
      '  <span :title="hint || \'详情\'" />',
      '  <button :aria-label="\'关闭\'" />',
      "</template>",
      "<script setup lang=\"ts\">",
      "const defaults = {",
      '  ariaLabel: "Pagination",',
      "};",
      'el.setAttribute("title", "Toggle theme");',
      "</script>",
    ].join("\n");
    expect(scanA11yLabels(invalid, "packages/vue/src/components/BadSample.vue")).toEqual([
      { line: 2, rule: "hardcoded-a11y-label", detail: 'aria-label="Close"' },
      { line: 3, rule: "hardcoded-a11y-label", detail: 'alt="公安备案"' },
      { line: 4, rule: "hardcoded-a11y-label", detail: 'fallback "详情"' },
      { line: 5, rule: "hardcoded-a11y-label", detail: ':aria-label="关闭"' },
      { line: 9, rule: "hardcoded-a11y-label", detail: 'ariaLabel="Pagination"' },
      { line: 11, rule: "hardcoded-a11y-label", detail: 'setAttribute(title, "Toggle theme")' },
    ]);
  });
});
