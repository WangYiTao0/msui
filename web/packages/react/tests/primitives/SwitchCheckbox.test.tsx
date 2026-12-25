import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Checkbox, Switch } from "../../src/primitives";

describe("Switch & Checkbox", () => {
  it("toggles Switch via click, Space, and Enter keys", async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();

    render(
      <Switch
        label="自动备份"
        description="任务完成前自动备份原文件"
        onCheckedChange={onCheckedChange}
      />,
    );

    const sw = screen.getByRole("switch", { name: "自动备份" });
    expect(sw).toHaveAttribute("aria-checked", "false");

    await user.click(sw);
    expect(sw).toHaveAttribute("aria-checked", "true");
    expect(onCheckedChange).toHaveBeenLastCalledWith(true);

    sw.focus();
    await user.keyboard(" ");
    expect(sw).toHaveAttribute("aria-checked", "false");
    expect(onCheckedChange).toHaveBeenLastCalledWith(false);

    await user.keyboard("{Enter}");
    expect(sw).toHaveAttribute("aria-checked", "true");
    expect(onCheckedChange).toHaveBeenLastCalledWith(true);
  });

  it("does not toggle Switch when disabled", async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();

    render(<Switch label="只读开关" disabled defaultChecked onCheckedChange={onCheckedChange} />);
    const sw = screen.getByRole("switch", { name: "只读开关" });
    expect(sw).toBeDisabled();
    expect(sw).toHaveAttribute("aria-checked", "true");

    await user.click(sw);
    expect(onCheckedChange).not.toHaveBeenCalled();
  });

  it("supports Checkbox checked, indeterminate, and disabled states", async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();

    const { rerender } = render(
      <Checkbox label="全选" indeterminate onCheckedChange={onCheckedChange} />,
    );

    const cb = screen.getByRole("checkbox", { name: "全选" }) as HTMLInputElement;
    expect(cb.indeterminate).toBe(true);
    expect(cb).toHaveAttribute("aria-checked", "mixed");

    rerender(<Checkbox label="全选" indeterminate={false} onCheckedChange={onCheckedChange} />);
    expect(cb.indeterminate).toBe(false);

    await user.click(cb);
    expect(cb.checked).toBe(true);
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });
});
