import type { ComponentPropsWithRef, ReactNode } from "react";
import type { Tone } from "../types";
import { cn } from "../utils/cn";
import { Badge } from "./Badge";

export interface CardProps extends ComponentPropsWithRef<"div"> {
  /** 开启悬浮抬升与交互反馈 */
  interactive?: boolean;
  /** 内边距档位 */
  padding?: "none" | "sm" | "md" | "lg";
}

const CARD_PADDING_CLASSES: Record<NonNullable<CardProps["padding"]>, string> = {
  none: "p-0",
  sm: "p-3",
  md: "p-4",
  lg: "p-5",
};

export function Card({
  interactive = false,
  padding = "md",
  className,
  children,
  ref,
  ...rest
}: CardProps) {
  return (
    <div
      ref={ref}
      className={cn(
        "msui-surface-card rounded-[14px] text-text",
        interactive &&
          "msui-surface-card-interactive cursor-pointer hover:-translate-y-[1.5px] active:scale-[0.985] motion-reduce:hover:translate-y-0 motion-reduce:active:scale-100",
        CARD_PADDING_CLASSES[padding],
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

export type CardHeaderProps = ComponentPropsWithRef<"div">;

export function CardHeader({ className, ref, ...rest }: CardHeaderProps) {
  return (
    <div
      ref={ref}
      className={cn(
        "flex flex-col items-start gap-2.5 sm:flex-row sm:items-start sm:justify-between sm:gap-3",
        className,
      )}
      {...rest}
    />
  );
}

export type CardTitleProps = ComponentPropsWithRef<"h3">;

export function CardTitle({ className, ref, ...rest }: CardTitleProps) {
  return (
    <h3
      ref={ref}
      className={cn("text-[14px] font-semibold leading-snug tracking-[-0.01em] text-text", className)}
      {...rest}
    />
  );
}

export type CardDescriptionProps = ComponentPropsWithRef<"p">;

export function CardDescription({ className, ref, ...rest }: CardDescriptionProps) {
  return (
    <p ref={ref} className={cn("mt-1 text-xs leading-relaxed text-text-dim", className)} {...rest} />
  );
}

export type CardBodyProps = ComponentPropsWithRef<"div">;

export function CardBody({ className, ref, ...rest }: CardBodyProps) {
  return <div ref={ref} className={cn("mt-3 text-[13px] text-text-dim", className)} {...rest} />;
}

export type CardFooterProps = ComponentPropsWithRef<"div">;

export function CardFooter({ className, ref, ...rest }: CardFooterProps) {
  return (
    <div
      ref={ref}
      className={cn(
        "mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-border-subtle pt-3",
        className,
      )}
      {...rest}
    />
  );
}

export interface StatCardProps extends Omit<ComponentPropsWithRef<"div">, "children"> {
  /** 指标标签 */
  label: ReactNode;
  /** 主读数（支持数字文本或自定义动画数字节点） */
  value: ReactNode;
  /** 变化说明或徽章内容 */
  delta?: ReactNode;
  /** 变化徽章语义色 */
  deltaTone?: Tone;
  /** 右上角可选图标 */
  icon?: ReactNode;
  /** 底部补充说明 */
  description?: ReactNode;
  /** 是否开启悬浮交互 */
  interactive?: boolean;
}

export function StatCard({
  label,
  value,
  delta,
  deltaTone = "neutral",
  icon,
  description,
  interactive = false,
  className,
  ref,
  ...rest
}: StatCardProps) {
  return (
    <Card
      ref={ref}
      interactive={interactive}
      className={cn("flex flex-col justify-between gap-2", className)}
      {...rest}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted">{label}</span>
        {icon ? (
          <span aria-hidden="true" className="inline-flex shrink-0 text-muted">
            {icon}
          </span>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <div className="whitespace-nowrap text-2xl font-semibold leading-tight tracking-[-0.02em] tabular-nums text-text">
          {value}
        </div>
        {delta !== undefined && delta !== null ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {typeof delta === "string" || typeof delta === "number" ? (
              <Badge tone={deltaTone} size="sm">
                {delta}
              </Badge>
            ) : (
              delta
            )}
          </div>
        ) : null}
      </div>

      {description ? <p className="text-xs leading-relaxed text-text-dim">{description}</p> : null}
    </Card>
  );
}
