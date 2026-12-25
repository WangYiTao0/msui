import { useEffect, useMemo, useState, type HTMLAttributes } from "react";
import NumberFlow, { type Format } from "@number-flow/react";
import type { Size, Tone } from "../types";
import { cn } from "../utils/cn";

export interface NumberTickerProps
  extends Omit<HTMLAttributes<HTMLSpanElement>, "children"> {
  /** 要展示的数值 */
  value: number;
  /** 固定小数位数（同时设置最小与最大小数位） */
  decimals?: number;
  /** 是否开启千分位分组，默认 true */
  useGrouping?: boolean;
  /** 前缀（如 "¥"） */
  prefix?: string;
  /** 后缀（如 "%"、"件"） */
  suffix?: string;
  /** 区域格式化标识，默认 "zh-CN" */
  locales?: Intl.LocalesArgument;
  /** 自定义 Intl.NumberFormat 选项 */
  format?: Format;
  /** 尺寸档位，默认 "md" */
  size?: Size;
  /** 语义色调，默认 "neutral" */
  tone?: Tone;
  /** 是否启用平滑滚动动效，默认 true；在 reduced-motion 或不支持环境自动退化 */
  animated?: boolean;
}

const SIZE_CLASS: Record<Size, string> = {
  sm: "text-sm font-medium",
  md: "text-xl font-semibold",
  lg: "text-3xl font-semibold tracking-tight",
};

const TONE_CLASS: Record<Tone, string> = {
  neutral: "text-text",
  info: "text-info",
  ok: "text-ok",
  warn: "text-warn",
  error: "text-error",
};

function readReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return true;
  }
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  return Boolean(mq?.matches);
}

function useSafeReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(readReducedMotion);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    setReduced(Boolean(mq.matches));
    const onChange = (event: MediaQueryListEvent) => {
      setReduced(event.matches);
    };
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  return reduced;
}

function canRenderNumberFlow(): boolean {
  if (typeof window === "undefined" || typeof HTMLElement === "undefined") {
    return false;
  }
  return (
    typeof window.customElements !== "undefined" &&
    typeof HTMLElement.prototype.attachInternals === "function" &&
    typeof CSS !== "undefined" &&
    typeof CSS.supports === "function" &&
    CSS.supports("mod(1, 1)")
  );
}

/**
 * 数字平滑滚动展示组件（基于 @number-flow/react）。
 * 支持千分位、小数位、前后缀、等宽数字与 reduced-motion / jsdom 安全退化。
 */
export function NumberTicker({
  value,
  decimals,
  useGrouping = true,
  prefix,
  suffix,
  locales = "zh-CN",
  format,
  size = "md",
  tone = "neutral",
  animated = true,
  className,
  ...rest
}: NumberTickerProps) {
  const prefersReducedMotion = useSafeReducedMotion();
  const shouldUseFlow =
    animated && !prefersReducedMotion && canRenderNumberFlow();

  const resolvedFormat = useMemo<Format>(() => {
    const base: Format = {
      useGrouping,
      ...(decimals !== undefined
        ? {
            minimumFractionDigits: decimals,
            maximumFractionDigits: decimals,
          }
        : {}),
      ...format,
    };
    return base;
  }, [decimals, format, useGrouping]);

  const formattedFallback = useMemo(() => {
    const numStr = new Intl.NumberFormat(locales, resolvedFormat).format(value);
    return `${prefix ?? ""}${numStr}${suffix ?? ""}`;
  }, [locales, prefix, resolvedFormat, suffix, value]);

  return (
    <span
      className={cn(
        "inline-flex items-baseline tabular-nums leading-none",
        SIZE_CLASS[size],
        TONE_CLASS[tone],
        className,
      )}
      {...rest}
    >
      {shouldUseFlow ? (
        <NumberFlow
          value={value}
          locales={locales}
          format={resolvedFormat}
          prefix={prefix}
          suffix={suffix}
        />
      ) : (
        formattedFallback
      )}
    </span>
  );
}
