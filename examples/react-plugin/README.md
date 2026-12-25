# Tauri v2 工作台 React 插件最小模板

本目录是一份独立可拷贝的 **Tauri v2 共享 WebView2 工作台插件（`mode = "workbench_plugin"`）** 起步模板，采用 `@msui/react` 桌面运行时（统一通信桥、深浅主题、高分屏缩放、运行日志区）+ 无头 Python RPC Sidecar，不打包独立 WebView 运行时，实现插件窗口秒开。

## 目录结构

```text
react-plugin/
├── plugin.toml          # 插件清单（严格对齐 Tauri 宿主 plugin_host.rs 协议 v1）
├── rpc_server.py        # 极简无头 Python RPC Sidecar（仅依赖标准库）
├── frontend/            # React 19 + Tailwind CSS v4 + @msui/react 前端工程
│   ├── package.json
│   ├── vite.config.ts   # base: "./" + outDir: "../pages"，兼容 msplugin:// 协议
│   ├── index.html
│   └── src/
│       ├── index.css
│       ├── main.tsx     # 包裹 <MsuiProvider> 并内置浏览器 Mock 数据
│       └── App.tsx      # 主题、缩放、桥调用与 <RunLogViewer> 演示
└── pages/               # 执行 npm run build 后产出的静态页面目录（不提交进仓）
```

## 三步上手

### 1. 安装前端依赖并本地预览

```sh
cd frontend
npm install
npm run dev
```

> 若在 `msui` 本仓内开发调试，可先在仓库根目录执行 `npm --prefix web run build`，再将 `frontend/package.json` 中的 `"@msui/react"` 临时指向 `"file:../../../web/packages/react"`。

浏览器访问 `npm run dev` 地址即可预览界面，`<MsuiProvider>` 会自动切到 `mock` 模式，点击按钮即可体验桥调用、主题切换、快捷键缩放（`Ctrl/Cmd + +/-/0`）与日志分组折叠。

### 2. 构建静态资源到 `pages/`

```sh
cd frontend
npm run build
```

构建完成后会在插件根目录生成 `pages/index.html` 与相对路径资源（`vite.config.ts` 已固定 `base: "./"`，确保在 Tauri 自定义协议 `msplugin://` 下无 404）。

### 3. 挂进 Tauri 工作台宿主本地调试与发布

- **本地调试**：设置环境变量 `MSLAUNCHPAD_EXTRA_PLUGINS_DIR` 指向本模板目录（或其上级目录），启动工作台宿主后即可直接以插件模式秒开本工具，前端 `useBridge()` 会自动识别注入的 `window.pywebview.api` 代理并转发至 `rpc_server.py`。
- **打包发布**：将 `plugin.toml`、`rpc_server.py`（或冻结后的可执行文件，相应更新 `rpc_entry`）与构建产出的 `pages/` 目录一同打进发布包，上传至工作台对应工具版本目录即可。
