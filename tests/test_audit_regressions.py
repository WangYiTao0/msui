"""工程体检与防回归加固单元测试：覆盖本次修复的 6 组高杠杆共享隐患。"""
from __future__ import annotations

import datetime as dt
import os
import shutil
import stat
import subprocess
import webbrowser
from pathlib import Path

import pytest

from msui import _legacy_runlog as legacy_runlog
from msui import docgen, resources, testing
from msui.resources import RUNLOG_JS_NAME, UI_JS_NAME, asset_path


# ---------------------------------------------------------------------------
# 1. resources: 跨平台 LF 原子写 + 只读临时目录清理
# ---------------------------------------------------------------------------


def test_write_text_atomic_normalizes_lf_and_skips_redundant_replace(tmp_path, monkeypatch):
    """落盘统一 LF，且内容一致时跳过二次写盘/os.replace。"""
    dest = tmp_path / "tokens.css"
    resources._write_text_atomic(dest, "/* header */\r\n:root { --a: 1; }\r\n")
    raw = dest.read_bytes()
    assert b"\r\n" not in raw
    assert raw == b"/* header */\n:root { --a: 1; }\n"

    called = False
    real_replace = os.replace

    def spy_replace(src, dst):
        nonlocal called
        called = True
        return real_replace(src, dst)

    monkeypatch.setattr(os, "replace", spy_replace)
    resources._write_text_atomic(dest, "/* header */\n:root { --a: 1; }\n")
    assert called is False


def test_cleanup_temp_dir_handles_readonly_root_and_children(tmp_path):
    """_cleanup_temp_dir 即使根目录和子文件均只读也能完整删干净。"""
    staging = tmp_path / "staging"
    nested = staging / "sub"
    nested.mkdir(parents=True)
    ro_file = nested / "a.txt"
    ro_file.write_text("hello", encoding="utf-8")

    ro_file.chmod(stat.S_IRUSR)
    nested.chmod(stat.S_IRUSR | stat.S_IXUSR)
    staging.chmod(stat.S_IRUSR | stat.S_IXUSR)
    try:
        resources._cleanup_temp_dir(staging)
        assert not staging.exists()
    finally:
        if staging.exists():
            staging.chmod(0o700)
            if nested.exists():
                nested.chmod(0o700)
            if ro_file.exists():
                ro_file.chmod(0o600)


# ---------------------------------------------------------------------------
# 2. _legacy_runlog: 批量按天落盘、有界队列、O(1) 无变更 since()
# ---------------------------------------------------------------------------


def test_legacy_runlog_pending_writes_is_bounded():
    """慢盘积压时 _pending_writes 有上限，不会无界增长。"""
    log = legacy_runlog.RunLog(max_lines=200)
    assert log._pending_writes.maxlen == 1000
    log_big = legacy_runlog.RunLog(max_lines=5000)
    assert log_big._pending_writes.maxlen == 5000


def test_legacy_runlog_batch_flush_merges_same_day_writes(tmp_path, monkeypatch):
    """同天多条积压日志合并为一次文件 open 写入，跨天按日期分文件且顺序不乱。"""
    day1 = dt.datetime(2026, 12, 14, 9, 0, 0)
    day2 = dt.datetime(2026, 12, 15, 9, 0, 0)
    log = legacy_runlog.RunLog(log_dir=tmp_path, clock=lambda: day1)

    open_calls = 0
    real_open = Path.open

    def counting_open(self, *args, **kwargs):
        nonlocal open_calls
        if self.parent == tmp_path:
            open_calls += 1
        return real_open(self, *args, **kwargs)

    monkeypatch.setattr(Path, "open", counting_open)

    log._pending_writes.extend(
        [
            (day1, "info", "任务A", "第一条"),
            (day1, "warn", "任务A", "第二条"),
            (day1, "error", "任务A", "第三条"),
            (day2, "info", "任务B", "次日一条"),
        ]
    )
    log._flush_pending_writes()

    # 4 条跨 2 天 → 仅 open 2 次（而不是 4 次）
    assert open_calls == 2
    entries_d1 = legacy_runlog.read_log_file(tmp_path / "2026-12-14.log")
    entries_d2 = legacy_runlog.read_log_file(tmp_path / "2026-12-15.log")
    assert [e["text"] for e in entries_d1] == ["第一条", "第二条", "第三条"]
    assert [e["text"] for e in entries_d2] == ["次日一条"]


def test_legacy_runlog_since_fast_path_when_up_to_date():
    """seq >= last 时直接返回空列表与当前 last。"""
    log = legacy_runlog.RunLog()
    log.info("一条日志")
    last = log.since(0)["last"]
    assert log.since(last) == {"lines": [], "runs": [], "last": last}
    assert log.since(last + 10) == {"lines": [], "runs": [], "last": last}


