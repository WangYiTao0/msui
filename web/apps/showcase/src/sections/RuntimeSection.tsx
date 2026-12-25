import { AlertOctagon, CheckCircle2, Cpu, Radio, Zap } from "lucide-react";
import { useRef, useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardDescription,
  CardHeader,
  CardTitle,
  RunLogViewer,
  StatusDot,
  formatUserError,
  toast,
  useBridge,
  useMsuiTheme,
  useMsuiZoom,
  type RunLogLine,
  type RunLogRun,
} from "@msui/react";

const INITIAL_RUNS: RunLogRun[] = [
  {
    id: 1,
    name: "同步报价历史库",
    start: "09:10:02",
    status: "ok",
    result: "新增 42 条，更新 7 条，耗时 1.4s",
  },
  {
    id: 2,
    name: "校验二号车间 BOM 物料",
    start: "09:42:18",
    status: "ok",
    result: "已完成，含 1 项安全库存告警",
  },
];

const INITIAL_LINES: RunLogLine[] = [
  { seq: 1, time: "09:10:02", level: "info", text: "开始连接共享报价目录 \\\\NAS-Plant02\\QuoteHistory", run: 1 },
  { seq: 2, time: "09:10:03", level: "info", text: "扫描到 3 份增量工作簿，跳过临时锁文件", run: 1 },
  { seq: 3, time: "09:10:03", level: "info", text: "写入本地 SQLite 索引完成，共处理 49 条记录", run: 1 },
  { seq: 4, time: "09:42:18", level: "info", text: "加载第 52 周排产工单清单（12 笔）", run: 2 },
  { seq: 5, time: "09:42:19", level: "warn", text: "物料 M6-SUS304-16MM 当前库存 1,200 件，低于安全线 1,500 件", run: 2 },
  { seq: 6, time: "09:42:20", level: "info", text: "BOM 齐套报告已写入 reports/bom_check_w52.xlsx", run: 2 },
];

