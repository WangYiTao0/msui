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


def _rule_pos(selector: str) -> int:
    match = re.search(r"(?m)^" + re.escape(selector) + r"\s*\{", BASE_CSS)
    assert match, f"base.css 里找不到规则块：{selector}"
    return match.start()


def test_drawer_width_token_exists_and_is_whitelisted():
    tokens = resources.parse_tokens(resources.tokens_css_path().read_text(encoding="utf-8"))
    assert "drawer-width" in tokens
    assert "drawer-width" in gate.NON_HEX_TOKENS


def test_button_variants_and_kbd_exist_after_base_button():
    base_pos = _rule_pos("button, .btn")
    for sel in ("button.ghost, .btn.ghost", "button.danger, .btn.danger", "kbd"):
        pos = _rule_pos(sel)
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


def test_floating_bulk_bar_uses_centering_keyframes_instead_of_card_in():
    """.bulk-bar.floating 必须用独立 msui- 关键帧保留 translateX(-50%)，避免终帧 transform: none 覆盖居中。"""
    floating = _rule_block(".bulk-bar.floating")
    assert "transform: translateX(-50%)" in floating, "减少动效关闭动画后仍需靠自身 transform 居中"
    anim = re.search(r"animation:\s*(msui-[a-z0-9-]+)\s+([^;]+);", floating)
    assert anim, ".bulk-bar.floating 必须声明独立的 msui- 进场动画"
    kf_name, anim_rest = anim.group(1), anim.group(2)
    assert kf_name != "msui-card-in", ".bulk-bar.floating 不能复用终帧为 transform: none 的 msui-card-in"
    assert "var(--motion-fast)" in anim_rest and "var(--ease-enter)" in anim_rest
    assert not re.search(r"\d+(?:\.\d+)?m?s\b", anim_rest), "动画时长必须走 token，不能写字面 ms/s"

    kf_match = re.search(
        r"@keyframes\s+" + re.escape(kf_name) + r"\s*\{(.*?)\n\}",
        BASE_CSS,
        re.DOTALL,
    )
    assert kf_match, f"base.css 里找不到 @keyframes {kf_name}"
    kf_body = kf_match.group(1)
    from_match = re.search(r"from\s*\{([^}]*)\}", kf_body)
    to_match = re.search(r"to\s*\{([^}]*)\}", kf_body)
    assert from_match and to_match, f"@keyframes {kf_name} 应同时定义 from / to 关键帧"
    assert "translateX(-50%)" in from_match.group(1)
    assert "translateX(-50%)" in to_match.group(1)
    assert "transform: none" not in to_match.group(1), f"@keyframes {kf_name} 终帧不能为 transform: none"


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


def test_tabs_and_tab_rules_use_tokens_without_hardcoded_colors():
    """极简下划线 Tab（.tabs / .tab）必须在通用 button 之后、全走 token、零硬编码色值。"""
    base_btn_pos = _rule_pos("button, .btn")
    assert _rule_pos(".tab") > base_btn_pos, ".tab 必须写在通用 button 规则之后以清掉边框与底色"

    tabs_block = _rule_block(".tabs")
    assert "display: flex" in tabs_block
    assert "border-bottom: 1px solid var(--border)" in tabs_block

    tab_block = _rule_block(".tab")
    assert "background: transparent" in tab_block
    assert "color: var(--text-dim)" in tab_block
    assert "border-bottom: 2px solid transparent" in tab_block

    active_block = _rule_block('.tab.on, .tab[aria-selected="true"]')
    assert "color: var(--text)" in active_block
    assert "border-bottom-color: var(--brand)" in active_block

    hover_block = _rule_block(".tab:hover")
    assert "color: var(--text)" in hover_block

    disabled_hover_block = _rule_block(".tab:disabled:hover")
    assert "color: var(--text-dim)" in disabled_hover_block

    count_block = _rule_block(".tab .n")
    assert "color: var(--muted)" in count_block
    assert "tabular-nums" in count_block

    for block in (
        tabs_block,
        tab_block,
        active_block,
        hover_block,
        disabled_hover_block,
        count_block,
    ):
        assert not gate.HEX_LITERAL_RE.findall(block)
        assert "rgb(" not in block and "rgba(" not in block


