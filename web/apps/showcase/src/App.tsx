import {
  Activity,
  Command as CommandIcon,
  FolderUp,
  FormInput,
  Layers,
  LayoutGrid,
  Menu,
  Minus,
  Monitor,
  Moon,
  Plus,
  RotateCcw,
  Sun,
  Table2,
  Terminal,
  X,
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import {
  Badge,
  Button,
  CommandPalette,
  IconButton,
  MSUI_REACT_VERSION,
  MsuiProvider,
  Toaster,
  cn,
  toast,
  useMsuiTheme,
  useMsuiZoom,
  type CommandItem,
  type ThemePreference,
} from "@msui/react";
import { FeedbackSection } from "./sections/FeedbackSection";
import { FormSection } from "./sections/FormSection";
import { InteractiveSection } from "./sections/InteractiveSection";
import { OverviewSection } from "./sections/OverviewSection";
import { OverlaySection } from "./sections/OverlaySection";
import { RuntimeSection } from "./sections/RuntimeSection";
import { TableSection } from "./sections/TableSection";

export type ShowcaseSectionId =
  | "overview"
  | "forms"
  | "overlays"
  | "table"
  | "interactive"
  | "runtime"
  | "feedback";

export interface ShowcaseSectionMeta {
  id: ShowcaseSectionId;
  title: string;
  shortTitle: string;
  description: string;
  icon: ReactNode;
}

export const SHOWCASE_SECTIONS: ShowcaseSectionMeta[] = [
  {
    id: "overview",
    title: "概览与读数",
    shortTitle: "概览与读数",
    description: "StatCard、NumberTicker、Badge、StatusDot、Notice 与 SlidingTabs。",
    icon: <Activity className="h-4 w-4" />,
  },
  {
    id: "forms",
    title: "基础与表单",
    shortTitle: "基础与表单",
    description: "Button、IconButton、Field、Input、Select、Textarea、Switch 与 Checkbox。",
    icon: <FormInput className="h-4 w-4" />,
  },
  {
    id: "overlays",
    title: "弹窗与浮层",
    shortTitle: "弹窗与浮层",
    description: "Toast、CommandPalette、Tooltip、Popover、DropdownMenu、Dialog 与 Drawer。",
    icon: <Layers className="h-4 w-4" />,
  },
  {
    id: "table",
    title: "业务宽表",
    shortTitle: "业务宽表",
    description: "DataTable 排产工单排序、搜索、多选、粘性表头与紧凑密度。",
    icon: <Table2 className="h-4 w-4" />,
  },
  {
    id: "interactive",
    title: "文件·日期·排序",
    shortTitle: "文件·日期·排序",
    description: "FileDropzone 原生路径回填、DatePicker、DateRangePicker 与 SortableList。",
    icon: <FolderUp className="h-4 w-4" />,
  },
  {
    id: "runtime",
    title: "运行日志与运行时",
    shortTitle: "运行日志与运行时",
    description: "useBridge、useMsuiTheme、useMsuiZoom 与 RunLogViewer 两层折叠日志。",
    icon: <Terminal className="h-4 w-4" />,
  },
  {
    id: "feedback",
    title: "空态与骨架屏",
    shortTitle: "空态与骨架屏",
    description: "Skeleton 骨架占位与 EmptyState 空态引导三态切换。",
    icon: <LayoutGrid className="h-4 w-4" />,
  },
];

const THEME_OPTIONS: Array<{ value: ThemePreference; label: string; icon: ReactNode }> = [
  { value: "system", label: "跟随系统", icon: <Monitor className="h-3.5 w-3.5" /> },
  { value: "dark", label: "深色", icon: <Moon className="h-3.5 w-3.5" /> },
  { value: "light", label: "浅色", icon: <Sun className="h-3.5 w-3.5" /> },
];

const SHOWCASE_MOCK_HANDLERS = {
  ping: async () => ({
    ok: true,
    host: "Showcase Mock Bridge",
    ts: new Date().toISOString(),
  }),
};

function ShowcaseShell() {
  const [activeId, setActiveId] = useState<ShowcaseSectionId>("overview");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const theme = useMsuiTheme();
  const zoom = useMsuiZoom();

  const currentSection =
    SHOWCASE_SECTIONS.find((section) => section.id === activeId) ?? SHOWCASE_SECTIONS[0]!;

  const selectSection = (id: ShowcaseSectionId) => {
    setActiveId(id);
    setMobileNavOpen(false);
  };

  const commandItems = useMemo<CommandItem[]>(
    () => [
      ...SHOWCASE_SECTIONS.map((section) => ({
        id: `nav-${section.id}`,
        label: `前往：${section.title}`,
        group: "展厅分区",
        keywords: [section.id, section.description],
        icon: section.icon,
        onSelect: () => selectSection(section.id),
      })),
      {
        id: "theme-dark",
        label: "切换到深色主题",
        group: "外观与缩放",
        keywords: ["dark", "theme", "深色", "夜间"],
        icon: <Moon className="h-3.5 w-3.5" />,
        onSelect: () => {
          theme.setPreference("dark");
          toast.info("已切换为深色主题");
        },
      },
      {
        id: "theme-light",
        label: "切换到浅色主题",
        group: "外观与缩放",
        keywords: ["light", "theme", "浅色", "日间"],
        icon: <Sun className="h-3.5 w-3.5" />,
        onSelect: () => {
          theme.setPreference("light");
          toast.info("已切换为浅色主题");
        },
      },
      {
        id: "theme-system",
        label: "主题跟随系统",
        group: "外观与缩放",
        keywords: ["system", "auto", "跟随系统"],
        icon: <Monitor className="h-3.5 w-3.5" />,
        onSelect: () => {
          theme.setPreference("system");
          toast.info("主题已设为跟随系统");
        },
      },
      {
        id: "zoom-reset",
        label: "重置界面缩放（100%）",
        group: "外观与缩放",
        keywords: ["zoom", "reset", "缩放"],
        icon: <RotateCcw className="h-3.5 w-3.5" />,
        onSelect: () => {
          zoom.resetZoom({ showToast: true });
        },
      },
    ],
    [theme, zoom],
  );

  const renderSection = () => {
    switch (activeId) {
      case "overview":
        return <OverviewSection />;
      case "forms":
        return <FormSection />;
      case "overlays":
        return <OverlaySection onOpenCommandPalette={() => setPaletteOpen(true)} />;
      case "table":
        return <TableSection />;
      case "interactive":
        return <InteractiveSection />;
      case "runtime":
        return <RuntimeSection />;
      case "feedback":
        return <FeedbackSection />;
    }
  };

  return (
    <div className="flex min-h-screen bg-win text-text">
      {/* 左侧固定导航栏（桌面端 220px） */}
      <aside className="hidden w-[220px] shrink-0 flex-col border-r border-border-subtle bg-side lg:flex">
        <div className="flex h-14 items-center justify-between border-b border-border-subtle px-4">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-brand" aria-hidden="true" />
            <span className="text-sm font-semibold tracking-tight text-text">msui React</span>
          </div>
          <Badge tone="info" size="sm">
            v{MSUI_REACT_VERSION}
          </Badge>
        </div>

        <nav aria-label="展厅分区导航" className="flex-1 space-y-1 p-2.5">
          {SHOWCASE_SECTIONS.map((section) => {
            const isActive = section.id === activeId;
            return (
              <button
                key={section.id}
                type="button"
                aria-current={isActive ? "page" : undefined}
                onClick={() => selectSection(section.id)}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors",
                  isActive
                    ? "bg-brand-tint font-semibold text-text border border-brand-tint-border"
                    : "border border-transparent text-text-dim hover:bg-wash hover:text-text",
                )}
              >
                <span className={cn("shrink-0", isActive ? "text-brand" : "text-muted")}>
                  {section.icon}
                </span>
                <span className="truncate">{section.shortTitle}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-border-subtle px-4 py-3 text-[11px] leading-relaxed text-muted">
          零字面色值 · 唯一配色真源来自 <code className="text-text-dim">tokens.css</code>
        </div>
      </aside>

      {/* 右侧主舞台 */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* 顶部精简工具栏 */}
        <header className="sticky top-0 z-30 flex min-h-14 items-center justify-between gap-2 border-b border-border-subtle bg-win px-3 py-2 sm:gap-3 sm:px-4 sm:py-2.5 lg:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <IconButton
              aria-label={mobileNavOpen ? "收起分区菜单" : "展开分区菜单"}
              variant="ghost"
              size="sm"
              className="shrink-0 lg:hidden"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              icon={mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            />
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold tracking-tight text-text">
                {currentSection.title}
              </h1>
              <p className="hidden truncate text-xs text-text-dim sm:block">
                {currentSection.description}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* 快捷命令面板按钮（窄屏紧凑图标） */}
            <IconButton
              aria-label="打开命令面板"
              size="sm"
              variant="secondary"
              className="sm:hidden"
              onClick={() => setPaletteOpen(true)}
              icon={<CommandIcon className="h-3.5 w-3.5 text-muted" />}
            />
            <Button
              size="sm"
              variant="secondary"
              className="hidden sm:inline-flex"
              leftIcon={<CommandIcon className="h-3.5 w-3.5 text-muted" />}
              onClick={() => setPaletteOpen(true)}
            >
              <span>命令面板</span>
              <kbd className="ml-1 rounded border border-border bg-win px-1 py-0.5 font-mono text-[10px] text-muted">
                Ctrl+K
              </kbd>
            </Button>

            {/* 缩放控件（桌面端显示） */}
            <div
              role="group"
              aria-label="界面缩放控制"
              className="hidden items-center rounded-lg border border-border-subtle bg-card p-0.5 sm:inline-flex"
            >
              <IconButton
                aria-label="缩小界面"
                size="sm"
                variant="ghost"
                disabled={!zoom.canZoomOut}
                onClick={() => zoom.zoomOut({ showToast: true })}
                icon={<Minus className="h-3.5 w-3.5" />}
              />
              <span className="min-w-[46px] px-1 text-center font-mono text-xs tabular-nums text-text">
                {zoom.percent}%
              </span>
              <IconButton
                aria-label="放大界面"
                size="sm"
                variant="ghost"
                disabled={!zoom.canZoomIn}
                onClick={() => zoom.zoomIn({ showToast: true })}
                icon={<Plus className="h-3.5 w-3.5" />}
              />
              <IconButton
                aria-label="重置缩放"
                size="sm"
                variant="ghost"
                disabled={zoom.isDefault}
                onClick={() => zoom.resetZoom({ showToast: true })}
                icon={<RotateCcw className="h-3 w-3" />}
              />
            </div>

            {/* 深浅主题切换 */}
            <div
              role="group"
              aria-label="主题切换"
              className="inline-flex items-center rounded-lg border border-border-subtle bg-card p-0.5"
            >
              {THEME_OPTIONS.map((opt) => {
                const selected = theme.preference === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-label={opt.label}
                    aria-pressed={selected}
                    onClick={() => theme.setPreference(opt.value)}
                    className={cn(
                      "inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-1.5 text-xs font-medium transition-colors sm:px-2",
                      selected
                        ? "msui-surface-seg-thumb text-text"
                        : "text-text-dim hover:text-text",
                    )}
                  >
                    {opt.icon}
                    <span className="hidden sm:inline">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </header>

        {/* 窄屏折叠导航 */}
        {mobileNavOpen ? (
          <nav
            aria-label="移动端展厅分区导航"
            className="flex flex-wrap gap-1.5 border-b border-border-subtle bg-side px-4 py-2.5 lg:hidden"
          >
            {SHOWCASE_SECTIONS.map((section) => {
              const isActive = section.id === activeId;
              return (
                <button
                  key={section.id}
                  type="button"
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => selectSection(section.id)}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs",
                    isActive
                      ? "bg-brand-tint font-semibold text-text border border-brand-tint-border"
                      : "border border-border-subtle bg-card text-text-dim",
                  )}
                >
                  {section.icon}
                  <span>{section.shortTitle}</span>
                </button>
              );
            })}
          </nav>
        ) : null}

        {/* 主内容区 */}
        <main
          data-showcase-section={activeId}
          className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 lg:px-8"
        >
          {renderSection()}
        </main>
      </div>

      <Toaster />
      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        items={commandItems}
        placeholder="搜索展厅分区、切换深浅主题或重置缩放…"
        label="msui React 展厅快捷命令"
      />
    </div>
  );
}

export function App() {
  return (
    <MsuiProvider
      bridgeOptions={{ mockHandlers: SHOWCASE_MOCK_HANDLERS }}
      themeOptions={{ storageKey: "msui.showcase.theme", defaultPreference: "dark" }}
      zoomOptions={{ storageKey: "msui.showcase.zoom" }}
    >
      <ShowcaseShell />
    </MsuiProvider>
  );
}
