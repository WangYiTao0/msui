import { Loader2 } from "lucide-react";
import type { ComponentPropsWithRef, MouseEvent, ReactNode } from "react";
import type { Size } from "../types";
import { cn } from "../utils/cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

export interface ButtonProps extends ComponentPropsWithRef<"button"> {
  /** 视觉样式变体 */
  variant?: ButtonVariant;
  /** 控件尺寸 */
  size?: Size;
  /** 忙碌态：展示旋转图标、置 aria-busy="true" 并阻断重复点击 */
  loading?: boolean;
  /** 左侧图标位 */
  leftIcon?: ReactNode;
  /** 右侧图标位 */
  rightIcon?: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: "msui-surface-btn-brand font-semibold",
  secondary: "msui-surface-btn text-text font-medium",
  ghost:
    "border border-transparent bg-transparent text-text-dim font-medium hover:bg-wash hover:text-text active:scale-[0.97] transition-[color,background-color,transform] duration-[var(--motion-fast)] ease-[var(--ease-out)]",
  danger:
    "border border-error-strip-border bg-error-bg text-error font-medium hover:bg-error-wash active:scale-[0.97] transition-[color,background-color,border-color,transform] duration-[var(--motion-fast)] ease-[var(--ease-out)]",
};

const SIZE_CLASSES: Record<Size, string> = {
  sm: "h-7 px-2.5 text-xs gap-1.5 rounded-[7px]",
  md: "h-8 px-3.5 text-xs gap-1.5 rounded-[8px]",
  lg: "h-9 px-4 text-[13px] gap-2 rounded-[9px]",
};

const ICON_SIZE_CLASSES: Record<Size, string> = {
  sm: "h-3.5 w-3.5",
  md: "h-3.5 w-3.5",
  lg: "h-4 w-4",
};

export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  leftIcon,
  rightIcon,
  disabled = false,
  type = "button",
  className,
  children,
  onClick,
  ref,
  ...rest
}: ButtonProps) {
  const isDisabled = disabled || loading;

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (isDisabled) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
  };

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      onClick={handleClick}
      className={cn(
        "inline-flex select-none items-center justify-center whitespace-nowrap cursor-pointer",
        "focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2",
        "disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none disabled:active:scale-100",
        loading && "disabled:cursor-progress",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      )}
      {...rest}
    >
      {loading ? (
        <Loader2
          aria-hidden="true"
          className={cn("shrink-0 animate-spin motion-reduce:animate-none", ICON_SIZE_CLASSES[size])}
        />
      ) : leftIcon ? (
        <span aria-hidden="true" className="inline-flex shrink-0 items-center">
          {leftIcon}
        </span>
      ) : null}
      {children}
      {!loading && rightIcon ? (
        <span aria-hidden="true" className="inline-flex shrink-0 items-center">
          {rightIcon}
        </span>
      ) : null}
    </button>
  );
}

export interface IconButtonProps extends Omit<ComponentPropsWithRef<"button">, "aria-label"> {
  /** 图标按钮强制提供可读无障碍标签 */
  "aria-label": string;
  /** 视觉样式变体 */
  variant?: ButtonVariant;
  /** 控件尺寸 */
  size?: Size;
  /** 忙碌态 */
  loading?: boolean;
  /** 图标节点（也可直接传入 children） */
  icon?: ReactNode;
}

const ICON_BUTTON_SIZE_CLASSES: Record<Size, string> = {
  sm: "h-7 w-7 rounded-[7px]",
  md: "h-8 w-8 rounded-[8px]",
  lg: "h-9 w-9 rounded-[9px]",
};

export function IconButton({
  "aria-label": ariaLabel,
  variant = "secondary",
  size = "md",
  loading = false,
  icon,
  disabled = false,
  type = "button",
  className,
  children,
  onClick,
  ref,
  ...rest
}: IconButtonProps) {
  const isDisabled = disabled || loading;

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (isDisabled) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
  };

  return (
    <button
      ref={ref}
      type={type}
      aria-label={ariaLabel}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      onClick={handleClick}
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center p-0 cursor-pointer",
        "focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2",
        "disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none disabled:active:scale-100",
        loading && "disabled:cursor-progress",
        VARIANT_CLASSES[variant],
        ICON_BUTTON_SIZE_CLASSES[size],
        className,
      )}
      {...rest}
    >
      {loading ? (
        <Loader2
          aria-hidden="true"
          className={cn("shrink-0 animate-spin motion-reduce:animate-none", ICON_SIZE_CLASSES[size])}
        />
      ) : (
        <span aria-hidden="true" className="inline-flex items-center justify-center">
          {icon ?? children}
        </span>
      )}
    </button>
  );
}
