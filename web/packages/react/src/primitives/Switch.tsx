import {
  useId,
  useState,
  type ComponentPropsWithRef,
  type MouseEvent,
  type ReactNode,
} from "react";
import type { Size } from "../types";
import { cn } from "../utils/cn";

export interface SwitchProps
  extends Omit<ComponentPropsWithRef<"button">, "role" | "onChange" | "children"> {
  /** 受控开关状态 */
  checked?: boolean;
  /** 非受控初始状态 */
  defaultChecked?: boolean;
  /** 状态切换回调 */
  onCheckedChange?: (checked: boolean) => void;
  /** 控件尺寸 */
  size?: Size;
  /** 可选标签文案 */
  label?: ReactNode;
  /** 可选辅助说明 */
  description?: ReactNode;
}

const TRACK_SIZE_CLASSES: Record<Size, string> = {
  sm: "h-[18px] w-[30px]",
  md: "h-[20px] w-[34px]",
  lg: "h-[24px] w-[42px]",
};

const THUMB_SIZE_CLASSES: Record<Size, string> = {
  sm: "h-3 w-3",
  md: "h-3.5 w-3.5",
  lg: "h-[18px] w-[18px]",
};

const THUMB_TRANSLATE_CLASSES: Record<Size, string> = {
  sm: "translate-x-[12px]",
  md: "translate-x-[14px]",
  lg: "translate-x-[18px]",
};

export function Switch({
  checked,
  defaultChecked = false,
  onCheckedChange,
  size = "md",
  label,
  description,
  disabled = false,
  id,
  className,
  onClick,
  ref,
  ...rest
}: SwitchProps) {
  const autoId = useId();
  const switchId = id ?? `msui-switch-${autoId}`;
  const labelId = label ? `${switchId}-label` : undefined;
  const descId = description ? `${switchId}-desc` : undefined;

  const isControlled = checked !== undefined;
  const [internalChecked, setInternalChecked] = useState(defaultChecked);
  const isChecked = isControlled ? checked : internalChecked;

  const toggle = () => {
    if (disabled) return;
    const next = !isChecked;
    if (!isControlled) {
      setInternalChecked(next);
    }
    onCheckedChange?.(next);
  };

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    toggle();
    onClick?.(event);
  };

  const control = (
    <button
      ref={ref}
      id={switchId}
      type="button"
      role="switch"
      aria-checked={isChecked}
      aria-labelledby={labelId ?? rest["aria-labelledby"]}
      aria-describedby={descId ?? rest["aria-describedby"]}
      disabled={disabled}
      onClick={handleClick}
      className={cn(
        "relative inline-flex shrink-0 cursor-pointer select-none items-center rounded-full border p-[2px]",
        "transition-[background-color,border-color] duration-[var(--motion-fast)] ease-[var(--ease-out)]",
        "focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2",
        "disabled:cursor-not-allowed disabled:opacity-50",
        isChecked
          ? "border-brand bg-brand"
          : "border-border bg-track hover:border-border-hover disabled:hover:border-border",
        TRACK_SIZE_CLASSES[size],
        !label && !description && className,
      )}
      {...rest}
    >
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none block rounded-full transition-[transform,background-color] duration-[var(--motion-fast)] ease-[var(--ease-out)]",
          THUMB_SIZE_CLASSES[size],
          isChecked
            ? cn("bg-on-brand", THUMB_TRANSLATE_CLASSES[size])
            : "translate-x-0 bg-text-dim",
        )}
      />
    </button>
  );

  if (!label && !description) {
    return control;
  }

  return (
    <div className={cn("inline-flex items-start gap-2.5", className)}>
      <div className="pt-0.5">{control}</div>
      <div className="min-w-0 flex-1">
        {label ? (
          <label
            id={labelId}
            htmlFor={switchId}
            className={cn(
              "block select-none text-[13px] font-medium leading-snug text-text",
              disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
            )}
          >
            {label}
          </label>
        ) : null}
        {description ? (
          <p id={descId} className="mt-0.5 text-xs leading-relaxed text-muted">
            {description}
          </p>
        ) : null}
      </div>
    </div>
  );
}