function nowTimeString(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

export function RuntimeSection() {
  const bridge = useBridge();
  const theme = useMsuiTheme();
  const zoom = useMsuiZoom();

  const [pingResult, setPingResult] = useState<string>("尚未调用");
  const [pinging, setPinging] = useState(false);

  const [runs, setRuns] = useState<RunLogRun[]>(INITIAL_RUNS);
  const [lines, setLines] = useState<RunLogLine[]>(INITIAL_LINES);
  const nextRunIdRef = useRef(3);
  const nextSeqRef = useRef(7);

  const handlePing = async () => {
    setPinging(true);
    const started = performance.now();
    try {
      const reply = await bridge.call<{ ok: boolean; host: string; ts: string }>("ping");
      const elapsed = Math.max(1, Math.round(performance.now() - started));
      setPingResult(`应答正常（${reply.host} · ${elapsed} ms）`);
      toast.ok(`桥接 ping 成功（${elapsed} ms）`);
    } catch (err) {
      const msg = formatUserError(err);
      setPingResult(msg);
      toast.error(msg);
    } finally {
      setPinging(false);
    }
  };

  const appendSimulatedRun = (kind: "ok" | "error") => {
    const runId = nextRunIdRef.current++;
    const ts = nowTimeString();
    const seq1 = nextSeqRef.current++;
    const seq2 = nextSeqRef.current++;
    const seq3 = nextSeqRef.current++;

    if (kind === "ok") {
      const newRun: RunLogRun = {
        id: runId,
        name: `手工触发排产同步 #${runId}`,
        start: ts,
        status: "ok",
        result: "同步 12 笔工单，无冲突",
      };
      const newLines: RunLogLine[] = [
        { seq: seq1, time: ts, level: "info", text: "连接 ERP 排产视图并校验字段签名", run: runId },
        { seq: seq2, time: ts, level: "info", text: "比对本地缓存：更新 3 条工单交付进度", run: runId },
        { seq: seq3, time: ts, level: "info", text: "同步完成，界面读数已刷新", run: runId },
      ];
      setRuns((prev) => [...prev, newRun]);
      setLines((prev) => [...prev, ...newLines]);
      toast.ok(`已追加成功运行 #${runId}`);
    } else {
      const newRun: RunLogRun = {
        id: runId,
        name: `ETL 增量导入 #${runId}`,
        start: ts,
        status: "error",
        result: "源文件被 Excel 占用，导入中止",
      };
      const newLines: RunLogLine[] = [
        { seq: seq1, time: ts, level: "info", text: "准备读取 D:\\FactoryData\\2026\\Q4\\排产主表.xlsx", run: runId },
        { seq: seq2, time: ts, level: "warn", text: "检测到文件锁，3 秒后重试（第 1/1 次）", run: runId },
        { seq: seq3, time: ts, level: "error", text: "无法打开排产主表：文件正被其他程序占用，请先关闭 Excel 后重试", run: runId },
      ];
      setRuns((prev) => [...prev, newRun]);
      setLines((prev) => [...prev, ...newLines]);
      toast.error(`已追加失败运行 #${runId}，日志区将自动展开`);
    }
  };

  return (
    <div className="space-y-6">
      {/* 桌面运行时实时状态 */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>桌面运行时状态（useBridge / useMsuiTheme / useMsuiZoom）</CardTitle>
            <CardDescription>
              同一套组件在浏览器预览自动落入 mock 模式，打包进 Tauri 或 pywebview 宿主后无缝接管原生桥。
            </CardDescription>
          </div>
          <Button
            size="sm"
            variant="primary"
            loading={pinging}
            leftIcon={<Zap className="h-3.5 w-3.5" />}
            onClick={handlePing}
          >
            调一次 ping 桥接
          </Button>
        </CardHeader>
        <CardBody className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-border-subtle bg-win p-3">
            <div className="flex items-center gap-1.5 text-xs text-muted">
              <Radio className="h-3.5 w-3.5" />
              桥接模式
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <Badge tone="info">{bridge.mode}</Badge>
              <StatusDot tone="ok" pulse />
            </div>
          </div>

          <div className="rounded-lg border border-border-subtle bg-win p-3">
            <div className="flex items-center gap-1.5 text-xs text-muted">
              <Cpu className="h-3.5 w-3.5" />
              主题状态
            </div>
            <div className="mt-1.5 font-mono text-xs font-semibold text-text">
              偏好 {theme.preference} / 生效 {theme.effectiveTheme}
            </div>
          </div>

          <div className="rounded-lg border border-border-subtle bg-win p-3">
            <div className="text-xs text-muted">界面缩放</div>
            <div className="mt-1.5 font-mono text-xs font-semibold text-text">
              {zoom.percent}%（{zoom.isDefault ? "默认" : "已自定义"}）
            </div>
          </div>

          <div className="rounded-lg border border-border-subtle bg-win p-3">
            <div className="text-xs text-muted">最近一次 ping</div>
            <div className="mt-1.5 truncate text-xs font-medium text-text">{pingResult}</div>
          </div>
        </CardBody>
      </Card>

      {/* RunLogViewer 现场演练 */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>增量运行日志区（RunLogViewer）</CardTitle>
            <CardDescription>
              按运行分组的两层折叠日志面板；预置 2 组历史记录，点击失败模拟可观察出错自动展开。
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<CheckCircle2 className="h-3.5 w-3.5 text-ok" />}
              onClick={() => appendSimulatedRun("ok")}
            >
              模拟一次成功运行
            </Button>
            <Button
              size="sm"
              variant="danger"
              leftIcon={<AlertOctagon className="h-3.5 w-3.5" />}
              onClick={() => appendSimulatedRun("error")}
            >
              模拟一次失败报错
            </Button>
          </div>
        </CardHeader>
        <CardBody>
          <RunLogViewer
            title="后台任务运行日志"
            runs={runs}
            lines={lines}
            storageKey="msui-showcase-runlog-collapsed"
            onClear={() => {
              setRuns([]);
              setLines([]);
              toast.info("已清空当前展厅日志显示");
            }}
            onOpenFolder={() => {
              toast.info("桌面端将打开 C:\\Users\\...\\AppData\\Local\\msui\\logs");
            }}
            onExportLog={async () => {
              toast.ok("已模拟导出诊断包 diagnostics_20261225.zip");
              return { ok: true, zip_path: "diagnostics_20261225.zip", revealed: true };
            }}
          />
        </CardBody>
      </Card>
    </div>
  );
}