# ---------------------------------------------------------------------------
# 3. docgen: open_doc 兜底 webbrowser.Error / 路径异常 & 跳转页异常清理
# ---------------------------------------------------------------------------


def test_open_doc_catches_webbrowser_error(tmp_path):
    """webbrowser.open 抛 webbrowser.Error 时不崩溃，返回中文人话。"""
    doc = tmp_path / "index.html"
    doc.write_text("<h1>doc</h1>", encoding="utf-8")

    def broken_opener(_url: str) -> bool:
        raise webbrowser.Error("no runnable browser")

    reply = docgen.open_doc(doc, opener=broken_opener)
    assert reply["opened"] is False
    assert "浏览器" in reply["message"]
    assert "no runnable browser" not in reply["message"]


def test_open_doc_catches_path_resolve_oserror(monkeypatch):
    """路径 resolve 抛 OSError 时不冒泡，返回中文人话。"""

    def broken_resolve(self, *args, **kwargs):
        raise OSError("illegal path")

    monkeypatch.setattr(Path, "resolve", broken_resolve)
    reply = docgen.open_doc("bad::path")
    assert reply["opened"] is False
    assert reply["url"] == ""
    assert "路径无效" in reply["message"]


def test_redirect_page_cleans_up_temp_file_on_write_error(tmp_path, monkeypatch):
    """_redirect_page 写盘失败时自动删除临时文件，不残留空文件。"""
    monkeypatch.setattr(docgen.tempfile, "gettempdir", lambda: str(tmp_path))

    class FailingWriter:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def write(self, _data):
            raise OSError("disk full")

    def fake_fdopen(fd, *_args, **_kwargs):
        os.close(fd)
        return FailingWriter()

    monkeypatch.setattr(docgen.os, "fdopen", fake_fdopen)
    with pytest.raises(OSError, match="disk full"):
        docgen._redirect_page("file:///tmp/a.html#s1")

    folder = tmp_path / "msui-open-doc"
    assert list(folder.glob("open-*.html")) == []


# ---------------------------------------------------------------------------
# 4. testing: a11y_problems 后缀大小写不敏感 + icon_problems 非 UTF-8 spec 兜底
# ---------------------------------------------------------------------------


def test_a11y_problems_scans_uppercase_and_htm_extensions(tmp_path):
    """Windows 大写后缀 .HTML / .JS 及 .htm 均不得被 a11y_problems 漏扫。"""
    (tmp_path / "UPPER.HTML").write_text(
        '<p class="notice error">出错了</p>', encoding="utf-8"
    )
    (tmp_path / "page.htm").write_text(
        '<button class="icon"><svg></svg></button>', encoding="utf-8"
    )
    (tmp_path / "APP.JS").write_text(
        'el.addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); });',
        encoding="utf-8",
    )
    problems = testing.a11y_problems(tmp_path)
    joined = "\n".join(problems)
    assert "UPPER.HTML:1:" in joined
    assert "page.htm:1:" in joined
    assert "APP.JS:1:" in joined


def test_icon_problems_handles_non_utf8_spec_gracefully(tmp_path):
    """非 UTF-8 编码的 .spec 不抛 UnicodeDecodeError，返回可读问题条目。"""
    (tmp_path / "app.spec").write_bytes(b"\xff\xfe\x00invalid utf8")
    problems = testing.icon_problems(tmp_path)
    assert any("app.spec 读不了" in p for p in problems)


# ---------------------------------------------------------------------------
# 5. runlog.js: setupExport 空指针防护、批量裁剪与断连停轮询
# ---------------------------------------------------------------------------


