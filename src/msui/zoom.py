"""窗口屏幕适配与整页缩放计算（150% 高分屏笔记本友好）。

业务笔记本常用 150% 系统缩放：1920×1080 屏幕可用区约 1280×720，传统 1240×860 窗口
会超出屏幕。本模块提供纯 Python 的两块能力：

  1. `read_work_area()` + `fit_window_size()`：开窗前读主屏逻辑像素可用区，把初始
     宽高和 `min_size` 限制在可用区内；
  2. `pick_auto_zoom()` + `resolve_zoom_percent()`：按当前窗口可用宽度自动挑选最合适
     的整页缩放百分比档位（默认 100% / 90% / 80% / 75%）。
"""
from __future__ import annotations

import ctypes
import logging
import sys
from collections.abc import Sequence

__all__ = [
    "AUTO_LABEL",
    "DEFAULT_MAX_PERCENT",
    "DEFAULT_MIN_PERCENT",
    "DEFAULT_OPTIONS",
    "DEFAULT_PRESETS",
    "DEFAULT_STEP",
    "fit_window_size",
    "pick_auto_zoom",
    "read_work_area",
    "resolve_zoom_percent",
]

_log = logging.getLogger(__name__)

AUTO_LABEL = "自动"
DEFAULT_PRESETS: tuple[int, ...] = (100, 90, 80, 75)
DEFAULT_OPTIONS: tuple[str, ...] = (AUTO_LABEL, *(f"{p}%" for p in DEFAULT_PRESETS))
DEFAULT_STEP = 10
DEFAULT_MIN_PERCENT = 60
DEFAULT_MAX_PERCENT = 130

# DPI_AWARENESS_CONTEXT_SYSTEM_AWARE = (DPI_AWARENESS_CONTEXT)-2
_DPI_AWARENESS_CONTEXT_SYSTEM_AWARE = -2
_SPI_GETWORKAREA = 0x0030


def read_work_area() -> tuple[int, int] | None:
    """读取主屏幕逻辑像素可用区（扣除任务栏 / Dock）；读不到返回 ``None``。

    - Windows：在临时切换线程为系统 DPI 感知（``DPI_AWARENESS_CONTEXT_SYSTEM_AWARE``，
      退出时恢复原上下文，避免在 ``webview.start()`` 之前进程尚处于非感知态时
      ``GetDpiForSystem()`` 恒回 96 而 ``SPI_GETWORKAREA`` 返回物理像素导致算错）后，
      读取 ``SystemParametersInfoW(SPI_GETWORKAREA)`` 并除以 ``GetDpiForSystem() / 96``；
    - macOS：``NSScreen.mainScreen().visibleFrame()``（原生逻辑点）；
    - 其他平台或异常：返回 ``None``（调用方退回默认窗口尺寸，不阻断启动）。
    """
    try:
        if sys.platform == "win32":
            from ctypes import wintypes

            user32 = ctypes.WinDLL("user32")
            user32.SystemParametersInfoW.argtypes = [
                wintypes.UINT,
                wintypes.UINT,
                ctypes.c_void_p,
                wintypes.UINT,
            ]
            user32.SystemParametersInfoW.restype = wintypes.BOOL
            user32.GetDpiForSystem.argtypes = []
            user32.GetDpiForSystem.restype = wintypes.UINT
            prev_ctx = None
            set_ctx = getattr(user32, "SetThreadDpiAwarenessContext", None)
            if set_ctx is not None:
                set_ctx.argtypes = [ctypes.c_void_p]
                set_ctx.restype = ctypes.c_void_p
                prev_ctx = set_ctx(ctypes.c_void_p(_DPI_AWARENESS_CONTEXT_SYSTEM_AWARE))
            try:
                rect = wintypes.RECT()
                if not user32.SystemParametersInfoW(_SPI_GETWORKAREA, 0, ctypes.byref(rect), 0):
                    return None
                scale = user32.GetDpiForSystem() / 96.0
                if scale <= 0:
                    return None
                return int((rect.right - rect.left) / scale), int((rect.bottom - rect.top) / scale)
            finally:
                if set_ctx is not None and prev_ctx:
                    set_ctx(ctypes.c_void_p(prev_ctx))
        if sys.platform == "darwin":
            from AppKit import NSScreen  # type: ignore[import-not-found]

            screen = NSScreen.mainScreen()
            if screen is None:
                return None
            frame = screen.visibleFrame()
            return int(frame.size.width), int(frame.size.height)
    except Exception as exc:  # noqa: BLE001 - 读屏幕失败降级为默认尺寸，不阻断开窗
        _log.info("读取屏幕可用区失败，退回默认窗口尺寸：%r", exc)
    return None


def fit_window_size(
    width: int,
    height: int,
    min_size: tuple[int, int],
    work_area: tuple[int, int] | None = None,
) -> tuple[int, int, tuple[int, int]]:
    """按屏幕可用区收紧 ``(width, height, min_size)``；``work_area`` 为空时原样返回。"""
    if work_area is None:
        return width, height, min_size
    max_w, max_h = work_area
    if max_w <= 0 or max_h <= 0:
        return width, height, min_size
    min_w, min_h = min_size
    return min(width, max_w), min(height, max_h), (min(min_w, max_w), min(min_h, max_h))


def pick_auto_zoom(
    avail_width: float,
    design_width: int = 1240,
    presets: Sequence[int] = DEFAULT_PRESETS,
) -> int:
    """按可用宽度从大到小挑选能放下 ``design_width`` 的最大百分比档位。

    最小一档也放不下时停在最小一档，避免字号缩到不可读。
    """
    ordered = tuple(sorted((int(p) for p in presets), reverse=True))
    if not ordered:
        raise ValueError("presets 不能为空")
    for pct in ordered:
        if design_width * pct / 100 <= avail_width:
            return pct
    return ordered[-1]


def resolve_zoom_percent(
    setting: str,
    avail_width: float,
    *,
    design_width: int = 1240,
    presets: Sequence[int] = DEFAULT_PRESETS,
) -> int:
    """将设置项（``"自动"`` 或 ``"90%"`` 等）解析为当前应施加的整数百分比。"""
    if setting == AUTO_LABEL:
        return pick_auto_zoom(avail_width, design_width=design_width, presets=presets)
    allowed = {f"{int(p)}%": int(p) for p in presets}
    if setting in allowed:
        return allowed[setting]
    valid = " / ".join((AUTO_LABEL, *allowed.keys()))
    raise ValueError(f"不认识的界面大小档位 {setting!r}，可选：{valid}")
