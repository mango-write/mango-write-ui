import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import UserSelect from "./UserSelect";
import type { UserSelectOption } from "./user-select";

const users: UserSelectOption[] = [
  { id: "u-zhang", name: "张三", email: "zhang.san@mango.write", avatar: null },
  { id: "u-li", name: "李四", email: "li.si@mango.write", avatar: null },
  {
    id: "u-wang",
    name: "张三",
    email: "zhang.san+2@mango.write",
    avatar: null,
  },
];

function panelOptions(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>(".mw-ms-option"));
}

describe("UserSelect", () => {
  it("选中项渲染 UserChip，移除按 id 触发 onValueChange", () => {
    const onValueChange = vi.fn();
    const { container } = render(
      <UserSelect
        value={["u-zhang"]}
        users={users}
        onValueChange={onValueChange}
      />,
    );

    const chip = container.querySelector(".mw-user-select__chip")!;
    expect(chip).not.toBeNull();
    expect(chip.querySelector(".mw-user-chip__tag")).not.toBeNull();
    expect(chip.textContent).toContain("张三");
    expect(
      chip.querySelector(".mw-user-chip")?.hasAttribute("tabindex"),
    ).toBe(false);

    const removeBtn = container.querySelector<HTMLButtonElement>(
      "button.mw-user-select__remove",
    )!;
    expect(removeBtn).not.toBeNull();
    expect(removeBtn.getAttribute("aria-label")).toBe("移除 张三");

    fireEvent.click(removeBtn);
    expect(onValueChange).toHaveBeenCalledWith([]);
  });

  it("选项展示头像、姓名与邮箱，点选按 id 发值", () => {
    const onValueChange = vi.fn();
    const { container } = render(
      <UserSelect value={[]} users={users} onValueChange={onValueChange} />,
    );

    fireEvent.focus(container.querySelector(".mw-ms-input")!);

    const options = panelOptions();
    expect(options).toHaveLength(3);
    expect(options[0]?.querySelector(".mw-user-chip__avatar-only")).not.toBeNull();
    expect(options[0]?.textContent).toContain("zhang.san@mango.write");

    fireEvent.mouseDown(options[1]!);
    expect(onValueChange).toHaveBeenCalledWith(["u-li"]);
  });

  it("按姓名和邮箱过滤，默认空态由 UI 国际化词表提供", () => {
    const { container } = render(<UserSelect value={[]} users={users} />);
    const input = container.querySelector<HTMLInputElement>(".mw-ms-input")!;
    fireEvent.focus(input);

    fireEvent.change(input, { target: { value: "zhang.san+2" } });
    expect(panelOptions()).toHaveLength(1);

    fireEvent.change(input, { target: { value: "张三" } });
    expect(panelOptions()).toHaveLength(2);

    fireEvent.change(input, { target: { value: "nobody" } });
    expect(panelOptions()).toHaveLength(0);
    expect(document.querySelector(".mw-ms-empty")?.textContent).toBe(
      "没有可选用户",
    );
  });

  it("disabled 与自定义 emptyMessage 分别生效", () => {
    const disabledView = render(
      <UserSelect
        value={[]}
        users={[]}
        disabled
        emptyMessage="暂无可选用户"
      />,
    );
    expect(
      disabledView.container
        .querySelector<HTMLInputElement>(".mw-ms-input")
        ?.disabled,
    ).toBe(true);

    const emptyView = render(
      <UserSelect value={[]} users={[]} emptyMessage="暂无可选用户" />,
    );
    fireEvent.focus(emptyView.container.querySelector(".mw-ms-input")!);
    expect(document.querySelector(".mw-ms-empty")?.textContent).toBe(
      "暂无可选用户",
    );
  });

  it("同名用户按 id 区分并正确折叠为 +1", () => {
    const { container } = render(
      <UserSelect value={["u-zhang", "u-wang"]} users={users} />,
    );

    expect(
      container.querySelectorAll(".mw-ms-label .mw-user-select__chip"),
    ).toHaveLength(1);
    expect(container.querySelector(".mw-ms-chip-more")?.textContent).toBe("+1");
    expect(
      container.querySelectorAll(".mw-ms-measure .mw-user-select__chip"),
    ).toHaveLength(2);
  });

  it("默认 fluid 撑满，移除 tw:* 并使用语义类与非对象候选项回退移除按钮", () => {
    const onValueChange = vi.fn();
    const { container } = render(
      <UserSelect
        value={["unknown-user"]}
        users={users}
        onValueChange={onValueChange}
      />,
    );

    const root = container.querySelector(".mw-ms")!;
    expect(root.classList.contains("mw-ms--fluid")).toBe(true);

    const fallbackLabel = container.querySelector(".mw-select__chip-label")!;
    expect(fallbackLabel.textContent).toBe("unknown-user");
    const removeFallbackBtn = container.querySelector<HTMLButtonElement>(
      'button.mw-user-select__remove[aria-label="移除 unknown-user"]',
    )!;
    fireEvent.click(removeFallbackBtn);
    expect(onValueChange).toHaveBeenCalledWith([]);

    fireEvent.focus(container.querySelector(".mw-ms-input")!);
    const optionSpan = document.body.querySelector(".mw-user-select__option")!;
    expect(optionSpan).not.toBeNull();
    expect(optionSpan.className).not.toContain("tw:");
    expect(optionSpan.querySelector(".mw-user-select__name")?.textContent).toBe("张三");
    expect(optionSpan.querySelector(".mw-user-select__email")?.textContent).toBe(
      "zhang.san@mango.write",
    );
  });
});
