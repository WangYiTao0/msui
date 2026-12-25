# Changelog

本文件记录 `msui` 各版本的用户可见改动。

## [0.20.2] - 2026-12-25

### 修复

- 修复自动发布工作流 YAML 缩进语法问题，确保推送标签后同时稳定构建并发布 Python wheel 与 `@msui/react` 组件包。

## [0.20.1] - 2026-12-25

### 修复

- 清理公开仓变更日志中残留的私有仓名引用，确保公开面守卫测试与自动发布流程全绿通过。

## [0.20.0] - 2026-12-25

### 新增

- **新一代 React 桌面组件库（`@msui/react`）**：同仓新增 React 19 + Tailwind CSS v4 共享组件底座，与老版 Python `msui` 共用同一份 `tokens.css` / `tokens-light.css` 唯一色源并配零字面色值自动化闸门，随 Release 同步发布 `.tgz` 包供 桌面宿主主壳与未来 Tauri 秒开插件安装。
- **9 组基础视觉件**：提供按钮/图标按钮、输入框/表单行/下拉/多行输入、开关与复选框、滑动下划线分段标签（`SlidingTabs`）、模态框（`Dialog`）、侧抽屉（`Drawer`）、语义徽章/状态圆点、状态提示条（`Notice`）、卡片/读数卡、空态与骨架屏。
- **8 件高阶交互组件**：统一换肤集成全局消息弹窗与异步任务流转（`sonner`）、`Ctrl+K` 快捷命令面板（`cmdk`）、防边缘裁切的气泡/弹层/下拉菜单（`floating-ui`）、排序筛选宽表（`TanStack Table`）、文件拖拽上传与桌面原生选文件桥接（`react-dropzone`）、中文日历与日期范围选择（`react-day-picker`）、拖拽排序列表（`dnd-kit`）以及等宽数字平滑滚动（`number-flow`）。
- **桌面运行时与运行日志区**：沉淀 `MsuiProvider`、`useTheme`、`useZoom`（75%–150%）、`useBridge`（透明兼容 Tauri / `pywebview` / 浏览器 Mock）与两层折叠 `RunLogViewer`。
- **交互式组件展厅与 Tauri 插件模板**：内置 7 分区深浅双主题可交互组件展厅（`@msui/showcase`）及可直接接入 `Tauri v2 桌面宿主主壳` 秒开的最小 React 插件模板（`examples/react-plugin/`），并补齐消费指南文档。

### 修复与加固

- **弹层焦点与键盘稳定性**：修复 `Dialog` / `Drawer` 传入匿名 `onOpenChange` 回调时重渲染导致弹层内输入跳焦点的问题，并补充防复发回归测试。
- **响应式与双主题细节**：优化窄屏下 `SlidingTabs` 滑块定位、图例排版、实心中性 `Badge` 双主题对比度、`CommandPalette` 列表防腰斩与宽表数值右对齐。
- **老版 Python 运行时与检查护栏**：同步合入样式检查、文档生成、单实例锁释放、WebView2 异常兜底与日志批量落盘的边界加固，老版 Python wheel 与 14 个存量小程序保持零破坏兼容。

## [0.19.0] - 2026-12-11

### 新增与改进

- **非阻塞异步二次确认弹窗（`msui.confirmAction`）**：基于原生 `<dialog class="msui-dialog">` + `showModal()` 返回 `Promise<boolean>`，支持影响摘要与明细列表、危险操作样式（`danger: true`）与关闭后焦点恢复，彻底替代会阻塞 WebView2 消息循环的原生 `confirm()`。
- **帮助与更新说明弹窗（`msui.openHelpModal` / `msui.closeHelpModal`）**：以「使用步骤 + 本版更新（What's New）」双区呈现，支持声明式 `data-help-open` 触发与 ESC/遮罩关闭。
- **首次零门槛空态卡与结果直达条样式**：在 `base.css` 新增 `.empty-state` 与 `.result-bar`（含 `.ok` / `.warn`），全量使用 `var(--token)`，深浅双主题自动生效。

## [0.18.0] - 2026-12-10

### 新增与改进

