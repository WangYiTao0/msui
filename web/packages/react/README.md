# @msui/react

`msui` 体系的 **React 19 + Tailwind CSS v4** 桌面小程序组件库与运行时底座。延续克制、高密度的原生桌面美学，唯一配色真源与老版 Python `msui` 共享（`src/msui/tokens.css` 与 `tokens-light.css`），深浅双主题开箱一致。

## 安装

### 方式一：安装 Release 发布的 `.tgz` 包（推荐用于独立仓库）

```sh
npm install https://github.com/WangYiTao0/msui/releases/download/v0.19.0/msui-react-0.19.0.tgz
```

### 方式二：本地路径联调（本仓或同机多仓开发）

在消费方项目的 `package.json` 中指向本地目录（需先在 `msui` 仓库跑过 `npm --prefix web run build`）：

```json
{
  "dependencies": {
    "@msui/react": "file:../msui/web/packages/react"
  }
}
```

> 同理，React 19 为 `peerDependencies`（`react >= 19`、`react-dom >= 19`），请确保宿主项目已安装。

## 快速开始

### 1. 引入样式与 Tailwind v4 语义主题

在入口 CSS（例如 `src/index.css`）顶部按顺序引入：

```css
@import "@msui/react/styles.css";
@import "tailwindcss";
@import "@msui/react/theme.css";
```

- `@msui/react/styles.css`：组件库预编译样式与 `tokens.css` / `tokens-light.css` CSS 变量。
- `@msui/react/theme.css`：将 `tokens.css` 的全部变量注册为 Tailwind v4 语义类（并清空默认调色板，防止写死色值）。

### 2. 在应用最外层包裹 `<MsuiProvider>`

```tsx
import { MsuiProvider, Toaster, useMsuiTheme, useMsuiZoom, useBridge } from "@msui/react";

export function App() {
  return (
    <MsuiProvider
      bridgeOptions={{
        mockHandlers: {
          ping: async () => ({ ok: true }),
        },
      }}
    >
      <MainWorkspace />
      <Toaster />
    </MsuiProvider>
  );
}
```

`<MsuiProvider>` 自动提供三项桌面运行时能力：
- **通信桥（`useBridge`）**：自动探测 Tauri (`__TAURI__`)、pywebview (`window.pywebview.api`)，浏览器直接打开时退化为 `mock` 模式。
- **深浅主题（`useMsuiTheme`）**：支持 `system` / `dark` / `light`，自动同步 `<html data-theme="light">` 与本地持久化。
- **高分屏缩放（`useMsuiZoom`）**：内置 `Ctrl/Cmd + +/-/0` 与滚轮缩放（75%–150%）及右下角百分比浮标。

## 全部导出组件速查表

按需从主入口 `@msui/react`（或子入口 `@msui/react/primitives`、`@msui/react/components`、`@msui/react/runtime`）具名导入：

### 基础件（Primitives）

| 组件 | 用途 |
|---|---|
| `Button` / `IconButton` | 四变体（`primary` / `secondary` / `ghost` / `danger`）、三尺寸、`loading` 忙碌态；`IconButton` 强制要求 `aria-label` |
| `Card` / `CardHeader` / `CardTitle` / `CardDescription` / `CardBody` / `CardFooter` / `StatCard` | 光学发丝边卡片容器与 KPI 指标读数卡 |
| `Badge` / `StatusDot` | 五种语义色（`neutral` / `info` / `ok` / `warn` / `error`）× `soft` / `solid` / `outline` 与呼吸脉冲状态圆点 |
| `Notice` | 内联状态提示条（`error` 自动 `role="alert"`，其余 `role="status"`），支持操作槽与关闭按钮 |
| `SlidingTabs` / `SlidingTabPanel` | 滑块跟随的分段标签，支持键盘方向键切换与计数徽标 |
| `Field` / `Input` / `Select` / `Textarea` | 自动关联 `id` / `aria-invalid` / `aria-describedby` 与错误提示的表单套件 |
| `Switch` / `Checkbox` | 开关与复选框（`Checkbox` 原生支持 `indeterminate` 半选态） |
| `Dialog` / `Drawer` | 模态对话框与左右侧滑抽屉，内置焦点管理与 Escape / 遮罩关闭 |
| `EmptyState` / `Skeleton` | 空数据引导占位与加载骨架屏（`text` / `rect` / `circle`） |

