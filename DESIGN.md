# msui 设计规范（Apple macOS 原生质感）

> 本文档是配套小程序共享的统一视觉与交互设计正本，与总程序主壳视觉基线同源对齐。所有颜色、光学阴影与动效曲线均已沉淀在 `src/msui/tokens.css`、`src/msui/tokens-light.css` 与 `src/msui/base.css` 中，小程序页面只需引用语义 token 与标准类名即可自动获得一致的旗舰桌面质感。

---

## 1. 三层表面明度阶梯（深浅双主题独立调校）

界面不靠粗黑框强行分区，而靠**三层克制的明度阶梯**拉开空间纵深：

| 层级 | Token | 浅色（Apple 霜白） | 深色（Apple 炭黑） | 典型载体 |
| --- | --- | --- | --- | --- |
| 窗口外舞台 | `--bg` | `#e4e7ee` | `#0b0b0d` | 窗口外背景 / 演示舞台 |
| 侧栏 | `--side` | `#eceef2` | `#18181c` | 应用式左栏 `body.app .rail` |
| 主画布 | `--win` | `#f5f5f7` | `#141417` | 窗口底 `html/body`、主区 `.pane`、滚动日志底 |
| 浮起卡片 | `--card` | `#ffffff` | `#202024` | `.card`、`.grid`、`dialog`、当前步骤卡 `.step.cur` |
| 悬停卡片 | `--card-hover` | `#f3f3f6` | `#26262b` | 卡片/表格行悬停态 |

**双主题独立调校纪律**：
- 品牌三色（`--brand: #db021d`、`--brand-down: #b8021a`、`--on-brand`）跨主题保持统一辨识度，红底上永远是浅色字。
- 浅色模式下状态色（`--warn`、`--info`、`--ok`、`--error`）独立调深一档，确保在白底及单层/多层半透明晕染（`--*-bg` / `--wash`）叠底上均严格满足 WCAG AA `>= 4.5:1`。
- 浅色模式下弱化提亮罩 `--wash` 使用黑基低透明（`rgba(0, 0, 0, 0.045)`），深色模式下使用白基低透明（`rgba(255, 255, 255, 0.06)`）。

---

## 2. 光学发丝边框、顶部内高光、双层环境阴影与原生控件质感

告别生硬的平铺灰线框，所有浮起表面与交互控件统一采用**苹果光学层次**：

1. **光学发丝描边**：结构分隔线（侧栏、状态栏、进度条、开关）使用 `--border`（浅色 `#c3c8d4` / 深色 `#383942`，对四边均满足 `>= 1.3:1`）；卡片、表行与顶栏使用更轻盈的 `--border-subtle`；次要浮钮使用 `--border-btn`。
2. **顶部 1px 镜面内高光**：`--card-inner-glow`（`inset 0 1px 0 var(--surface-highlight)`）模拟顶部柔和漫反射，深色下为 `rgba(255, 255, 255, 0.10)`、浅色下为 `rgba(255, 255, 255, 0.98)`；主按钮与进度条填充叠加 `--brand-highlight`。
3. **双层环境阴影与圆角体系**：
   - 浮卡（`.card`、`dialog`、独立 `.grid`）：`14px` 温润圆角 + `--card-shadow`（近距贴地投影 `--shadow-key` + 远距弥散投影 `--shadow-ambient`），嵌在 `.card` 内的 `.grid` 自动去外框与阴影，杜绝「框套框」；表头统一走柔和底色 `--table-head`。
   - 悬停/弹层：`--card-hover-shadow`（`--shadow-hover-key` + `--shadow-hover-ambient`）。
   - 分段控制（`.seg`）：Apple macOS 凹槽滑块风格——无外框柔和凹槽底（`--track` + `--input-shadow`，`10px` 圆角），未选中项透明，选中项为实色浮块（`--seg-thumb` + `--seg-thumb-shadow`，`7px` 圆角）。
   - 原生浮钮与主按钮：次要按钮采用实体浮钮底（`--btn-bg` + `--btn-shadow`，`8px` 圆角）；主按钮保持品牌红底 `--brand` + `--brand-btn-shadow`（顶部高光 + 品牌色柔和投影）。
   - 输入框与聚焦光晕：`--input-bg` + `--input-shadow`，获焦时描边切至 `--focus-ring`（深色统一为 `#6eb0ff`）并叠加 `0 0 0 3px var(--focus-halo)`。

> 消费者自定义浮卡或面板时，直接组合 `box-shadow: var(--card-inner-glow), var(--card-shadow);`，不要手写 `rgba(...)` 阴影字面量。

---

## 3. 极简下划线 Tab（`.tabs` / `.tab`）

页面内视图切换、分类筛选优先使用极简下划线 Tab（`base.css` 内置 `.tabs` / `.tab` 原语）：

```html
<div class="tabs" role="tablist" aria-label="视图切换">
  <button class="tab on" role="tab" aria-selected="true">全部<span class="n">128</span></button>
  <button class="tab" role="tab" aria-selected="false">待处理<span class="n">8</span></button>
  <button class="tab" role="tab" aria-selected="false">已完成<span class="n">120</span></button>
</div>
```

