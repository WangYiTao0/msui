import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithRef,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { cn } from "../utils/cn";

export interface SlidingTabItem {
  /** 唯一标识值 */
  value: string;
  /** Tab 显示标签 */
  label: ReactNode;
  /** 可选右侧数字计数（走 tabular-nums） */
  count?: number | string;
  /** 可选前导图标 */
  icon?: ReactNode;
  /** 禁用该项 */
  disabled?: boolean;
  /** 可选内联面板内容；若任一项提供 content 则自动渲染对应 role="tabpanel" */
  content?: ReactNode;
}

export interface SlidingTabsProps extends Omit<ComponentPropsWithRef<"div">, "onChange"> {
  /** Tab 项定义列表 */
  items: SlidingTabItem[];
  /** 受控当前值 */
  value?: string;
  /** 非受控初始值（默认取第一个未禁用项） */
  defaultValue?: string;
  /** 选中项变更回调 */
  onValueChange?: (value: string) => void;
  /** tablist 无障碍标签 */
  "aria-label"?: string;
  /** tablist 容器自定义类名 */
  listClassName?: string;
  /** tabpanel 容器自定义类名 */
  panelClassName?: string;
  /** 是否占满父容器宽度（默认 false，自适应内容宽度；带内联 content 面板时自动撑满） */
  fullWidth?: boolean;
}

interface IndicatorRect {
  left: number;
  width: number;
  visible: boolean;
}

const useSafeLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

