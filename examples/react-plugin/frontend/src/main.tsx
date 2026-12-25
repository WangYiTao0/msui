import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { MsuiProvider, type RunLogLine, type RunLogRun } from "@msui/react/runtime";
import { App } from "./App";
import "./index.css";

// 仅在浏览器直接运行 `npm run dev`（mock 模式）时生效；
// 挂进 Tauri 工作台宿主后会自动识别 pywebview 代理并直连 rpc_server.py。
let mockSeq = 1;
const mockRuns: RunLogRun[] = [];
const mockLines: RunLogLine[] = [
  {
    seq: 1,
    time: new Date().toTimeString().slice(0, 8),
    level: "info",
    text: "当前运行在浏览器预览模式（Mock），点击按钮可模拟桌面端 RPC 交互。",
    run: null,
  },
];

const mockHandlers = {
  ping: (name: unknown) => ({
    ok: true,
    message: `你好，${String(name || "世界")}！（浏览器预览 Mock 响应）`,
    pid: 0,
    time: new Date().toTimeString().slice(0, 8),
  }),
  run_demo_task: (taskName: unknown, shouldFail: unknown) => {
    const now = new Date().toTimeString().slice(0, 8);
    const runId = ++mockSeq;
    const fail = Boolean(shouldFail);
    mockRuns.push({
      id: runId,
      name: String(taskName || "示例任务"),
      start: now,
      status: fail ? "error" : "ok",
      result: fail ? "模拟失败" : "模拟完成",
    });
    mockLines.push({
      seq: ++mockSeq,
      time: now,
      level: fail ? "error" : "info",
      text: fail ? "模拟异常：目标文件被占用，请关闭后重试。" : "模拟处理完成，共校验 3 条记录。",
      run: runId,
    });
    return { ok: true, run_id: runId };
  },
  get_log: (since: unknown) => {
    const after = Number(since || 0);
    return {
      busy: false,
      data: {
        lines: mockLines.filter((item) => item.seq > after),
        runs: mockRuns.filter((item) => item.id > after),
        last: mockSeq,
      },
    };
  },
};

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MsuiProvider
      bridgeOptions={{ mockHandlers }}
      syncThemeWithBridge
      syncZoomWithBridge
    >
      <App />
    </MsuiProvider>
  </StrictMode>,
);
