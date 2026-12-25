import { useCallback, useState } from "react";
import {
  FloatingFocusManager,
  FloatingPortal,
  autoUpdate,
  flip,
  offset,
  shift,
  useClick,
  useDismiss,
  useFloating,
  useInteractions,
  useRole,
  type Placement,
} from "@floating-ui/react";
import { format, startOfDay, subDays } from "date-fns";
import { zhCN } from "date-fns/locale";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from "lucide-react";
import { DayPicker, type ClassNames, type DateRange } from "react-day-picker";
import { cn } from "../utils/cn";

export type { DateRange };

const CALENDAR_CLASS_NAMES: Partial<ClassNames> = {
  root: "select-none text-xs text-text",
  months: "flex flex-col gap-3 sm:flex-row",
  month: "flex flex-col gap-2",
  month_caption: "relative flex h-7 items-center justify-center px-8",
  caption_label: "text-xs font-semibold text-text",
  nav: "absolute inset-x-0 top-0 flex h-7 items-center justify-between px-1",
  button_previous:
    "msui-surface-btn inline-flex h-6 w-6 items-center justify-center rounded-md text-text-dim hover:text-text disabled:opacity-40",
  button_next:
    "msui-surface-btn inline-flex h-6 w-6 items-center justify-center rounded-md text-text-dim hover:text-text disabled:opacity-40",
  month_grid: "w-full border-collapse",
  weekdays: "flex",
  weekday: "w-8 py-1 text-center text-[11px] font-medium text-muted",
  weeks: "flex flex-col gap-0.5",
  week: "flex w-full",
  day: "relative flex h-8 w-8 items-center justify-center p-0 text-center",
  day_button:
    "flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-xs text-text transition-colors hover:bg-wash focus-visible:outline-2 focus-visible:outline-focus-ring",
  today: "[&_button]:border [&_button]:border-brand-tint-border [&_button]:font-semibold",
  selected:
    "[&_button]:bg-brand [&_button]:text-on-brand [&_button]:hover:bg-brand-down [&_button]:font-medium",
  range_start:
    "[&_button]:bg-brand [&_button]:text-on-brand [&_button]:rounded-md [&_button]:font-medium",
  range_end:
    "[&_button]:bg-brand [&_button]:text-on-brand [&_button]:rounded-md [&_button]:font-medium",
  range_middle:
    "bg-row-selected [&_button]:bg-transparent [&_button]:text-text [&_button]:hover:bg-wash",
  outside: "opacity-40",
  disabled: "opacity-35 pointer-events-none",
  hidden: "invisible",
};

const CALENDAR_COMPONENTS = {
  Chevron: ({ orientation }: { orientation?: "left" | "right" | "up" | "down" }) =>
    orientation === "left" ? (
      <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
    ) : (
      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
    ),
};

/* ============================================================================
 * DatePicker（单日选择）
 * ============================================================================ */

export interface DatePickerProps {
  /** 受控日期 */
  value?: Date;
  /** 非受控默认日期 */
  defaultValue?: Date;
  /** 变更回调 */
  onChange?: (date: Date | undefined) => void;
  /** 展示格式，默认 yyyy-MM-dd */
  displayFormat?: string;
  /** 占位符 */
  placeholder?: string;
  /** 是否允许一键清除，默认 true */
  clearable?: boolean;
  /** 禁用 */
  disabled?: boolean;
  /** 弹出方向，默认 bottom-start */
  placement?: Placement;
  /** 无障碍标签 */
  ariaLabel?: string;
  /** 外层触发器样式 */
  className?: string;
}

