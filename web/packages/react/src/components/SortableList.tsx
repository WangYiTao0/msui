import { useCallback, useMemo, type CSSProperties, type ReactNode } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { cn } from "../utils/cn";

export interface SortableItemRenderContext {
  /** 绑定到自定义拖拽抓手上的属性与事件 */
  dragHandleProps: Record<string, unknown>;
  /** 当前条目是否处于拖拽中 */
  isDragging: boolean;
  /** 条目在列表中的当前索引 */
  index: number;
}

export interface SortableListProps<T> {
  /** 待排序列表数据 */
  items: T[];
  /** 获取每项唯一稳定 ID */
  getId: (item: T) => string;
  /** 拖拽排序完成后回调新顺序数组 */
  onReorder: (nextItems: T[]) => void;
  /** 自定义每项内容渲染 */
  renderItem: (item: T, ctx: SortableItemRenderContext) => ReactNode;
  /** 是否默认在左侧渲染抓手图标按钮，默认 true */
  showDefaultHandle?: boolean;
  /** 禁用拖拽排序 */
  disabled?: boolean;
  /** 列表无障碍标签 */
  ariaLabel?: string;
  /** 列表容器样式 */
  className?: string;
  /** 单条容器样式 */
  itemClassName?: string;
}

interface SortableRowProps<T> {
  id: string;
  item: T;
  index: number;
  disabled: boolean;
  showDefaultHandle: boolean;
  itemClassName?: string;
  renderItem: (item: T, ctx: SortableItemRenderContext) => ReactNode;
}

function SortableRow<T>({
  id,
  item,
  index,
  disabled,
  showDefaultHandle,
  itemClassName,
  renderItem,
}: SortableRowProps<T>) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled });

  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    boxShadow: isDragging
      ? "var(--card-inner-glow), 0 12px 32px var(--shadow-pop)"
      : "var(--card-inner-glow), var(--card-shadow)",
  };

  const dragHandleProps: Record<string, unknown> = {
    ...attributes,
    ...(disabled ? {} : listeners),
  };

  return (
    <li
      ref={setNodeRef}
      style={style}
      data-dragging={isDragging || undefined}
      className={cn(
        "flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm text-text transition-colors",
        isDragging
          ? "relative z-10 border-brand bg-card-hover opacity-95"
          : "border-border-subtle hover:border-border-hover",
        itemClassName,
      )}
    >
      {showDefaultHandle ? (
        <button
          type="button"
          aria-label={`拖拽调整第 ${index + 1} 项顺序`}
          disabled={disabled}
          className={cn(
            "flex h-6 w-6 shrink-0 cursor-grab items-center justify-center rounded text-muted transition-colors hover:bg-wash hover:text-text active:cursor-grabbing",
            disabled && "cursor-not-allowed opacity-40",
          )}
          {...dragHandleProps}
        >
          <GripVertical className="h-4 w-4" aria-hidden="true" />
        </button>
      ) : null}

      <div className="min-w-0 flex-1">
        {renderItem(item, { dragHandleProps, isDragging, index })}
      </div>
    </li>
  );
}

/**
 * 通用垂直拖拽排序列表（基于 @dnd-kit/core + @dnd-kit/sortable）。
 * 支持鼠标拖拽与键盘方向键排序，完整无障碍。
 */
export function SortableList<T>({
  items,
  getId,
  onReorder,
  renderItem,
  showDefaultHandle = true,
  disabled = false,
  ariaLabel = "可排序列表",
  className,
  itemClassName,
}: SortableListProps<T>) {
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 4 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const itemIds = useMemo(() => items.map(getId), [items, getId]);

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      if (disabled) return;
      const { active, over } = event;
      if (!over || active.id === over.id) return;

      const oldIndex = itemIds.indexOf(String(active.id));
      const newIndex = itemIds.indexOf(String(over.id));
      if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return;

      onReorder(arrayMove(items, oldIndex, newIndex));
    },
    [disabled, itemIds, items, onReorder],
  );

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
        <ul aria-label={ariaLabel} className={cn("flex flex-col gap-1.5", className)}>
          {items.map((item, index) => {
            const id = itemIds[index]!;
            return (
              <SortableRow
                key={id}
                id={id}
                item={item}
                index={index}
                disabled={disabled}
                showDefaultHandle={showDefaultHandle}
                itemClassName={itemClassName}
                renderItem={renderItem}
              />
            );
          })}
        </ul>
      </SortableContext>
    </DndContext>
  );
}
