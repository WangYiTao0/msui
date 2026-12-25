import {
  AlertCircle,
  CheckCircle2,
  Download,
  FolderSearch,
  RefreshCw,
  Save,
  Settings2,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import {
  Button,
  Card,
  CardBody,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Checkbox,
  Field,
  IconButton,
  Input,
  Select,
  Switch,
  Textarea,
  toast,
} from "@msui/react";

const SYNC_LINES = [
  { id: "line-a", name: "装配一号线 · 排产计划" },
  { id: "line-b", name: "冲压二号线 · 物料消耗" },
  { id: "line-c", name: "包装三号线 · 入库扫描" },
];

export function FormSection() {
  const [busyMode, setBusyMode] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  const [orderCode, setOrderCode] = useState("WO-2026-0418");
  const [plantLine, setPlantLine] = useState("assembly-1");
  const [excludePattern, setExcludePattern] = useState("~$*.xlsx\n*.tmp\nbackup/*");

  const [autoSync, setAutoSync] = useState(true);
  const [strictVerify, setStrictVerify] = useState(false);

  const [selectedLines, setSelectedLines] = useState<string[]>(["line-a"]);

  const allChecked = selectedLines.length === SYNC_LINES.length;
  const isIndeterminate = selectedLines.length > 0 && !allChecked;

  const toggleAllLines = (checked: boolean) => {
    setSelectedLines(checked ? SYNC_LINES.map((item) => item.id) : []);
  };

  const toggleSingleLine = (id: string, checked: boolean) => {
    setSelectedLines((prev) =>
      checked ? [...prev, id] : prev.filter((item) => item !== id),
    );
  };

  return (
    <div className="space-y-6">
      {/* Button 与 IconButton */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>按钮与图标按钮（Button / IconButton）</CardTitle>
            <CardDescription>
              提供 primary / secondary / ghost / danger 四种语义变体与 sm / md / lg 三档尺寸，支持忙碌态防重复点击。
            </CardDescription>
          </div>
          <Switch
            size="sm"
            checked={busyMode}
            onCheckedChange={setBusyMode}
            label="模拟忙碌态"
          />
        </CardHeader>
        <CardBody className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              variant="primary"
              loading={busyMode}
              leftIcon={<Save className="h-3.5 w-3.5" />}
              onClick={() => toast.ok("排产参数已保存")}
            >
              保存排产配置
            </Button>
            <Button
              variant="secondary"
              loading={busyMode}
              leftIcon={<Download className="h-3.5 w-3.5" />}
              onClick={() => toast.info("正在准备导出 Excel 明细")}
            >
              导出明细表
            </Button>
            <Button variant="ghost" loading={busyMode}>
              恢复默认
            </Button>
            <Button
              variant="danger"
              loading={busyMode}
              leftIcon={<Trash2 className="h-3.5 w-3.5" />}
              onClick={() => toast.warn("已拦截危险操作，实际业务请配合确认弹窗")}
            >
              清空缓存
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 border-t border-border-subtle pt-3">
            <span className="w-20 text-xs text-muted">尺寸对比</span>
            <Button size="sm" variant="secondary">
              小号 sm
            </Button>
            <Button size="md" variant="secondary">
              默认 md
            </Button>
            <Button size="lg" variant="secondary">
              大号 lg
            </Button>
            <span className="mx-1 h-4 w-px bg-border-subtle" aria-hidden="true" />
            <IconButton
              aria-label="刷新数据"
              size="sm"
              loading={busyMode}
              icon={<RefreshCw className="h-3.5 w-3.5" />}
            />
            <IconButton
              aria-label="配置同步参数"
              size="md"
              variant="secondary"
              icon={<Settings2 className="h-4 w-4" />}
            />
            <IconButton
              aria-label="删除选中配置"
              size="md"
              variant="danger"
              icon={<Trash2 className="h-4 w-4" />}
            />
          </div>
        </CardBody>
      </Card>

      {/* Field + Input + Select + Textarea */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>表单字段与校验联动（Field / Input / Select / Textarea）</CardTitle>
            <CardDescription>
              Field 自动透传 id、required、aria-invalid 与 aria-describedby，错误消息自动具备 role="alert"。
            </CardDescription>
          </div>
          <Button
            size="sm"
            variant={showErrors ? "secondary" : "danger"}
            leftIcon={
              showErrors ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5" />
              )
            }
            onClick={() => setShowErrors((prev) => !prev)}
          >
            {showErrors ? "恢复正常态" : "触发校验错误"}
          </Button>
        </CardHeader>
        <CardBody className="grid gap-4 md:grid-cols-2">
          <Field
            label="任务批次编号"
            required
            hint="格式示例：WO-2026-0418，支持一键清除"
            error={showErrors ? "批次编号已存在，请更换新的工单编号后再提交。" : undefined}
          >
            <Input
              value={orderCode}
              onChange={(e) => setOrderCode(e.target.value)}
              onClear={() => setOrderCode("")}
              clearable
              leadingIcon={<FolderSearch className="h-3.5 w-3.5 text-muted" />}
              placeholder="输入工单批次号"
            />
          </Field>

          <Field
            label="目标生产车间"
            required
            hint="决定排产日历与默认班次"
            error={showErrors ? "当前所选产线处于计划停机窗口，请切换备用产线。" : undefined}
          >
            <Select value={plantLine} onChange={(e) => setPlantLine(e.target.value)}>
              <option value="assembly-1">装配一号线（主线）</option>
              <option value="stamping-2">冲压二号线（钣金）</option>
              <option value="coating-3">涂装三号线（表面处理）</option>
              <option value="packing-4">包装四号线（成品发运）</option>
            </Select>
          </Field>

          <Field
            label="同步排除规则（每行一条）"
            className="md:col-span-2"
            hint="开启 mono 等宽模式，适合路径、通配符或表达式"
            error={showErrors ? "第 3 行规则语法不完整，请检查通配符格式。" : undefined}
          >
            <Textarea
              mono
              rows={3}
              value={excludePattern}
              onChange={(e) => setExcludePattern(e.target.value)}
              placeholder="每行输入一条排除通配符"
            />
          </Field>
        </CardBody>
        <CardFooter>
          <Button variant="ghost" onClick={() => setShowErrors(false)}>
            重置提示
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              if (showErrors) {
                toast.error("表单存在校验错误，请先修正红框字段");
              } else {
                toast.ok(`已提交批次 ${orderCode || "未命名"}`);
              }
            }}
          >
            校验并提交
          </Button>
        </CardFooter>
      </Card>

      {/* Switch 与 Checkbox（含半选 indeterminate） */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>开关控件（Switch）</CardTitle>
              <CardDescription>支持受控/非受控模式、标签与辅助说明。</CardDescription>
            </div>
          </CardHeader>
          <CardBody className="space-y-4">
            <Switch
              checked={autoSync}
              onCheckedChange={setAutoSync}
              label="开机自动拉取报价历史"
              description="每 30 分钟后台比对共享目录变更，无需人工干预"
            />
            <Switch
              checked={strictVerify}
              onCheckedChange={setStrictVerify}
              label="导入前强制校验字段完整度"
              description="发现缺失物料编码或负数件数时中止写入并标红"
            />
            <Switch
              disabled
              defaultChecked
              label="审计日志留痕（策略锁定）"
              description="由管理员统一开启，个人端不可关闭"
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>复选框与半选联动（Checkbox）</CardTitle>
              <CardDescription>
                演示树形或分组全选时的 indeterminate 半选态。
              </CardDescription>
            </div>
          </CardHeader>
          <CardBody className="space-y-3">
            <div className="rounded-lg border border-border-subtle bg-win px-3 py-2">
              <Checkbox
                checked={allChecked}
                indeterminate={isIndeterminate}
                onCheckedChange={toggleAllLines}
                label={`全选同步产线（已选 ${selectedLines.length}/${SYNC_LINES.length}）`}
              />
            </div>
            <div className="space-y-2.5 pl-4">
              {SYNC_LINES.map((line) => (
                <div key={line.id}>
                  <Checkbox
                    checked={selectedLines.includes(line.id)}
                    onCheckedChange={(checked) => toggleSingleLine(line.id, checked)}
                    label={line.name}
                  />
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
