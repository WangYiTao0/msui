import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Field, Input, Select, Textarea } from "../../src/primitives";

describe("Field, Input, Textarea & Select", () => {
  it("associates Field label, hint, and error alert with child Input", () => {
    render(
      <Field label="输出目录" hint="请选择本地磁盘路径" error="目录路径不能为空" required>
        <Input placeholder="C:\\Output" />
      </Field>,
    );

    const input = screen.getByLabelText(/输出目录/);
    const alert = screen.getByRole("alert");

    expect(alert).toHaveTextContent("目录路径不能为空");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toBeRequired();

    const describedBy = input.getAttribute("aria-describedby") ?? "";
    expect(describedBy).toContain(alert.id);
    expect(describedBy).toContain(screen.getByText("请选择本地磁盘路径").id);
  });

  it("supports horizontal Field layout and Input clearable action", async () => {
    const user = userEvent.setup();
    const onClear = vi.fn();

    render(
      <Field label="关键词" layout="horizontal">
        <Input defaultValue="hello" clearable onClear={onClear} leadingIcon={<span data-testid="lead" />} />
      </Field>,
    );

    const input = screen.getByLabelText("关键词") as HTMLInputElement;
    expect(input.value).toBe("hello");
    expect(screen.getByTestId("lead")).toBeInTheDocument();

    const clearBtn = screen.getByRole("button", { name: "清除" });
    await user.click(clearBtn);

    expect(onClear).toHaveBeenCalledTimes(1);
    expect(input.value).toBe("");
    expect(screen.queryByRole("button", { name: "清除" })).not.toBeInTheDocument();
  });

  it("renders Textarea with mono font and invalid state", () => {
    render(
      <Field label="配置内容" error="格式不正确">
        <Textarea mono placeholder="输入 JSON" />
      </Field>,
    );

    const textarea = screen.getByLabelText("配置内容");
    expect(textarea).toHaveClass("font-mono");
    expect(textarea).toHaveAttribute("aria-invalid", "true");
  });

  it("renders native Select and handles selection change", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <Field label="导出格式">
        <Select defaultValue="xlsx" onChange={onChange}>
          <option value="xlsx">Excel (.xlsx)</option>
          <option value="csv">CSV (.csv)</option>
        </Select>
      </Field>,
    );

    const select = screen.getByLabelText("导出格式") as HTMLSelectElement;
    expect(select.value).toBe("xlsx");

    await user.selectOptions(select, "csv");
    expect(select.value).toBe("csv");
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
