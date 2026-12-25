import { CheckSquare, Download, Inbox } from "lucide-react";
import { useMemo, useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTable,
  EmptyState,
  Switch,
  toast,
  type ColumnDef,
  type RowSelectionState,
  type Tone,
} from "@msui/react";

type WorkOrderStatus = "生产中" | "待排产" | "已完工" | "交期预警" | "物料待核";

interface WorkOrderRow {
  id: string;
  line: string;
  model: string;
  status: WorkOrderStatus;
  quantity: number;
  dueDate: string;
  owner: string;
}

const WORK_ORDERS: WorkOrderRow[] = [
  { id: "WO-2026-0401", line: "装配一号线", model: "M18-BLID2-CN", status: "生产中", quantity: 2400, dueDate: "2026-12-28", owner: "陈志强" },
  { id: "WO-2026-0402", line: "装配一号线", model: "M12-FPDX-0", status: "已完工", quantity: 1800, dueDate: "2026-12-25", owner: "林婉清" },
  { id: "WO-2026-0403", line: "冲压二号线", model: "HD-CASE-4932", status: "生产中", quantity: 3200, dueDate: "2026-12-29", owner: "周明远" },
  { id: "WO-2026-0404", line: "涂装三号线", model: "M18-FUEL-CS66", status: "交期预警", quantity: 950, dueDate: "2026-12-26", owner: "赵晓峰" },
  { id: "WO-2026-0405", line: "包装四号线", model: "PACKOUT-4822", status: "已完工", quantity: 1500, dueDate: "2026-12-25", owner: "孙佳妮" },
  { id: "WO-2026-0406", line: "装配二号线", model: "M18-ONEFHIWF", status: "待排产", quantity: 1100, dueDate: "2026-12-30", owner: "吴海涛" },
  { id: "WO-2026-0407", line: "冲压二号线", model: "GEAR-BOX-220", status: "物料待核", quantity: 2100, dueDate: "2026-12-31", owner: "郑雅文" },
  { id: "WO-2026-0408", line: "装配一号线", model: "M12-FCOT-202", status: "生产中", quantity: 1650, dueDate: "2026-12-28", owner: "陈志强" },
  { id: "WO-2026-0409", line: "包装四号线", model: "BATT-M18-50B", status: "已完工", quantity: 4000, dueDate: "2026-12-24", owner: "孙佳妮" },
  { id: "WO-2026-0410", line: "涂装三号线", model: "CHASSIS-A19", status: "待排产", quantity: 820, dueDate: "2027-01-02", owner: "赵晓峰" },
  { id: "WO-2026-0411", line: "装配二号线", model: "M18-FSAG125X", status: "生产中", quantity: 1350, dueDate: "2026-12-29", owner: "吴海涛" },
  { id: "WO-2026-0412", line: "包装四号线", model: "CHARGER-M1218", status: "待排产", quantity: 2600, dueDate: "2027-01-03", owner: "林婉清" },
];

const STATUS_TONE: Record<WorkOrderStatus, Tone> = {
  生产中: "info",
  待排产: "neutral",
  已完工: "ok",
  交期预警: "error",
  物料待核: "warn",
};

export function TableSection() {
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({
    "WO-2026-0401": true,
    "WO-2026-0404": true,
  });
  const [striped, setStriped] = useState(false);
  const [simulateEmpty, setSimulateEmpty] = useState(false);

  const selectedIds = useMemo(
    () => Object.keys(rowSelection).filter((key) => rowSelection[key]),
    [rowSelection],
  );

  const columns = useMemo<ColumnDef<WorkOrderRow>[]>(
    () => [
      {
        accessorKey: "id",
        header: "工单号",
        cell: (info) => (
          <span className="font-mono font-medium text-text">{String(info.getValue())}</span>
        ),
      },
      {
        accessorKey: "line",
        header: "产线",
      },
      {
        accessorKey: "model",
        header: "产品型号",
        cell: (info) => (
          <span className="font-mono text-xs text-text-dim">{String(info.getValue())}</span>
        ),
      },
      {
        accessorKey: "status",
        header: "状态",
        cell: (info) => {
          const status = info.getValue() as WorkOrderStatus;
          return (
            <Badge
              tone={STATUS_TONE[status]}
              dot={status === "生产中" || status === "交期预警"}
              pulse={status === "生产中"}
            >
              {status}
            </Badge>
          );
        },
      },
      {
        accessorKey: "quantity",
        header: "计划件数",
        meta: { align: "right" },
        cell: (info) => (
          <span className="block text-right font-mono tabular-nums text-text">
            {Number(info.getValue()).toLocaleString("zh-CN")}
          </span>
        ),
      },
      {
        accessorKey: "dueDate",
        header: "交付日期",
        cell: (info) => (
          <span className="font-mono tabular-nums text-text-dim">{String(info.getValue())}</span>
        ),
      },
      {
        accessorKey: "owner",
        header: "负责人",
      },
    ],
    [],
  );

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>工厂排产与工单追踪宽表（DataTable）</CardTitle>
          <CardDescription>
            内置 12 条中文工单模拟数据，支持列排序、全局搜索、多选行高亮、粘性表头与紧凑密度切换。
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Switch size="sm" checked={striped} onCheckedChange={setStriped} label="斑马纹" />
          <Switch
            size="sm"
            checked={simulateEmpty}
            onCheckedChange={setSimulateEmpty}
            label="模拟空态"
          />
        </div>
      </CardHeader>
      <CardBody className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-win px-3 py-2 text-xs">
          <div className="flex items-center gap-2 text-text-dim">
            <CheckSquare className="h-3.5 w-3.5 text-brand" />
            <span>
              当前已选中 <strong className="font-mono text-text">{selectedIds.length}</strong> 条工单
            </span>
          </div>
          <div className="flex items-center gap-2">
            {selectedIds.length > 0 ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setRowSelection({})}
              >
                清空选择
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="secondary"
              disabled={selectedIds.length === 0}
              leftIcon={<Download className="h-3.5 w-3.5" />}
              onClick={() =>
                toast.ok(`已导出选中工单：${selectedIds.slice(0, 3).join("、")}${selectedIds.length > 3 ? " 等" : ""}`)
              }
            >
              导出所选工单
            </Button>
          </div>
        </div>

        <DataTable
          data={simulateEmpty ? [] : WORK_ORDERS}
          columns={columns}
          getRowId={(row) => row.id}
          searchPlaceholder="搜索工单号、产线、型号或负责人…"
          selectionMode="multiple"
          rowSelection={rowSelection}
          onRowSelectionChange={setRowSelection}
          striped={striped}
          showDensityToggle
          maxHeight={420}
          empty={
            <EmptyState
              icon={<Inbox className="h-6 w-6 text-muted" />}
              title="暂无匹配的排产工单"
              description="当前筛选条件下没有工单记录，可关闭模拟空态或重置搜索词。"
              action={
                simulateEmpty ? (
                  <Button size="sm" variant="primary" onClick={() => setSimulateEmpty(false)}>
                    恢复 12 条工单数据
                  </Button>
                ) : undefined
              }
            />
          }
        />
      </CardBody>
    </Card>
  );
}
