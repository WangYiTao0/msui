import {
  Bell,
  Command as CommandIcon,
  Copy,
  FileSpreadsheet,
  HelpCircle,
  MoreHorizontal,
  PanelRightOpen,
  Play,
  SlidersHorizontal,
  SquareStack,
  Trash2,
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
  Dialog,
  Drawer,
  DropdownMenu,
  IconButton,
  Popover,
  Switch,
  Tooltip,
  toast,
} from "@msui/react";

export interface OverlaySectionProps {
  onOpenCommandPalette: () => void;
}

export function OverlaySection({ onOpenCommandPalette }: OverlaySectionProps) {
  const [etlShouldFail, setEtlShouldFail] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const handleSimulateEtl = () => {
    const task = new Promise<{ rows: number }>((resolve, reject) => {
      window.setTimeout(() => {
        if (etlShouldFail) {
          reject(new Error("第 42 行物料编码缺失，导入已回滚"));
        } else {
          resolve({ rows: 1280 });
        }
      }, 1100);
    });

    toast.promise(task, {
      loading: "正在导入 ERP 排产明细（ETL）…",
      success: (res) => `导入完成：共写入 ${res.rows} 条有效记录`,
      error: (err) => (err instanceof Error ? err.message : "导入失败，请检查源文件"),
    });
  };

  return (
    <div className="space-y-6">
      {/* Toast 轻提示 */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>全局轻提示（Toast / toast.promise）</CardTitle>
            <CardDescription>
              基于 sonner 统一换肤，自动跟随深浅主题；支持异步任务加载中到成功/失败的原位流转。
            </CardDescription>
          </div>
          <Switch
            size="sm"
            checked={etlShouldFail}
            onCheckedChange={setEtlShouldFail}
            label="模拟 ETL 失败分支"
          />
        </CardHeader>
        <CardBody className="flex flex-wrap items-center gap-2.5">
          <Button
            size="sm"
            variant="secondary"
            leftIcon={<Bell className="h-3.5 w-3.5" />}
            onClick={() => toast.info("后台已检测到新的报价模板 v3.2")}
          >
            信息提示
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => toast.ok("排产表已同步至共享目录")}
          >
            成功提示
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => toast.warn("检测到 2 条重复工单号，已自动跳过")}
          >
            告警提示
          </Button>
          <Button
            size="sm"
            variant="danger"
            onClick={() => toast.error("数据库连接超时，请稍后重试")}
          >
            失败提示
          </Button>
          <span className="mx-1 h-4 w-px bg-border-subtle" aria-hidden="true" />
          <Button
            size="sm"
            variant="primary"
            leftIcon={<Play className="h-3.5 w-3.5" />}
            onClick={handleSimulateEtl}
          >
            模拟 ETL 导入（toast.promise）
          </Button>
        </CardBody>
      </Card>

      {/* CommandPalette 命令面板 */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>快捷命令面板（CommandPalette）</CardTitle>
            <CardDescription>
              全局监听 Ctrl+K / Cmd+K，支持模糊搜索展厅任意分区跳转或一键切换深浅主题。
            </CardDescription>
          </div>
          <Button
            size="sm"
            variant="primary"
            leftIcon={<CommandIcon className="h-3.5 w-3.5" />}
            onClick={onOpenCommandPalette}
          >
            打开命令面板
            <kbd className="ml-1 rounded border border-brand-tint-border bg-brand-down px-1.5 py-0.5 font-mono text-[10px] text-on-brand">
              Ctrl+K
            </kbd>
          </Button>
        </CardHeader>
        <CardBody className="text-xs text-text-dim">
          试着按 <kbd className="rounded border border-border bg-win px-1.5 py-0.5 text-text">Ctrl+K</kbd>{" "}
          后输入「宽表」「日志」「浅色」或「深色」，直接用回车执行。
        </CardBody>
      </Card>

      {/* Tooltip / Popover / DropdownMenu（右边缘防裁切翻转） */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>悬浮提示、气泡与下拉菜单（Tooltip / Popover / DropdownMenu）</CardTitle>
            <CardDescription>
              由 floating-ui 驱动自动定位与视口边缘防裁切翻转；下方最右侧菜单刻意贴近卡片右边缘以演示自动向左对齐。
            </CardDescription>
          </div>
        </CardHeader>
        <CardBody className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <Tooltip content="基于最近 30 天实际入库工时自动折算标准产能">
              <Button
                size="sm"
                variant="secondary"
                leftIcon={<HelpCircle className="h-3.5 w-3.5" />}
              >
                悬停看 Tooltip
              </Button>
            </Tooltip>

            <Popover
              ariaLabel="快速筛选说明"
              trigger={
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={<SlidersHorizontal className="h-3.5 w-3.5" />}
                >
                  打开 Popover
                </Button>
              }
            >
              {({ close }) => (
                <div className="w-60 space-y-2.5">
                  <div className="text-xs font-semibold text-text">导出格式偏好</div>
                  <p className="text-xs leading-relaxed text-text-dim">
                    默认导出含公式的 .xlsx 工作簿，若需上传 ERP 建议改为纯数值 CSV。
                  </p>
                  <div className="flex justify-end gap-2 pt-1">
                    <Button size="sm" variant="ghost" onClick={close}>
                      取消
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => {
                        toast.ok("已切换默认导出为 CSV");
                        close();
                      }}
                    >
                      应用
                    </Button>
                  </div>
                </div>
              )}
            </Popover>
          </div>

          {/* 贴近卡片右边缘触发器，验证 floating-ui 自动防裁切翻转 */}
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted">右边缘防裁切演示</span>
            <DropdownMenu
              placement="bottom-end"
              ariaLabel="工单更多操作"
              trigger={
                <IconButton
                  aria-label="展开工单操作菜单"
                  variant="secondary"
                  icon={<MoreHorizontal className="h-4 w-4" />}
                />
              }
              items={[
                { type: "label", id: "lbl-export", label: "工单操作" },
                {
                  id: "copy-id",
                  label: "复制工单编号",
                  icon: <Copy className="h-3.5 w-3.5" />,
                  shortcut: "Ctrl+C",
                  onSelect: () => toast.info("已复制 WO-2026-0401"),
                },
                {
                  id: "export-sheet",
                  label: "导出工艺路线表",
                  icon: <FileSpreadsheet className="h-3.5 w-3.5" />,
                  shortcut: "Ctrl+E",
                  onSelect: () => toast.ok("工艺路线表已生成"),
                },
                { type: "separator", id: "sep-1" },
                {
                  id: "delete-order",
                  label: "作废该工单",
                  tone: "error",
                  icon: <Trash2 className="h-3.5 w-3.5" />,
                  shortcut: "Del",
                  onSelect: () => toast.error("演示环境已阻止实际作废"),
                },
              ]}
            />
          </div>
        </CardBody>
      </Card>

      {/* Dialog 与 Drawer */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>模态对话框与侧边抽屉（Dialog / Drawer）</CardTitle>
            <CardDescription>
              内置焦点管理与 Escape / 遮罩关闭，关闭后自动归还触发焦点。
            </CardDescription>
          </div>
        </CardHeader>
        <CardBody className="flex flex-wrap items-center gap-3">
          <Button
            variant="secondary"
            leftIcon={<SquareStack className="h-3.5 w-3.5" />}
            onClick={() => setDialogOpen(true)}
          >
            打开确认 Dialog
          </Button>
          <Button
            variant="secondary"
            leftIcon={<PanelRightOpen className="h-3.5 w-3.5" />}
            onClick={() => setDrawerOpen(true)}
          >
            打开详情 Drawer
          </Button>
        </CardBody>
      </Card>

      <Dialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title="确认发布第 52 周排产计划？"
        description="发布后将立即同步至 6 条产线终端，并锁定关联 BOM 物料预占。"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialogOpen(false)}>
              取消
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setDialogOpen(false);
                toast.ok("第 52 周排产计划已发布");
              }}
            >
              确认发布
            </Button>
          </>
        }
      >
        <div className="space-y-2 rounded-lg border border-border-subtle bg-win p-3 text-xs text-text-dim">
          <div className="flex items-center justify-between">
            <span>涉及工单总数</span>
            <span className="font-mono font-semibold text-text">12 单</span>
          </div>
          <div className="flex items-center justify-between">
            <span>计划总产出</span>
            <span className="font-mono font-semibold text-text">18,650 件</span>
          </div>
          <div className="flex items-center justify-between">
            <span>齐套校验结论</span>
            <Badge tone="ok" size="sm">
              全部通过
            </Badge>
          </div>
        </div>
      </Dialog>

      <Drawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        title="工单详情 · WO-2026-0401"
        description="按 Escape 键或点击遮罩可随时关闭抽屉。"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDrawerOpen(false)}>
              关闭
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setDrawerOpen(false);
                toast.info("已标记工单 WO-2026-0401 为优先跟进");
              }}
            >
              标记优先跟进
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3 rounded-lg border border-border-subtle bg-win p-3">
            <div>
              <div className="text-muted">负责产线</div>
              <div className="mt-0.5 font-medium text-text">装配一号线</div>
            </div>
            <div>
              <div className="text-muted">产品型号</div>
              <div className="mt-0.5 font-mono font-medium text-text">M18-BLID2-CN</div>
            </div>
            <div>
              <div className="text-muted">计划件数</div>
              <div className="mt-0.5 font-mono font-medium text-text">2,400 件</div>
            </div>
            <div>
              <div className="text-muted">承诺交付日</div>
              <div className="mt-0.5 font-mono font-medium text-text">2026-12-28</div>
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="font-semibold text-text">最近同步记录</div>
            <p className="leading-relaxed text-text-dim">
              09:15 已从 ERP 拉取最新领料单并完成齐套确认，当前已完成首件抽检，预计明日 16:00 前全部入库。
            </p>
          </div>
        </div>
      </Drawer>
    </div>
  );
}
