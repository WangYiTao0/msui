import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createBridge,
  RUNLOG_STORAGE_KEY,
  RunLogViewer,
  type BridgeHost,
} from "../../src/runtime";
import type { RunLogLine, RunLogRun } from "../../src/types";

const sampleRuns: RunLogRun[] = [
  { id: 1, name: "历史成功任务", start: "09:00:00", status: "ok", result: "已完成" },
  { id: 3, name: "失败排查任务", start: "09:05:00", status: "error", result: "网络超时" },
  { id: 5, name: "最新同步任务", start: "09:10:00", status: "ok", result: "同步 3 条" },
];

const sampleLines: RunLogLine[] = [
  { seq: 2, time: "09:00:01", level: "info", text: "第一组日志行", run: 1 },
  { seq: 4, time: "09:05:02", level: "error", text: "第二组失败原因", run: 3 },
  { seq: 6, time: "09:10:01", level: "info", text: "最新组日志行", run: 5 },
];

function installMemoryStorage() {
  const store = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(window, "localStorage", {
    value: storage,
    configurable: true,
    writable: true,
  });
}

describe("RunLogViewer", () => {
  beforeEach(() => {
    installMemoryStorage();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("expands error run and latest run by default, collapses older ok run, and respects manual toggle", async () => {
    const user = userEvent.setup();
    render(<RunLogViewer runs={sampleRuns} lines={sampleLines} />);

    // 历史成功组默认收起，失败组与最新组默认展开
    expect(screen.queryByText("第一组日志行")).not.toBeInTheDocument();
    expect(screen.getByText("第二组失败原因")).toBeInTheDocument();
    expect(screen.getByText("最新组日志行")).toBeInTheDocument();
    expect(screen.getByText("3 行")).toBeInTheDocument();

    // 手动点开历史成功组
    await user.click(screen.getByText("历史成功任务"));
    expect(screen.getByText("第一组日志行")).toBeInTheDocument();

    // 手动收起失败组
    await user.click(screen.getByText("失败排查任务"));
    expect(screen.queryByText("第二组失败原因")).not.toBeInTheDocument();
  });

  it("persists section collapse and auto-expands temporarily when a fresh error arrives", async () => {
    window.localStorage.setItem(RUNLOG_STORAGE_KEY, "1");

    const { rerender } = render(
      <RunLogViewer
        runs={[{ id: 1, name: "历史失败任务", start: "09:00:00", status: "error", result: "失败" }]}
        lines={[{ seq: 2, time: "09:00:01", level: "error", text: "旧错误", run: 1 }]}
      />,
    );

    // 首轮历史数据不触发自动展开
    expect(screen.getByRole("button", { name: "展开" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("旧错误")).not.toBeInTheDocument();

    // 新到达一条 error 行：自动临时展开，但不改写 localStorage 偏好
    rerender(
      <RunLogViewer
        runs={[{ id: 1, name: "历史失败任务", start: "09:00:00", status: "error", result: "失败" }]}
        lines={[
          { seq: 2, time: "09:00:01", level: "error", text: "旧错误", run: 1 },
          { seq: 3, time: "09:00:05", level: "error", text: "新到达的告警错误", run: 1 },
        ]}
      />,
    );

    expect(screen.getByRole("button", { name: "折叠" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("新到达的告警错误")).toBeInTheDocument();
    expect(window.localStorage.getItem(RUNLOG_STORAGE_KEY)).toBe("1");
  });

  it("clears display and triggers optional folder & export callbacks", async () => {
    const user = userEvent.setup();
    const onClear = vi.fn();
    const onOpenFolder = vi.fn();
    const onExportLog = vi.fn().mockResolvedValue({
      ok: true,
      zip_path: "/tmp/diag.zip",
      revealed: false,
    });

    render(
      <RunLogViewer
        runs={sampleRuns}
        lines={sampleLines}
        onClear={onClear}
        onOpenFolder={onOpenFolder}
        onExportLog={onExportLog}
      />,
    );

    await user.click(screen.getByRole("button", { name: "打开日志文件夹" }));
    expect(onOpenFolder).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "导出诊断包" }));
    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent("已导出诊断日志：/tmp/diag.zip");
    });

    await user.click(screen.getByRole("button", { name: "清空显示" }));
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(screen.getByText("暂无运行日志")).toBeInTheDocument();
  });

  it("polls bridge incrementally, skips busy replies, and shows pruned count format", async () => {
    vi.useFakeTimers();

    const replies = [
      {
        busy: false,
        data: {
          runs: [{ id: 1, name: "轮询任务", start: "10:00:00", status: "running", result: "" }],
          lines: [
            { seq: 2, time: "10:00:01", level: "info", text: "第 1 条", run: 1 },
            { seq: 3, time: "10:00:02", level: "info", text: "第 2 条", run: 1 },
          ],
          last: 3,
        },
      },
      // 第二轮返回 busy，应该安静跳过且不推进 last
      { busy: true, data: null },
      // 第三轮返回增量新行，超过 maxLines=2 触发裁剪显示
      {
        busy: false,
        data: {
          runs: [{ id: 1, name: "轮询任务", start: "10:00:00", status: "ok", result: "完成" }],
          lines: [{ seq: 4, time: "10:00:03", level: "info", text: "第 3 条", run: 1 }],
          last: 4,
        },
      },
    ];

    const seenSince: number[] = [];
    const host = new EventTarget() as BridgeHost;
    host.__TAURI__ = {
      core: {
        invoke: vi.fn().mockImplementation((_cmd: string, payload: { args: unknown[] }) => {
          seenSince.push(Number(payload.args[0]));
          const next = replies.shift() ?? { busy: false, data: { runs: [], lines: [], last: 4 } };
          return Promise.resolve(next);
        }),
      },
    };
    const bridge = createBridge({ host });

    render(<RunLogViewer bridge={bridge} pollIntervalMs={500} maxLines={2} />);

    // 首轮立即拉取 since(0)
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(seenSince).toEqual([0]);
    expect(screen.getByText("第 1 条")).toBeInTheDocument();
    expect(screen.getByText("第 2 条")).toBeInTheDocument();
    expect(screen.getByText("2 行")).toBeInTheDocument();

    // 第二轮（500ms）拿到 busy，不改内容且 last 保持 3
    await act(async () => {
      vi.advanceTimersByTime(500);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(seenSince).toEqual([0, 3]);
    expect(screen.getByText("2 行")).toBeInTheDocument();

    // 第三轮（500ms）再次以 last=3 拉取并拿到第 3 条，裁剪为最近 2 行
    await act(async () => {
      vi.advanceTimersByTime(500);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(seenSince).toEqual([0, 3, 3]);
    expect(screen.queryByText("第 1 条")).not.toBeInTheDocument();
    expect(screen.getByText("第 2 条")).toBeInTheDocument();
    expect(screen.getByText("第 3 条")).toBeInTheDocument();
    expect(screen.getByText("3 行，显示最近 2 行")).toBeInTheDocument();
  });

  it("toggles section collapse via keyboard-accessible button and saves preference", () => {
    render(<RunLogViewer runs={sampleRuns} lines={sampleLines} />);
    const toggle = screen.getByRole("button", { name: "折叠" });
    fireEvent.click(toggle);
    expect(window.localStorage.getItem(RUNLOG_STORAGE_KEY)).toBe("1");
    expect(screen.getByRole("button", { name: "展开" })).toHaveAttribute("aria-expanded", "false");
  });
});
