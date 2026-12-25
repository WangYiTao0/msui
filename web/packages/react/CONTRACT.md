# @msui/react Wave 2 并行施工契约

本文件约定 Wave 2 三路并行工人（2A / 2B / 2C）的目录边界、命名规范、样式红线与单测要求。请严格遵守边界，**不要修改 `web/package.json`、`web/packages/react/package.json`、`web/tsconfig.base.json`、`src/msui/*` 及其他小组目录**。

## 1. 目录隔离边界

| 工人 | 独占源码目录 | 独占出口文件 | 独占测试目录 |
|---|---|---|---|
| **Wave 2A（基础件）** | `src/primitives/**` | `src/primitives/index.ts` | `tests/primitives/**` |
| **Wave 2B（高阶交互件）** | `src/components/**` | `src/components/index.ts` | `tests/components/**` |
| **Wave 2C（桌面运行时与模板）** | `src/runtime/**` | `src/runtime/index.ts` | `tests/runtime/**` |

公共共享文件（只读使用，Wave 2 不改动）：
- `src/utils/cn.ts`：`cn(...inputs)` 合并 Tailwind 冲突类
- `src/types.ts`：`Tone`、`Size`、`ThemePreference`、`EffectiveTheme`、`BridgeClient`、`BridgeReply`、`RunLog*`
- `src/index.ts`：已 `export *` 汇总三路出口，各组只需在各自 `index.ts` 导出即可自动出现在主入口与子入口

## 2. 唯一配色真源与样式红线

- **零字面色值**：`src/` 下除 `src/styles/generated/` 外的任意 `.ts` / `.tsx` / `.css` 文件**严禁出现任何字面颜色值**（十六进制色码或 CSS 颜色函数），`tests/tokens-gate.test.ts` 会自动扫描并拦截。
- **全部走语义 token**：
  - Tailwind 类名：`bg-win`、`bg-card`、`bg-card-hover`、`bg-side`、`bg-btn-bg`、`bg-input-bg`、`text-text`、`text-text-dim`、`text-muted`、`border-border`、`border-border-subtle`、`bg-brand`、`text-on-brand`、`text-ok`、`bg-ok-bg`、`text-warn`、`bg-warn-bg`、`text-info`、`bg-info-bg`、`text-error`、`bg-error-bg` 等。
  - CSS 变量：需要阴影或光学高光时使用 `var(--card-shadow)`、`var(--btn-shadow)`、`var(--focus-halo)` 或 `theme.css` 提供的 `.msui-surface-*` 工具类。
  - 禁止在半透明 token 上叠加 Tailwind 透明度后缀（如 `bg-brand/20`），避免编译出非法颜色混合函数。

## 3. 命名、导出与可访问性规范

- **文件与组件命名**：组件文件使用 `PascalCase.tsx`（如 `Button.tsx`），Hooks 使用 `useCamelCase.ts`（如 `useTheme.ts`），均使用具名导出（不用 `default export`）。
- **Props 规范**：
  - 透传原生 HTML 属性并支持 `className`（用 `cn()` 合并，调用方 `className` 放最后）。
  - React 19 直接接收 `ref` prop，无需 `forwardRef` 包裹。
- **可访问性（A11y）**：
  - 交互控件必须支持键盘操作（Enter / Space / Escape / 方向键）与 `:focus-visible` 焦点环。
  - 图标按钮必须提供 `aria-label`；状态提示与错误条使用 `role="status"` / `role="alert"`。
  - 尊重 `prefers-reduced-motion: reduce`。

## 4. 单测写法与验证命令

单测放在各自独占测试目录（Vitest + Testing Library + jsdom，全局已注入 `jest-dom` 断言）：

```tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Button } from "../../src/primitives";

describe("Button", () => {
  it("triggers onClick", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<Button onClick={onClick}>确定</Button>);
    await user.click(screen.getByRole("button", { name: "确定" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
```

提交前必跑：
```sh
npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build
```