- **桥接层操作日志支持**：`Serializer` 与 `FrontendLog` 支持可选注入 `action_log`（鸭子类型，推荐配合 `mskit >= 0.2.0` 的 `ActionLog`，要求线程安全且非阻塞，不增加运行时依赖）。所有路径统一按 `record(action, *, source, target, status, duration_ms, detail)` 签名调用，`status` 词表为 `ok`/`busy`/`error`/`info`；`Serializer.run()` 新增可选关键字参数 `action`、`target`、`detail`，忙碌分支传 `duration_ms=0`，异常分支在保留调用方 `detail` 的同时附带 `error_type`；`action_log` 属性获取或调用失败时仅记 debug 日志，绝不干扰业务调用或吞掉业务异常。
- **前端导出提示升级**：配合 `mskit >= 0.2.0` 返回 `revealed: True` 时，状态栏提示更新为「已导出诊断日志并打开所在位置：<路径>」；未返回或为 `False` 时保持原提示不变。
- **前端异常与操作自动上报**：`runlog.js` 幂等监听全局 `error` 与 `unhandledrejection` 事件（整体 `try/catch` 保护防止二次抛错），自动截断至 500 字符并在每会话 50 条上限内静默上报至 `js_api.record_frontend_error`；暴露 `window.msuiRecordAction()`（截断 `action` 至 120 字符、`target` 至 200 字符，完整保留 `0`/`false`/`""` 等 falsy `detail`）并支持 `[data-msui-action]` 全局点击委托上报至 `js_api.record_action`。

## [0.17.1] - 2026-12-08

### 修复

- 清理随安装包分发的用户路径示例，避免下游工具发布时被安全扫描误拦；运行时接口与依赖保持不变。
- 新增真实 wheel 全文件用户路径扫描，覆盖安装元数据与包内资源，防止同类问题再次进入发行包。

## [0.17.0] - 2026-12-08

- 安装 mskit 时，日志与单实例兼容入口共享 mskit 实现；未安装时保持旧版内置行为，运行时依赖不变。
- 日志区或独立按钮支持一键导出诊断日志，自动防连点、处理忙碌信封并显示中文结果。
- 新增应用版本徽标与导出状态样式，更新最小示例、推荐安装说明与升级指南。

## [0.16.1] - 2026-12-05

### 修复与稳定性改进

- **运行日志并发与可读性**：`RunLog` 改为先入内存队列再由文件锁顺序落盘，避免慢盘或并发写日志时阻塞前端轮询读取，同时保持日志序号与落盘顺序一致；日志写盘失败时的警告改为直白中文原因与排查建议，不再暴露底层英文异常与内部路径。
- **单实例守卫与窗口激活**：POSIX 环境下仅对锁竞争判定已有实例，遇到不支持文件锁等系统错误时改为记日志放行，避免误拦正常启动；Windows 激活已有窗口前先判断是否处于最小化状态，避免还原已最大化的窗口；`shell.run()` 对非 `False` 且非字符串的 `single_instance` 参数提前抛出清晰的类型错误。
- **WebView2 安装超时保护**：引导安装超时时统一按安装失败处理，返回带手动下载链接的中文错误提示，避免未捕获超时异常中断启动流程。
- **Win64 系统调用与高分屏适配**：标题栏深色适配（`chrome.py`）与高分屏工作区读取（`zoom.py`）改用独立 `WinDLL` 实例并显式声明参数与返回类型，窗口句柄优先按 64 位读取并兼容回退 32 位。
- **前端组件事件、焦点与脚本防重绑**：`ui.js` 全局点击委托兼容文本节点与无 `closest` 方法的目标对象；抽屉在未显式指定焦点归还元素时自动记住打开前的焦点，关闭后归还；`theme.js` 与 `runlog.js` 补齐防重复初始化守卫，`runlog.js` 在清空或超量时自动裁剪已结束运行的缓存记录。
- **文档打开与资源回退清理**：`docgen.open_doc()` 补充跳转页写入及浏览器打开失败容错，缺失文档提示不再暴露内部目录路径，并自动清理超过 24 小时的旧跳转页；文档样式读取改走 `msui.resources` 统一寻址以兼容打包目录；`resources.copy_assets()` 临时目录回退失败时清理半成品目录并跳过符号链接权限修改。
- **开发依赖配置**：`pyproject.toml` 补充 PEP 735 `[dependency-groups]` `dev` 组，本地可直接通过 `uv run pytest` 运行全量测试，不影响发布的 wheel 运行时依赖。
