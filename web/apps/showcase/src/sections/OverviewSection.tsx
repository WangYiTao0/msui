import {
  Activity,
  AlertTriangle,
  Boxes,
  CheckCircle2,
  ClipboardList,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardDescription,
  CardHeader,
  CardTitle,
  Notice,
  NumberTicker,
  SlidingTabs,
  StatCard,
  StatusDot,
  type BadgeVariant,
  type Tone,
} from "@msui/react";

const TONES: Array<{ tone: Tone; label: string }> = [
  { tone: "neutral", label: "中性" },
  { tone: "info", label: "信息" },
  { tone: "ok", label: "正常" },
  { tone: "warn", label: "告警" },
  { tone: "error", label: "异常" },
];

const BADGE_VARIANTS: Array<{ variant: BadgeVariant; label: string }> = [
  { variant: "soft", label: "柔和 soft" },
  { variant: "solid", label: "实色 solid" },
  { variant: "outline", label: "描边 outline" },
];

interface KpiSnapshot {
  completionRate: number;
  activeOrders: number;
  dailyOutput: number;
  syncWarnings: number;
  updatedAt: string;
}

const KPI_PRESETS: KpiSnapshot[] = [
  {
    completionRate: 96.4,
    activeOrders: 48,
    dailyOutput: 12840,
    syncWarnings: 2,
    updatedAt: "10:15",
  },
  {
    completionRate: 98.1,
    activeOrders: 52,
    dailyOutput: 14320,
    syncWarnings: 1,
    updatedAt: "11:30",
  },
  {
    completionRate: 94.8,
    activeOrders: 61,
    dailyOutput: 11590,
    syncWarnings: 4,
    updatedAt: "14:05",
  },
];