export function SlidingTabs({
  items,
  value,
  defaultValue,
  onValueChange,
  "aria-label": ariaLabel,
  className,
  listClassName,
  panelClassName,
  fullWidth = false,
  ref,
  ...rest
}: SlidingTabsProps) {
  const baseId = useId();
  const isControlled = value !== undefined;

  const firstEnabledValue = items.find((item) => !item.disabled)?.value ?? items[0]?.value ?? "";
  const [internalValue, setInternalValue] = useState<string>(defaultValue ?? firstEnabledValue);
  const activeValue = isControlled ? value : internalValue;

  const listRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [indicator, setIndicator] = useState<IndicatorRect>({
    left: 0,
    width: 0,
    visible: false,
  });

  const selectValue = useCallback(
    (nextValue: string) => {
      if (!isControlled) {
        setInternalValue(nextValue);
      }
      onValueChange?.(nextValue);
    },
    [isControlled, onValueChange],
  );

  const measureIndicator = useCallback(() => {
    const activeEl = tabRefs.current.get(activeValue);
    if (!activeEl) {
      setIndicator((prev) => (prev.visible ? { left: 0, width: 0, visible: false } : prev));
      return;
    }
    const left = activeEl.offsetLeft;
    const width = activeEl.offsetWidth;
    setIndicator((prev) =>
      prev.left === left && prev.width === width && prev.visible
        ? prev
        : { left, width, visible: true },
    );
  }, [activeValue]);

  useSafeLayoutEffect(() => {
    measureIndicator();
  }, [measureIndicator, items]);

  useEffect(() => {
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(() => {
      measureIndicator();
    });
    if (listRef.current) {
      observer.observe(listRef.current);
    }
    const activeEl = tabRefs.current.get(activeValue);
    if (activeEl) {
      observer.observe(activeEl);
    }
    return () => observer.disconnect();
  }, [activeValue, measureIndicator, items]);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    const enabledIndices = items
      .map((item, idx) => (!item.disabled ? idx : -1))
      .filter((idx) => idx !== -1);

    if (enabledIndices.length === 0) return;

    const currentPos = enabledIndices.indexOf(currentIndex);
    let targetIndex: number | undefined;

    switch (event.key) {
      case "ArrowRight": {
        const nextPos = currentPos === -1 ? 0 : (currentPos + 1) % enabledIndices.length;
        targetIndex = enabledIndices[nextPos];
        break;
      }
      case "ArrowLeft": {
        const prevPos =
          currentPos === -1
            ? enabledIndices.length - 1
            : (currentPos - 1 + enabledIndices.length) % enabledIndices.length;
        targetIndex = enabledIndices[prevPos];
        break;
      }
      case "Home": {
        targetIndex = enabledIndices[0];
        break;
      }
      case "End": {
        targetIndex = enabledIndices[enabledIndices.length - 1];
        break;
      }
      default:
        return;
    }

    if (targetIndex === undefined) return;
    event.preventDefault();
    const targetItem = items[targetIndex];
    if (!targetItem) return;
    selectValue(targetItem.value);
    tabRefs.current.get(targetItem.value)?.focus();
  };

  const hasPanels = items.some((item) => item.content !== undefined);
  const activeItem = items.find((item) => item.value === activeValue);

  return (
    <div
      ref={ref}
      className={cn(fullWidth || hasPanels ? "w-full" : "w-fit max-w-full", className)}
      {...rest}
    >
      <div
        ref={listRef}
        role="tablist"
        aria-orientation="horizontal"
        aria-label={ariaLabel}
        className={cn(
          "relative flex flex-nowrap items-center gap-4 overflow-x-auto border-b border-border [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          listClassName,
        )}
      >
        {items.map((item, index) => {
          const isSelected = item.value === activeValue;
          const tabId = `${baseId}-tab-${item.value}`;
          const panelId = `${baseId}-panel-${item.value}`;

          return (
            <button
              key={item.value}
              ref={(node) => {
                if (node) {
                  tabRefs.current.set(item.value, node);
                } else {
                  tabRefs.current.delete(item.value);
                }
              }}
              id={tabId}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={hasPanels ? panelId : undefined}
              tabIndex={isSelected ? 0 : -1}
              disabled={item.disabled}
              onClick={() => {
                if (!item.disabled) {
                  selectValue(item.value);
                }
              }}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={cn(
                "relative -mb-px inline-flex shrink-0 cursor-pointer select-none items-center gap-1.5 whitespace-nowrap border-b-2 border-transparent px-0.5 py-2 text-[13px] transition-colors duration-[var(--motion-fast)] ease-[var(--ease-out)]",
                "focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2",
                "disabled:cursor-not-allowed disabled:opacity-45",
                isSelected
                  ? "font-semibold text-text"
                  : "font-medium text-text-dim hover:text-text disabled:hover:text-text-dim",
                isSelected && !indicator.visible && "border-b-brand",
              )}
            >
              {item.icon ? (
                <span aria-hidden="true" className="inline-flex shrink-0 items-center">
                  {item.icon}
                </span>
              ) : null}
              <span>{item.label}</span>
              {item.count !== undefined ? (
                <span className="ml-0.5 text-xs font-normal tabular-nums text-muted">
                  {item.count}
                </span>
              ) : null}
            </button>
          );
        })}

        {indicator.visible ? (
          <span
            aria-hidden="true"
            data-msui-tab-indicator="true"
            style={{
              width: `${indicator.width}px`,
              transform: `translateX(${indicator.left}px)`,
            }}
            className="pointer-events-none absolute -bottom-px left-0 h-[2px] rounded-full bg-brand transition-[transform,width] duration-[var(--motion-fast)] ease-[var(--ease-out)] motion-reduce:transition-none"
          />
        ) : null}
      </div>

      {hasPanels && activeItem ? (
        <div
          role="tabpanel"
          id={`${baseId}-panel-${activeItem.value}`}
          aria-labelledby={`${baseId}-tab-${activeItem.value}`}
          tabIndex={0}
          className={cn(
            "pt-4 focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2",
            panelClassName,
          )}
        >
          {activeItem.content}
        </div>
      ) : null}
    </div>
  );
}

export interface SlidingTabPanelProps extends ComponentPropsWithRef<"div"> {
  /** 与当前选中 Tab 对应的标识值 */
  active?: boolean;
}

export function SlidingTabPanel({
  active = true,
  className,
  children,
  ref,
  ...rest
}: SlidingTabPanelProps) {
  if (!active) return null;
  return (
    <div ref={ref} role="tabpanel" tabIndex={0} className={cn("pt-4", className)} {...rest}>
      {children}
    </div>
  );
}
