import type { ApiEntry } from "../types";

export const api: ApiEntry = {
  slug: "textarea",
  component: "Textarea",
  title: { zh: "多行文本", en: "Multiline input" },
  importPath: "@mango-write/ui-vue",
  rows: [
    { name: "v-model", kind: "prop", type: "string", desc: { zh: "输入法组合期间不回写", en: "No writes back while composing" } },
    { name: "size", kind: "prop", type: "xs · sm · md · lg", desc: { zh: "尺寸档位，不传时继承容器 .mw-size-* 的 --control-*", en: "Size tier; inherits container .mw-size-* --control-* when omitted" } },
    { name: "rows", kind: "prop", type: "number", desc: { zh: "初始行数，默认 3", en: "Initial row count, defaults to 3" } },
    { name: "autoResize", kind: "prop", type: "boolean", desc: { zh: "随内容增高，关闭手动拖拽", en: "Grows with content; manual resizing is disabled" } },
    { name: "fluid / invalid / disabled / readonly", kind: "prop", type: "boolean", desc: { zh: "撑满容器宽度与表单状态", en: "Full width and form states" } },
  ],
};