export function DatePicker({
  value: controlledValue,
  defaultValue,
  onChange,
  displayFormat = "yyyy-MM-dd",
  placeholder = "选择日期",
  clearable = true,
  disabled = false,
  placement = "bottom-start",
  ariaLabel = "选择日期",
  className,
}: DatePickerProps) {
  const [uncontrolledValue, setUncontrolledValue] = useState<Date | undefined>(
    defaultValue,
  );
  const [open, setOpen] = useState(false);

  const isControlled = controlledValue !== undefined;
  const selected = isControlled ? controlledValue : uncontrolledValue;

  const updateValue = useCallback(
    (next: Date | undefined) => {
      if (!isControlled) {
        setUncontrolledValue(next);
      }
      onChange?.(next);
    },
    [isControlled, onChange],
  );

  const { refs, floatingStyles, context } = useFloating({
    open: disabled ? false : open,
    onOpenChange: setOpen,
    placement,
    whileElementsMounted: autoUpdate,
    middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 })],
  });

  const click = useClick(context, { enabled: !disabled });
  const dismiss = useDismiss(context);
  const role = useRole(context, { role: "dialog" });

  const { getReferenceProps, getFloatingProps } = useInteractions([
    click,
    dismiss,
    role,
  ]);

  const formatted = selected
    ? format(selected, displayFormat, { locale: zhCN })
    : "";

  return (
    <div className={cn("inline-flex items-center", className)}>
      <div className="relative inline-flex items-center">
        <button
          ref={refs.setReference}
          type="button"
          disabled={disabled}
          aria-label={ariaLabel}
          aria-expanded={open}
          aria-haspopup="dialog"
          className={cn(
            "msui-surface-input inline-flex h-8 min-w-[168px] items-center gap-2 rounded-md px-2.5 text-left text-xs text-text",
            clearable && selected && "pr-7",
            disabled && "cursor-not-allowed opacity-50",
          )}
          {...getReferenceProps()}
        >
          <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
          <span className={cn("min-w-0 flex-1 truncate tabular-nums", !formatted && "text-muted")}>
            {formatted || placeholder}
          </span>
        </button>

        {clearable && selected && !disabled ? (
          <button
            type="button"
            aria-label="清除日期"
            onClick={(event) => {
              event.stopPropagation();
              updateValue(undefined);
            }}
            className="absolute right-1.5 flex h-5 w-5 items-center justify-center rounded text-muted hover:bg-wash hover:text-text"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {open && !disabled ? (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false}>
            <div
              ref={refs.setFloating}
              style={{
                ...floatingStyles,
                boxShadow: "var(--card-inner-glow), 0 12px 32px var(--shadow-pop)",
              }}
              aria-label="日历面板"
              className="z-50 rounded-lg border border-border bg-card p-3 text-text outline-none"
              {...getFloatingProps()}
            >
              <DayPicker
                mode="single"
                locale={zhCN}
                weekStartsOn={1}
                selected={selected}
                defaultMonth={selected}
                onSelect={(date) => {
                  updateValue(date);
                  if (date) {
                    setOpen(false);
                  }
                }}
                classNames={CALENDAR_CLASS_NAMES}
                components={CALENDAR_COMPONENTS}
              />
            </div>
          </FloatingFocusManager>
        </FloatingPortal>
      ) : null}
    </div>
  );
}

/* ============================================================================
 * DateRangePicker（日期范围选择）
 * ============================================================================ */

export interface DateRangePickerProps {
  /** 受控日期范围 */
  value?: DateRange;
  /** 非受控默认日期范围 */
  defaultValue?: DateRange;
  /** 变更回调 */
  onChange?: (range: DateRange | undefined) => void;
  /** 展示格式，默认 yyyy-MM-dd */
  displayFormat?: string;
  /** 占位符 */
  placeholder?: string;
  /** 是否允许一键清除，默认 true */
  clearable?: boolean;
  /** 是否展示「今天 / 近 7 天 / 近 30 天」快捷预设，默认 true */
  showPresets?: boolean;
  /** 展示月份数，默认 1 */
  numberOfMonths?: number;
  /** 禁用 */
  disabled?: boolean;
  /** 弹出方向，默认 bottom-start */
  placement?: Placement;
  /** 无障碍标签 */
  ariaLabel?: string;
  /** 外层触发器样式 */
  className?: string;
}

