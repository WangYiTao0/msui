import { FileSearch, FolderPlus, RefreshCw } from "lucide-react";
import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Skeleton,
  SlidingTabs,
  toast,
} from "@msui/react";

type ViewState = "loading" | "empty" | "ready";

const QUOTE_ITEMS = [
  { code: "QT-2026-881", customer: "华东精密装配厂", amount: "¥148,600", status: "已确认" },
  { code: "QT-2026-882", customer: "苏州新能源电机", amount: "¥92,400", status: "待复核" },
  { code: "QT-2026-883", customer: "宁波液压配件", amount: "¥215,000", status: "已确认" },
];

export function FeedbackSection() {
  const [viewState, setViewState] = useState<ViewState>("loading");

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1">
            <CardTitle>加载骨架屏与空态引导（Skeleton / EmptyState）</CardTitle>
            <CardDescription>
              切换三种界面状态，对比首屏骨架占位、无数据引导与真实报价历史列表。
            </CardDescription>
          </div>
          <SlidingTabs
            className="shrink-0"
            aria-label="切换加载中、无数据或正常态"
            value={viewState}
            onValueChange={(next) => setViewState(next as ViewState)}
            items={[
              { value: "loading", label: "加载中" },
              { value: "empty", label: "无数据" },
              { value: "ready", label: "正常态" },
            ]}
          />
        </CardHeader>
        <CardBody>
          {viewState === "loading" ? (
            <div className="space-y-4 rounded-xl border border-border-subtle bg-win p-4">
              <div className="flex items-center gap-3">
                <Skeleton variant="circle" width={40} height={40} />
                <div className="flex-1 space-y-2">
                  <Skeleton variant="text" width="38%" />
                  <Skeleton variant="text" width="62%" />
                </div>
              </div>
              <Skeleton variant="rect" height={84} />
              <Skeleton variant="text" lines={3} />
            </div>
          ) : viewState === "empty" ? (
            <div className="rounded-xl border border-border-subtle bg-win">
              <EmptyState
                icon={<FileSearch className="h-6 w-6 text-muted" />}
                title="当前筛选条件下暂无报价历史"
                description="请扩大日期查询区间，或先从共享盘导入本季度最新报价工作簿。"
                action={
                  <>
                    <Button
                      size="sm"
                      variant="primary"
                      leftIcon={<FolderPlus className="h-3.5 w-3.5" />}
                      onClick={() => {
                        setViewState("ready");
                        toast.ok("已载入 3 条示例报价记录");
                      }}
                    >
                      载入示例数据
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                      onClick={() => setViewState("loading")}
                    >
                      模拟重新加载
                    </Button>
                  </>
                }
              />
            </div>
          ) : (
            <div className="divide-y divide-border-subtle rounded-xl border border-border-subtle bg-win">
              {QUOTE_ITEMS.map((item) => (
                <div
                  key={item.code}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-text">{item.code}</span>
                      <span className="text-text-dim">{item.customer}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-semibold tabular-nums text-text">
                      {item.amount}
                    </span>
                    <Badge tone={item.status === "已确认" ? "ok" : "warn"} size="sm">
                      {item.status}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