def test_squircle_app_icon_primitives_use_tokens_without_hardcoded_colors():
    """Squircle 应用图标原语（.app-icon / .app-icon.sm / .app-icon--brand）全走 token、零硬编码色值。"""
    icon_block = _rule_block(".app-icon")
    assert "width: 32px" in icon_block and "height: 32px" in icon_block
    assert "border-radius: 8px" in icon_block
    assert "var(--card-inner-glow)" in icon_block

    sm_block = _rule_block(".app-icon.sm")
    assert "width: 28px" in sm_block and "height: 28px" in sm_block
    assert "border-radius: 7px" in sm_block

    brand_block = _rule_block(".app-icon--brand")
    assert "var(--brand)" in brand_block
    assert "var(--on-brand)" in brand_block
    assert "var(--brand-btn-shadow)" in brand_block

    for block in (icon_block, sm_block, brand_block):
        assert not gate.HEX_LITERAL_RE.findall(block)
        assert "rgb(" not in block and "rgba(" not in block


def test_ui_js_lands_with_banner_and_passes_a11y_and_hex_gates(tmp_path):
    serve = resources.copy_assets(tmp_path)
    landed = serve / "ui.js"
    assert landed.is_file()
    first_line = landed.read_text(encoding="utf-8").splitlines()[0]
    assert first_line.startswith("/* msui ") and first_line.endswith(" */")
    # 关键 API 与输入法守卫都在
    for token in (
        "msui",
        "toast",
        "openDrawer",
        "closeDrawer",
        "closeAllMenus",
        "confirmAction",
        "openHelpModal",
        "closeHelpModal",
        "data-help-open",
        "isComposing",
    ):
        assert token in UI_JS
    assert gate._ime_enter_problems(UI_JS, "ui.js") == []
    # ui.js 自己也不含字面十六进制色值，且绝不调用阻塞式原生 confirm()/alert()/prompt()
    assert not gate.HEX_LITERAL_RE.findall(UI_JS)
    assert not re.search(r"\b(?:window\.)?(?:confirm|alert|prompt)\s*\(", UI_JS)


def test_v019_baseline_ui_styles_use_tokens_and_keep_dialog_discipline():
    """v0.19.0 基线样式（.empty-state / .result-bar / .msui-dialog / .msui-help-dialog）
    全走 var(--token)、零硬编码色值、不破坏 dialog/hidden 与 .card 节奏规则。"""
    empty_block = _rule_block(".empty-state")
    assert "var(--border)" in empty_block
    assert "var(--card)" in empty_block
    assert "display:" not in empty_block

    result_block = _rule_block(".result-bar")
    assert "display: flex" in result_block
    assert "flex-wrap: wrap" in result_block
    assert "var(--border)" in result_block
    assert "var(--wash)" in result_block
    assert _rule_pos(".result-bar > * + *") > _rule_pos(".card > * + *")
    assert "margin-top: 0" in _rule_block(".result-bar > * + *")

    result_ok = _rule_block(".result-bar.ok")
    assert "var(--ok-bg)" in result_ok and "var(--ok)" in result_ok

    result_warn = _rule_block(".result-bar.warn")
    assert "var(--warn-bg)" in result_warn and "var(--warn)" in result_warn

    dlg_block = _rule_block(".msui-dialog")
    help_block = _rule_block(".msui-help-dialog")
    assert "display:" not in dlg_block
    assert "display:" not in help_block
    assert "var(--space-5)" in dlg_block
    assert "var(--space-6)" in help_block

    details_block = _rule_block(".msui-dialog-details")
    assert "var(--win)" in details_block
    assert "var(--border-subtle)" in details_block

    for block in (
        empty_block,
        result_block,
        result_ok,
        result_warn,
        dlg_block,
        help_block,
        details_block,
        _rule_block(".msui-dialog-title"),
        _rule_block(".msui-dialog-summary"),
        _rule_block(".msui-help-section"),
    ):
        assert not gate.HEX_LITERAL_RE.findall(block)
        assert not re.search(r"\b(?:rgba?|hsla?)\(", block)