export function OverviewSection() {
  const [kpiIndex, setKpiIndex] = useState(0);
  const [closedNoticeIds, setClosedNoticeIds] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState("lines");

  const kpi = KPI_PRESETS[kpiIndex]!;

  const handleRefreshKpi = () => {
    setKpiIndex((prev) => (prev + 1) % KPI_PRESETS.length);
  };

  const dismissNotice = (id: string) => {
    setClosedNoticeIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const restoreNotices = () => {
    setClosedNoticeIds([]);
  };

  return (
    <div className="space-y-6">
      {/* KPI 读数行 */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-text">KPI 统计卡片与数字滚动</h2>
            <p className="text-xs text-text-dim">
              StatCard 组合 NumberTicker，支持千分位、小数位与等宽数字平滑滚动。
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-muted">快照 {kpi.updatedAt}</span>
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={handleRefreshKpi}
            >
              模拟刷新 KPI
            </Button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            interactive
            label="今日排产达成率"
            value={<NumberTicker value={kpi.completionRate} decimals={1} suffix="%" size="lg" />}
            delta={kpi.completionRate >= 96 ? "高于目标线" : "略低于目标"}
            deltaTone={kpi.completionRate >= 96 ? "ok" : "warn"}
            icon={<Activity className="h-4 w-4 text-ok" />}
            description="目标阈值 95.0%，按小时自动回算"
          />
          <StatCard
            interactive
            label="在制工单数"
            value={<NumberTicker value={kpi.activeOrders} suffix=" 单" size="lg" />}
            delta="6 条产线并行"
            deltaTone="info"
            icon={<ClipboardList className="h-4 w-4 text-info" />}
            description="含加急插单 3 笔，均已锁料"
          />
          <StatCard
            interactive
            label="当日入库件数"
            value={<NumberTicker value={kpi.dailyOutput} suffix=" 件" size="lg" />}
            delta="+8.6% 较昨日"
            deltaTone="ok"
            icon={<Boxes className="h-4 w-4 text-text-dim" />}
            description="已完成 MES 扫码与抽检放行"
          />
          <StatCard
            interactive
            label="同步告警项"
            value={
              <NumberTicker
                value={kpi.syncWarnings}
                suffix=" 项"
                size="lg"
                tone={kpi.syncWarnings > 2 ? "warn" : "neutral"}
              />
            }
            delta={kpi.syncWarnings > 2 ? "需复核" : "可控范围"}
            deltaTone={kpi.syncWarnings > 2 ? "warn" : "neutral"}
            icon={<AlertTriangle className="h-4 w-4 text-warn" />}
            description="来自 ERP 与报价库定时对账任务"
          />
        </div>
      </section>

      {/* Badge 与 StatusDot */}
      <Card>
        <CardHeader>
          <div className="min-w-0 flex-1">
            <CardTitle>徽章与状态圆点（Badge / StatusDot）</CardTitle>
            <CardDescription>
              5 种语义色档位覆盖中性、信息、成功、告警与错误；状态圆点支持呼吸脉冲提示运行态。
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-dim">
            <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
              <StatusDot tone="ok" pulse aria-label="产线运行中" />
              MES 在线
            </span>
            <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
              <StatusDot tone="warn" aria-label="队列积压" />
              待对账
            </span>
            <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
              <StatusDot tone="error" size="sm" aria-label="接口断开" />
              离线
            </span>
          </div>
        </CardHeader>
        <CardBody className="space-y-3">
          {BADGE_VARIANTS.map(({ variant, label }) => (
            <div key={variant} className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2">
              <span className="w-24 shrink-0 font-mono text-xs text-muted">{label}</span>
              <div className="flex flex-wrap items-center gap-2">
                {TONES.map(({ tone, label: toneLabel }) => (
                  <Badge
                    key={`${variant}-${tone}`}
                    variant={variant}
                    tone={tone}
                    dot={variant === "soft" && (tone === "ok" || tone === "info")}
                    pulse={variant === "soft" && tone === "ok"}
                  >
                    {toneLabel}
                  </Badge>
                ))}
              </div>
            </div>
          ))}
        </CardBody>
      </Card>

      {/* Notice 提示条 */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>状态提示条（Notice）</CardTitle>
            <CardDescription>
              错误提示默认带 role="alert"，其余带 role="status"；支持右侧操作位与可关闭交互。
            </CardDescription>
          </div>
          {closedNoticeIds.length > 0 ? (
            <Button
              size="sm"
              variant="ghost"
              leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
              onClick={restoreNotices}
            >
              恢复已关闭提示（{closedNoticeIds.length}）
            </Button>
          ) : null}
        </CardHeader>
        <CardBody className="space-y-2.5">
          {!closedNoticeIds.includes("info") ? (
            <Notice
              tone="info"
              title="今晚 22:00 执行例行报价库增量同步"
              onClose={() => dismissNotice("info")}
            >
              同步过程约耗时 3 分钟，期间不影响本地历史报价查询，可点击右侧按钮关闭此提示。
            </Notice>
          ) : null}
          {!closedNoticeIds.includes("ok") ? (
            <Notice
              tone="ok"
              title="本周排产计划已通过齐套校验"
              onClose={() => dismissNotice("ok")}
            >
              全部 12 笔核心工单物料齐套率 100%，已推送至各车间看板。
            </Notice>
          ) : null}
          {!closedNoticeIds.includes("warn") ? (
            <Notice tone="warn" title="二号涂装线交期临近提醒">
              工单 WO-2026-0404 距离承诺交付仅剩 18 小时，建议优先安排质检复核。
            </Notice>
          ) : null}
          {!closedNoticeIds.includes("error") ? (
            <Notice tone="error" title="无法连接共享盘 \\NAS-Plant02\ETL">
              请确认已接入公司内网或检查共享目录权限，排查完成后点击右上角重试。
            </Notice>
          ) : null}
        </CardBody>
      </Card>

      {/* SlidingTabs 分段切换 */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>滑块分段标签（SlidingTabs）</CardTitle>
            <CardDescription>
              底部滑块实时测量激活项位置，支持方向键左右切换与数字计数展示。
            </CardDescription>
          </div>
        </CardHeader>
        <CardBody>
          <SlidingTabs
            aria-label="产线视角切换"
            value={activeTab}
            onValueChange={setActiveTab}
            items={[
              {
                value: "lines",
                label: "当日产线概况",
                count: 6,
                icon: <CheckCircle2 className="h-3.5 w-3.5" />,
                content: (
                  <div className="grid gap-3 pt-3 sm:grid-cols-3">
                    <div className="rounded-lg border border-border-subtle bg-win p-3">
                      <div className="text-xs text-muted">装配一号线</div>
                      <div className="mt-1 font-mono text-sm font-semibold text-text">
                        运行正常 · 98.2%
                      </div>
                    </div>
                    <div className="rounded-lg border border-border-subtle bg-win p-3">
                      <div className="text-xs text-muted">冲压二号线</div>
                      <div className="mt-1 font-mono text-sm font-semibold text-text">
                        换模调整 · 87.5%
                      </div>
                    </div>
                    <div className="rounded-lg border border-border-subtle bg-win p-3">
                      <div className="text-xs text-muted">包装三号线</div>
                      <div className="mt-1 font-mono text-sm font-semibold text-text">
                        满负荷 · 99.1%
                      </div>
                    </div>
                  </div>
                ),
              },
              {
                value: "bom",
                label: "物料齐套检查",
                count: 12,
                content: (
                  <div className="pt-3 text-xs leading-relaxed text-text-dim">
                    最近一次 BOM 校验于 09:40 完成：主材与包材库存均满足本周排产需求，其中
                    M6 不锈钢紧固件安全库存余量 14 天，已触发自动补货建议。
                  </div>
                ),
              },
              {
                value: "qc",
                label: "质检抽样汇总",
                count: 3,
                content: (
                  <div className="pt-3 text-xs leading-relaxed text-text-dim">
                    当日已完成 3 个批次首件与巡检：尺寸公差合格率 99.6%，外观漆面复检 1 项轻微色差已现场返修闭环。
                  </div>
                ),
              },
            ]}
          />
        </CardBody>
      </Card>
    </div>
  );
}
