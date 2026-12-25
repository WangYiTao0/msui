import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Button, IconButton } from "../../src/primitives";

describe("Button & IconButton", () => {
  it("triggers onClick for normal button", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<Button onClick={onClick}>确定</Button>);

    await user.click(screen.getByRole("button", { name: "确定" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("blocks duplicate clicks and exposes aria-busy when loading", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <Button variant="primary" loading onClick={onClick}>
        保存中
      </Button>,
    );

    const btn = screen.getByRole("button", { name: "保存中" });
    expect(btn).toHaveAttribute("aria-busy", "true");
    expect(btn).toBeDisabled();

    await user.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("renders leftIcon and rightIcon slots", () => {
    render(
      <Button leftIcon={<span data-testid="left-ico" />} rightIcon={<span data-testid="right-ico" />}>
        导出
      </Button>,
    );

    expect(screen.getByTestId("left-ico")).toBeInTheDocument();
    expect(screen.getByTestId("right-ico")).toBeInTheDocument();
  });

  it("renders IconButton with required aria-label and supports click/loading", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const { rerender } = render(
      <IconButton aria-label="刷新列表" onClick={onClick} icon={<span data-testid="refresh-ico" />} />,
    );

    const btn = screen.getByRole("button", { name: "刷新列表" });
    expect(screen.getByTestId("refresh-ico")).toBeInTheDocument();
    await user.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(<IconButton aria-label="刷新列表" loading onClick={onClick} />);
    expect(btn).toHaveAttribute("aria-busy", "true");
    expect(btn).toBeDisabled();
    await user.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
