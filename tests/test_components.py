"""高频交互组件包（0.16.0）的样式契约与资源测试。

覆盖：
- 幽灵按钮 / 危险按钮 / <kbd>
- 纯 CSS 悬浮提示 [data-tooltip]
- Toast 轻提示 .toast-stack / .toast
- 侧抽屉 dialog.drawer（严守不写 display 纪律）
- 下拉操作菜单 .menu / .menu-panel（严守不写 display 纪律）
- 数据密集表格增强（.grid.dense / 冻结列 / 勾选行 / 锁定行）与批量操作条 .bulk-bar
- 骨架屏 .skeleton 与增强空态 .empty.compact / .empty-actions
- ui.js 落地、版本横幅、输入法守卫与零游离色值
"""
from __future__ import annotations

import re
import shutil
import subprocess
from pathlib import Path

import pytest

from msui import resources, testing as gate

PKG_DIR = Path(resources.__file__).resolve().parent
BASE_CSS = (PKG_DIR / "base.css").read_text(encoding="utf-8")
UI_JS = (PKG_DIR / "ui.js").read_text(encoding="utf-8")


def _rule_block(selector: str) -> str:
    pattern = re.compile(
        r"(?m)^" + re.escape(selector) + r"\s*\{([^}]*)\}"
    )
    match = pattern.search(BASE_CSS)
    assert match, f"base.css 里找不到规则块：{selector}"
    return match.group(1)


def test_drawer_width_token_exists_and_is_whitelisted():
    tokens = resources.parse_tokens(resources.tokens_css_path().read_text(encoding="utf-8"))
    assert "drawer-width" in tokens
    assert "drawer-width" in gate.NON_HEX_TOKENS


def test_button_variants_and_kbd_exist_after_base_button():
    base_pos = BASE_CSS.index("button, .btn {")
    for sel in ("button.ghost, .btn.ghost", "button.danger, .btn.danger", "kbd"):
        pos = BASE_CSS.index(sel + " {")
        assert pos > base_pos, f"{sel} 必须写在通用 button 规则之后"
    assert "var(--error-bg)" in _rule_block("button.danger, .btn.danger")
    assert "var(--error)" in _rule_block("button.danger, .btn.danger")
    assert "var(--font-mono)" in _rule_block("kbd")


def test_tooltip_supports_hover_and_focus_visible():
    assert "[data-tooltip]::after" in BASE_CSS
    assert "[data-tooltip]:hover::after" in BASE_CSS
    assert "[data-tooltip]:focus-visible::after" in BASE_CSS
    for pos in ("bottom", "left", "right"):
        assert f'[data-tooltip-pos="{pos}"]' in BASE_CSS


def test_hidden_controlled_containers_never_declare_display():
    """dialog.drawer / .menu-panel / .bulk-bar 靠原生 dialog 或 hidden 收放，本体绝不写 display。"""
    for sel in ("dialog.drawer", ".menu-panel", ".bulk-bar"):
        block = _rule_block(sel)
        assert "display:" not in block, f"{sel} 本体写了 display，会破坏原生收放"


def test_drawer_uses_shell_and_token_width():
    block = _rule_block("dialog.drawer")
    assert "var(--drawer-width)" in block
    shell = _rule_block(".drawer-shell")
    assert "display: flex" in shell
    assert "flex-direction: column" in shell


def test_toast_tones_use_status_tokens():
    assert ".toast-stack" in BASE_CSS
    for tone in ("ok", "warn", "info", "error"):
        block = _rule_block(f".toast.{tone} .toast-dot")
        assert f"var(--{tone})" in block


def test_dense_grid_sticky_columns_use_solid_backgrounds():
    assert ".grid.dense th" in BASE_CSS
    assert ".grid.dense td" in BASE_CSS
    for sel in (".grid th.sticky-left, .grid td.sticky-left", ".grid th.sticky-right, .grid td.sticky-right"):
        block = _rule_block(sel)
        assert "position: sticky" in block
        assert "background: var(--card)" in block
    assert "background: var(--row-selected)" in BASE_CSS
    assert "background: var(--lock-bg)" in BASE_CSS


def test_skeleton_and_enhanced_empty_rules_exist():
    skel = _rule_block(".skeleton")
    assert "var(--motion-loop)" in skel
    assert "@keyframes msui-shimmer" in BASE_CSS
    assert ".empty.compact" in BASE_CSS
    assert ".empty .empty-actions" in BASE_CSS


def test_ui_js_lands_with_banner_and_passes_a11y_and_hex_gates(tmp_path):
    serve = resources.copy_assets(tmp_path)
    landed = serve / "ui.js"
    assert landed.is_file()
    first_line = landed.read_text(encoding="utf-8").splitlines()[0]
    assert first_line.startswith("/* msui ") and first_line.endswith(" */")
    # 关键 API 与输入法守卫都在
    for token in ("msui", "toast", "openDrawer", "closeDrawer", "closeAllMenus", "isComposing"):
        assert token in UI_JS
    assert gate._ime_enter_problems(UI_JS, "ui.js") == []
    # ui.js 自己也不含字面十六进制色值
    assert not gate.HEX_LITERAL_RE.findall(UI_JS)


