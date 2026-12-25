import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import type { ComponentPropsWithRef, ReactNode } from "react";
import type { Tone } from "../types";
import { cn } from "../utils/cn";

export interface NoticeProps extends Omit<ComponentPropsWithRef<"div">, "title"> {
  /** 语义状态色：error 默认 role="alert"，其余默认 role="status" */
  tone?: Tone;
  /** 提示标题 */
  title?: ReactNode;
  /** 自定义图标；传入 false 可隐藏默认图标 */
  icon?: ReactNode | false;
  /** 右侧或底部操作槽 */
  action?: ReactNode;
  /** 提供时展示关闭按钮 */
  onClose?: () => void;
}

const NOTICE_TONE_CLASSES: Record<Tone, string> = {
  neutral: "border-border bg-wash text-text-dim",
  info: "border-border bg-info-bg text-info",
  ok: "border-border bg-ok-bg text-ok",
  warn: "border-border bg-warn-bg text-warn",
  error: "border-error-strip-border bg-error-bg text-error",
};

function renderDefaultIcon(tone: Tone): ReactNode {
  const iconClass = "h-4 w-4 shrink-0";
  switch (tone) {
    case "info":
      return <Info aria-hidden="true" className={iconClass} />;
    case "ok":
      return <CheckCircle2 aria-hidden="true" className={iconClass} />;
    case "warn":
      return <AlertTriangle aria-hidden="true" className={iconClass} />;
    case "error":
      return <AlertCircle aria-hidden="true" className={iconClass} />;
    default:
      return <Info aria-hidden="true" className={iconClass} />;
  }
}

export function Notice({
  tone = "neutral",
  title,
  icon,
  action,
  onClose,
  role,
  className,
  children,
  ref,
  ...rest
}: NoticeProps) {
  const resolvedRole = role ?? (tone === "error" ? "alert" : "status");
  const resolvedIcon = icon === false ? null : (icon ?? renderDefaultIcon(tone));

  return (
    <div
      ref={ref}
      role={resolvedRole}
      className={cn(
        "flex items-start gap-2.5 rounded-[8px] border px-3.5 py-2.5 text-[13px] leading-relaxed",
        NOTICE_TONE_CLASSES[tone],
        className,
      )}
      {...rest}
    >
      {resolvedIcon ? <span className="mt-0.5 inline-flex shrink-0">{resolvedIcon}</span> : null}

      <div className="min-w-0 flex-1">
        {title ? <div className="font-semibold leading-snug">{title}</div> : null}
        {children ? <div className={cn(title && "mt-0.5")}>{children}</div> : null}
      </div>

      {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}

      {onClose ? (
        <button
          type="button"
          aria-label="关闭提示"
          onClick={onClose}
          className={cn(
            "inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md opacity-80 transition-[opacity,background-color] hover:opacity-100 focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2",
            tone === "error" ? "hover:bg-error-wash" : "hover:bg-wash",
          )}
        >
          <X aria-hidden="true" className="h-3.5 w-3.5" />
        </button>
      ) : null}
    </div>
  );
}