@pytest.mark.skipif(shutil.which("node") is None, reason="需要 node 校验 ui.js 语法与弹窗运行时")
def test_ui_js_syntax_and_confirm_help_modal_runtime_via_node():
    """用 node --check 校验语法，并用 Node VM 真跑 confirmAction / openHelpModal / data-help-open。"""
    ui_js_path = str(PKG_DIR / "ui.js")
    chk = subprocess.run(["node", "--check", ui_js_path], capture_output=True, text=True)
    assert chk.returncode == 0, chk.stderr or chk.stdout

    script = r"""
const fs = require("fs");
const vm = require("vm");
const code = fs.readFileSync(process.argv[1], "utf8");

let docListeners = {};

function makeEl(tag, attrs = {}) {
  const listeners = {};
  const el = {
    tagName: tag.toUpperCase(),
    attrs: { ...attrs },
    children: [],
    className: attrs.class || "",
    textContent: "",
    innerHTML: "",
    hidden: false,
    disabled: false,
    open: false,
    focused: false,
    classList: { contains: (c) => (el.className || "").split(/\s+/).includes(c) },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return this.attrs[k] ?? null; },
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    dispatch(type, ev = {}) { (listeners[type] || []).forEach((fn) => fn(ev)); },
    appendChild(child) { child.parent = this; this.children.push(child); return child; },
    remove() {
      if (this.parent) {
        const i = this.parent.children.indexOf(this);
        if (i >= 0) this.parent.children.splice(i, 1);
        this.parent = null;
      }
    },
    get firstElementChild() { return this.children[0] || null; },
    focus() { ctx.document.activeElement = this; this.focused = true; },
    contains(other) {
      if (other === this) return true;
      return this.children.some((c) => c.contains && c.contains(other));
    },
    findAll(pred) {
      let out = [];
      for (const c of this.children) {
        if (pred(c)) out.push(c);
        if (c.findAll) out = out.concat(c.findAll(pred));
      }
      return out;
    },
    closest() { return null; },
  };
  if (tag.toLowerCase() === "dialog") {
    el.showModal = function () { this.open = true; };
    el.close = function (rv) {
      if (!this.open) return;
      this.returnValue = rv || "";
      this.open = false;
      this.dispatch("close");
    };
  }
  return el;
}

const body = makeEl("body");
const triggerBtn = makeEl("button");
body.appendChild(triggerBtn);

const existingHelp = makeEl("dialog", { class: "msui-dialog msui-help-dialog" });
body.appendChild(existingHelp);

const helpTrigger = makeEl("button", { "data-help-open": "#existing-help" });
helpTrigger.closest = (sel) => (sel === "[data-help-open]" ? helpTrigger : null);
body.appendChild(helpTrigger);

const ctx = {
  window: {},
  Promise,
  Date,
  setTimeout,
  clearTimeout,
  document: {
    readyState: "complete",
    body,
    documentElement: makeEl("html"),
    activeElement: triggerBtn,
    createElement: (tag) => makeEl(tag),
    createTextNode: (txt) => ({ nodeType: 3, textContent: String(txt), contains: () => false }),
    contains: (node) => node === body || body.contains(node),
    querySelector(sel) {
      if (sel === "#existing-help") return existingHelp;
      return null;
    },
    querySelectorAll: () => [],
    addEventListener(type, fn) { (docListeners[type] = docListeners[type] || []).push(fn); },
  },
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(code, ctx);

(async () => {
  // 1. confirmAction(danger: true) 点击确认返回 true，按钮套用 danger 类，关闭后清理并恢复焦点
  triggerBtn.focused = false;
  ctx.document.activeElement = triggerBtn;
  const p1 = ctx.msui.confirmAction({
    title: "确认覆盖",
    summary: "将覆盖已有文件",
    details: ["文件 A", "文件 B"],
    confirmLabel: "覆盖",
    cancelLabel: "保留",
    danger: true,
  });
  const dlgs1 = body.findAll((n) => n.tagName === "DIALOG" && n.getAttribute("data-msui-confirm-dialog") === "true");
  if (dlgs1.length !== 1 || !dlgs1[0].open) throw new Error("confirmAction 未打开 dialog");
  const okBtn = dlgs1[0].findAll((n) => n.getAttribute && n.getAttribute("data-msui-confirm-ok") === "true")[0];
  const lis = dlgs1[0].findAll((n) => n.tagName === "LI");
  if (!okBtn || okBtn.className !== "danger") throw new Error("danger:true 确认按钮应带 danger 类");
  if (lis.length !== 2) throw new Error("details 应渲染 2 个条目");
  okBtn.dispatch("click");
  const r1 = await p1;
  if (r1 !== true) throw new Error("点击确认应返回 true");
  if (body.contains(dlgs1[0])) throw new Error("关闭后应清理动态 confirm dialog");
  if (ctx.document.activeElement !== triggerBtn) throw new Error("关闭后应恢复焦点");

  // 2. confirmAction ESC 取消（原生 close）返回 false
  const p2 = ctx.msui.confirmAction({ title: "删除确认", summary: "不可撤销" });
  const dlg2 = body.findAll((n) => n.tagName === "DIALOG" && n.getAttribute("data-msui-confirm-dialog") === "true")[0];
  const okBtn2 = dlg2.findAll((n) => n.getAttribute && n.getAttribute("data-msui-confirm-ok") === "true")[0];
  if (okBtn2.className !== "primary") throw new Error("非 danger 确认按钮应带 primary 类");
  dlg2.close();
  const r2 = await p2;
  if (r2 !== false) throw new Error("ESC / 原生 close 应返回 false");

  // 3. openHelpModal / closeHelpModal 渲染双区块并支持关闭清理
  const helpDlg = ctx.msui.openHelpModal({
    title: "使用说明与更新日志",
    version: "v1.0.0",
    intro: "快速上手",
    steps: ["第一步", "第二步"],
    changelog: ["新增功能 A"],
    closeLabel: "知道了",
  });
  if (!helpDlg || !helpDlg.open || !helpDlg.classList.contains("msui-help-dialog")) {
    throw new Error("openHelpModal 未正确打开 msui-help-dialog");
  }
  if (helpDlg.findAll((n) => n.tagName === "OL").length !== 1) throw new Error("缺少有序列表 steps");
  if (helpDlg.findAll((n) => n.tagName === "UL").length !== 1) throw new Error("缺少更新日志 ul");
  if (ctx.msui.closeHelpModal() !== true) throw new Error("closeHelpModal 应返回 true");
  if (body.contains(helpDlg)) throw new Error("动态 help dialog 关闭后应清理");

  // 4. 声明式 data-help-open 打开已有 dialog，关闭后保留原 DOM 并恢复焦点
  helpTrigger.focused = false;
  docListeners.click[0]({ target: helpTrigger, preventDefault() {} });
  if (!existingHelp.open) throw new Error("data-help-open 未调用已有 dialog 的 showModal()");
  if (ctx.msui.closeHelpModal() !== true) throw new Error("closeHelpModal 应能关闭声明式 help dialog");
  if (!body.contains(existingHelp)) throw new Error("声明式已有 dialog 关闭后不应被移除");
  if (ctx.document.activeElement !== helpTrigger) throw new Error("声明式 help dialog 关闭后应恢复焦点");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
"""
    res = subprocess.run(["node", "-e", script, ui_js_path], capture_output=True, text=True)
    assert res.returncode == 0, res.stderr or res.stdout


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
  const listeners = {};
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
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    dispatch(type, ev = {}) { (listeners[type] || []).forEach((fn) => fn(ev)); },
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
trigger.closest = (sel) => (sel === "[data-menu]" ? menu : sel === "[data-menu-trigger]" ? trigger : null);
panel.closest = (sel) => (sel === "[data-menu]" ? menu : null);

