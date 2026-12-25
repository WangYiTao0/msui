import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { FileDropzone, formatFileSize } from "../../src/components";

describe("FileDropzone", () => {
  it("accepts dropped files, displays formatted size, and supports removing files", async () => {
    const user = userEvent.setup();
    const onFilesChange = vi.fn();

    const { container } = render(
      <FileDropzone
        accept={{ "text/csv": [".csv"] }}
        onFilesChange={onFilesChange}
      />,
    );

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const csvFile = new File(["a,b\n1,2"], "schedule.csv", { type: "text/csv" });

    fireEvent.change(input, { target: { files: [csvFile] } });

    expect(await screen.findByText("schedule.csv")).toBeInTheDocument();
    expect(screen.getByText(formatFileSize(csvFile.size))).toBeInTheDocument();
    expect(onFilesChange).toHaveBeenCalledWith([csvFile]);

    await user.click(screen.getByRole("button", { name: "移除文件 schedule.csv" }));
    expect(screen.queryByText("schedule.csv")).not.toBeInTheDocument();
  });

  it("shows Chinese rejection message for invalid file types", async () => {
    const { container } = render(
      <FileDropzone accept={{ "text/csv": [".csv"] }} />,
    );

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const badFile = new File(["binary"], "malware.exe", {
      type: "application/x-msdownload",
    });

    fireEvent.change(input, { target: { files: [badFile] } });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("malware.exe");
    expect(alert).toHaveTextContent("文件类型不支持");
  });

  it("supports desktop bridge onNativePick and renders local disk paths", async () => {
    const user = userEvent.setup();
    const onNativePick = vi
      .fn<() => Promise<string[] | null>>()
      .mockResolvedValue(["C:\\Data\\quote_2026.xlsx", "C:\\Data\\bom.csv"]);
    const onNativePathsChange = vi.fn();

    render(
      <FileDropzone
        onNativePick={onNativePick}
        onNativePathsChange={onNativePathsChange}
      />,
    );

    await user.click(screen.getByRole("button", { name: "系统选择文件" }));

    expect(onNativePick).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("C:\\Data\\quote_2026.xlsx")).toBeInTheDocument();
    expect(screen.getByText("C:\\Data\\bom.csv")).toBeInTheDocument();
    expect(onNativePathsChange).toHaveBeenCalledWith([
      "C:\\Data\\quote_2026.xlsx",
      "C:\\Data\\bom.csv",
    ]);

    await user.click(
      screen.getByRole("button", { name: "移除路径 C:\\Data\\bom.csv" }),
    );
    await waitFor(() => {
      expect(screen.queryByText("C:\\Data\\bom.csv")).not.toBeInTheDocument();
    });
  });
});
