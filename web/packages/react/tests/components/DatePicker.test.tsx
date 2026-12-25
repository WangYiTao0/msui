import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DatePicker, DateRangePicker } from "../../src/components";

describe("DatePicker & DateRangePicker", () => {
  it("opens Chinese calendar, selects a date, and clears it", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <DatePicker
        defaultValue={new Date(2026, 4, 10)}
        onChange={onChange}
      />,
    );

    const trigger = screen.getByRole("button", { name: "选择日期" });
    expect(trigger).toHaveTextContent("2026-05-10");

    await user.click(trigger);

    const dialog = await screen.findByRole("dialog", { name: "日历面板" });
    expect(dialog).toBeInTheDocument();

    // Select day 15 of May 2026
    const day15 = screen.getByRole("button", { name: /15/ });
    await user.click(day15);

    expect(onChange).toHaveBeenCalled();
    expect(trigger).toHaveTextContent("2026-05-15");

    // Clear selected date
    await user.click(screen.getByRole("button", { name: "清除日期" }));
    expect(trigger).toHaveTextContent("选择日期");
  });

  it("DateRangePicker applies quick preset (近 7 天)", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(<DateRangePicker onChange={onChange} />);

    const trigger = screen.getByRole("button", { name: "选择日期范围" });
    await user.click(trigger);

    const presetBtn = await screen.findByRole("button", { name: "近 7 天" });
    await user.click(presetBtn);

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        from: expect.any(Date),
        to: expect.any(Date),
      }),
    );

    await waitFor(() => {
      expect(trigger).toHaveTextContent("至");
    });
  });
});