@pytest.mark.skipif(shutil.which("node") is None, reason="需要 node 运行 runlog.js 回归测试")
def test_runlog_js_detached_export_batch_trim_and_disconnect_via_node():
    """Node VM 实跑：游离导出按钮不崩溃、2050 行批量裁剪正确、section 脱管自动停轮询。"""
    js_path = Path(asset_path(RUNLOG_JS_NAME))
    script = r"""
const fs = require("fs");
const vm = require("vm");
const code = fs.readFileSync(process.argv[1], "utf8");

function makeNode(tag, attrs = {}) {
  const listeners = {};
  const node = {
    tagName: tag.toUpperCase(),
    attrs: { ...attrs },
    children: [],
    parent: null,
    parentElement: null,
    isConnected: true,
    className: attrs.class || "",
    hidden: false,
    scrollTop: 0,
    clientHeight: 100,
    scrollHeight: 100,
    _text: "",
    get textContent() { return this._text; },
    set textContent(v) {
      this._text = String(v);
      if (this._text === "") this.children = [];
    },
    classList: {
      _set: new Set((attrs.class || "").split(/\s+/).filter(Boolean)),
      toggle(c, on) {
        if (on) this._set.add(c); else this._set.delete(c);
        node.className = Array.from(this._set).join(" ");
      },
      contains(c) { return this._set.has(c); },
    },
    getAttribute(k) { return this.attrs[k] ?? null; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); },
    closest() { return null; },
    appendChild(child) {
      if (child && child._isFragment) {
        for (const c of child.children) this.appendChild(c);
        child.children = [];
        return child;
      }
      child.parent = this;
      child.parentElement = this;
      this.children.push(child);
      return child;
    },
    remove() {
      if (this.parent) {
        const idx = this.parent.children.indexOf(this);
        if (idx >= 0) this.parent.children.splice(idx, 1);
        this.parent = null;
        this.parentElement = null;
      }
    },
    get firstChild() { return this.children[0] || null; },
    querySelector(sel) {
      const cls = sel.startsWith(".") ? sel.slice(1) : null;
      const walk = (n) => {
        for (const c of n.children) {
          if (cls && (c.className || "").split(/\s+/).includes(cls)) return c;
          const found = walk(c);
          if (found) return found;
        }
        return null;
      };
      return walk(this);
    },
  };
  return node;
}

const detachedExportBtn = makeNode("button", { "data-msui-export-log": "export_log" });
const list = makeNode("div", { class: "runlog-list" });
const count = makeNode("span");
const section = makeNode("section", { "data-runlog": "get_log" });
section.querySelector = (sel) => ({
  "[data-runlog-list]": list,
  "[data-runlog-count]": count,
}[sel] || null);

const lines = [];
for (let i = 1; i <= 2050; i++) {
  lines.push({ seq: i + 1, time: "09:00:00", level: "info", text: "line-" + i, run: i <= 50 ? 1 : null });
}

let pollCalls = 0;
const intervals = [];
const cleared = [];

const ctx = {
  window: {},
  Promise,
  localStorage: { getItem: () => null, setItem() {} },
  setInterval(fn, ms) { intervals.push({ fn, ms }); return intervals.length; },
  clearInterval(id) { cleared.push(id); },
  document: {
    readyState: "complete",
    body: null,
    createElement: (tag) => makeNode(tag),
    createDocumentFragment: () => ({
      _isFragment: true,
      children: [],
      appendChild(c) { this.children.push(c); return c; },
    }),
    querySelectorAll: (sel) => {
      if (sel === "[data-msui-export-log]") return [detachedExportBtn];
      if (sel === "[data-runlog]") return [section];
      return [];
    },
    addEventListener() {},
  },
};
ctx.window = ctx;
ctx.pywebview = {
  api: {
    get_log: () => {
      pollCalls += 1;
      if (pollCalls === 1) {
        return {
          runs: [{ id: 1, name: "旧任务", start: "09:00:00", status: "ok", result: "完成" }],
          lines,
          last: 2051,
        };
      }
      return { runs: [], lines: [], last: 2051 };
    },
  },
};

async function flush() {
  for (let i = 0; i < 6; i++) await Promise.resolve();
}

(async () => {
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  await flush();

  // 1. 游离导出按钮不抛异常，且不阻断日志区初始化
  if (pollCalls !== 1) throw new Error("日志区未被初始化，pollCalls=" + pollCalls);
  if (detachedExportBtn._msuiExportBound) throw new Error("无宿主容器的按钮不应标记为已绑定");

  // 2. 2050 行裁剪后仅保留 2000 行，且旧组（前 50 行）已被整组删空
  if (list.children.length !== 2000) {
    throw new Error("裁剪后 DOM 节点数应为 2000，实测 " + list.children.length);
  }
  if (count.textContent !== "2050 行，显示最近 2000 行") {
    throw new Error("行数文案不对：" + count.textContent);
  }

  // 3. section 脱离文档后，下一次轮询自动 clearInterval，不再调用后端
  section.isConnected = false;
  intervals[0].fn();
  await flush();
  if (cleared.length !== 1 || cleared[0] !== 1) {
    throw new Error("脱管后应清除定时器，cleared=" + JSON.stringify(cleared));
  }
  if (pollCalls !== 1) {
    throw new Error("脱管后不应再发轮询请求，pollCalls=" + pollCalls);
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
"""
    proc = subprocess.run(["node", "-e", script, str(js_path)], capture_output=True, text=True)
    assert proc.returncode == 0, f"runlog.js 回归测试失败：\n{proc.stderr}\n{proc.stdout}"


# ---------------------------------------------------------------------------
# 6. ui.js: showModal 异常兜底、toast tone 归一化、pointercancel 清理
# ---------------------------------------------------------------------------


