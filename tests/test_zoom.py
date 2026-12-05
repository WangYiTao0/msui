"""msui.zoom 单元测试：150% 缩放屏幕可用区限制、自动挑档、shell 集成与 zoom.js 边界。"""
from __future__ import annotations

import ctypes
import shutil
import subprocess
import sys
import types
from pathlib import Path

import pytest

from msui import zoom
from msui.resources import ZOOM_JS_NAME, asset_path


def test_fit_window_size_clamps_to_150pct_laptop_work_area():
    # 1920x1080 在 150% 缩放下可用区约 1280x680，默认 1240x860 应被收紧到可用区内
    w, h, min_sz = zoom.fit_window_size(1240, 860, (900, 600), work_area=(1280, 680))
    assert (w, h, min_sz) == (1240, 680, (900, 600))


def test_fit_window_size_clamps_min_size_when_screen_smaller():
    w, h, min_sz = zoom.fit_window_size(1240, 860, (900, 600), work_area=(800, 500))
    assert (w, h, min_sz) == (800, 500, (800, 500))


def test_fit_window_size_noop_when_work_area_none_or_invalid():
    assert zoom.fit_window_size(1240, 860, (900, 600), work_area=None) == (1240, 860, (900, 600))
    assert zoom.fit_window_size(1240, 860, (900, 600), work_area=(0, 720)) == (1240, 860, (900, 600))


@pytest.mark.parametrize(
    ("avail", "expected"),
    [
        (1400, 100),
        (1240, 100),
        (1239, 90),
        (1116, 90),
        (1000, 80),
        (930, 75),
        (600, 75),
    ],
)
def test_pick_auto_zoom_picks_largest_fitting_preset(avail: int, expected: int):
    assert zoom.pick_auto_zoom(avail, design_width=1240) == expected


def test_pick_auto_zoom_empty_presets_raises():
    with pytest.raises(ValueError, match="presets"):
        zoom.pick_auto_zoom(1200, presets=())


def test_resolve_zoom_percent_handles_auto_fixed_and_invalid():
    assert zoom.resolve_zoom_percent("自动", 1000) == 80
    assert zoom.resolve_zoom_percent("90%", 1400) == 90
    with pytest.raises(ValueError, match="不认识的界面大小档位"):
        zoom.resolve_zoom_percent("150%", 1400)


def test_read_work_area_windows_switches_and_restores_dpi_context(monkeypatch):
    ctx_calls: list[int | None] = []
    aware = {"on": False}
    loaded_dlls: list[str] = []

    class _FakeRect(ctypes.Structure):
        _fields_ = [
            ("left", ctypes.c_long),
            ("top", ctypes.c_long),
            ("right", ctypes.c_long),
            ("bottom", ctypes.c_long),
        ]

    class _FakeSetCtx:
        argtypes = None
        restype = None

        def __call__(self, ptr):
            val = ptr.value if isinstance(ptr, ctypes.c_void_p) else ptr
            ctx_calls.append(val)
            if val == ctypes.c_void_p(-2).value:
                aware["on"] = True
                return 1001
            aware["on"] = False
            return ctypes.c_void_p(-2).value

    class _FakeSpi:
        argtypes = None
        restype = None

        def __call__(self, action, param, rect_ptr, flags):
            rect = ctypes.cast(rect_ptr, ctypes.POINTER(_FakeRect)).contents
            rect.left, rect.top, rect.right, rect.bottom = 0, 0, 1920, 1020
            return 1

    class _FakeGetDpi:
        argtypes = None
        restype = None

        def __call__(self):
            # 未切换 DPI 上下文时恒返 96；切到 SYSTEM_AWARE(-2) 后返回真实 150% DPI=144
            return 144 if aware["on"] else 96

    fake_user32 = types.SimpleNamespace(
        SetThreadDpiAwarenessContext=_FakeSetCtx(),
        SystemParametersInfoW=_FakeSpi(),
        GetDpiForSystem=_FakeGetDpi(),
    )

    fake_wintypes = types.ModuleType("ctypes.wintypes")
    fake_wintypes.RECT = _FakeRect
    fake_wintypes.UINT = ctypes.c_uint
    fake_wintypes.BOOL = ctypes.c_int

    def fake_windll(name):
        loaded_dlls.append(name)
        return fake_user32

    monkeypatch.setattr(zoom.sys, "platform", "win32")
    monkeypatch.setitem(sys.modules, "ctypes.wintypes", fake_wintypes)
    monkeypatch.setattr(ctypes, "wintypes", fake_wintypes, raising=False)
    monkeypatch.setattr(ctypes, "WinDLL", fake_windll, raising=False)

    assert zoom.read_work_area() == (1280, 680)
    assert loaded_dlls == ["user32"]
    assert fake_user32.SystemParametersInfoW.argtypes == [
        fake_wintypes.UINT,
        fake_wintypes.UINT,
        ctypes.c_void_p,
        fake_wintypes.UINT,
    ]
    assert fake_user32.SystemParametersInfoW.restype == fake_wintypes.BOOL
    assert fake_user32.GetDpiForSystem.argtypes == []
    assert fake_user32.GetDpiForSystem.restype == fake_wintypes.UINT
    assert ctx_calls == [ctypes.c_void_p(-2).value, 1001]
    assert aware["on"] is False


