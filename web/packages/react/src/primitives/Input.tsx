import { ChevronDown, X } from "lucide-react";
import {
  useRef,
  useState,
  type ChangeEvent,
  type ComponentPropsWithRef,
  type ReactNode,
} from "react";
import type { Size } from "../types";
import { cn } from "../utils/cn";
import { useFieldContext } from "./Field";

function mergeDescribedBy(a?: string, b?: string): string | undefined {
  const parts = [a, b].filter((v): v is string => Boolean(v && v.trim()));
  return parts.length > 0 ? parts.join(" ") : undefined;
}

export interface InputProps extends Omit<ComponentPropsWithRef<"input">, "size"> {
  /** 控件尺寸 */
  size?: Size;
  /** 左侧前导图标 */
  leadingIcon?: ReactNode;
  /** 右侧自定义操作槽 */
  trailingAction?: ReactNode;
  /** 错误红框态 */
  invalid?: boolean;
  /** 是否在有值时显示清除按钮 */
  clearable?: boolean;
  /** 点击清除按钮回调 */
  onClear?: () => void;
  /** 外层容器自定义类名 */
  wrapperClassName?: string;
}

const INPUT_SIZE_CLASSES: Record<Size, string> = {
  sm: "h-7 px-2.5 text-xs gap-1.5 rounded-[7px]",
  md: "h-8 px-3 text-[13px] gap-2 rounded-[8px]",
  lg: "h-9 px-3.5 text-sm gap-2 rounded-[9px]",
};

export function Input({
  size = "md",
  leadingIcon,
  trailingAction,
  invalid,
  clearable = false,
  onClear,
  wrapperClassName,
  className,
  id,
  disabled,
  required,
  value,
  defaultValue,
  onChange,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
  ref,
  ...rest
}: InputProps) {
  const field = useFieldContext();
  const internalRef = useRef<HTMLInputElement | null>(null);
  const isControlled = value !== undefined;
  const [uncontrolledValue, setUncontrolledValue] = useState<string>(
    defaultValue !== undefined ? String(defaultValue) : "",
  );

  const currentValue = isControlled ? String(value ?? "") : uncontrolledValue;
  const isInvalid = invalid ?? (ariaInvalid === true || ariaInvalid === "true" || field?.invalid);
  const resolvedId = id ?? field?.id;
  const resolvedDescribedBy = mergeDescribedBy(field?.describedBy, ariaDescribedBy);
  const resolvedRequired = required ?? field?.required;

  const setInputRef = (node: HTMLInputElement | null) => {
    internalRef.current = node;
    if (typeof ref === "function") {
      ref(node);
    } else if (ref && "current" in ref) {
      ref.current = node;
    }
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (!isControlled) {
      setUncontrolledValue(event.target.value);
    }
    onChange?.(event);
  };

  const handleClear = () => {
    if (disabled) return;
    if (!isControlled) {
      setUncontrolledValue("");
      if (internalRef.current) {
        internalRef.current.value = "";
      }
    }
    onClear?.();
    internalRef.current?.focus();
  };

  const showClear = clearable && !disabled && currentValue.length > 0;

  return (
    <div
      className={cn(
        "msui-surface-input flex w-full items-center text-text",
        INPUT_SIZE_CLASSES[size],
        isInvalid && "border-error focus-within:border-error",
        disabled && "cursor-not-allowed bg-win text-muted opacity-70",
        wrapperClassName,
      )}
    >
      {leadingIcon ? (
        <span aria-hidden="true" className="inline-flex shrink-0 items-center text-muted">
          {leadingIcon}
        </span>
      ) : null}
      <input
        ref={setInputRef}
        id={resolvedId}
        disabled={disabled}
        required={resolvedRequired}
        value={isControlled ? value : uncontrolledValue}
        onChange={handleChange}
        aria-invalid={isInvalid ? true : undefined}
        aria-describedby={resolvedDescribedBy}
        className={cn(
          "h-full min-w-0 flex-1 bg-transparent text-inherit outline-none placeholder:text-muted",
          "disabled:cursor-not-allowed",
          className,
        )}
        {...rest}
      />
      {showClear ? (
        <button
          type="button"
          aria-label="清除"
          onClick={handleClear}
          className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-wash hover:text-text focus-visible:outline-2 focus-visible:outline-focus-ring"
        >
          <X aria-hidden="true" className="h-3.5 w-3.5" />
        </button>
      ) : null}
      {trailingAction ? (
        <span className="inline-flex shrink-0 items-center">{trailingAction}</span>
      ) : null}
    </div>
  );
}

