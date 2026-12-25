import { useCallback, useMemo, useState, type ReactNode } from "react";
import {
  columnFilteringFeature,
  createFilteredRowModel,
  createSortedRowModel,
  filterFns,
  flexRender,
  globalFilteringFeature,
  rowSelectionFeature,
  rowSortingFeature,
  sortFns,
  tableFeatures,
  useTable,
  type CellData,
  type ColumnDef as TanstackColumnDef,
  type RowData,
  type RowSelectionState,
  type SortingState,
} from "@tanstack/react-table";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Loader2,
  Rows3,
  Search,
  X,
} from "lucide-react";
import { cn } from "../utils/cn";

export const dataTableFeatures = tableFeatures({
  rowSortingFeature,
  columnFilteringFeature,
  globalFilteringFeature,
  rowSelectionFeature,
  sortedRowModel: createSortedRowModel(),
  filteredRowModel: createFilteredRowModel(),
  sortFns,
  filterFns,
});

export type DataTableFeatures = typeof dataTableFeatures;

/** 绑定 DataTable 内置特性集的列定义，业务方无需额外安装 @tanstack/react-table */
export type ColumnDef<
  TData extends RowData,
  TValue extends CellData = CellData,
> = TanstackColumnDef<DataTableFeatures, TData, TValue>;

export type { RowSelectionState, SortingState };

export interface DataTableProps<TData extends RowData> {
  /** 表格数据 */
  data: TData[];
  /** 列定义 */
  columns: ColumnDef<TData, any>[];
  /** 获取稳定行 ID */
  getRowId?: (originalRow: TData, index: number) => string;
  /** 开启全局搜索框，默认 true */
  searchable?: boolean;
  /** 搜索框占位符 */
  searchPlaceholder?: string;
  /** 受控全局搜索词 */
  globalFilter?: string;
  /** 全局搜索词变更回调 */
  onGlobalFilterChange?: (value: string) => void;
  /** 行选择模式，默认 none */
  selectionMode?: "none" | "single" | "multiple";
  /** 受控行选择状态 */
  rowSelection?: RowSelectionState;
  /** 行选择变更回调 */
  onRowSelectionChange?: (next: RowSelectionState) => void;
  /** 点击行回调 */
  onRowClick?: (row: TData) => void;
  /** 粘性表头，默认 true */
  stickyHeader?: boolean;
  /** 表格最大高度（用于粘性表头滚动） */
  maxHeight?: number | string;
  /** 斑马纹，默认 false */
  striped?: boolean;
  /** 紧凑密度，默认 false */
  compact?: boolean;
  /** 是否在工具栏显示紧凑密度切换按钮，默认 false */
  showDensityToggle?: boolean;
  /** 加载中状态 */
  loading?: boolean;
  /** 加载中文案 */
  loadingText?: ReactNode;
  /** 空数据自定义渲染 */
  empty?: ReactNode;
  /** 是否展示底部统计栏，默认 true */
  showFooter?: boolean;
  /** 顶部工具栏右侧扩展区 */
  toolbarExtra?: ReactNode;
  /** 外层容器样式 */
  className?: string;
}

/**
 * 桌面业务宽表组件（基于 @tanstack/react-table v9）。
 * 支持列排序、全局搜索、粘性表头、行单选/多选、斑马纹、紧凑密度切换与底部统计行。
 */
