import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { App } from "../../../apps/showcase/src/App";

describe("@msui/showcase App smoke test", () => {
  beforeEach(() => {
    if (typeof window.localStorage?.clear === "function") {
      window.localStorage.clear();
    }
    document.documentElement.removeAttribute("data-theme");
    document.documentElement.style.zoom = "";
    delete document.documentElement.dataset.zoom;
  });

  afterEach(() => {
    document.documentElement.removeAttribute("data-theme");
  });

  it("mounts cleanly, switches dark/light themes, and navigates all 7 showcase sections", async () => {
    const user = userEvent.setup();
    render(<App />);

    // 初始展示「概览与读数」分区
    expect(screen.getByRole("heading", { level: 1, name: "概览与读数" })).toBeInTheDocument();
    expect(screen.getByText("今日排产达成率")).toBeInTheDocument();

    // 切换深浅主题
    const themeGroup = screen.getByRole("group", { name: "主题切换" });
    await user.click(within(themeGroup).getByRole("button", { name: "浅色" }));
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");

    await user.click(within(themeGroup).getByRole("button", { name: "深色" }));
    expect(document.documentElement.getAttribute("data-theme")).toBeNull();

    // 依次切换到其余 6 个分区并校验核心内容挂载无报错
    const nav = screen.getByRole("navigation", { name: "展厅分区导航" });

    await user.click(within(nav).getByRole("button", { name: "基础与表单" }));
    expect(screen.getByRole("heading", { level: 1, name: "基础与表单" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "触发校验错误" })).toBeInTheDocument();

    await user.click(within(nav).getByRole("button", { name: "弹窗与浮层" }));
    expect(screen.getByRole("heading", { level: 1, name: "弹窗与浮层" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "打开确认 Dialog" })).toBeInTheDocument();

    await user.click(within(nav).getByRole("button", { name: "业务宽表" }));
    expect(screen.getByRole("heading", { level: 1, name: "业务宽表" })).toBeInTheDocument();
    expect(screen.getByText("WO-2026-0401")).toBeInTheDocument();

    await user.click(within(nav).getByRole("button", { name: "文件·日期·排序" }));
    expect(screen.getByRole("heading", { level: 1, name: "文件·日期·排序" })).toBeInTheDocument();
    expect(screen.getAllByText("ERP 订单主表拉取")).toHaveLength(2);

    await user.click(within(nav).getByRole("button", { name: "运行日志与运行时" }));
    expect(screen.getByRole("heading", { level: 1, name: "运行日志与运行时" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "调一次 ping 桥接" })).toBeInTheDocument();

    await user.click(within(nav).getByRole("button", { name: "空态与骨架屏" }));
    expect(screen.getByRole("heading", { level: 1, name: "空态与骨架屏" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "无数据" })).toBeInTheDocument();
  });
});
