import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type HTMLAttributes,
  type KeyboardEvent,
  type Ref,
} from "react";
import {
  ChevronDown,
  ChevronRight,
  Download,
  FolderOpen,
  Terminal,
  Trash2,
} from "lucide-react";
import type {
  BridgeClient,
  RunLogLevel,
  RunLogLine,
  RunLogRun,
  RunLogSincePayload,
  RunLogStatus,
} from "../types";
import { cn } from "../utils/cn";
import { isBridgeReply, unwrapBridgeReply } from "./bridge";

export const RUNLOG_STORAGE_KEY = "runlog-collapsed";
export const RUNLOG_DEFAULT_POLL_MS = 500;
export const RUNLOG_DEFAULT_MAX_LINES = 2000;
export const RUNLOG_DEFAULT_MAX_RUNS = 500;

const LEVEL_LABEL: Record<RunLogLevel, string> = {
  info: "信息",
  warn: "告警",
  error: "失败",
};

const STATUS_LABEL: Record<RunLogStatus, string> = {
  running: "运行中",
  ok: "成功",
  error: "失败",
  stopped: "已停止",
};

const LEVEL_BADGE_CLASS: Record<RunLogLevel, string> = {
  info: "bg-info-bg text-info",
  warn: "bg-warn-bg text-warn",
  error: "bg-error-bg text-error",
};

const LEVEL_LINE_CLASS: Record<RunLogLevel, string> = {
  info: "text-text",
  warn: "text-warn",
  error: "text-error",
};

const STATUS_BADGE_CLASS: Record<RunLogStatus, string> = {
  running: "bg-info-bg text-info",
  ok: "bg-ok-bg text-ok",
  error: "bg-error-bg text-error",
  stopped: "bg-warn-bg text-warn",
};

export interface RunLogExportResult {
  ok?: boolean;
  zip_path?: string;
  revealed?: boolean;
}

export interface RunLogViewerProps extends Omit<HTMLAttributes<HTMLElement>, "title"> {
  ref?: Ref<HTMLElement>;
  /** 标题（默认「运行日志」） */
  title?: string;
  /** 受控模式：直接传入日志行 */
  lines?: RunLogLine[];
  /** 受控模式：直接传入运行摘要 */
  runs?: RunLogRun[];
  /** 桥接轮询模式：传入桌面运行时桥 */
  bridge?: BridgeClient;
  /** 轮询方法名（默认 get_log） */
  pollMethod?: string;
  /** 轮询间隔毫秒数（默认 500） */
  pollIntervalMs?: number;
  /** 最多保留的日志行数（默认 2000） */
  maxLines?: number;
  /** 最多保留的运行分组数（默认 500） */
  maxRuns?: number;
  /** 折叠偏好持久化 localStorage 键名（默认 runlog-collapsed） */
  storageKey?: string;
  /** 清空显示回调（受控模式下可同步外部状态） */
  onClear?: () => void;
  /** 打开日志文件夹回调（传入则显示按钮） */
  onOpenFolder?: () => void | Promise<void>;
  /** 桥接模式下打开日志文件夹方法名（若同时未传 onOpenFolder，传此项可显示按钮） */
  folderMethod?: string;
  /** 一键导出诊断包回调（传入则显示按钮） */
  onExportLog?: () =>
    | RunLogExportResult
    | string
    | void
    | Promise<RunLogExportResult | string | void>;
  /** 桥接模式下导出诊断包方法名（若同时未传 onExportLog，传此项可显示按钮） */
  exportMethod?: string;
  /** 无日志时的占位提示 */
  emptyText?: string;
}

interface InternalLogState {
  lines: RunLogLine[];
  runs: Record<number, RunLogRun>;
  shownCount: number;
}

type DisplayEntry =
  | { kind: "line"; seq: number; line: RunLogLine }
  | { kind: "run"; seq: number; run: RunLogRun; lines: RunLogLine[] };

