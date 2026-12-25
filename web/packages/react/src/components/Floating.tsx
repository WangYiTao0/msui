import {
  cloneElement,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactElement,
  type ReactNode,
} from "react";
import {
  FloatingFocusManager,
  FloatingPortal,
  autoUpdate,
  flip,
  offset,
  safePolygon,
  shift,
  useClick,
  useDismiss,
  useFloating,
  useFocus,
  useHover,
  useInteractions,
  useListNavigation,
  useMergeRefs,
  useRole,
  type Placement,
} from "@floating-ui/react";
import { cn } from "../utils/cn";

/* ============================================================================
 * Tooltip
 * ============================================================================ */

export interface TooltipProps {
  /** 提示内容 */
  content: ReactNode;
  /** 触发元素（单个合法 ReactElement） */
  children: ReactElement<Record<string, unknown>>;
  /** 弹出方向，默认 top */
  placement?: Placement;
  /** 悬停延时（ms），默认 200 */
  delay?: number;
  /** 禁用提示 */
  disabled?: boolean;
  /** 自定义浮层样式 */
  className?: string;
}

export function Tooltip({
  content,
  children,
  placement = "top",
  delay = 200,
  disabled = false,
  className,
}: TooltipProps) {
  const [open, setOpen] = useState(false);

  const { refs, floatingStyles, context } = useFloating({
    open: disabled ? false : open,
    onOpenChange: setOpen,
    placement,
    whileElementsMounted: autoUpdate,
    middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 })],
  });

  const hover = useHover(context, {
    enabled: !disabled,
    delay: { open: delay, close: 0 },
    move: false,
    handleClose: safePolygon(),
  });
  const focus = useFocus(context, { enabled: !disabled });
  const dismiss = useDismiss(context);
  const role = useRole(context, { role: "tooltip" });

  const { getReferenceProps, getFloatingProps } = useInteractions([
    hover,
    focus,
    dismiss,
    role,
  ]);

  const childRef = (children as unknown as { ref?: React.Ref<HTMLElement> }).ref;
  const mergedRef = useMergeRefs([refs.setReference, childRef]);

  const trigger = isValidElement(children)
    ? cloneElement(
        children,
        getReferenceProps({
          ...children.props,
          ref: mergedRef,
        }),
      )
    : children;

  return (
    <>
      {trigger}
      {!disabled && open ? (
        <FloatingPortal>
          <div
            ref={refs.setFloating}
            style={{
              ...floatingStyles,
              boxShadow: "var(--card-inner-glow), 0 8px 24px var(--shadow-pop)",
            }}
            className={cn(
              "z-50 max-w-[260px] rounded-md border border-border bg-card px-2.5 py-1.5 text-xs leading-snug text-text",
              className,
            )}
            {...getFloatingProps()}
          >
            {content}
          </div>
        </FloatingPortal>
      ) : null}
    </>
  );
}

/* ============================================================================
 * Popover
 * ============================================================================ */

export interface PopoverProps {
  /** 触发元素 */
  trigger: ReactElement<Record<string, unknown>>;
  /** 弹层内容，支持 render-prop 接收 close() */
  children: ReactNode | ((ctx: { close: () => void }) => ReactNode);
  /** 受控打开状态 */
  open?: boolean;
  /** 非受控默认打开状态 */
  defaultOpen?: boolean;
  /** 打开状态变更回调 */
  onOpenChange?: (open: boolean) => void;
  /** 弹出方向，默认 bottom-start */
  placement?: Placement;
  /** 焦点管理是否为模态，默认 false */
  modal?: boolean;
  /** 弹层无障碍标签 */
  ariaLabel?: string;
  /** 自定义浮层样式 */
  className?: string;
}

