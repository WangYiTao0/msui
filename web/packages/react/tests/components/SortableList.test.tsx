import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SortableList } from "../../src/components";

interface StepItem {
  id: string;
  title: string;
}

const STEPS: StepItem[] = [
  { id: "step-1", title: "拉取原始 BOM" },
  { id: "step-2", title: "清洗物料编码" },
  { id: "step-3", title: "写入排产主表" },
];

describe("SortableList", () => {
  it("renders items in exact order with accessible default drag handles", () => {
    const onReorder = vi.fn();
    render(
      <SortableList
        items={STEPS}
        getId={(item) => item.id}
        onReorder={onReorder}
        renderItem={(item) => <span>{item.title}</span>}
      />,
    );

    const list = screen.getByRole("list", { name: "可排序列表" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent("拉取原始 BOM");
    expect(rows[1]).toHaveTextContent("清洗物料编码");
    expect(rows[2]).toHaveTextContent("写入排产主表");

    expect(
      screen.getByRole("button", { name: "拖拽调整第 1 项顺序" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "拖拽调整第 3 项顺序" }),
    ).toBeInTheDocument();
  });

  it("supports custom drag handle via renderItem context when showDefaultHandle={false}", () => {
    const onReorder = vi.fn();
    render(
      <SortableList
        items={STEPS}
        getId={(item) => item.id}
        onReorder={onReorder}
        showDefaultHandle={false}
        renderItem={(item, { dragHandleProps, index }) => (
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label={`自定义抓手-${index + 1}`}
              {...dragHandleProps}
            >
              ::
            </button>
            <span>{item.title}</span>
          </div>
        )}
      />,
    );

    expect(
      screen.queryByRole("button", { name: "拖拽调整第 1 项顺序" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "自定义抓手-1" }),
    ).toBeInTheDocument();
  });
});
