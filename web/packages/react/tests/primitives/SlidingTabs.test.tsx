import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SlidingTabs } from "../../src/primitives";

const TAB_ITEMS = [
  { value: "all", label: "全部", count: 12, content: <div>全部项目内容</div> },
  { value: "installed", label: "已安装", count: 4, content: <div>已安装项目内容</div> },
  { value: "locked", label: "维护中", disabled: true, content: <div>维护中内容</div> },
  { value: "updates", label: "有更新", count: 2, content: <div>有更新项目内容</div> },
];

describe("SlidingTabs", () => {
  it("switches tabs via click and renders corresponding tabpanel", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    render(<SlidingTabs items={TAB_ITEMS} aria-label="应用分类" onValueChange={onValueChange} />);

    expect(screen.getByRole("tablist", { name: "应用分类" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /全部/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("全部项目内容");

    await user.click(screen.getByRole("tab", { name: /已安装/ }));
    expect(onValueChange).toHaveBeenCalledWith("installed");
    expect(screen.getByRole("tab", { name: /已安装/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("已安装项目内容");
  });

  it("supports ArrowRight, ArrowLeft, Home, and End keyboard navigation while skipping disabled tabs", async () => {
    const user = userEvent.setup();
    render(<SlidingTabs items={TAB_ITEMS} defaultValue="all" />);

    const tabAll = screen.getByRole("tab", { name: /全部/ });
    const tabInstalled = screen.getByRole("tab", { name: /已安装/ });
    const tabUpdates = screen.getByRole("tab", { name: /有更新/ });

    tabAll.focus();
    await user.keyboard("{ArrowRight}");
    expect(tabInstalled).toHaveFocus();
    expect(tabInstalled).toHaveAttribute("aria-selected", "true");

    // Next ArrowRight skips disabled "维护中" and lands on "有更新"
    await user.keyboard("{ArrowRight}");
    expect(tabUpdates).toHaveFocus();
    expect(tabUpdates).toHaveAttribute("aria-selected", "true");

    // Wraps around to "全部"
    await user.keyboard("{ArrowRight}");
    expect(tabAll).toHaveFocus();
    expect(tabAll).toHaveAttribute("aria-selected", "true");

    // ArrowLeft wraps back to "有更新"
    await user.keyboard("{ArrowLeft}");
    expect(tabUpdates).toHaveFocus();
    expect(tabUpdates).toHaveAttribute("aria-selected", "true");

    await user.keyboard("{Home}");
    expect(tabAll).toHaveFocus();
    expect(tabAll).toHaveAttribute("aria-selected", "true");

    await user.keyboard("{End}");
    expect(tabUpdates).toHaveFocus();
    expect(tabUpdates).toHaveAttribute("aria-selected", "true");
  });

  it("renders single-line horizontally scrollable tablist with non-wrapping tabs", () => {
    render(
      <SlidingTabs
        aria-label="状态切换"
        items={[
          { value: "loading", label: "加载中" },
          { value: "empty", label: "无数据" },
          { value: "ready", label: "正常态" },
        ]}
      />,
    );

    const tablist = screen.getByRole("tablist", { name: "状态切换" });
    expect(tablist).toHaveClass("flex-nowrap", "overflow-x-auto");
    expect(tablist).not.toHaveClass("flex-wrap");

    for (const tab of screen.getAllByRole("tab")) {
      expect(tab).toHaveClass("shrink-0", "whitespace-nowrap");
    }
  });
});
