import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DataTable, type ColumnDef } from "../../src/components";

interface OrderRow {
  id: string;
  code: string;
  qty: number;
  line: string;
}

const SAMPLE_DATA: OrderRow[] = [
  { id: "1", code: "WO-1002", qty: 300, line: "装配一车间" },
  { id: "2", code: "WO-1001", qty: 120, line: "包装二车间" },
  { id: "3", code: "WO-1003", qty: 500, line: "装配一车间" },
];

const COLUMNS: ColumnDef<OrderRow>[] = [
  { accessorKey: "code", header: "工单号" },
  { accessorKey: "qty", header: "数量" },
  { accessorKey: "line", header: "产线" },
];

describe("DataTable", () => {
  it("sorts columns by clicking header and filters globally", async () => {
    const user = userEvent.setup();
    render(<DataTable data={SAMPLE_DATA} columns={COLUMNS} getRowId={(r) => r.id} />);

    // Initial order: 300, 120, 500
    const getFirstRowCode = () => {
      const rows = screen.getAllByRole("row").slice(1);
      return within(rows[0]!).getAllByRole("cell")[0]!.textContent;
    };
    expect(getFirstRowCode()).toBe("WO-1002");

    // Click 数量 header (numeric column defaults to desc first: 500 -> WO-1003)
    const qtySortBtn = screen.getByRole("button", { name: "数量" });
    await user.click(qtySortBtn);
    expect(getFirstRowCode()).toBe("WO-1003");

    // Click again to sort ascending (120 -> WO-1001)
    await user.click(qtySortBtn);
    expect(getFirstRowCode()).toBe("WO-1001");

    // Click a third time to clear sorting (back to original order -> WO-1002)
    await user.click(qtySortBtn);
    expect(getFirstRowCode()).toBe("WO-1002");

    // Global search filter
    const searchInput = screen.getByPlaceholderText("搜索表格内容…");
    await user.type(searchInput, "包装二车间");

    expect(screen.getByText("WO-1001")).toBeInTheDocument();
    expect(screen.queryByText("WO-1003")).not.toBeInTheDocument();
    expect(screen.getByText("已筛选 1 条")).toBeInTheDocument();
  });

  it("supports multiple row selection and reports selected count", async () => {
    const user = userEvent.setup();
    const onSelectionChange = vi.fn();

    render(
      <DataTable
        data={SAMPLE_DATA}
        columns={COLUMNS}
        getRowId={(r) => r.id}
        selectionMode="multiple"
        onRowSelectionChange={onSelectionChange}
      />,
    );

    const firstCheckbox = screen.getByLabelText("选择第 1 行");
    await user.click(firstCheckbox);

    expect(screen.getByText("已选 1 条")).toBeInTheDocument();
    expect(onSelectionChange).toHaveBeenCalledWith({ "1": true });

    const selectAll = screen.getByLabelText("全选当前行");
    await user.click(selectAll);
    expect(screen.getByText("已选 3 条")).toBeInTheDocument();
  });

  it("renders loading and empty states cleanly", () => {
    const { rerender } = render(
      <DataTable data={[]} columns={COLUMNS} loading loadingText="正在拉取工单…" />,
    );
    expect(screen.getByText("正在拉取工单…")).toBeInTheDocument();

    rerender(<DataTable data={[]} columns={COLUMNS} empty="没有符合条件的工单" />);
    expect(screen.getByText("没有符合条件的工单")).toBeInTheDocument();
  });
});
