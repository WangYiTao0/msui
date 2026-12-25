import type { ComponentPropsWithRef } from "react";
import type { Tone } from "../types";
import { cn } from "../utils/cn";

export interface StatusDotProps extends ComponentPropsWithRef<"span"> {
  /** 语义状态色 */
  tone?: Tone;
  /** 是否开启呼吸脉冲动效 */
  pulse?: boolean;
  /** 圆点尺寸：md（默认 8px）或 sm（6px） */
  size?: "sm" | "md";
}

const DOT_TONE_CLASSES: Record<Tone, string> = {
  neutral: "bg-muted",
  info: "bg-info",
  ok: "bg-ok",
  warn: "bg-warn",
  error: "bg-error",
};

const DOT_SIZE_CLASSES: Record<"sm" | "md", string> = {
  sm: "h-1.5 w-1.5",
  md: "h-2 w-2",
};

export function StatusDot({
  tone = "neutral",
  pulse = false,
  size = "md",
  "aria-label": ariaLabel,
  className,
  ref,
  ...rest
}: StatusDotProps) {
  return (
    <span
      ref={ref}
      role={ariaLabel ? "img" : undefined}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
      className={cn(
        "inline-block shrink-0 rounded-full",
        DOT_SIZE_CLASSES[size],
        DOT_TONE_CLASSES[tone],
        pulse && "animate-pulse-dot motion-reduce:animate-none",
        className,
      )}
      {...rest}
    />
  );
}

export type BadgeVariant = "soft" | "solid" | "outline";

export interface BadgeProps extends ComponentPropsWithRef<"span"> {
  /** 语义状态色 */
  tone?: Tone;
  /** 视觉样式：soft（柔和晕染，默认）、solid（实色）、outline（描边） */
  variant?: BadgeVariant;
  /** 是否在左侧展示状态圆点 */
  dot?: boolean;
  /** 状态圆点是否呼吸脉冲（自动启用 dot） */
  pulse?: boolean;
  /** 尺寸档位 */
  size?: "sm" | "md";
}

const BADGE_VARIANT_TONE_CLASSES: Record<BadgeVariant, Record<Tone, string>> = {
  soft: {
    neutral: "bg-wash text-muted",
    info: "bg-info-bg text-info",
    ok: "bg-ok-bg text-ok",
    warn: "bg-warn-bg text-warn",
    error: "bg-error-bg text-error",
  },
  solid: {
    neutral: "border border-transparent bg-text text-card",
    info: "bg-info text-bg",
    ok: "bg-ok text-bg",
    warn: "bg-warn text-bg",
    error: "bg-error text-bg",
  },
  outline: {
    neutral: "border border-border bg-transparent text-text-dim",
    info: "border border-info bg-transparent text-info",
    ok: "border border-ok bg-transparent text-ok",
    warn: "border border-warn bg-transparent text-warn",
    error: "border border-error-strip-border bg-transparent text-error",
  },
};

const BADGE_SIZE_CLASSES: Record<"sm" | "md", string> = {
  sm: "px-1.5 py-0.5 text-[10px] gap-1",
  md: "px-2 py-0.5 text-[11px] gap-1.5",
};

export function Badge({
  tone = "neutral",
  variant = "soft",
  dot = false,
  pulse = false,
  size = "md",
  className,
  children,
  ref,
  ...rest
}: BadgeProps) {
  const showDot = dot || pulse;

  return (
    <span
      ref={ref}
      className={cn(
        "inline-flex select-none items-center whitespace-nowrap rounded-full font-semibold leading-tight tabular-nums",
        BADGE_SIZE_CLASSES[size],
        BADGE_VARIANT_TONE_CLASSES[variant][tone],
        className,
      )}
      {...rest}
    >
      {showDot ? (
        <StatusDot
          tone={tone}
          pulse={pulse}
          size="sm"
          className={variant === "solid" ? "bg-current" : undefined}
        />
      ) : null}
      {children}
    </span>
  );
}
