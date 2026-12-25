import { Inbox } from "lucide-react";
import type { ComponentPropsWithRef, ReactNode } from "react";
import { cn } from "../utils/cn";

export interface EmptyStateProps extends Omit<ComponentPropsWithRef<"div">, "title"> {
  /** 居中图标位；传入 false 隐藏默认图标 */
  icon?: ReactNode | false;
  /** 空态标题 */
  title: ReactNode;
  /** 补充说明文案 */
  description?: ReactNode;
  /** 主操作按钮位 */
  action?: ReactNode;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
  ref,
  ...rest
}: EmptyStateProps) {
  const resolvedIcon =
    icon === false ? null : (icon ?? <Inbox aria-hidden="true" className="h-7 w-7 text-muted" />);

  return (
    <div
      ref={ref}
      className={cn(
        "flex flex-col items-center justify-center px-6 py-12 text-center text-muted",
        className,
      )}
      {...rest}
    >
      {resolvedIcon ? (
        <div className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-border-subtle bg-wash">
          {resolvedIcon}
        </div>
      ) : null}

      <div className="text-[14px] font-semibold text-text">{title}</div>

      {description ? (
        <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-text-dim">{description}</p>
      ) : null}

      {action ? <div className="mt-4 flex flex-wrap items-center justify-center gap-2">{action}</div> : null}
    </div>
  );
}