const mountedDlg = makeEl("dialog", { class: "drawer" });
mountedDlg.open = false;
mountedDlg.showModal = function () { this.open = true; };
mountedDlg.close = function () { this.open = false; this.dispatch("close"); };
body.appendChild(mountedDlg);
const invokerBtn = makeEl("button");
body.appendChild(invokerBtn);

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
    documentElement: makeEl("html"),
    activeElement: trigger,
    createElement: (tag) => makeEl(tag),
    contains: (node) => node === body || body.children.includes(node),
    querySelector(sel) {
      if (sel === ".toast-stack") return stack;
      if (sel === "#mounted-drawer") return mountedDlg;
      if (sel === "[bad") throw new SyntaxError("invalid selector");
      return null;
    },
    querySelectorAll: (sel) => (sel === "[data-menu] .menu-panel:not([hidden])" && !panel.hidden ? [panel] : []),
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

// 4. click 委托面对无 closest 目标（如 Document / 合成事件）不崩并能收起菜单；Text 节点回退 parentElement
docListeners.click[0]({ target: null });
if (!panel.hidden) throw new Error("点击无 target 合成事件应安全收起菜单");
docListeners.click[0]({ target: { nodeType: 3, parentElement: trigger } });
if (panel.hidden) throw new Error("点击触发器内 Text 节点应回退 parentElement 打开菜单");
docListeners.click[0]({ target: {} });
if (!panel.hidden) throw new Error("点击无 closest 对象应安全关闭已开菜单");