export function Popover({
  trigger,
  children,
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  placement = "bottom-start",
  modal = false,
  ariaLabel,
  className,
}: PopoverProps) {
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

  const { refs, floatingStyles, context } = useFloating({
    open: isOpen,
    onOpenChange: setOpen,
    placement,
    whileElementsMounted: autoUpdate,
    middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 })],
  });

  const click = useClick(context);
  const dismiss = useDismiss(context);
  const role = useRole(context, { role: "dialog" });

  const { getReferenceProps, getFloatingProps } = useInteractions([
    click,
    dismiss,
    role,
  ]);

  const triggerRef = (trigger as unknown as { ref?: React.Ref<HTMLElement> }).ref;
  const mergedRef = useMergeRefs([refs.setReference, triggerRef]);

  const renderedTrigger = isValidElement(trigger)
    ? cloneElement(
        trigger,
        getReferenceProps({
          ...trigger.props,
          ref: mergedRef,
          "aria-expanded": isOpen,
          "aria-haspopup": "dialog",
        }),
      )
    : trigger;

  const close = useCallback(() => setOpen(false), [setOpen]);

  return (
    <>
      {renderedTrigger}
      {isOpen ? (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={modal}>
            <div
              ref={refs.setFloating}
              style={{
                ...floatingStyles,
                boxShadow: "var(--card-inner-glow), 0 12px 32px var(--shadow-pop)",
              }}
              aria-label={ariaLabel}
              className={cn(
                "z-50 min-w-[200px] rounded-lg border border-border bg-card p-3 text-sm text-text outline-none",
                className,
              )}
              {...getFloatingProps()}
            >
              {typeof children === "function" ? children({ close }) : children}
            </div>
          </FloatingFocusManager>
        </FloatingPortal>
      ) : null}
    </>
  );
}

/* ============================================================================
 * DropdownMenu
 * ============================================================================ */

export interface DropdownMenuActionItem {
  type?: "item";
  id: string;
  label: string;
  group?: string;
  icon?: ReactNode;
  shortcut?: string;
  tone?: "default" | "error";
  disabled?: boolean;
  onSelect?: () => void;
}

export interface DropdownMenuSeparatorItem {
  type: "separator";
  id?: string;
}

export interface DropdownMenuLabelItem {
  type: "label";
  id?: string;
  label: string;
}

export type DropdownMenuItem =
  | DropdownMenuActionItem
  | DropdownMenuSeparatorItem
  | DropdownMenuLabelItem;

interface DropdownMenuContextValue {
  close: () => void;
}

const DropdownMenuContext = createContext<DropdownMenuContextValue | null>(null);

export interface DropdownMenuProps {
  /** 触发按钮元素 */
  trigger: ReactElement<Record<string, unknown>>;
  /** 数据驱动菜单项 */
  items?: DropdownMenuItem[];
  /** 子项驱动菜单内容 */
  children?: ReactNode;
  /** 受控打开状态 */
  open?: boolean;
  /** 非受控默认打开状态 */
  defaultOpen?: boolean;
  /** 打开状态变更回调 */
  onOpenChange?: (open: boolean) => void;
  /** 弹出方向，默认 bottom-start */
  placement?: Placement;
  /** 菜单无障碍标签 */
  ariaLabel?: string;
  /** 自定义菜单浮层样式 */
  className?: string;
}

