import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { Command } from "cmdk";
import { CornerDownLeft, Search, X } from "lucide-react";
import { cn } from "../utils/cn";

export interface CommandItem {
  id: string;
  label: string;
  group?: string;
  keywords?: string[];
  shortcut?: string;
  icon?: ReactNode;
  disabled?: boolean;
  onSelect?: (item: CommandItem) => void;
}

export interface CommandPaletteProps {
  /** 受控打开状态 */
  open?: boolean;
  /** 非受控默认打开状态 */
  defaultOpen?: boolean;
  /** 打开状态变更回调 */
  onOpenChange?: (open: boolean) => void;
  /** 是否监听全局 Ctrl+K / Cmd+K 快捷键，默认 true */
  shortcut?: boolean;
  /** 数据驱动命令清单 */
  items?: CommandItem[];
  /** 选中任意命令时触发 */
  onSelectItem?: (item: CommandItem) => void;
  /** 选中后是否自动关闭，默认 true */
  closeOnSelect?: boolean;
  /** 搜索框占位文本 */
  placeholder?: string;
  /** 无匹配结果时的空状态文案 */
  emptyText?: ReactNode;
  /** 弹窗无障碍标题 */
  label?: string;
  /** 是否展示底部快捷键提示栏，默认 true */
  showFooter?: boolean;
  /** 高级定制：自定义子内容（与 items 互补） */
  children?: ReactNode;
  /** 外层弹窗容器样式覆盖 */
  className?: string;
}

export function CommandRoot({
  className,
  ...props
}: ComponentProps<typeof Command>) {
  return (
    <Command
      className={cn(
        "flex h-full w-full flex-col overflow-hidden rounded-xl bg-card text-text",
        className,
      )}
      {...props}
    />
  );
}