def test_read_work_area_darwin_reads_visible_frame(monkeypatch):
    fake_appkit = types.ModuleType("AppKit")

    class _Frame:
        size = types.SimpleNamespace(width=1440.0, height=850.0)

    class _Screen:
        @staticmethod
        def mainScreen():
            return types.SimpleNamespace(visibleFrame=lambda: _Frame())

    fake_appkit.NSScreen = _Screen
    monkeypatch.setattr(zoom.sys, "platform", "darwin")
    monkeypatch.setitem(sys.modules, "AppKit", fake_appkit)

    assert zoom.read_work_area() == (1440, 850)


def test_shell_run_fit_work_area_clamps_window_geometry(monkeypatch):
    from msui import shell

    captured: dict = {}

    class _FakeHook:
        def __iadd__(self, fn):
            return self

    class _FakeWin:
        events = types.SimpleNamespace(before_show=_FakeHook())

    fake_webview = types.ModuleType("webview")
    fake_webview.create_window = lambda title, url, **kw: (captured.update(kw), _FakeWin())[1]
    fake_webview.start = lambda **kw: None

    monkeypatch.setitem(sys.modules, "webview", fake_webview)
    monkeypatch.setattr(shell, "read_work_area", lambda: (1280, 680))

    shell.run(
        "index.html",
        width=1240,
        height=860,
        min_size=(900, 600),
        fit_work_area=True,
        single_instance=False,
    )
    assert captured["width"] == 1240
    assert captured["height"] == 680
    assert captured["min_size"] == (900, 600)


def test_shell_run_default_does_not_read_work_area(monkeypatch):
    from msui import shell

    called = {"n": 0}

    class _FakeHook:
        def __iadd__(self, fn):
            return self

    class _FakeWin:
        events = types.SimpleNamespace(before_show=_FakeHook())

    fake_webview = types.ModuleType("webview")
    fake_webview.create_window = lambda title, url, **kw: _FakeWin()
    fake_webview.start = lambda **kw: None

    monkeypatch.setitem(sys.modules, "webview", fake_webview)
    monkeypatch.setattr(shell, "read_work_area", lambda: (called.__setitem__("n", called["n"] + 1) or (800, 500)))

    shell.run("index.html", width=1240, height=860, min_size=(900, 600), single_instance=False)
    assert called["n"] == 0


def test_zoom_js_guards_nan_and_shortcut_prevent_default():
    if shutil.which("node") is None:
        pytest.skip("本机未装 node，跳过 zoom.js 行为单测")
    js_path = Path(asset_path(ZOOM_JS_NAME))
    script = f"""
const fs = require('fs');
const vm = require('vm');
const listeners = {{}};
const docEl = {{ style: {{}}, dataset: {{}} }};
const ctx = {{
  window: {{}},
  document: {{
    documentElement: docEl,
    addEventListener(t, fn) {{ listeners[t] = fn; }},
    removeEventListener(t) {{ delete listeners[t]; }},
  }},
}};
vm.runInNewContext(fs.readFileSync({str(js_path)!r}, 'utf8'), ctx);
const z = ctx.window.msuiZoom;
if (z.apply(NaN) !== false || docEl.style.zoom !== undefined) throw new Error('apply(NaN) leaked');
if (z.apply(0) !== false) throw new Error('apply(0) allowed');
if (z.clamp(NaN, 60, 130) !== 100) throw new Error('clamp(NaN) wrong');
if (z.apply(80) !== true || docEl.style.zoom !== '0.8' || docEl.dataset.zoom !== '80') throw new Error('apply(80) wrong');

let prevented = false;
const unbind1 = z.bindShortcuts({{ getCurrent: () => NaN }});
listeners.keydown({{ ctrlKey: true, altKey: false, metaKey: false, key: '+', preventDefault() {{ prevented = true; }} }});
if (prevented) throw new Error('NaN current should not preventDefault');
listeners.keydown({{ ctrlKey: true, altKey: false, metaKey: false, key: '0', preventDefault() {{ prevented = true; }} }});
if (prevented) throw new Error('missing onReset should not preventDefault');
unbind1();

let tempVal = null;
let resetCalled = false;
const unbind2 = z.bindShortcuts({{
  getCurrent: () => 100,
  onTemp: v => {{ tempVal = v; }},
  onReset: () => {{ resetCalled = true; }},
}});
listeners.keydown({{ ctrlKey: true, altKey: false, metaKey: false, key: '-', preventDefault() {{ prevented = true; }} }});
if (!prevented || tempVal !== 90) throw new Error('Ctrl+- failed');
prevented = false;
listeners.keydown({{ ctrlKey: true, altKey: false, metaKey: true, key: '-', preventDefault() {{ prevented = true; }} }});
if (prevented) throw new Error('metaKey should be ignored');
listeners.keydown({{ ctrlKey: true, altKey: false, metaKey: false, key: '0', preventDefault() {{ prevented = true; }} }});
if (!prevented || !resetCalled) throw new Error('Ctrl+0 failed');
unbind2();
"""
    proc = subprocess.run(["node", "-e", script], capture_output=True, text=True, check=False)
    assert proc.returncode == 0, proc.stderr