export function DropdownMenu({
  trigger,
  items,
  children,
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  placement = "bottom-start",
  ariaLabel = "操作菜单",
  className,
}: DropdownMenuProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const listRef = useRef<Array<HTMLButtonElement | null>>([]);

  const isControlled = controlledOpen !== undefined;
  const isOpen = isControlled ? controlledOpen : uncontrolledOpen;

  const setOpen = useCallback(
    (next: boolean) => {
      if (!isControlled) {
        setUncontrolledOpen(next);
      }
      if (!next) {
        setActiveIndex(null);
      }
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange],
  );

  const { refs, floatingStyles, context } = useFloating({
    open: isOpen,
    onOpenChange: setOpen,
    placement,
    whileElementsMounted: autoUpdate,
    middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 })],
  });

  const click = useClick(context);
  const dismiss = useDismiss(context);
  const role = useRole(context, { role: "menu" });
  const listNav = useListNavigation(context, {
    listRef,
    activeIndex,
    onNavigate: setActiveIndex,
    loop: true,
  });

  const { getReferenceProps, getFloatingProps, getItemProps } = useInteractions([
    click,
    dismiss,
    role,
    listNav,
  ]);

  const triggerRef = (trigger as unknown as { ref?: React.Ref<HTMLElement> }).ref;
  const mergedRef = useMergeRefs([refs.setReference, triggerRef]);

  const renderedTrigger = isValidElement(trigger)
    ? cloneElement(
        trigger,
        getReferenceProps({
          ...trigger.props,
          ref: mergedRef,
          "aria-expanded": isOpen,
          "aria-haspopup": "menu",
        }),
      )
    : trigger;

  const close = useCallback(() => setOpen(false), [setOpen]);

  let actionIndex = -1;

  return (
    <>
      {renderedTrigger}
      {isOpen ? (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false}>
            <div
              ref={refs.setFloating}
              style={{
                ...floatingStyles,
                boxShadow: "var(--card-inner-glow), 0 12px 32px var(--shadow-pop)",
              }}
              aria-label={ariaLabel}
              className={cn(
                "z-50 min-w-[180px] rounded-lg border border-border bg-card p-1 text-sm text-text outline-none",
                className,
              )}
              {...getFloatingProps()}
            >
              <DropdownMenuContext.Provider value={{ close }}>
                {items
                  ? items.map((entry, idx) => {
                      if (entry.type === "separator") {
                        return (
                          <DropdownMenuSeparator key={entry.id ?? `sep-${idx}`} />
                        );
                      }
                      if (entry.type === "label") {
                        return (
                          <DropdownMenuLabel key={entry.id ?? `lbl-${idx}`}>
                            {entry.label}
                          </DropdownMenuLabel>
                        );
                      }
                      actionIndex += 1;
                      const currentIndex = actionIndex;
                      const isActive = activeIndex === currentIndex;
                      return (
                        <button
                          key={entry.id}
                          ref={(node) => {
                            listRef.current[currentIndex] = node;
                          }}
                          type="button"
                          role="menuitem"
                          tabIndex={isActive ? 0 : -1}
                          disabled={entry.disabled}
                          className={cn(
                            "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors outline-none",
                            entry.tone === "error"
                              ? "text-error hover:bg-error-bg focus:bg-error-bg"
                              : "text-text hover:bg-row-selected focus:bg-row-selected",
                            isActive &&
                              (entry.tone === "error"
                                ? "bg-error-bg"
                                : "bg-row-selected"),
                            entry.disabled && "pointer-events-none opacity-45",
                          )}
                          {...getItemProps({
                            onClick() {
                              if (entry.disabled) return;
                              entry.onSelect?.();
                              close();
                            },
                          })}
                        >
                          {entry.icon ? (
                            <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                              {entry.icon}
                            </span>
                          ) : null}
                          <span className="min-w-0 flex-1 truncate">{entry.label}</span>
                          {entry.shortcut ? (
                            <kbd className="ml-2 font-mono text-[11px] text-muted">
                              {entry.shortcut}
                            </kbd>
                          ) : null}
                        </button>
                      );
                    })
                  : null}
                {children}
              </DropdownMenuContext.Provider>
            </div>
          </FloatingFocusManager>
        </FloatingPortal>
      ) : null}
    </>
  );
}

export interface DropdownMenuItemButtonProps
  extends Omit<HTMLAttributes<HTMLButtonElement>, "onSelect"> {
  icon?: ReactNode;
  shortcut?: string;
  tone?: "default" | "error";
  disabled?: boolean;
  onSelect?: () => void;
}

export function DropdownMenuItemButton({
  icon,
  shortcut,
  tone = "default",
  disabled = false,
  onSelect,
  onClick,
  children,
  className,
  ...rest
}: DropdownMenuItemButtonProps) {
  const ctx = useContext(DropdownMenuContext);

  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={(event) => {
        if (disabled) return;
        onClick?.(event);
        onSelect?.();
        ctx?.close();
      }}
      className={cn(
        "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors outline-none",
        tone === "error"
          ? "text-error hover:bg-error-bg focus:bg-error-bg"
          : "text-text hover:bg-row-selected focus:bg-row-selected",
        disabled && "pointer-events-none opacity-45",
        className,
      )}
      {...rest}
    >
      {icon ? (
        <span className="flex h-4 w-4 shrink-0 items-center justify-center">{icon}</span>
      ) : null}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {shortcut ? (
        <kbd className="ml-2 font-mono text-[11px] text-muted">{shortcut}</kbd>
      ) : null}
    </button>
  );
}

export function DropdownMenuSeparator({ className }: { className?: string }) {
  return (
    <div role="separator" className={cn("my-1 h-px bg-border-subtle", className)} />
  );
}

export function DropdownMenuLabel({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "px-2.5 py-1 text-xs font-medium text-muted select-none",
        className,
      )}
    >
      {children}
    </div>
  );
}
