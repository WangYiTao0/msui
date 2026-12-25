import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, Loader2, XCircle } from "lucide-react";
import {
  Toaster as SonnerToaster,
  toast as sonnerToast,
  type ExternalToast,
  type ToasterProps as SonnerToasterProps,
} from "sonner";
import type { EffectiveTheme } from "../types";
import { cn } from "../utils/cn";

export type ToastOptions = ExternalToast;

export interface ToastPromiseMessages<TData = unknown> {
  loading: ReactNode;
  success: ReactNode | ((data: TData) => ReactNode);
  error: ReactNode | ((error: unknown) => ReactNode);
  description?: ReactNode | ((data: TData) => ReactNode);
  finally?: () => void | Promise<void>;
}

export interface ToasterProps extends Omit<SonnerToasterProps, "theme"> {
  /** 显式指定主题；默认自动跟随 document.documentElement.dataset.theme */
  theme?: EffectiveTheme | "system";
}

function readDocumentTheme(): EffectiveTheme {
  if (typeof document === "undefined") {
    return "dark";
  }
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

function useDocumentTheme(): EffectiveTheme {
  const [theme, setTheme] = useState<EffectiveTheme>(readDocumentTheme);

  useEffect(() => {
    if (typeof document === "undefined" || typeof MutationObserver === "undefined") {
      return;
    }
    setTheme(readDocumentTheme());
    const observer = new MutationObserver(() => {
      setTheme(readDocumentTheme());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, []);

  return theme;
}

const TOAST_BASE_STYLE: CSSProperties = {
  background: "var(--card)",
  color: "var(--text)",
  border: "1px solid var(--border)",
  boxShadow: "var(--card-inner-glow), 0 12px 32px var(--shadow-pop)",
};

/**
 * 全局轻提示容器（基于 sonner 统一换肤）。
 * 默认位于右下角，自动跟随页面深浅主题，全部使用 msui 语义 token。
 */
export function Toaster({
  position = "bottom-right",
  theme,
  closeButton = true,
  duration = 4000,
  gap = 8,
  className,
  toastOptions,
  icons,
  ...rest
}: ToasterProps) {
  const detectedTheme = useDocumentTheme();
  const resolvedTheme = theme ?? detectedTheme;

  return (
    <SonnerToaster
      position={position}
      theme={resolvedTheme}
      closeButton={closeButton}
      duration={duration}
      gap={gap}
      className={cn("msui-toaster font-sans", className)}
      icons={{
        info: <Info className="h-4 w-4 shrink-0 text-info" aria-hidden="true" />,
        success: <CheckCircle2 className="h-4 w-4 shrink-0 text-ok" aria-hidden="true" />,
        warning: <AlertTriangle className="h-4 w-4 shrink-0 text-warn" aria-hidden="true" />,
        error: <XCircle className="h-4 w-4 shrink-0 text-error" aria-hidden="true" />,
        loading: (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-brand" aria-hidden="true" />
        ),
        ...icons,
      }}
      toastOptions={{
        ...toastOptions,
        unstyled: toastOptions?.unstyled ?? true,
        style: {
          ...TOAST_BASE_STYLE,
          ...toastOptions?.style,
        },
        classNames: {
          toast: cn(
            "group pointer-events-auto flex w-full max-w-[360px] items-start gap-2.5 rounded-lg px-3.5 py-2.5 text-sm leading-snug text-text",
            "bg-card border border-border",
            toastOptions?.classNames?.toast,
          ),
          title: cn("font-medium text-text", toastOptions?.classNames?.title),
          description: cn("mt-0.5 text-xs text-text-dim", toastOptions?.classNames?.description),
          icon: cn("mt-0.5 flex shrink-0 items-center", toastOptions?.classNames?.icon),
          content: cn("flex min-w-0 flex-1 flex-col", toastOptions?.classNames?.content),
          actionButton: cn(
            "msui-surface-btn-brand ml-auto shrink-0 rounded-md px-2.5 py-1 text-xs font-medium",
            toastOptions?.classNames?.actionButton,
          ),
          cancelButton: cn(
            "msui-surface-btn shrink-0 rounded-md px-2.5 py-1 text-xs font-medium text-text-dim",
            toastOptions?.classNames?.cancelButton,
          ),
          closeButton: cn(
            "msui-surface-btn ml-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-muted hover:text-text",
            toastOptions?.classNames?.closeButton,
          ),
          info: cn("border-info", toastOptions?.classNames?.info),
          success: cn("border-ok", toastOptions?.classNames?.success),
          warning: cn("border-warn", toastOptions?.classNames?.warning),
          error: cn("border-error-strip-border", toastOptions?.classNames?.error),
          loading: cn("border-brand-tint-border", toastOptions?.classNames?.loading),
          ...toastOptions?.classNames,
        },
      }}
      {...rest}
    />
  );
}

/**
 * 语义化轻提示 API（info / ok / warn / error / loading / dismiss / promise）。
 */
export const toast = {
  info(message: ReactNode, options?: ToastOptions): string | number {
    return sonnerToast.info(message, options);
  },
  ok(message: ReactNode, options?: ToastOptions): string | number {
    return sonnerToast.success(message, options);
  },
  warn(message: ReactNode, options?: ToastOptions): string | number {
    return sonnerToast.warning(message, options);
  },
  error(message: ReactNode, options?: ToastOptions): string | number {
    return sonnerToast.error(message, options);
  },
  loading(message: ReactNode, options?: ToastOptions): string | number {
    return sonnerToast.loading(message, options);
  },
  dismiss(id?: string | number): string | number {
    return sonnerToast.dismiss(id);
  },
  promise<TData>(
    promise: Promise<TData> | (() => Promise<TData>),
    messages: ToastPromiseMessages<TData>,
    options?: Omit<ToastOptions, "description">,
  ) {
    return sonnerToast.promise(promise, {
      ...options,
      loading: messages.loading,
      success: messages.success,
      error: messages.error,
      description: messages.description,
      finally: messages.finally,
    });
  },
};
