import { X } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  type ComponentPropsWithRef,
  type MouseEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import type { Size } from "../types";
import { cn } from "../utils/cn";

export type DrawerSide = "right" | "left";

export interface DrawerProps extends Omit<ComponentPropsWithRef<"div">, "title"> {
  /** 受控显示状态 */
  open: boolean;
  /** 状态变更回调 */
  onOpenChange: (open: boolean) => void;
  /** 滑出方向：right（默认）或 left */
  side?: DrawerSide;
  /** 抽屉标题 */
  title?: ReactNode;
  /** 抽屉说明 */
  description?: ReactNode;
  /** 底部操作栏 */
  footer?: ReactNode;
  /** 宽度档位（md 默认对齐 --drawer-width） */
  size?: Size;
  /** 点击半透明遮罩是否关闭（默认 true） */
  closeOnBackdrop?: boolean;
  /** 按下 Escape 是否关闭（默认 true） */
  closeOnEscape?: boolean;
  /** 是否展示右上角关闭按钮（默认 true） */
  showCloseButton?: boolean;
}

const DRAWER_SIZE_CLASSES: Record<Size, string> = {
  sm: "w-[min(340px,100vw)]",
  md: "w-[min(var(--drawer-width),100vw)]",
  lg: "w-[min(560px,100vw)]",
};

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

export function Drawer({
  open,
  onOpenChange,
  side = "right",
  title,
  description,
  footer,
  size = "md",
  closeOnBackdrop = true,
  closeOnEscape = true,
  showCloseButton = true,
  className,
  children,
  ref,
  ...rest
}: DrawerProps) {
  const baseId = useId();
  const titleId = title ? `${baseId}-title` : undefined;
  const descriptionId = description ? `${baseId}-desc` : undefined;

  const panelRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  const setPanelRef = (node: HTMLDivElement | null) => {
    panelRef.current = node;
    if (typeof ref === "function") {
      ref(node);
    } else if (ref && "current" in ref) {
      ref.current = node;
    }
  };

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const panel = panelRef.current;
    if (panel) {
      const focusable = panel.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      (focusable ?? panel).focus();
    }

    return () => {
      const prev = previousFocusRef.current;
      if (prev && prev.isConnected) {
        prev.focus();
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && closeOnEscape) {
        event.stopPropagation();
        onOpenChangeRef.current(false);
        return;
      }

      if (event.key === "Tab" && panelRef.current) {
        const focusables = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        ).filter((el) => el.tabIndex !== -1);

        if (focusables.length === 0) {
          event.preventDefault();
          panelRef.current.focus();
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, closeOnEscape]);

  if (!open || typeof document === "undefined") {
    return null;
  }

  const handleBackdropClick = (event: MouseEvent<HTMLDivElement>) => {
    if (closeOnBackdrop && event.target === event.currentTarget) {
      onOpenChange(false);
    }
  };

  return createPortal(
    <div
      data-msui-backdrop="true"
      onClick={handleBackdropClick}
      className={cn(
        "fixed inset-0 z-50 flex bg-scrim",
        side === "right" ? "justify-end" : "justify-start",
      )}
    >
      <div
        ref={setPanelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId ?? rest["aria-labelledby"]}
        aria-describedby={descriptionId ?? rest["aria-describedby"]}
        tabIndex={-1}
        style={{
          boxShadow: "var(--card-inner-glow), var(--card-hover-shadow)",
        }}
        className={cn(
          "animate-fade-in relative flex h-full max-w-full flex-col bg-card text-text outline-none",
          side === "right" ? "border-l border-border" : "border-r border-border",
          DRAWER_SIZE_CLASSES[size],
          className,
        )}
        {...rest}
      >
        {title || description || showCloseButton ? (
          <div className="flex items-start justify-between gap-3 border-b border-border-subtle px-5 py-4">
            <div className="min-w-0 flex-1">
              {title ? (
                <h2
                  id={titleId}
                  className="text-[15px] font-semibold leading-snug tracking-[-0.015em] text-text"
                >
                  {title}
                </h2>
              ) : null}
              {description ? (
                <p id={descriptionId} className="mt-1 text-xs leading-relaxed text-text-dim">
                  {description}
                </p>
              ) : null}
            </div>
            {showCloseButton ? (
              <button
                type="button"
                aria-label="关闭"
                onClick={() => onOpenChange(false)}
                className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[7px] text-muted transition-colors hover:bg-wash hover:text-text focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="flex-1 overflow-y-auto px-5 py-4 text-[13px] text-text-dim">{children}</div>

        {footer ? (
          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-border-subtle px-5 py-3.5">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
