import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Button, Dialog, Drawer } from "../../src/primitives";

function DialogHarness({ closeOnBackdrop = true }: { closeOnBackdrop?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <Button onClick={() => setOpen(true)}>打开对话框</Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="确认删除"
        description="删除后无法恢复"
        closeOnBackdrop={closeOnBackdrop}
        footer={<Button onClick={() => setOpen(false)}>取消</Button>}
      >
        <p>确定要移除该条记录吗？</p>
      </Dialog>
    </div>
  );
}

describe("Dialog & Drawer", () => {
  it("closes Dialog on Escape and restores focus to the trigger button", async () => {
    const user = userEvent.setup();
    render(<DialogHarness />);

    const trigger = screen.getByRole("button", { name: "打开对话框" });
    await user.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "确认删除" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByText("删除后无法恢复")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("closes Dialog on backdrop click only when closeOnBackdrop is true", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<DialogHarness closeOnBackdrop={false} />);

    await user.click(screen.getByRole("button", { name: "打开对话框" }));
    const backdrop = document.querySelector('[data-msui-backdrop="true"]') as HTMLElement;
    await user.click(backdrop);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    rerender(<DialogHarness closeOnBackdrop />);
    await user.click(screen.getByRole("button", { name: "打开对话框" }));
    const backdrop2 = document.querySelector('[data-msui-backdrop="true"]') as HTMLElement;
    await user.click(backdrop2);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("supports Drawer open, side, Escape, and backdrop close", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();

    render(
      <Drawer
        open
        onOpenChange={onOpenChange}
        side="left"
        title="任务详情"
        description="查看本次运行参数"
      >
        <div>抽屉正文</div>
      </Drawer>,
    );

    const drawer = screen.getByRole("dialog", { name: "任务详情" });
    expect(drawer).toBeInTheDocument();
    expect(screen.getByText("抽屉正文")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);

    const backdrop = document.querySelector('[data-msui-backdrop="true"]') as HTMLElement;
    await user.click(backdrop);
    expect(onOpenChange).toHaveBeenCalledTimes(2);
  });

  it("keeps focus in controlled Dialog input across parent re-renders with inline onOpenChange", async () => {
    const user = userEvent.setup();

    function ControlledInputDialog() {
      const [open, setOpen] = useState(false);
      const [value, setValue] = useState("");
      return (
        <div>
          <Button onClick={() => setOpen(true)}>打开输入弹窗</Button>
          <Dialog
            open={open}
            onOpenChange={(next) => setOpen(next)}
            title="新建工单"
          >
            <input
              aria-label="工单编号"
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          </Dialog>
        </div>
      );
    }

    render(<ControlledInputDialog />);
    const trigger = screen.getByRole("button", { name: "打开输入弹窗" });
    await user.click(trigger);

    const input = screen.getByLabelText("工单编号");
    await user.click(input);
    await user.type(input, "WO-2026");

    expect(input).toHaveValue("WO-2026");
    expect(input).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("keeps focus in controlled Drawer input across parent re-renders with inline onOpenChange", async () => {
    const user = userEvent.setup();

    function ControlledInputDrawer() {
      const [open, setOpen] = useState(false);
      const [value, setValue] = useState("");
      return (
        <div>
          <Button onClick={() => setOpen(true)}>打开输入抽屉</Button>
          <Drawer
            open={open}
            onOpenChange={(next) => setOpen(next)}
            title="编辑参数"
          >
            <input
              aria-label="产线名称"
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          </Drawer>
        </div>
      );
    }

    render(<ControlledInputDrawer />);
    const trigger = screen.getByRole("button", { name: "打开输入抽屉" });
    await user.click(trigger);

    const input = screen.getByLabelText("产线名称");
    await user.click(input);
    await user.type(input, "LINE-01");

    expect(input).toHaveValue("LINE-01");
    expect(input).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});