@pytest.mark.skipif(shutil.which("node") is None, reason="需要 node 运行 ui.js 行为测试")
def test_ui_js_runtime_edge_cases_via_node():
    """用 Node VM 真跑 ui.js：验证非法选择器、duration 边界、ArrowUp 落末项与防重复绑定。"""
    script = r"""
const fs = require("fs");
const vm = require("vm");
const code = fs.readFileSync(process.argv[1], "utf8");

let docListeners = {};
const timers = [];
let nextTid = 1;

function makeEl(tag, attrs = {}) {
  const el = {
    tagName: tag.toUpperCase(),
    attrs: { ...attrs },
    children: [],
    classList: { contains: (c) => (el.className || "").split(/\s+/).includes(c) },
    className: attrs.class || "",
    hidden: false,
    disabled: false,
    focused: false,
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return this.attrs[k] ?? null; },
    addEventListener() {},
    appendChild(child) { child.parent = this; this.children.push(child); return child; },
    remove() {
      if (this.parent) {
        const i = this.parent.children.indexOf(this);
        if (i >= 0) this.parent.children.splice(i, 1);
      }
    },
    get firstElementChild() { return this.children[0] || null; },
    focus() { ctx.document.activeElement = this; this.focused = true; },
    contains(other) { return other === this || this.children.includes(other); },
  };
  return el;
}

const body = makeEl("body");
let stack = null;
const items = [0, 1, 2, 3].map((i) => makeEl("button", { class: "menu-item", "data-i": i }));
const trigger = makeEl("button");
const panel = makeEl("div", { class: "menu-panel" });
panel.querySelectorAll = () => items;
const menu = makeEl("div", { class: "menu" });
menu.querySelector = (sel) => (sel === "[data-menu-trigger]" ? trigger : sel === ".menu-panel" ? panel : null);
trigger.closest = (sel) => (sel === "[data-menu]" ? menu : null);

const ctx = {
  window: {},
  Date,
  setTimeout(fn, ms) {
    const id = nextTid++;
    timers.push({ id, fn, ms, cleared: false });
    return id;
  },
  clearTimeout(id) {
    const t = timers.find((x) => x.id === id);
    if (t) t.cleared = true;
  },
  document: {
    readyState: "complete",
    body,
    activeElement: trigger,
    createElement: (tag) => makeEl(tag),
    contains: (node) => node === body || body.children.includes(node),
    querySelector(sel) {
      if (sel === ".toast-stack") return stack;
      if (sel === "[bad") throw new SyntaxError("invalid selector");
      return null;
    },
    querySelectorAll: () => [],
    addEventListener(type, fn) {
      (docListeners[type] = docListeners[type] || []).push(fn);
    },
  },
};
const origAppend = body.appendChild.bind(body);
body.appendChild = (child) => {
  if (child.className === "toast-stack") stack = child;
  return origAppend(child);
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(code, ctx);
// 重复执行一次不应重复绑定全局监听
const keydownCount = (docListeners.keydown || []).length;
vm.runInContext(code, ctx);
if ((docListeners.keydown || []).length !== keydownCount) {
  throw new Error("重复加载 ui.js 导致重复绑定全局监听");
}

// 1. 非法选择器与未挂载 dialog 不抛异常，返回 false
if (ctx.msui.openDrawer("[bad") !== false) throw new Error("非法选择器应返回 false");
const detachedDlg = makeEl("dialog");
detachedDlg.showModal = () => { throw new Error("should not call"); };
if (ctx.msui.openDrawer(detachedDlg) !== false) throw new Error("未挂载 dialog 应返回 false");

// 2. duration: Infinity 不排程 timer；NaN 回退默认 3500ms
timers.length = 0;
ctx.msui.toast({ title: "常驻", duration: Infinity });
if (timers.length !== 0) throw new Error("Infinity duration 不应设 setTimeout");
ctx.msui.toast({ title: "默认", duration: NaN });
if (timers.length !== 1 || timers[0].ms !== 3500) {
  throw new Error("NaN duration 应回退 3500ms，实际：" + JSON.stringify(timers));
}

// 3. 菜单已展开且焦点在触发器时按 ArrowUp 应落到最后一项（索引 3）
panel.hidden = false;
ctx.document.activeElement = trigger;
docListeners.keydown[0]({
  key: "ArrowUp", isComposing: false, keyCode: 38, target: trigger, preventDefault() {},
});
if (ctx.document.activeElement !== items[3]) {
  throw new Error("ArrowUp 应落到最后一项 items[3]");
}
"""
    res = subprocess.run(
        ["node", "-e", script, str(PKG_DIR / "ui.js")],
        capture_output=True,
        text=True,
    )
    assert res.returncode == 0, res.stderr or res.stdout