设计要点：
- **无外框、无死黑块**：Tab 按钮本体零边框、透明底，不套胶囊壳。
- **2px 品牌红底线贴齐分隔线**：当前项（`.on` 或 `aria-selected="true"`）以 `2px solid var(--brand)` 下划线紧贴容器底部的 `1px solid var(--border)` 分隔线（通过 `margin-bottom: -1px` 严丝合缝对齐）。
- **计数等宽**：计数包在 `<span class="n">` 内，默认走 `tabular-nums` 与 `--muted`。

---

## 4. 去重状态指示与等宽数字

- **微圆点优先**：表格行与列表项的状态展示优先使用 `.dot`（`ok` / `warn` / `info` / `error`，7px 实心圆点 + 简洁文案），避免在同一视图里满屏堆叠高饱和彩色胶囊 `.pill`。
- **单处呈现**：同一状态不要同时用边框色 + 徽章 + 图标 + 文字重复强调。
- **等宽数字（`tabular-nums`）**：所有会跳动或需要纵向对齐的数字（版本号 `.app-version`、读数 `.display` / `.kpi .val` / `.kpi .sub`、表格单元格 `.grid td`、计数 `.eyebrow .n` / `.chip .n` / `.tab .n` / `.bulk-count`、日志时间戳 `.runlog-head .tm`、状态栏 `body.app .status`、徽章 `.pill`）统一启用 `font-variant-numeric: tabular-nums`，避免刷新时横向抖动。

---

## 5. 排版细节与 Squircle 图标建议

- **系统原生字体链**：优先命中 macOS `SF Pro Text` / `PingFang SC` 与 Windows `Segoe UI Variable` / `Microsoft YaHei UI`，正文保持 `13px`，标题采用微负字距：
  - `h1`：`20px`、`font-weight: 600`、`letter-spacing: -0.02em`、`text-wrap: balance`
  - `h2`：`15px`、`font-weight: 600`、`letter-spacing: -0.015em`、`text-wrap: balance`
  - 正文 `p`：`line-height: 1.6`、`text-wrap: pretty`，应用式主区限行长 `--measure: 72ch`。
- **Squircle 应用图标原语（`.app-icon` / `.app-icon--brand` / `.app-icon.sm`）**：`base.css` 内置 32×32（`border-radius: 8px`，25% Squircle 比例）与 28×28（`.sm`，`7px`）圆角方图标壳，自带 `155°` 微渐变底板、1px 顶部高光与细腻投影；工具栏操作图标一律使用内联 SVG + `currentColor`，禁止使用易缺字的 Unicode 符号。

```html
<span class="app-icon app-icon--brand" aria-hidden="true">
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
    <rect x="4" y="4" width="16" height="16" rx="3"/>
  </svg>
</span>
```

---

## 6. 物理阻尼微动效与无障碍降级

- **统一物理曲线**：
  - `--ease-out: cubic-bezier(0.22, 1, 0.36, 1)`（Apple 物理阻尼快出慢收，用于按钮、卡片、Tab、输入框过渡）
  - `--ease-spring: cubic-bezier(0.34, 1.56, 0.64, 1)`（轻微弹性回弹，供收藏/徽章等小体量强调交互选用）
  - 时长一律经 `--motion-fast`（`150ms`）、`--motion-enter`（`240ms`）、`--motion-stagger`（`40ms`）、`--motion-loop`（`1.1s`）取用，**禁止在 CSS 中散写字面 `ms`/`s`**。
- **克制触感反馈**：
  - 按钮按下 `scale(0.96)`，可点卡片 `.card.clickable` 悬停柔和上浮 `translateY(-1.5px)` 并加深环境阴影，按下 `scale(0.985)`。
- **无障碍降级**：系统开启 `prefers-reduced-motion: reduce` 时，`base.css` 末尾静止段强制归零所有 `animation`、`transition`（含 `<progress>` 的 WebKit 伪元素）以及按钮/卡片按压与悬停位移 `transform: none`。

---

## 7. 明确反模式（严禁出现）

1. **禁 AI 紫蓝渐变与霓虹发光**：不使用赛博紫/蓝紫渐变背景、彩虹描边或大面积彩色外发光；品牌红 `#db021d` 仅克制落于品牌标识、主按钮、进度条填充与 Tab 活跃底线。
2. **禁框套框与死黑实心块**：不把 Tab、状态标签或统计项包进多重嵌套的深色实心矩形块里；用三层明度阶梯和极简下划线区分层次。
3. **禁硬编码色值绕过 `var(--token)`**：任何业务页面 HTML / CSS / JS 严禁手写 `#rrggbb`、`rgb()`、`rgba()` 或 `hsl()`（`test_style_gate.py` 会直接拦红），全部经 `var(--xxx)` 取用，确保深浅双主题无缝切换。
4. **禁重复堆叠状态徽章**：不要在同一张卡片或同一行同时放多个同义 `.pill`；能用 `.dot` 表达的轻量状态不用重胶囊。
5. **禁阻断式原生弹窗**：页面内绝不调用 `alert()` / `confirm()` / `prompt()`，一律使用原生 `<dialog>` + `showModal()`。