function readCollapsedPreference(storageKey: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(storageKey) === "1";
  } catch {
    return false;
  }
}

function writeCollapsedPreference(storageKey: string, collapsed: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey, collapsed ? "1" : "");
  } catch {
    // 存储受限时只管当前会话
  }
}

function pruneLogState(
  lines: RunLogLine[],
  runs: Record<number, RunLogRun>,
  maxLines: number,
  maxRuns: number,
): { lines: RunLogLine[]; runs: Record<number, RunLogRun>; droppedRunIds: number[] } {
  let nextLines = lines;
  const droppedRunIds: number[] = [];

  if (nextLines.length > maxLines) {
    const excess = nextLines.length - maxLines;
    const removed = nextLines.slice(0, excess);
    nextLines = nextLines.slice(excess);

    const remainingRunIds = new Set<number>();
    for (const line of nextLines) {
      if (line.run !== null) remainingRunIds.add(line.run);
    }

    const nextRuns: Record<number, RunLogRun> = { ...runs };
    for (const gone of removed) {
      if (
        gone.run !== null &&
        !remainingRunIds.has(gone.run) &&
        nextRuns[gone.run] &&
        nextRuns[gone.run].status !== "running"
      ) {
        delete nextRuns[gone.run];
        droppedRunIds.push(gone.run);
      }
    }
    runs = nextRuns;
  }

  const runIds = Object.keys(runs)
    .map(Number)
    .sort((a, b) => a - b);
  if (runIds.length > maxRuns) {
    const activeLineRuns = new Set<number>();
    for (const line of nextLines) {
      if (line.run !== null) activeLineRuns.add(line.run);
    }
    const nextRuns: Record<number, RunLogRun> = { ...runs };
    let remaining = runIds.length;
    for (const id of runIds) {
      if (remaining <= maxRuns) break;
      if (!activeLineRuns.has(id) && nextRuns[id] && nextRuns[id].status !== "running") {
        delete nextRuns[id];
        droppedRunIds.push(id);
        remaining -= 1;
      }
    }
    runs = nextRuns;
  }

  return { lines: nextLines, runs, droppedRunIds };
}

