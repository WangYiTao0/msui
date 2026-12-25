import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  EmptyState,
  Notice,
  Skeleton,
  StatCard,
  StatusDot,
} from "../../src/primitives";

describe("Badge, StatusDot, Notice, Card, StatCard, EmptyState & Skeleton", () => {
  it("renders Badge variants and StatusDot with accessible label", () => {
    render(
      <div>
        <Badge tone="ok" variant="soft" dot pulse>
          运行正常
        </Badge>
        <Badge tone="warn" variant="outline">
          待更新
        </Badge>
        <Badge tone="neutral" variant="solid">
          中性实色
        </Badge>
        <StatusDot tone="error" aria-label="连接中断" />
      </div>,
    );

    expect(screen.getByText("运行正常")).toBeInTheDocument();
    expect(screen.getByText("待更新")).toBeInTheDocument();
    expect(screen.getByText("中性实色")).toHaveClass("bg-text", "text-card");
    expect(screen.getByRole("img", { name: "连接中断" })).toBeInTheDocument();
  });

  it("uses role='alert' for error Notice and role='status' for non-error Notice", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(
      <div>
        <Notice tone="error" title="校验失败" onClose={onClose}>
          两个目录不能重叠
        </Notice>
        <Notice tone="info" title="提示">
          正在后台同步
        </Notice>
      </div>,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("两个目录不能重叠");
    expect(screen.getByRole("status")).toHaveTextContent("正在后台同步");

    await user.click(screen.getByRole("button", { name: "关闭提示" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("renders Card composition and StatCard reading", () => {
    render(
      <div>
        <Card interactive>
          <CardHeader>
            <div>
              <CardTitle>数据源配置</CardTitle>
              <CardDescription>连接本地目录与共享盘</CardDescription>
            </div>
          </CardHeader>
          <CardBody>已配置 3 个目录</CardBody>
          <CardFooter>
            <Button size="sm">编辑</Button>
          </CardFooter>
        </Card>
        <StatCard label="今日处理" value="1,284" delta="+12%" deltaTone="ok" description="较昨日增长" />
      </div>,
    );

    expect(screen.getByText("数据源配置")).toBeInTheDocument();
    expect(screen.getByText("已配置 3 个目录")).toBeInTheDocument();
    expect(screen.getByText("1,284")).toBeInTheDocument();
    expect(screen.getByText("+12%")).toBeInTheDocument();
  });

  it("renders EmptyState with action and Skeleton placeholders", () => {
    const { container } = render(
      <div>
        <EmptyState
          title="暂无运行记录"
          description="点击下方按钮发起首次扫描"
          action={<Button variant="primary">开始扫描</Button>}
        />
        <Skeleton variant="text" lines={3} />
        <Skeleton variant="circle" width={36} height={36} />
      </div>,
    );

    expect(screen.getByText("暂无运行记录")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "开始扫描" })).toBeInTheDocument();
    expect(container.querySelectorAll(".animate-pulse").length).toBe(4);
  });
});