@pytest.mark.skipif(shutil.which("node") is None, reason="需要 node 运行 ui.js 回归测试")
def test_ui_js_showmodal_error_and_toast_tone_sanitization_via_node():
    """Node VM 实跑：showModal 抛错不卡死不留游离 DOM、非法 tone 回退 info、pointercancel 生效。"""
    js_path = Path(asset_path(UI_JS_NAME))
    script = r"""
const fs = require("fs");
const vm = require("vm");
const code = fs.readFileSync(process.argv[1], "utf8");

let throwNextShowModal = false;
const docListeners = {};

function makeNode(tag) {
  const listeners = {};
  const node = {
    tagName: tag.toUpperCase(),
    className: "",
    children: [],
    parent: null,
    open: false,
    hidden: false,
    attrs: {},
    classList: {
      contains(c) { return (node.className || "").split(/\s+/).includes(c); },
    },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return this.attrs[k] ?? null; },
    addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); },
    dispatch(t, ev = {}) { (listeners[t] || []).forEach((fn) => fn(ev)); },
    appendChild(c) { c.parent = this; this.children.push(c); return c; },
    remove() {
      if (this.parent) {
        const i = this.parent.children.indexOf(this);
        if (i >= 0) this.parent.children.splice(i, 1);
        this.parent = null;
      }
    },
    get firstElementChild() { return this.children[0] || null; },
    contains(other) {
      if (other === this) return true;
      return this.children.some((c) => c.contains && c.contains(other));
    },
    focus() {},
    getBoundingClientRect() { return { left: 100, right: 200, top: 100, bottom: 200 }; },
    showModal() {
      if (throwNextShowModal) {
        throwNextShowModal = false;
        throw new Error("InvalidStateError");
      }
      this.open = true;
    },
    close() {
      this.open = false;
      this.dispatch("close");
    },
  };
  return node;
}

const body = makeNode("body");
const ctx = {
  window: {},
  Promise,
  setTimeout: () => 1,
  clearTimeout: () => {},
  Date,
  document: {
    readyState: "complete",
    body,
    documentElement: makeNode("html"),
    activeElement: body,
    createElement: (tag) => makeNode(tag),
    createTextNode: (txt) => ({ nodeType: 3, textContent: String(txt), contains: () => false }),
    contains: (node) => node === body || body.contains(node),
    querySelector: (sel) => {
      if (sel === ".toast-stack") {
        return body.children.find((c) => c.className === "toast-stack") || null;
      }
      return null;
    },
    querySelectorAll: () => [],
    addEventListener(t, fn) { (docListeners[t] = docListeners[t] || []).push(fn); },
  },
};
ctx.window = ctx;

(async () => {
  vm.createContext(ctx);
  vm.runInContext(code, ctx);

  // 1. confirmAction 的 showModal 抛错：Promise 应 resolve false，且不残留 dialog
  throwNextShowModal = true;
  const accepted = await ctx.window.msui.confirmAction({ title: "删文件", summary: "确认？" });
  if (accepted !== false) throw new Error("showModal 异常时 confirmAction 应返回 false");
  const leftoverConfirm = body.children.filter((c) => c.tagName === "DIALOG");
  if (leftoverConfirm.length !== 0) throw new Error("showModal 异常后残留了 confirm dialog");

  // 2. openHelpModal 的 showModal 抛错：返回 null，且不残留 dialog
  throwNextShowModal = true;
  const helpDlg = ctx.window.msui.openHelpModal({ title: "帮助" });
  if (helpDlg !== null) throw new Error("showModal 异常时 openHelpModal 应返回 null");
  const leftoverHelp = body.children.filter((c) => c.tagName === "DIALOG");
  if (leftoverHelp.length !== 0) throw new Error("showModal 异常后残留了 help dialog");

  // 3. openDrawer 的 showModal 抛错：返回 false，不抛出未捕获异常
  const drawer = makeNode("dialog");
  drawer.className = "drawer";
  body.appendChild(drawer);
  throwNextShowModal = true;
  if (ctx.window.msui.openDrawer(drawer) !== false) {
    throw new Error("showModal 异常时 openDrawer 应返回 false");
  }

  // 4. toast 非法 tone 应归一化回 info，不污染 className
  const t = ctx.window.msui.toast("消息", "evil injected-class");
  if (t.el.className !== "toast info") {
    throw new Error("非法 tone 未归一化：" + t.el.className);
  }
  t.close();

  // 5. pointercancel 应清除遮罩按下状态，阻止后续误关抽屉
  ctx.window.msui.openDrawer(drawer);
  docListeners.pointerdown[0]({ target: drawer, clientX: 10, clientY: 10 });
  docListeners.pointercancel[0]({});
  docListeners.click[0]({ target: drawer, clientX: 10, clientY: 10 });
  if (!drawer.open) throw new Error("pointercancel 后不应触发遮罩点击关闭");
  ctx.window.msui.closeDrawer(drawer);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
"""
    proc = subprocess.run(["node", "-e", script, str(js_path)], capture_output=True, text=True)
    assert proc.returncode == 0, f"ui.js 回归测试失败：\n{proc.stderr}\n{proc.stdout}"
