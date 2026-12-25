import { Check, Minus } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type ComponentPropsWithRef,
  type ReactNode,
} from "react";
import { cn } from "../utils/cn";

export interface CheckboxProps
  extends Omit<ComponentPropsWithRef<"input">, "type" | "children"> {
  /** 半选态（支持树形或表格全选行） */
  indeterminate?: boolean;
  /** 语义化的布尔回调 */
  onCheckedChange?: (checked: boolean) => void;
  /** 可选标签文案 */
  label?: ReactNode;
  /** 可选辅助说明 */
  description?: ReactNode;
}

export function Checkbox({
  checked,
  defaultChecked = false,
  indeterminate = false,
  onCheckedChange,
  onChange,
  label,
  description,
  disabled = false,
  id,
  className,
  ref,
  ...rest
}: CheckboxProps) {
  const autoId = useId();
  const inputId = id ?? `msui-checkbox-${autoId}`;
  const descId = description ? `${inputId}-desc` : undefined;
  const internalRef = useRef<HTMLInputElement | null>(null);

  const isControlled = checked !== undefined;
  const [internalChecked, setInternalChecked] = useState(defaultChecked);
  const isChecked = isControlled ? Boolean(checked) : internalChecked;

  const setInputRef = (node: HTMLInputElement | null) => {
    internalRef.current = node;
    if (typeof ref === "function") {
      ref(node);
    } else if (ref && "current" in ref) {
      ref.current = node;
    }
  };

  useEffect(() => {
    if (internalRef.current) {
      internalRef.current.indeterminate = indeterminate;
    }
  }, [indeterminate]);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (!isControlled) {
      setInternalChecked(event.target.checked);
    }
    onChange?.(event);
    onCheckedChange?.(event.target.checked);
  };

  const isFilled = isChecked || indeterminate;

  return (
    <label
      htmlFor={inputId}
      className={cn(
        "inline-flex select-none items-start gap-2",
        disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
        className,
      )}
    >
      <span className="relative mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center">
        <input
          ref={setInputRef}
          id={inputId}
          type="checkbox"
          checked={isControlled ? checked : internalChecked}
          disabled={disabled}
          aria-checked={indeterminate ? "mixed" : undefined}
          aria-describedby={descId ?? rest["aria-describedby"]}
          onChange={handleChange}
          className="peer sr-only"
          {...rest}
        />
        <span
          aria-hidden="true"
          className={cn(
            "inline-flex h-4 w-4 items-center justify-center rounded-[5px] border transition-[background-color,border-color,box-shadow] duration-[var(--motion-fast)] ease-[var(--ease-out)]",
            "peer-focus-visible:outline-2 peer-focus-visible:outline-focus-ring peer-focus-visible:outline-offset-2",
            isFilled
              ? "border-brand bg-brand text-on-brand"
              : "border-border bg-input-bg text-transparent hover:border-border-hover",
          )}
        >
          {indeterminate ? (
            <Minus className="h-3 w-3 stroke-[2.5]" />
          ) : isChecked ? (
            <Check className="h-3 w-3 stroke-[2.5]" />
          ) : null}
        </span>
      </span>
      {label || description ? (
        <span className="min-w-0 flex-1">
          {label ? (
            <span className="block text-[13px] font-medium leading-snug text-text">{label}</span>
          ) : null}
          {description ? (
            <span id={descId} className="mt-0.5 block text-xs leading-relaxed text-muted">
              {description}
            </span>
          ) : null}
        </span>
      ) : null}
    </label>
  );
}
