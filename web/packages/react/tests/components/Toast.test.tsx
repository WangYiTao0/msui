import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Toaster, toast } from "../../src/components";

describe("Toast & Toaster", () => {
  afterEach(() => {
    act(() => {
      toast.dismiss();
    });
    delete document.documentElement.dataset.theme;
  });

  it("renders info / ok / warn / error toasts via semantic API", async () => {
    render(<Toaster />);

    act(() => {
      toast.info("开始拉取最新排产数据");
      toast.ok("同步完成");
      toast.warn("部分记录缺少交期");
      toast.error("连接超时，请重试");
    });

    expect(await screen.findByText("开始拉取最新排产数据")).toBeInTheDocument();
    expect(await screen.findByText("同步完成")).toBeInTheDocument();
    expect(await screen.findByText("部分记录缺少交期")).toBeInTheDocument();
    expect(await screen.findByText("连接超时，请重试")).toBeInTheDocument();
  });

  it("transitions toast.promise from loading to success", async () => {
    render(<Toaster />);

    let resolveTask!: (value: { count: number }) => void;
    const task = new Promise<{ count: number }>((resolve) => {
      resolveTask = resolve;
    });

    act(() => {
      toast.promise(task, {
        loading: "正在执行 ETL 导入…",
        success: (res) => `导入成功，共 ${res.count} 条`,
        error: "导入失败",
      });
    });

    expect(await screen.findByText("正在执行 ETL 导入…")).toBeInTheDocument();

    await act(async () => {
      resolveTask({ count: 42 });
      await task;
    });

    expect(await screen.findByText("导入成功，共 42 条")).toBeInTheDocument();
  });

  it("transitions toast.promise from loading to error on rejection", async () => {
    render(<Toaster />);

    let rejectTask!: (err: Error) => void;
    const task = new Promise<void>((_, reject) => {
      rejectTask = reject;
    });

    act(() => {
      toast.promise(task, {
        loading: "正在校验报价单…",
        success: "校验通过",
        error: (err) => `校验失败：${(err as Error).message}`,
      });
    });

    expect(await screen.findByText("正在校验报价单…")).toBeInTheDocument();

    await act(async () => {
      rejectTask(new Error("字段缺失"));
      await task.catch(() => {});
    });

    expect(await screen.findByText("校验失败：字段缺失")).toBeInTheDocument();
  });

  it("follows document.documentElement.dataset.theme changes", async () => {
    document.documentElement.dataset.theme = "light";
    const { container } = render(<Toaster />);

    act(() => {
      toast.info("浅色主题提示");
    });

    expect(await screen.findByText("浅色主题提示")).toBeInTheDocument();

    act(() => {
      document.documentElement.dataset.theme = "dark";
    });

    await waitFor(() => {
      const list = container.querySelector("[data-sonner-toaster]");
      if (list) {
        expect(list.getAttribute("data-sonner-theme")).toBe("dark");
      }
    });
  });
});
