# msui Web Workspaces

本目录存放 `msui` 的现代前端体系（React 19 + Tailwind CSS v4），采用 npm workspaces 管理：

```text
web/
├── package.json             # Workspace 根脚本（sync:tokens / typecheck / test / build）
├── tsconfig.base.json       # 共享 TypeScript 严格配置
├── packages/
│   └── react/               # @msui/react 组件库与桌面运行时包（可独立打包发布 .tgz）
└── apps/
    └── showcase/            # @msui/showcase 交互式组件展厅（静态产物输出至 dist/）
```

## 与老版 Python `msui` 的关系

- **唯一配色真源共享**：`src/msui/tokens.css` 与 `src/msui/tokens-light.css` 是整个仓库的唯一配色真源。执行 `npm --prefix web run sync:tokens` 会将其原样同步到 `web/packages/react/src/styles/generated/`，并由单测校验字节级一致。
- **双轨隔离、互不污染**：`web/` 下的全部源码、依赖与构建产物完全独立于 Python 发行包，不会进入 `msui-*.whl`（由根仓 `tests/test_wheel.py` 强制守护），也绝不改动老版 `src/msui/` 下的 Python/CSS/JS 资产。

## 常用命令

以下均可在仓库根目录执行：

```sh
# 1. 安装依赖
npm --prefix web ci

# 2. 从 src/msui/ 同步配色 token
npm --prefix web run sync:tokens

# 3. 启动交互式组件展厅本地开发服
npm --prefix web run dev:showcase

# 4. 全量类型检查（@msui/react + @msui/showcase）
npm --prefix web run typecheck

# 5. 运行单元测试（含零字面色值闸门与展厅冒烟测试）
npm --prefix web run test

# 6. 构建组件库与展厅静态产物
npm --prefix web run build
```

## 打包 `@msui/react` 发布产物（`.tgz`）

```sh
# 预演检查打包文件清单与体积
(cd web/packages/react && npm pack --dry-run)

# 生成实际可分发的 .tgz 文件
(cd web/packages/react && npm pack)
```

更多组件 API、安装方式与 Tauri 插件接入指南，请阅读 [`packages/react/README.md`](./packages/react/README.md)。
