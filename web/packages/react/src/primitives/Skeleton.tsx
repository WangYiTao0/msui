import type { ComponentPropsWithRef, CSSProperties } from "react";
import { cn } from "../utils/cn";

export type SkeletonVariant = "text" | "rect" | "circle";

export interface SkeletonProps extends ComponentPropsWithRef<"div"> {
  /** 骨架形状：text（文本行，默认）、rect（矩形块）、circle（圆形） */
  variant?: SkeletonVariant;
  /** 自定义宽度（px 数值或 CSS 长度） */
  width?: number | string;
  /** 自定义高度（px 数值或 CSS 长度） */
  height?: number | string;
  /** 仅 variant="text" 时生效：连续渲染多行文本占位 */
  lines?: number;
}

function toCssSize(value?: number | string): string | undefined {
  if (value === undefined) return undefined;
  return typeof value === "number" ? `${value}px` : value;
}

const VARIANT_DEFAULT_CLASSES: Record<SkeletonVariant, string> = {
  text: "h-3.5 w-full rounded-[6px]",
  rect: "h-20 w-full rounded-[10px]",
  circle: "h-9 w-9 rounded-full",
};

export function Skeleton({
  variant = "text",
  width,
  height,
  lines = 1,
  style,
  className,
  ref,
  ...rest
}: SkeletonProps) {
  const inlineStyle: CSSProperties = {
    ...style,
    ...(width !== undefined ? { width: toCssSize(width) } : null),
    ...(height !== undefined ? { height: toCssSize(height) } : null),
  };

  if (variant === "text" && lines > 1) {
    return (
      <div ref={ref} aria-hidden="true" className={cn("flex flex-col gap-2", className)} {...rest}>
        {Array.from({ length: lines }, (_, index) => (
          <div
            key={index}
            style={index === lines - 1 ? { ...inlineStyle, width: inlineStyle.width ?? "72%" } : inlineStyle}
            className={cn(
              "animate-pulse motion-reduce:animate-none bg-wash",
              VARIANT_DEFAULT_CLASSES.text,
            )}
          />
        ))}
      </div>
    );
  }

  return (
    <div
      ref={ref}
      aria-hidden="true"
      style={inlineStyle}
      className={cn(
        "animate-pulse motion-reduce:animate-none bg-wash",
        VARIANT_DEFAULT_CLASSES[variant],
        className,
      )}
      {...rest}
    />
  );
}