export interface TextareaProps extends ComponentPropsWithRef<"textarea"> {
  /** 是否使用等宽字体（适合代码、路径、日志配置） */
  mono?: boolean;
  /** 错误红框态 */
  invalid?: boolean;
}

export function Textarea({
  mono = false,
  invalid,
  className,
  id,
  required,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
  ref,
  ...rest
}: TextareaProps) {
  const field = useFieldContext();
  const isInvalid = invalid ?? (ariaInvalid === true || ariaInvalid === "true" || field?.invalid);
  const resolvedId = id ?? field?.id;
  const resolvedDescribedBy = mergeDescribedBy(field?.describedBy, ariaDescribedBy);
  const resolvedRequired = required ?? field?.required;

  return (
    <textarea
      ref={ref}
      id={resolvedId}
      required={resolvedRequired}
      aria-invalid={isInvalid ? true : undefined}
      aria-describedby={resolvedDescribedBy}
      className={cn(
        "msui-surface-input block min-h-[84px] w-full resize-y rounded-[8px] px-3 py-2 text-[13px] leading-relaxed text-text outline-none placeholder:text-muted",
        "disabled:cursor-not-allowed disabled:bg-win disabled:text-muted disabled:opacity-70",
        mono && "font-mono text-xs",
        isInvalid && "border-error focus:border-error",
        className,
      )}
      {...rest}
    />
  );
}

export interface SelectProps extends Omit<ComponentPropsWithRef<"select">, "size"> {
  /** 控件尺寸 */
  size?: Size;
  /** 错误红框态 */
  invalid?: boolean;
  /** 外层容器自定义类名 */
  wrapperClassName?: string;
}

const SELECT_SIZE_CLASSES: Record<Size, string> = {
  sm: "h-7 pl-2.5 pr-7 text-xs rounded-[7px]",
  md: "h-8 pl-3 pr-8 text-[13px] rounded-[8px]",
  lg: "h-9 pl-3.5 pr-9 text-sm rounded-[9px]",
};

export function Select({
  size = "md",
  invalid,
  wrapperClassName,
  className,
  id,
  disabled,
  required,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
  children,
  ref,
  ...rest
}: SelectProps) {
  const field = useFieldContext();
  const isInvalid = invalid ?? (ariaInvalid === true || ariaInvalid === "true" || field?.invalid);
  const resolvedId = id ?? field?.id;
  const resolvedDescribedBy = mergeDescribedBy(field?.describedBy, ariaDescribedBy);
  const resolvedRequired = required ?? field?.required;

  return (
    <div className={cn("relative inline-flex w-full items-center", wrapperClassName)}>
      <select
        ref={ref}
        id={resolvedId}
        disabled={disabled}
        required={resolvedRequired}
        aria-invalid={isInvalid ? true : undefined}
        aria-describedby={resolvedDescribedBy}
        className={cn(
          "msui-surface-input w-full appearance-none text-text outline-none",
          "disabled:cursor-not-allowed disabled:bg-win disabled:text-muted disabled:opacity-70",
          SELECT_SIZE_CLASSES[size],
          isInvalid && "border-error focus:border-error",
          className,
        )}
        {...rest}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-muted",
          disabled && "opacity-50",
        )}
      />
    </div>
  );
}