export function RunLogViewer({
  ref,
  title = "运行日志",
  lines: controlledLines,
  runs: controlledRuns,
  bridge,
  pollMethod = "get_log",
  pollIntervalMs = RUNLOG_DEFAULT_POLL_MS,
  maxLines = RUNLOG_DEFAULT_MAX_LINES,
  maxRuns = RUNLOG_DEFAULT_MAX_RUNS,
  storageKey = RUNLOG_STORAGE_KEY,
  onClear,
  onOpenFolder,
  folderMethod,
  onExportLog,
  exportMethod,
  emptyText = "暂无运行日志",
  className,
  ...rest
}: RunLogViewerProps) {
  const isControlled = controlledLines !== undefined || controlledRuns !== undefined;

  const [collapsed, setCollapsedState] = useState<boolean>(() =>
    readCollapsedPreference(storageKey),
  );
  const collapsedRef = useRef(collapsed);
  collapsedRef.current = collapsed;

  const [internal, setInternal] = useState<InternalLogState>({
    lines: [],
    runs: {},
    shownCount: 0,
  });

  // 受控模式下点击「清空显示」时记录清空基线，避免外部未清空数组时无反馈
  const [clearedSeq, setClearedSeq] = useState<number>(-1);
  const [userExpanded, setUserExpanded] = useState<Record<number, boolean>>({});
  const [exporting, setExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState<string>("");

  const listRef = useRef<HTMLDivElement | null>(null);
  const atBottomRef = useRef(true);
  const primedRef = useRef(false);
  const lastSeqRef = useRef(0);
  const pollBusyRef = useRef(false);
  const prevControlledMaxSeqRef = useRef<number>(-1);
  const prevControlledErrorRunsRef = useRef<Set<number>>(new Set());

  const setCollapsed = useCallback(
    (next: boolean, save: boolean) => {
      collapsedRef.current = next;
      setCollapsedState(next);
      if (save) writeCollapsedPreference(storageKey, next);
    },
    [storageKey],
  );

  // 合并增量载荷（桥接轮询模式）
  const applyPayload = useCallback(
    (payload: RunLogSincePayload) => {
      const incomingRuns = payload.runs ?? [];
      const incomingLines = payload.lines ?? [];
      const fresh = primedRef.current;
      primedRef.current = true;

      if (incomingLines.length === 0 && incomingRuns.length === 0) return;

      let alarm = false;
      for (const r of incomingRuns) {
        if (r.status === "error") alarm = true;
      }
      for (const line of incomingLines) {
        if (line.level === "warn" || line.level === "error") alarm = true;
      }

      // 捕获滚动前是否停在底部
      const el = listRef.current;
      if (el) {
        atBottomRef.current = el.scrollTop + el.clientHeight >= el.scrollHeight - 4;
      }

      setInternal((prev) => {
        const mergedRuns: Record<number, RunLogRun> = { ...prev.runs };
        for (const r of incomingRuns) {
          mergedRuns[r.id] = r;
        }
        const mergedLines =
          incomingLines.length > 0 ? [...prev.lines, ...incomingLines] : prev.lines;
        const pruned = pruneLogState(mergedLines, mergedRuns, maxLines, maxRuns);
        return {
          lines: pruned.lines,
          runs: pruned.runs,
          shownCount: prev.shownCount + incomingLines.length,
        };
      });

      // 折叠着时新到告警/失败：临时展开，不写回 localStorage；首轮历史不触发
      if (collapsedRef.current && alarm && fresh) {
        setCollapsed(false, false);
      }
    },
    [maxLines, maxRuns, setCollapsed],
  );

  // 桥接轮询生命周期
  useEffect(() => {
    if (isControlled || !bridge) return;
    let alive = true;

    const poll = () => {
      if (!alive || pollBusyRef.current) return;
      pollBusyRef.current = true;
      Promise.resolve()
        .then(() => bridge.call(pollMethod, lastSeqRef.current))
        .then((reply) => {
          if (!alive) return;
          if (isBridgeReply(reply) && reply.busy) return;
          const got = unwrapBridgeReply<RunLogSincePayload>(reply);
          if (!got) return;
          applyPayload(got);
          if (typeof got.last === "number") {
            lastSeqRef.current = got.last;
          }
        })
        .catch(() => {
          // 下一轮继续尝试，不打扰用户
        })
        .finally(() => {
          pollBusyRef.current = false;
        });
    };

    poll();
    const timer = setInterval(poll, pollIntervalMs);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [isControlled, bridge, pollMethod, pollIntervalMs, applyPayload]);

  // 受控模式：监测后续新到的 warn/error 行或失败运行，触发临时展开（首轮不触发）
  useEffect(() => {
    if (!isControlled) return;
    const rawLines = controlledLines ?? [];
    const rawRuns = controlledRuns ?? [];

    const maxSeq = rawLines.reduce((acc, item) => Math.max(acc, item.seq), -1);
    const errorRunIds = new Set<number>(
      rawRuns.filter((r) => r.status === "error").map((r) => r.id),
    );

    if (!primedRef.current) {
      primedRef.current = true;
      prevControlledMaxSeqRef.current = maxSeq;
      prevControlledErrorRunsRef.current = errorRunIds;
      return;
    }

    let alarm = false;
    for (const line of rawLines) {
      if (
        line.seq > prevControlledMaxSeqRef.current &&
        (line.level === "warn" || line.level === "error")
      ) {
        alarm = true;
        break;
      }
    }
    if (!alarm) {
      for (const id of errorRunIds) {
        if (!prevControlledErrorRunsRef.current.has(id)) {
          alarm = true;
          break;
        }
      }
    }

    prevControlledMaxSeqRef.current = Math.max(prevControlledMaxSeqRef.current, maxSeq);
    prevControlledErrorRunsRef.current = errorRunIds;

    if (collapsedRef.current && alarm) {
      setCollapsed(false, false);
    }
  }, [isControlled, controlledLines, controlledRuns, setCollapsed]);

  // 归一化展示用的行、运行表与总行数
  const { visibleLines, runMap, shownCount } = useMemo(() => {
    if (!isControlled) {
      return {
        visibleLines: internal.lines,
        runMap: internal.runs,
        shownCount: internal.shownCount,
      };
    }
    const rawLines = (controlledLines ?? []).filter((l) => l.seq > clearedSeq);
    const rawRuns: Record<number, RunLogRun> = {};
    for (const r of controlledRuns ?? []) {
      if (clearedSeq < 0 || r.status === "running" || r.id > clearedSeq) {
        rawRuns[r.id] = r;
      }
    }
    const pruned = pruneLogState(rawLines, rawRuns, maxLines, maxRuns);
    return {
      visibleLines: pruned.lines,
      runMap: pruned.runs,
      shownCount: rawLines.length,
    };
  }, [isControlled, internal, controlledLines, controlledRuns, clearedSeq, maxLines, maxRuns]);

  // 清理已从 runMap 裁剪掉的运行折叠覆盖记录（兼容 React 19 并发渲染）
  useEffect(() => {
    setUserExpanded((prev) => {
      let changed = false;
      const next: Record<number, boolean> = {};
      for (const [key, val] of Object.entries(prev)) {
        if (Number(key) in runMap) {
          next[Number(key)] = val;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [runMap]);

  // 按序号交错构建散行与运行分组，并找出最新一组 id
  const { entries, latestRunId } = useMemo(() => {
    const groupLines = new Map<number, RunLogLine[]>();
    const looseEntries: DisplayEntry[] = [];

    for (const line of visibleLines) {
      if (line.run !== null && runMap[line.run]) {
        const bucket = groupLines.get(line.run);
        if (bucket) bucket.push(line);
        else groupLines.set(line.run, [line]);
      } else {
        looseEntries.push({ kind: "line", seq: line.seq, line });
      }
    }

    const runEntries: DisplayEntry[] = [];
    let latest: number | null = null;
    for (const run of Object.values(runMap)) {
      if (latest === null || run.id > latest) latest = run.id;
      runEntries.push({
        kind: "run",
        seq: run.id,
        run,
        lines: groupLines.get(run.id) ?? [],
      });
    }

    const all = [...looseEntries, ...runEntries].sort((a, b) => a.seq - b.seq);
    return { entries: all, latestRunId: latest };
  }, [visibleLines, runMap]);

  const isRunOpen = useCallback(
    (run: RunLogRun): boolean => {
      if (run.id in userExpanded) return userExpanded[run.id];
      return run.status === "error" || run.id === latestRunId;
    },
    [userExpanded, latestRunId],
  );

  const toggleRun = useCallback(
    (run: RunLogRun) => {
      setUserExpanded((prev) => ({
        ...prev,
        [run.id]: !isRunOpen(run),
      }));
    },
    [isRunOpen],
  );

  const handleRunKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>, run: RunLogRun) => {
      if (event.nativeEvent.isComposing) return;
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      toggleRun(run);
    },
    [toggleRun],
  );

  // 粘底自动滚动：仅在停在底部或刚展开时滚动，用户上翻阅读时不抢滚
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el || collapsed) return;
    if (atBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [visibleLines.length, entries.length, collapsed]);

  const handleScroll = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    atBottomRef.current = el.scrollTop + el.clientHeight >= el.scrollHeight - 4;
  }, []);

  const handleClear = useCallback(() => {
    setUserExpanded({});
    if (isControlled) {
      const currentMax = (controlledLines ?? []).reduce(
        (acc, item) => Math.max(acc, item.seq),
        clearedSeq,
      );
      setClearedSeq(currentMax);
      onClear?.();
      return;
    }
    setInternal((prev) => {
      const keptRuns: Record<number, RunLogRun> = {};
      for (const [id, run] of Object.entries(prev.runs)) {
        if (run.status === "running") keptRuns[Number(id)] = run;
      }
      return { lines: [], runs: keptRuns, shownCount: 0 };
    });
    onClear?.();
  }, [isControlled, controlledLines, clearedSeq, onClear]);

  const showFolderBtn = Boolean(onOpenFolder || (bridge && folderMethod));
  const handleOpenFolder = useCallback(() => {
    if (onOpenFolder) {
      Promise.resolve(onOpenFolder()).catch(() => {});
      return;
    }
    if (bridge && folderMethod) {
      Promise.resolve(bridge.call(folderMethod)).catch(() => {});
    }
  }, [onOpenFolder, bridge, folderMethod]);

  const showExportBtn = Boolean(onExportLog || (bridge && exportMethod));
  const handleExport = useCallback(() => {
    if (exporting) return;
    setExporting(true);
    setExportStatus("正在导出诊断日志，请稍候。");
    const failure =
      "诊断日志未能导出，可能是保存位置不可写或程序暂时异常。请稍后重试；仍失败请联系维护人员。";

    const runExport = (): Promise<unknown> => {
      if (onExportLog) return Promise.resolve().then(() => onExportLog());
      if (bridge && exportMethod) return bridge.call(exportMethod);
      return Promise.reject(new Error("export unavailable"));
    };

    runExport()
      .then((reply) => {
        if (typeof reply === "string" && reply.trim()) {
          setExportStatus(reply);
          return;
        }
        if (isBridgeReply(reply) && reply.busy) {
          setExportStatus("正在处理，请稍候；当前操作结束后请再次点击导出。");
          return;
        }
        const got = unwrapBridgeReply<RunLogExportResult>(reply);
        if (got && got.ok === true && typeof got.zip_path === "string" && got.zip_path.trim()) {
          setExportStatus(
            got.revealed === true
              ? `已导出诊断日志并打开所在位置：${got.zip_path}`
              : `已导出诊断日志：${got.zip_path}`,
          );
        } else if (reply === undefined) {
          setExportStatus("已触发诊断日志导出。");
        } else {
          setExportStatus(failure);
        }
      })
      .catch(() => {
        setExportStatus(failure);
      })
      .finally(() => {
        setExporting(false);
      });
  }, [exporting, onExportLog, bridge, exportMethod]);

  const countText =
    shownCount === 0
      ? ""
      : shownCount > visibleLines.length
        ? `${shownCount} 行，显示最近 ${visibleLines.length} 行`
        : `${shownCount} 行`;

  return (
    <section
      ref={ref}
      aria-label={title}
      data-collapsed={collapsed ? "true" : "false"}
      className={cn(
        "msui-surface-card flex flex-col overflow-hidden rounded-xl text-text",
        className,
      )}
      {...rest}
    >
      {/* 顶栏操作区 */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-text-dim" aria-hidden="true" />
          <span className="text-xs font-semibold tracking-wide text-text">{title}</span>
          {countText ? (
            <span
              data-runlog-count=""
              className="rounded-md bg-track px-1.5 py-0.5 font-mono text-xs text-text-dim"
            >
              {countText}
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5">
          {!collapsed ? (
            <button
              type="button"
              onClick={handleClear}
              className="msui-surface-btn inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-text-dim hover:text-text"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              清空显示
            </button>
          ) : null}

          {showFolderBtn ? (
            <button
              type="button"
              onClick={handleOpenFolder}
              className="msui-surface-btn inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-text-dim hover:text-text"
            >
              <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
              打开日志文件夹
            </button>
          ) : null}

          {showExportBtn ? (
            <button
              type="button"
              onClick={handleExport}
              disabled={exporting}
              aria-busy={exporting}
              className="msui-surface-btn inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-text-dim hover:text-text disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {exporting ? "导出中…" : "导出诊断包"}
            </button>
          ) : null}

          <button
            type="button"
            aria-expanded={!collapsed}
            onClick={() => {
              const next = !collapsed;
              if (!next) atBottomRef.current = true;
              setCollapsed(next, true);
            }}
            className="msui-surface-btn inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-text"
          >
            {collapsed ? (
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {collapsed ? "展开" : "折叠"}
          </button>
        </div>
      </div>

      {/* 诊断导出状态提示条 */}
      {exportStatus ? (
        <div
          role="status"
          aria-live="polite"
          className="border-b border-border-subtle bg-side px-3.5 py-1.5 text-xs text-text-dim"
        >
          {exportStatus}
        </div>
      ) : null}

      {/* 日志主体列表 */}
      {!collapsed ? (
        <div
          ref={listRef}
          onScroll={handleScroll}
          data-runlog-list=""
          className="max-h-80 overflow-y-auto bg-win p-2.5 font-mono text-xs leading-relaxed"
        >
          {entries.length === 0 ? (
            <div className="py-6 text-center text-muted">{emptyText}</div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {entries.map((entry) => {
                if (entry.kind === "line") {
                  return <LogLineRow key={`line-${entry.line.seq}`} line={entry.line} />;
                }
                const { run, lines: groupLines } = entry;
                const open = isRunOpen(run);
                return (
                  <div
                    key={`run-${run.id}`}
                    data-run-id={run.id}
                    data-run-status={run.status}
                    className={cn(
                      "overflow-hidden rounded-lg border bg-card",
                      run.status === "error"
                        ? "border-error-strip-border"
                        : "border-border-subtle",
                    )}
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      aria-expanded={open}
                      onClick={() => toggleRun(run)}
                      onKeyDown={(e) => handleRunKeyDown(e, run)}
                      className="flex cursor-pointer select-none items-center gap-2 px-2.5 py-1.5 transition-colors hover:bg-card-hover"
                    >
                      {open ? (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-text-dim" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-text-dim" aria-hidden="true" />
                      )}
                      <span className="shrink-0 text-muted">{run.start}</span>
                      <span
                        className={cn(
                          "shrink-0 rounded px-1.5 py-0.5 text-xs font-medium",
                          STATUS_BADGE_CLASS[run.status],
                        )}
                      >
                        {STATUS_LABEL[run.status] ?? run.status}
                      </span>
                      <span className="truncate font-sans text-xs font-medium text-text">
                        {run.name}
                      </span>
                      {run.status !== "running" && run.result ? (
                        <span className="ml-auto truncate font-sans text-xs text-text-dim">
                          {run.result}
                        </span>
                      ) : null}
                    </div>

                    {open ? (
                      <div className="flex flex-col gap-0.5 border-t border-border-subtle bg-win px-2.5 py-1.5">
                        {groupLines.map((line) => (
                          <LogLineRow key={`line-${line.seq}`} line={line} />
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}

function LogLineRow({ line }: { line: RunLogLine }) {
  return (
    <div className="flex items-start gap-2 rounded px-1 py-0.5 hover:bg-wash">
      <span className="shrink-0 text-muted">{line.time}</span>
      <span
        className={cn(
          "shrink-0 rounded px-1 py-0.2 text-xs font-medium",
          LEVEL_BADGE_CLASS[line.level],
        )}
      >
        {LEVEL_LABEL[line.level] ?? line.level}
      </span>
      <span className={cn("min-w-0 break-all whitespace-pre-wrap", LEVEL_LINE_CLASS[line.level])}>
        {line.text}
      </span>
    </div>
  );
}
