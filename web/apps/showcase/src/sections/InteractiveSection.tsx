import { CalendarClock, FileSpreadsheet, RotateCcw } from "lucide-react";
import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardDescription,
  CardHeader,
  CardTitle,
  DatePicker,
  DateRangePicker,
  FileDropzone,
  SortableList,
  toast,
  type DateRange,
} from "@msui/react";

interface SyncRuleItem {
  id: string;
  name: string;
  schedule: string;
  target: string;
}

const INITIAL_SYNC_RULES: SyncRuleItem[] = [
  { id: "rule-erp", name: "ERP 订单主表拉取", schedule: "每 15 分钟", target: "SAP → 本地缓存" },
  { id: "rule-bom", name: "BOM 物料齐套校验", schedule: "拉取后自动", target: "齐套率计算引擎" },
  { id: "rule-plan", name: "排产冲突检测与预警", schedule: "校验后自动", target: "产线负荷矩阵" },
  { id: "rule-quote", name: "报价历史增量归档", schedule: "每日 18:30", target: "共享归档库" },
  { id: "rule-report", name: "车间日报汇总推送", schedule: "每日 19:00", target: "内部协作群" },
];

const MOCK_WINDOWS_PATHS = [
  "D:\\FactoryData\\2026\\Q4\\工单排产汇总_20261225.xlsx",
  "\\\\NAS-Plant02\\ETL\\入库批次明细.csv",
];

function formatShortDate(date?: Date): string {
  if (!date) return "未选择";
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function InteractiveSection() {
  const [files, setFiles] = useState<File[]>([]);
  const [nativePaths, setNativePaths] = useState<string[]>([
    "D:\\FactoryData\\2026\\Q4\\报价历史基准表.xlsx",
  ]);

  const [deliveryDate, setDeliveryDate] = useState<Date | undefined>(() => new Date(2026, 11, 28));
  const [quoteRange, setQuoteRange] = useState<DateRange | undefined>(() => ({
    from: new Date(2026, 11, 18),
    to: new Date(2026, 11, 25),
  }));

  const [rules, setRules] = useState<SyncRuleItem[]>(INITIAL_SYNC_RULES);

  const handleSimulatedNativePick = async (): Promise<string[]> => {
    toast.info("已模拟桌面原生文件对话框回填 Windows 路径");
    return MOCK_WINDOWS_PATHS;
  };

  return (
    <div className="space-y-6">
      {/* FileDropzone */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>文件拖放与桌面原生路径选择（FileDropzone）</CardTitle>
            <CardDescription>
              兼容浏览器拖拽上传与 Tauri / pywebview 原生文件对话框（返回真实 Windows 磁盘路径）。
            </CardDescription>
          </div>
          <Badge tone="info">支持 .xlsx / .csv</Badge>
        </CardHeader>
        <CardBody>
          <FileDropzone
            accept={{
              "text/csv": [".csv"],
              "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
            }}
            maxSize={20 * 1024 * 1024}
            files={files}
            onFilesChange={setFiles}
            nativePaths={nativePaths}
            onNativePathsChange={setNativePaths}
            onNativePick={handleSimulatedNativePick}
            nativePickLabel="模拟桌面原生选文件"
            label="拖拽排产表或报价明细到此处"
            description="支持 .xlsx / .csv，单文件不超过 20 MB；桌面端可直接选取真实本地路径。"
          />
        </CardBody>
      </Card>

      {/* DatePicker 与 DateRangePicker */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>日期与日期范围选择（DatePicker / DateRangePicker）</CardTitle>
            <CardDescription>
              中文日历视图、等宽日期展示，范围选择器内置「今天 / 近 7 天 / 近 30 天」快捷预设。
            </CardDescription>
          </div>
        </CardHeader>
        <CardBody className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2 rounded-lg border border-border-subtle bg-win p-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-text">计划交付日期（单日）</span>
              <span className="font-mono text-muted">{formatShortDate(deliveryDate)}</span>
            </div>
            <DatePicker
              value={deliveryDate}
              onChange={setDeliveryDate}
              placeholder="选择计划交付日"
              ariaLabel="选择计划交付日期"
            />
          </div>

          <div className="space-y-2 rounded-lg border border-border-subtle bg-win p-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-text">报价历史查询区间（范围 + 预设）</span>
              <span className="font-mono text-muted">
                {quoteRange?.from
                  ? `${formatShortDate(quoteRange.from)} ~ ${formatShortDate(quoteRange.to ?? quoteRange.from)}`
                  : "未选择"}
              </span>
            </div>
            <DateRangePicker
              value={quoteRange}
              onChange={setQuoteRange}
              showPresets
              placeholder="选择报价查询区间"
              ariaLabel="选择报价历史查询区间"
            />
          </div>
        </CardBody>
      </Card>

      {/* SortableList */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>拖拽排序列表（SortableList）</CardTitle>
            <CardDescription>
              模拟「文件定时同步规则执行顺序」，支持鼠标拖拽或聚焦抓手后用空格 + 方向键排序。
            </CardDescription>
          </div>
          <Button
            size="sm"
            variant="ghost"
            leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
            onClick={() => {
              setRules(INITIAL_SYNC_RULES);
              toast.info("已恢复默认执行顺序");
            }}
          >
            恢复默认顺序
          </Button>
        </CardHeader>
        <CardBody className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_260px]">
          <SortableList
            items={rules}
            getId={(item) => item.id}
            onReorder={setRules}
            ariaLabel="文件定时同步规则执行顺序"
            renderItem={(item, { index }) => (
              <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-wash font-mono text-[11px] font-semibold text-text">
                      {index + 1}
                    </span>
                    <span className="truncate text-xs font-medium text-text">{item.name}</span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 pl-7 text-[11px] text-muted">
                    <CalendarClock className="h-3 w-3 shrink-0" />
                    <span>{item.schedule}</span>
                    <span>·</span>
                    <span className="truncate">{item.target}</span>
                  </div>
                </div>
                <FileSpreadsheet className="h-4 w-4 shrink-0 text-muted" />
              </div>
            )}
          />

          <div className="rounded-xl border border-border-subtle bg-win p-3.5">
            <div className="text-xs font-semibold text-text">当前生效执行序</div>
            <p className="mt-0.5 text-[11px] text-muted">拖拽左侧条目后此处实时同步</p>
            <ol className="mt-3 space-y-2">
              {rules.map((item, idx) => (
                <li key={item.id} className="flex items-center gap-2 text-xs">
                  <span className="font-mono text-[11px] font-semibold tabular-nums text-text-dim">
                    #{idx + 1}
                  </span>
                  <span className="truncate text-text-dim">{item.name}</span>
                </li>
              ))}
            </ol>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