export function CommandInput({
  className,
  ...props
}: ComponentProps<typeof Command.Input>) {
  return (
    <Command.Input
      className={cn(
        "h-11 w-full bg-transparent text-sm text-text outline-none placeholder:text-muted disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export function CommandList({
  className,
  ...props
}: ComponentProps<typeof Command.List>) {
  return (
    <Command.List
      className={cn(
        "max-h-[min(360px,55vh)] overflow-y-auto overscroll-contain scroll-pb-2.5 p-1.5 pb-2.5",
        className,
      )}
      {...props}
    />
  );
}

export function CommandEmpty({
  className,
  ...props
}: ComponentProps<typeof Command.Empty>) {
  return (
    <Command.Empty
      className={cn("py-8 text-center text-sm text-muted", className)}
      {...props}
    />
  );
}

export function CommandGroup({
  className,
  ...props
}: ComponentProps<typeof Command.Group>) {
  return (
    <Command.Group
      className={cn(
        "overflow-hidden py-1 text-text [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted",
        className,
      )}
      {...props}
    />
  );
}

export function CommandSeparator({
  className,
  ...props
}: ComponentProps<typeof Command.Separator>) {
  return (
    <Command.Separator
      className={cn("my-1 h-px bg-border-subtle", className)}
      {...props}
    />
  );
}

export function CommandItemPrimitive({
  className,
  ...props
}: ComponentProps<typeof Command.Item>) {
  return (
    <Command.Item
      className={cn(
        "relative flex cursor-pointer select-none items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-text outline-none transition-colors",
        "data-[selected=true]:bg-row-selected data-[selected=true]:text-text",
        "data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-45",
        className,
      )}
      {...props}
    />
  );
}

/**
 * 全局命令面板（基于 cmdk）。
 * 默认监听 Ctrl+K / Cmd+K，支持数据驱动 items 与组合原语扩展。
 */
export function CommandPalette({
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  shortcut = true,
  items = [],
  onSelectItem,
  closeOnSelect = true,
  placeholder = "输入命令或关键字搜索…",
  emptyText = "未找到匹配命令",
  label = "命令面板",
  showFooter = true,
  children,
  className,
}: CommandPaletteProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const isControlled = controlledOpen !== undefined;
  const isOpen = isControlled ? controlledOpen : uncontrolledOpen;

  const setOpen = useCallback(
    (next: boolean) => {
      if (!isControlled) {
        setUncontrolledOpen(next);
      }
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange],
  );

  useEffect(() => {
    if (!shortcut) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(!isOpen);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [shortcut, isOpen, setOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, setOpen]);

  const groupedItems = useMemo(() => {
    const map = new Map<string, CommandItem[]>();
    for (const item of items) {
      const groupName = item.group ?? "";
      const list = map.get(groupName);
      if (list) {
        list.push(item);
      } else {
        map.set(groupName, [item]);
      }
    }
    return [...map.entries()];
  }, [items]);

  const handleSelect = useCallback(
    (item: CommandItem) => {
      if (item.disabled) return;
      item.onSelect?.(item);
      onSelectItem?.(item);
      if (closeOnSelect) {
        setOpen(false);
      }
    },
    [closeOnSelect, onSelectItem, setOpen],
  );

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-scrim px-4 pt-[14vh]"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          setOpen(false);
        }
      }}
    >
      <div
        className={cn(
          "w-full max-w-[540px] overflow-hidden rounded-xl border border-border bg-card text-text",
          className,
        )}
        style={{
          boxShadow: "var(--card-inner-glow), 0 18px 48px var(--shadow-pop)",
        }}
      >
        <CommandRoot label={label} loop>
          <div className="flex items-center gap-2 border-b border-border-subtle px-3">
            <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
            <CommandInput placeholder={placeholder} autoFocus />
            <button
              type="button"
              aria-label="关闭命令面板"
              onClick={() => setOpen(false)}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-wash hover:text-text"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <CommandList>
            <CommandEmpty>{emptyText}</CommandEmpty>

            {groupedItems.map(([groupName, groupItems], groupIndex) => {
              const renderedItems = groupItems.map((item) => (
                <CommandItemPrimitive
                  key={item.id}
                  value={`${item.label} ${item.id}`}
                  keywords={item.keywords}
                  disabled={item.disabled}
                  onSelect={() => handleSelect(item)}
                >
                  {item.icon ? (
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center text-text-dim">
                      {item.icon}
                    </span>
                  ) : null}
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {item.shortcut ? (
                    <kbd className="rounded border border-border-subtle bg-side px-1.5 py-0.5 font-mono text-[11px] text-muted">
                      {item.shortcut}
                    </kbd>
                  ) : null}
                </CommandItemPrimitive>
              ));

              if (!groupName) {
                return (
                  <CommandGroup key={`__ungrouped_${groupIndex}`}>
                    {renderedItems}
                  </CommandGroup>
                );
              }

              return (
                <CommandGroup key={groupName} heading={groupName}>
                  {renderedItems}
                </CommandGroup>
              );
            })}

            {children}
          </CommandList>

          {showFooter ? (
            <div className="flex items-center justify-between border-t border-border-subtle bg-side px-3 py-2 text-[11px] text-muted">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <kbd className="rounded border border-border-subtle bg-card px-1 py-0.5 font-mono">
                    ↑↓
                  </kbd>
                  切换
                </span>
                <span className="inline-flex items-center gap-1">
                  <kbd className="inline-flex items-center rounded border border-border-subtle bg-card px-1 py-0.5 font-mono">
                    <CornerDownLeft className="h-3 w-3" aria-hidden="true" />
                  </kbd>
                  执行
                </span>
              </div>
              <span className="inline-flex items-center gap-1">
                <kbd className="rounded border border-border-subtle bg-card px-1 py-0.5 font-mono">
                  Esc
                </kbd>
                关闭
              </span>
            </div>
          ) : null}
        </CommandRoot>
      </div>
    </div>
  );
}
