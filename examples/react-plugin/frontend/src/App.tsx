import { useState } from "react";
import { AlertTriangle, Moon, Play, Radio, RotateCcw, Sun, ZoomIn, ZoomOut } from "lucide-react";
import {
  formatUserError,
  RunLogViewer,
  useBridge,
  useMsuiTheme,
  useMsuiZoom,
} from "@msui/react/runtime";

interface PingReply {
  ok: boolean;
  message: string;
  pid: number;
  time: string;
}

export function App() {
  const bridge = useBridge();
  const { effectiveTheme, toggleTheme } = useMsuiTheme();
  const { percent, isDefault, canZoomIn, canZoomOut, zoomIn, zoomOut, resetZoom } = useMsuiZoom();

  const [pingResult, setPingResult] = useState<string>("尚未调用后台服务");
  const [errorText, setErrorText] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const handlePing = async () => {
    setBusy(true);
    setErrorText("");
    try {
      const reply = await bridge.call<PingReply>("ping", "插件开发者");
      setPingResult(`${reply.message}（PID ${reply.pid} · ${reply.time}）`);
    } catch (err) {
      setErrorText(formatUserError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRunTask = async (shouldFail: boolean) => {
    setErrorText("");
    try {
      await bridge.call(
        "run_demo_task",
        shouldFail ? "异常告警演示" : "示例批处理任务",
        shouldFail,
      );
    } catch (err) {
      setErrorText(formatUserError(err));
    }
  };

  return (
    <div className="min-h-screen bg-win p-5 text-text">
      <div className="mx-auto flex max-w-4xl flex-col gap-4">
        {/* 顶栏：标题 + 运行模式 + 缩放与深浅切换 */}
        <header className="msui-surface-card flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3">
          <div className="flex items-center gap-2.5">
            <h1 className="text-base font-semibold text-text">React 插件模板</h1>
            <span className="rounded-md bg-info-bg px-2 py-0.5 font-mono text-xs text-info">
              mode: {bridge.mode}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => zoomOut({ showToast: true })}
              disabled={!canZoomOut}
              aria-label="缩小界面"
              className="msui-surface-btn inline-flex items-center rounded-md p-1.5 text-text-dim hover:text-text disabled:opacity-40"
            >
              <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => resetZoom({ showToast: true })}
              disabled={isDefault}
              aria-label="重置缩放"
              className="msui-surface-btn inline-flex items-center gap-1 rounded-md px-2 py-1 font-mono text-xs text-text-dim hover:text-text disabled:opacity-60"
            >
              {percent}%
              {!isDefault ? <RotateCcw className="h-3 w-3" aria-hidden="true" /> : null}
            </button>
            <button
              type="button"
              onClick={() => zoomIn({ showToast: true })}
              disabled={!canZoomIn}
              aria-label="放大界面"
              className="msui-surface-btn inline-flex items-center rounded-md p-1.5 text-text-dim hover:text-text disabled:opacity-40"
            >
              <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={effectiveTheme === "light" ? "切换到深色" : "切换到浅色"}
              className="msui-surface-btn ml-1 inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs text-text"
            >
              {effectiveTheme === "light" ? (
                <Moon className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Sun className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {effectiveTheme === "light" ? "深色" : "浅色"}
            </button>
          </div>
        </header>

        {/* 桥接调用演示区 */}
        <section className="msui-surface-card flex flex-col gap-3 rounded-xl p-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePing}
              disabled={busy}
              className="msui-surface-btn-brand inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium disabled:opacity-60"
            >
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              测试后台连通（ping）
            </button>
            <button
              type="button"
              onClick={() => handleRunTask(false)}
              className="msui-surface-btn inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs text-text"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              运行示例任务
            </button>
            <button
              type="button"
              onClick={() => handleRunTask(true)}
              className="msui-surface-btn inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs text-warn"
            >
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              触发失败告警
            </button>
          </div>

          <div
            role="status"
            className="rounded-lg border border-border-subtle bg-win px-3 py-2 text-xs text-text-dim"
          >
            {pingResult}
          </div>

          {errorText ? (
            <div
              role="alert"
              className="rounded-lg border border-error-strip-border bg-error-bg px-3 py-2 text-xs text-error"
            >
              {errorText}
            </div>
          ) : null}
        </section>

        {/* 运行日志区（自动增量轮询 rpc_server.py 的 get_log） */}
        <RunLogViewer bridge={bridge} pollMethod="get_log" />
      </div>
    </div>
  );
}
