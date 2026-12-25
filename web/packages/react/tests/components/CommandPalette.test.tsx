import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { CommandPalette, type CommandItem } from "../../src/components";

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = () => {};
  }
});

const SAMPLE_ITEMS: CommandItem[] = [
  {
    id: "sync-sap",
    label: "同步 SAP 排产数据",
    group: "数据操作",
    keywords: ["sap", "etl"],
    shortcut: "⌘S",
  },
  {
    id: "export-excel",
    label: "导出报价汇总表",
    group: "数据操作",
    keywords: ["excel", "export"],
  },
  {
    id: "open-settings",
    label: "打开系统设置",
    group: "导航",
    keywords: ["config", "settings"],
  },
];

describe("CommandPalette", () => {
  it("opens on Ctrl+K, filters items, and triggers onSelect", async () => {
    const user = userEvent.setup();
    const onSelectItem = vi.fn();
    const onSyncSelect = vi.fn();
    const items = SAMPLE_ITEMS.map((item) =>
      item.id === "sync-sap" ? { ...item, onSelect: onSyncSelect } : item,
    );

    render(<CommandPalette items={items} onSelectItem={onSelectItem} />);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });

    expect(screen.getByRole("dialog", { name: "命令面板" })).toBeInTheDocument();
    expect(screen.getByText("同步 SAP 排产数据")).toBeInTheDocument();
    expect(screen.getByText("打开系统设置")).toBeInTheDocument();

    const input = screen.getByPlaceholderText("输入命令或关键字搜索…");
    await user.type(input, "sap");

    expect(screen.getByText("同步 SAP 排产数据")).toBeInTheDocument();
    expect(screen.queryByText("打开系统设置")).not.toBeInTheDocument();

    await user.click(screen.getByText("同步 SAP 排产数据"));

    expect(onSyncSelect).toHaveBeenCalledTimes(1);
    expect(onSelectItem).toHaveBeenCalledWith(expect.objectContaining({ id: "sync-sap" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows empty message when nothing matches and closes on Escape", async () => {
    const user = userEvent.setup();
    render(<CommandPalette defaultOpen items={SAMPLE_ITEMS} emptyText="没有找到相关命令" />);

    const input = screen.getByPlaceholderText("输入命令或关键字搜索…");
    await user.type(input, "不存在的指令xyz");

    expect(screen.getByText("没有找到相关命令")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("ignores Ctrl+K when shortcut={false}", () => {
    render(<CommandPalette shortcut={false} items={SAMPLE_ITEMS} />);
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
