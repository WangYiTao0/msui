/** 语义状态色档位（对应 tokens.css 的状态色与中性表面） */
export type Tone = "neutral" | "info" | "ok" | "warn" | "error";

/** 通用组件尺寸档位 */
export type Size = "sm" | "md" | "lg";

/** 用户主题偏好（可随系统自动切换） */
export type ThemePreference = "system" | "light" | "dark";

/** 页面实际生效的主题 */
export type EffectiveTheme = "dark" | "light";

/** Python Serializer 信封应答格式（对应 msui.bridge / runlog.js unwrap） */
export interface BridgeReply<T = unknown> {
  busy: boolean;
  data: T | null;
  error?: string;
}

/** 桥调用选项 */
export interface BridgeCallOptions {
  timeoutMs?: number;
}

/** 桌面运行时桥客户端统一契约（兼容 Tauri / pywebview / 开发 Mock） */
export interface BridgeClient {
  call: <T = unknown>(method: string, ...args: unknown[]) => Promise<T>;
  callWith: <T = unknown>(
    options: BridgeCallOptions,
    method: string,
    ...args: unknown[]
  ) => Promise<T>;
  isReady: () => boolean;
  mode: "tauri" | "pywebview" | "mock";
}

/** 运行日志行等级（精确对齐 src/msui/_legacy_runlog.py LEVELS 与 runlog.js） */
export type RunLogLevel = "info" | "warn" | "error";

/** 运行任务状态（精确对齐 src/msui/_legacy_runlog.py RUN_STATUSES + "running"） */
export type RunLogStatus = "running" | "ok" | "error" | "stopped";

/** 单条运行日志行（精确对齐 RunLog.since()["lines"][i]） */
export interface RunLogLine {
  seq: number;
  /** HH:MM:SS 格式时间戳 */
  time: string;
  level: RunLogLevel;
  text: string;
  /** 所属运行的 id，运行之外的散行为 null */
  run: number | null;
}

/** 单次运行摘要（精确对齐 RunLog.since()["runs"][i]） */
export interface RunLogRun {
  id: number;
  name: string;
  /** HH:MM:SS 格式开始时间 */
  start: string;
  status: RunLogStatus;
  /** 结束结论（running 时为空字符串） */
  result: string;
}

/** 增量拉取运行日志载荷（精确对齐 RunLog.since(seq) 返回结构） */
export interface RunLogSincePayload {
  lines: RunLogLine[];
  runs: RunLogRun[];
  last: number;
}