### 高阶交互件（Components）

| 组件 | 用途 |
|---|---|
| `Toaster` / `toast` | 全局轻提示与 `toast.promise()` 异步任务原位流转（基于 `sonner`） |
| `CommandPalette` | 全局 `Ctrl+K` / `Cmd+K` 命令搜索面板（基于 `cmdk`） |
| `Tooltip` / `Popover` / `DropdownMenu` | 自动防视口裁切翻转的悬浮提示、气泡与分组下拉菜单（基于 `@floating-ui/react`） |
| `DataTable` | 桌面业务宽表：排序、全局搜索、单选/多选、粘性表头、斑马纹与紧凑密度切换（基于 `@tanstack/react-table`） |
| `FileDropzone` / `formatFileSize` | 文件拖拽上传 + `onNativePick` 桌面原生文件选择器路径回填（基于 `react-dropzone`） |
| `DatePicker` / `DateRangePicker` | 中文单日与日期范围选择器，内置「今天 / 近 7 天 / 近 30 天」快捷预设 |
| `SortableList` | 支持鼠标拖拽与键盘排序的列表容器（基于 `@dnd-kit`） |
| `NumberTicker` | 平滑滚动等宽数字读数，自动适配 `prefers-reduced-motion`（基于 `@number-flow/react`） |

### 桌面运行时（Runtime）

| 导出 | 用途 |
|---|---|
| `MsuiProvider` / `useMsuiTheme` / `useMsuiZoom` | 一体化桌面外壳 Provider 与主题/缩放 Hook |
| `createBridge` / `BridgeProvider` / `useBridge` / `unwrapBridgeReply` / `formatUserError` | 兼容 Tauri / pywebview / Mock 的统一通信桥与白话错误格式化 |
| `RunLogViewer` | 按运行分组的两层折叠增量日志面板，支持出错自动展开、清空、打开日志目录与导出诊断包 |

## Tauri 插件与桌面工作台主壳接入范例

完整可拷贝的 Tauri v2 共享 WebView2 插件模板位于仓库根目录 [`examples/react-plugin/`](../../../examples/react-plugin/)。关键接入要点：

1. **静态资源相对路径**：在消费方 `vite.config.ts` 中固定 `base: "./"`，确保在 Tauri 自定义协议 `msplugin://` 或本地文件下无 404。
2. **接入主壳桥接与运行日志**：

```tsx
import { MsuiProvider, RunLogViewer, useBridge } from "@msui/react";

function PluginBody() {
  const bridge = useBridge();
  return (
    <RunLogViewer
      bridge={bridge}
      pollMethod="get_log"
      folderMethod="open_log_folder"
      exportMethod="export_log"
    />
  );
}

export function PluginApp() {
  return (
    <MsuiProvider syncThemeWithBridge syncZoomWithBridge>
      <PluginBody />
    </MsuiProvider>
  );
}
```

- 在桌面工作台主壳内，宿主启动插件时会注入 `window.pywebview.api` 代理（或 Tauri `invoke`），`useBridge()` 自动识别并复用，无需区分环境写两套调用。
- 浏览器单独跑 `npm run dev` 时自动切到 `mock` 模式，可通过 `bridgeOptions.mockHandlers` 提供本地假数据。

## 零字面色值与对比度红线

1. **严禁写死颜色**：业务代码与样式中禁止出现任何字面颜色值（十六进制色码或 CSS 颜色函数）以及带 `/` 透明度修饰的 Tailwind 颜色类；请全部使用语义 token 类（如 `bg-win`、`bg-side`、`bg-card`、`text-text`、`text-text-dim`、`text-muted`、`border-border`、`bg-brand`、`text-on-brand`、`text-ok`、`bg-ok-bg`、`text-warn`、`text-error` 等）。
2. **品牌色只做主操作**：`bg-brand` 仅用于主按钮与激活态强调，绝不用于错误提示（错误一律走 `text-error` / `bg-error-bg` / `border-error-strip-border`）。
3. **深浅双主题与高对比度**：所有色值由 `tokens.css`（深色）与 `tokens-light.css`（浅色）统一保证对比度，切勿自行覆盖局部底色导致浅色模式下文字不可读。
