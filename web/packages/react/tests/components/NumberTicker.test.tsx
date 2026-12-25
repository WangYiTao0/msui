import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NumberTicker } from "../../src/components";

describe("NumberTicker", () => {
  it("formats currency with thousand separators, decimals, prefix and suffix in jsdom", () => {
    render(
      <NumberTicker
        data-testid="amount"
        value={123456.7}
        decimals={2}
        prefix="¥"
        suffix=" 元"
        tone="ok"
        size="lg"
      />,
    );

    const el = screen.getByTestId("amount");
    expect(el).toHaveTextContent("¥123,456.70 元");
    expect(el.className).toContain("tabular-nums");
    expect(el.className).toContain("text-ok");
    expect(el.className).toContain("text-3xl");
  });

  it("supports disabling grouping and rendering percentage values", () => {
    render(
      <NumberTicker
        data-testid="rate"
        value={98.5}
        decimals={1}
        useGrouping={false}
        suffix="%"
        tone="info"
      />,
    );

    const el = screen.getByTestId("rate");
    expect(el).toHaveTextContent("98.5%");
    expect(el.className).toContain("text-info");
  });
});