export function DataTable<TData extends RowData>({
  data,
  columns,
  getRowId,
  searchable = true,
  searchPlaceholder = "搜索表格内容…",
  globalFilter: controlledGlobalFilter,
  onGlobalFilterChange,
  selectionMode = "none",
  rowSelection: controlledRowSelection,
  onRowSelectionChange,
  onRowClick,
  stickyHeader = true,
  maxHeight,
  striped = false,
  compact: defaultCompact = false,
  showDensityToggle = false,
  loading = false,
  loadingText = "正在加载数据…",
  empty = "暂无数据",
  showFooter = true,
  toolbarExtra,
  className,
}: DataTableProps<TData>) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [uncontrolledFilter, setUncontrolledFilter] = useState("");
  const [uncontrolledSelection, setUncontrolledSelection] =
    useState<RowSelectionState>({});
  const [isCompact, setIsCompact] = useState(defaultCompact);

  const isFilterControlled = controlledGlobalFilter !== undefined;
  const currentFilter = isFilterControlled
    ? controlledGlobalFilter
    : uncontrolledFilter;

  const isSelectionControlled = controlledRowSelection !== undefined;
  const currentSelection = isSelectionControlled
    ? controlledRowSelection
    : uncontrolledSelection;

  const handleFilterChange = useCallback(
    (next: string) => {
      if (!isFilterControlled) {
        setUncontrolledFilter(next);
      }
      onGlobalFilterChange?.(next);
    },
    [isFilterControlled, onGlobalFilterChange],
  );

  const handleSelectionUpdater = useCallback(
    (
      updater:
        | RowSelectionState
        | ((prev: RowSelectionState) => RowSelectionState),
    ) => {
      const next =
        typeof updater === "function" ? updater(currentSelection) : updater;
      if (!isSelectionControlled) {
        setUncontrolledSelection(next);
      }
      onRowSelectionChange?.(next);
    },
    [currentSelection, isSelectionControlled, onRowSelectionChange],
  );

  const resolvedColumns = useMemo<ColumnDef<TData, any>[]>(() => {
    if (selectionMode !== "multiple") {
      return columns;
    }
    const selectColumn: ColumnDef<TData, any> = {
      id: "__msui_select",
      enableSorting: false,
      enableGlobalFilter: false,
      header: ({ table }) => (
        <input
          type="checkbox"
          aria-label="全选当前行"
          checked={table.getIsAllRowsSelected()}
          ref={(el) => {
            if (el) {
              el.indeterminate = table.getIsSomeRowsSelected();
            }
          }}
          onChange={table.getToggleAllRowsSelectedHandler()}
          className="h-3.5 w-3.5 cursor-pointer accent-brand"
        />
      ),
      cell: ({ row }) => (
        <input
          type="checkbox"
          aria-label={`选择第 ${row.index + 1} 行`}
          checked={row.getIsSelected()}
          disabled={!row.getCanSelect()}
          onChange={row.getToggleSelectedHandler()}
          onClick={(e) => e.stopPropagation()}
          className="h-3.5 w-3.5 cursor-pointer accent-brand"
        />
      ),
    };
    return [selectColumn, ...columns];
  }, [columns, selectionMode]);

  const table = useTable<DataTableFeatures, TData>({
    features: dataTableFeatures,
    data,
    columns: resolvedColumns,
    getRowId,
    enableRowSelection: selectionMode !== "none",
    enableMultiRowSelection: selectionMode === "multiple",
    globalFilterFn: "includesString",
    state: {
      sorting,
      globalFilter: currentFilter,
      rowSelection: currentSelection,
    },
    onSortingChange: setSorting,
    onGlobalFilterChange: (updater) => {
      const next =
        typeof updater === "function" ? updater(currentFilter) : updater;
      handleFilterChange(String(next ?? ""));
    },
    onRowSelectionChange: handleSelectionUpdater,
  });

  const rows = table.getRowModel().rows;
  const totalCount = data.length;
  const filteredCount = rows.length;
  const selectedCount = Object.values(currentSelection).filter(Boolean).length;
  const isFiltered = currentFilter.trim().length > 0;
  const showToolbar = searchable || showDensityToggle || Boolean(toolbarExtra);

  const cellPadding = isCompact ? "px-2.5 py-1.5" : "px-3 py-2.5";
  const headerPadding = isCompact ? "px-2.5 py-1.5" : "px-3 py-2";

  return (
    <div
      className={cn(
        "flex flex-col overflow-hidden rounded-lg border border-border bg-card text-text",
        className,
      )}
      style={{ boxShadow: "var(--card-inner-glow), var(--card-shadow)" }}
    >
      {showToolbar ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle bg-side px-3 py-2">
          {searchable ? (
            <div className="msui-surface-input relative flex min-w-[200px] max-w-[320px] flex-1 items-center rounded-md px-2.5">
              <Search className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
              <input
                type="text"
                value={currentFilter}
                onChange={(e) => handleFilterChange(e.target.value)}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="h-7 w-full bg-transparent px-2 text-xs text-text outline-none placeholder:text-muted"
              />
              {currentFilter ? (
                <button
                  type="button"
                  aria-label="清除搜索"
                  onClick={() => handleFilterChange("")}
                  className="flex h-4 w-4 items-center justify-center rounded text-muted hover:text-text"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            {toolbarExtra}
            {showDensityToggle ? (
              <button
                type="button"
                onClick={() => setIsCompact((prev) => !prev)}
                aria-pressed={isCompact}
                className="msui-surface-btn inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs text-text-dim hover:text-text"
              >
                <Rows3 className="h-3.5 w-3.5" aria-hidden="true" />
                {isCompact ? "宽松" : "紧凑"}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      <div
        className="relative w-full overflow-auto"
        style={maxHeight !== undefined ? { maxHeight } : undefined}
      >
        <table className="w-full border-collapse text-left text-xs">
          <thead
            className={cn(
              "bg-table-head text-text-dim",
              stickyHeader && "sticky top-0 z-10",
            )}
          >
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id} className="border-b border-border-subtle">
                {headerGroup.headers.map((header) => {
                  const canSort = header.column.getCanSort();
                  const sorted = header.column.getIsSorted();
                  const align = (
                    header.column.columnDef.meta as { align?: "left" | "center" | "right" } | undefined
                  )?.align;
                  return (
                    <th
                      key={header.id}
                      scope="col"
                      aria-sort={
                        sorted === "asc"
                          ? "ascending"
                          : sorted === "desc"
                            ? "descending"
                            : canSort
                              ? "none"
                              : undefined
                      }
                      className={cn(
                        headerPadding,
                        "whitespace-nowrap font-medium select-none",
                        header.column.id === "__msui_select" && "w-9 text-center",
                        align === "right" && "text-right",
                        align === "center" && "text-center",
                      )}
                    >
                      {header.isPlaceholder ? null : canSort ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className={cn(
                            "inline-flex items-center gap-1 font-medium text-text-dim transition-colors hover:text-text",
                            align === "right" ? "ml-auto text-right" : "text-left",
                          )}
                        >
                          {flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )}
                          {sorted === "asc" ? (
                            <ArrowUp className="h-3 w-3 text-brand" aria-hidden="true" />
                          ) : sorted === "desc" ? (
                            <ArrowDown className="h-3 w-3 text-brand" aria-hidden="true" />
                          ) : (
                            <ArrowUpDown
                              className="h-3 w-3 text-muted"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      ) : (
                        flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>

          <tbody className="divide-y divide-border-subtle">
            {loading ? (
              <tr>
                <td
                  colSpan={resolvedColumns.length}
                  className="py-10 text-center text-xs text-muted"
                  role="status"
                >
                  <span className="inline-flex items-center gap-2">
                    <Loader2
                      className="h-4 w-4 animate-spin text-brand"
                      aria-hidden="true"
                    />
                    {loadingText}
                  </span>
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td
                  colSpan={resolvedColumns.length}
                  className="py-10 text-center text-xs text-muted"
                >
                  {empty}
                </td>
              </tr>
            ) : (
              rows.map((row, rowIndex) => {
                const isSelected = row.getIsSelected();
                return (
                  <tr
                    key={row.id}
                    data-selected={isSelected || undefined}
                    onClick={() => {
                      if (selectionMode === "single") {
                        row.toggleSelected(!isSelected);
                      } else if (selectionMode === "multiple") {
                        row.toggleSelected();
                      }
                      onRowClick?.(row.original);
                    }}
                    className={cn(
                      "transition-colors",
                      (selectionMode !== "none" || Boolean(onRowClick)) &&
                        "cursor-pointer",
                      isSelected
                        ? "bg-row-selected"
                        : striped && rowIndex % 2 === 1
                          ? "bg-side hover:bg-card-hover"
                          : "bg-card hover:bg-card-hover",
                    )}
                  >
                    {row.getAllCells().map((cell) => {
                      const align = (
                        cell.column.columnDef.meta as { align?: "left" | "center" | "right" } | undefined
                      )?.align;
                      return (
                        <td
                          key={cell.id}
                          className={cn(
                            cellPadding,
                            "text-text",
                            cell.column.id === "__msui_select" && "w-9 text-center",
                            align === "right" && "text-right",
                            align === "center" && "text-center",
                          )}
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {showFooter ? (
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle bg-side px-3 py-1.5 text-[11px] text-muted tabular-nums"
          role="status"
        >
          <div className="flex items-center gap-3">
            <span>共 {totalCount} 条</span>
            {isFiltered ? <span>已筛选 {filteredCount} 条</span> : null}
          </div>
          {selectionMode !== "none" ? (
            <span className={selectedCount > 0 ? "text-text" : undefined}>
              已选 {selectedCount} 条
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
