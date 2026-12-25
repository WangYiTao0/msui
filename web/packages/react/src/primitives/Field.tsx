import { createContext, useContext, useId, type ComponentPropsWithRef, type ReactNode } from "react";
import { cn } from "../utils/cn";

export interface FieldContextValue {
  id: string;
  describedBy?: string;
  invalid: boolean;
  required: boolean;
}

const FieldContext = createContext<FieldContextValue | null>(null);

export function useFieldContext(): FieldContextValue | null {
  return useContext(FieldContext);
}

export type FieldLayout = "vertical" | "horizontal";

export interface FieldProps extends ComponentPropsWithRef<"div"> {
  /** 表单行标签 */
  label?: ReactNode;
  /** 关联控件 id（缺省时自动生成并透传给子控件） */
  htmlFor?: string;
  /** 布局方向：vertical（默认）或 horizontal（标签定宽对齐 --field-label） */
  layout?: FieldLayout;
  /** 辅助说明文字 */
  hint?: ReactNode;
  /** 校验错误信息（有值时自动以 role="alert" 呈现并关联 aria-invalid / aria-describedby） */
  error?: ReactNode;
  /** 是否必填（展示星号标记并透传 required） */
  required?: boolean;
  children: ReactNode;
}

export function Field({
  label,
  htmlFor,
  layout = "vertical",
  hint,
  error,
  required = false,
  className,
  children,
  ref,
  ...rest
}: FieldProps) {
  const autoId = useId();
  const controlId = htmlFor ?? `msui-field-${autoId}`;
  const hintId = hint ? `${controlId}-hint` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;

  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;
  const invalid = Boolean(error);

  const isHorizontal = layout === "horizontal";

  return (
    <FieldContext.Provider
      value={{
        id: controlId,
        describedBy,
        invalid,
        required,
      }}
    >
      <div
        ref={ref}
        className={cn(
          isHorizontal ? "flex flex-wrap items-center gap-x-3 gap-y-1.5" : "flex flex-col gap-1.5",
          className,
        )}
        {...rest}
      >
        {label ? (
          <label
            htmlFor={controlId}
            className={cn(
              "select-none text-[13px] font-medium text-text-dim",
              isHorizontal && "w-[var(--field-label)] shrink-0",
            )}
          >
            {label}
            {required ? (
              <span aria-hidden="true" className="ml-0.5 text-error">
                *
              </span>
            ) : null}
          </label>
        ) : null}

        <div className={cn("min-w-0", isHorizontal ? "flex-1 basis-[12ch]" : "w-full")}>
          {children}
        </div>

        {hint ? (
          <p
            id={hintId}
            className={cn(
              "text-xs leading-relaxed text-muted",
              isHorizontal && "w-full pl-[calc(var(--field-label)+0.75rem)]",
            )}
          >
            {hint}
          </p>
        ) : null}

        {error ? (
          <p
            id={errorId}
            role="alert"
            className={cn(
              "text-xs leading-relaxed text-error",
              isHorizontal && "w-full pl-[calc(var(--field-label)+0.75rem)]",
            )}
          >
            {error}
          </p>
        ) : null}
      </div>
    </FieldContext.Provider>
  );
}