// 5. 编程式 openDrawer 未传 returnFocusEl 时，自动记录打开前焦点并在关闭后归还
invokerBtn.focused = false;
ctx.document.activeElement = invokerBtn;
if (ctx.msui.openDrawer("#mounted-drawer") !== true) throw new Error("编程式 openDrawer 失败");
ctx.document.activeElement = mountedDlg;
ctx.msui.closeDrawer("#mounted-drawer");
if (ctx.document.activeElement !== invokerBtn || !invokerBtn.focused) {
  throw new Error("编程式 openDrawer 关闭后未把焦点还给打开前元素");
}
"""
    res = subprocess.run(
        ["node", "-e", script, str(PKG_DIR / "ui.js")],
        capture_output=True,
        text=True,
    )
    assert res.returncode == 0, res.stderr or res.stdout


@pytest.mark.skipif(shutil.which("node") is None, reason="需要 node 运行 theme.js 行为测试")
def test_theme_js_runtime_and_reinit_guard_via_node():
    """用 Node VM 真跑 theme.js：默认浅色、切换写 localStorage、Text 节点点击与重复加载防重绑。"""
    script = r"""
const fs = require("fs");
const vm = require("vm");
const code = fs.readFileSync(process.argv[1], "utf8");

function runScenario(initialSaved, loadTimes) {
  const attrs = {};
  const btnAttrs = {};
  const docListeners = {};
  const storage = {};
  if (initialSaved !== null) storage.theme = initialSaved;
  const btn = {
    setAttribute(k, v) { btnAttrs[k] = String(v); },
    closest(sel) { return sel === "[data-theme-toggle]" ? btn : null; },
  };
  const ctx = {
    window: {},
    localStorage: {
      getItem: (k) => (k in storage ? storage[k] : null),
      setItem: (k, v) => { storage[k] = String(v); },
    },
    document: {
      readyState: "complete",
      documentElement: {
        getAttribute: (k) => (k in attrs ? attrs[k] : null),
        setAttribute: (k, v) => { attrs[k] = String(v); },
        removeAttribute: (k) => { delete attrs[k]; },
      },
      querySelectorAll: (sel) => (sel === "[data-theme-toggle]" ? [btn] : []),
      addEventListener(t, fn) { (docListeners[t] = docListeners[t] || []).push(fn); },
    },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (let i = 0; i < loadTimes; i++) vm.runInContext(code, ctx);
  return { attrs, btnAttrs, docListeners, storage, btn };
}

// 1. 首次加载（localStorage 未存过）默认浅色；重复加载一次不重复绑 click
const s1 = runScenario(null, 2);
if (s1.attrs["data-theme"] !== "light") throw new Error("默认应为浅色");
if (s1.btnAttrs["aria-label"] !== "切换到深色") throw new Error("浅色下按钮文案不对");
if ((s1.docListeners.click || []).length !== 1) throw new Error("重复加载 theme.js 绑定了多个 click");

// 2. 点击一次切到深色（Text 节点回退 parentElement 也工作）
s1.docListeners.click[0]({ target: { nodeType: 3, parentElement: s1.btn } });
if ("data-theme" in s1.attrs) throw new Error("点击一次后应切到深色");
if (s1.storage.theme !== "") throw new Error("深色偏好应写入空串");
if (s1.btnAttrs["aria-label"] !== "切换到浅色") throw new Error("深色下按钮文案不对");

// 3. 已有深色偏好 "" 时开窗保持深色，再点一次切回浅色
const s2 = runScenario("", 1);
if ("data-theme" in s2.attrs) throw new Error("保存为空串时应保持深色");
s2.docListeners.click[0]({ target: s2.btn });
if (s2.attrs["data-theme"] !== "light" || s2.storage.theme !== "light") {
  throw new Error("深色切回浅色失败");
}
"""
    res = subprocess.run(
        ["node", "-e", script, str(PKG_DIR / "theme.js")],
        capture_output=True,
        text=True,
    )
    assert res.returncode == 0, res.stderr or res.stdout