export function DateRangePicker({
  value: controlledValue,
  defaultValue,
  onChange,
  displayFormat = "yyyy-MM-dd",
  placeholder = "选择日期范围",
  clearable = true,
  showPresets = true,
  numberOfMonths = 1,
  disabled = false,
  placement = "bottom-start",
  ariaLabel = "选择日期范围",
  className,
}: DateRangePickerProps) {
  const [uncontrolledValue, setUncontrolledValue] = useState<
    DateRange | undefined
  >(defaultValue);
  const [open, setOpen] = useState(false);

  const isControlled = controlledValue !== undefined;
  const selected = isControlled ? controlledValue : uncontrolledValue;

  const updateValue = useCallback(
    (next: DateRange | undefined) => {
      if (!isControlled) {
        setUncontrolledValue(next);
      }
      onChange?.(next);
    },
    [isControlled, onChange],
  );

  const { refs, floatingStyles, context } = useFloating({
    open: disabled ? false : open,
    onOpenChange: setOpen,
    placement,
    whileElementsMounted: autoUpdate,
    middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 })],
  });

  const click = useClick(context, { enabled: !disabled });
  const dismiss = useDismiss(context);
  const role = useRole(context, { role: "dialog" });

  const { getReferenceProps, getFloatingProps } = useInteractions([
    click,
    dismiss,
    role,
  ]);

  const applyPreset = useCallback(
    (daysBack: number) => {
      const today = startOfDay(new Date());
      const from = daysBack === 0 ? today : subDays(today, daysBack);
      updateValue({ from, to: today });
      setOpen(false);
    },
    [updateValue],
  );

  const formatted = selected?.from
    ? selected.to
      ? `${format(selected.from, displayFormat, { locale: zhCN })} 至 ${format(
          selected.to,
          displayFormat,
          { locale: zhCN },
        )}`
      : format(selected.from, displayFormat, { locale: zhCN })
    : "";

  return (
    <div className={cn("inline-flex items-center", className)}>
      <div className="relative inline-flex items-center">
        <button
          ref={refs.setReference}
          type="button"
          disabled={disabled}
          aria-label={ariaLabel}
          aria-expanded={open}
          aria-haspopup="dialog"
          className={cn(
            "msui-surface-input inline-flex h-8 min-w-[232px] items-center gap-2 rounded-md px-2.5 text-left text-xs text-text",
            clearable && selected?.from && "pr-7",
            disabled && "cursor-not-allowed opacity-50",
          )}
          {...getReferenceProps()}
        >
          <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
          <span className={cn("min-w-0 flex-1 truncate tabular-nums", !formatted && "text-muted")}>
            {formatted || placeholder}
          </span>
        </button>

        {clearable && selected?.from && !disabled ? (
          <button
            type="button"
            aria-label="清除日期范围"
            onClick={(event) => {
              event.stopPropagation();
              updateValue(undefined);
            }}
            className="absolute right-1.5 flex h-5 w-5 items-center justify-center rounded text-muted hover:bg-wash hover:text-text"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {open && !disabled ? (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false}>
            <div
              ref={refs.setFloating}
              style={{
                ...floatingStyles,
                boxShadow: "var(--card-inner-glow), 0 12px 32px var(--shadow-pop)",
              }}
              aria-label="日期范围面板"
              className="z-50 flex flex-col gap-2.5 rounded-lg border border-border bg-card p-3 text-text outline-none"
              {...getFloatingProps()}
            >
              {showPresets ? (
                <div className="flex flex-wrap items-center gap-1.5 border-b border-border-subtle pb-2">
                  <button
                    type="button"
                    onClick={() => applyPreset(0)}
                    className="msui-surface-btn rounded-md px-2 py-1 text-[11px] text-text-dim hover:text-text"
                  >
                    今天
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset(6)}
                    className="msui-surface-btn rounded-md px-2 py-1 text-[11px] text-text-dim hover:text-text"
                  >
                    近 7 天
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset(29)}
                    className="msui-surface-btn rounded-md px-2 py-1 text-[11px] text-text-dim hover:text-text"
                  >
                    近 30 天
                  </button>
                </div>
              ) : null}

              <DayPicker
                mode="range"
                locale={zhCN}
                weekStartsOn={1}
                numberOfMonths={numberOfMonths}
                selected={selected}
                defaultMonth={selected?.from}
                onSelect={(range) => {
                  updateValue(range);
                }}
                classNames={CALENDAR_CLASS_NAMES}
                components={CALENDAR_COMPONENTS}
              />
            </div>
          </FloatingFocusManager>
        </FloatingPortal>
      ) : null}
    </div>
  );
}
