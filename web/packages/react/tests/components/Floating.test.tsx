import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DropdownMenu, Popover, Tooltip } from "../../src/components";

describe("Floating components (Tooltip, Popover, DropdownMenu)", () => {
  it("Tooltip shows on hover and hides on unhover", async () => {
    const user = userEvent.setup();
    render(
      <Tooltip content="查看排产明细" delay={0}>
        <button type="button">排产</button>
      </Tooltip>,
    );

    const trigger = screen.getByRole("button", { name: "排产" });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    await user.hover(trigger);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("查看排产明细");

    await user.unhover(trigger);
    await waitFor(() => {
      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    });
  });

  it("Popover opens on click and closes on Escape or close callback", async () => {
    const user = userEvent.setup();
    render(
      <Popover trigger={<button type="button">筛选条件</button>} ariaLabel="筛选浮层">
        {({ close }) => (
          <div>
            <p>仅看异常工单</p>
            <button type="button" onClick={close}>
              应用并关闭
            </button>
          </div>
        )}
      </Popover>,
    );

    const trigger = screen.getByRole("button", { name: "筛选条件" });
    await user.click(trigger);

    expect(await screen.findByText("仅看异常工单")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "应用并关闭" }));
    await waitFor(() => {
      expect(screen.queryByText("仅看异常工单")).not.toBeInTheDocument();
    });

    await user.click(trigger);
    expect(await screen.findByText("仅看异常工单")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByText("仅看异常工单")).not.toBeInTheDocument();
    });
  });

  it("DropdownMenu renders items, supports selection and tone=error", async () => {
    const user = userEvent.setup();
    const onExport = vi.fn();
    const onDelete = vi.fn();

    render(
      <DropdownMenu
        trigger={<button type="button">更多操作</button>}
        items={[
          { type: "label", label: "记录操作" },
          { id: "export", label: "导出 CSV", shortcut: "⌘E", onSelect: onExport },
          { type: "separator" },
          { id: "delete", label: "删除记录", tone: "error", onSelect: onDelete },
        ]}
      />,
    );

    await user.click(screen.getByRole("button", { name: "更多操作" }));

    expect(await screen.findByRole("menu")).toBeInTheDocument();
    expect(screen.getByText("记录操作")).toBeInTheDocument();

    const deleteItem = screen.getByRole("menuitem", { name: "删除记录" });
    expect(deleteItem.className).toContain("text-error");

    await user.click(screen.getByRole("menuitem", { name: /导出 CSV/ }));
    expect(onExport).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });
  });
});
