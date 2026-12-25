"""防回归单测：覆盖无 mskit 时的 legacy 运行日志/单实例回退路径及 bridge/resources 边界。"""
from __future__ import annotations

import datetime as dt
import errno
import logging
import os
import sys
from pathlib import Path

import pytest

from msui import _legacy_runlog, _legacy_single_instance, bridge, resources


class _FixedClock:
    def __init__(self, start: dt.datetime) -> None:
        self.current = start

    def __call__(self) -> dt.datetime:
        return self.current


# ── _legacy_runlog（开发态装了 mskit，常规测试不覆盖无 mskit 回退模块） ─────


def test_legacy_runlog_runs_trimming_and_since_cursor() -> None:
    clock = _FixedClock(dt.datetime(2026, 12, 14, 9, 0, 0))
    log = _legacy_runlog.RunLog(max_lines=3, max_runs=2, clock=clock)

    assert log.log_file_path() is None
    with pytest.raises(ValueError, match="等级"):
        log.log("debug", "bad level")
    with pytest.raises(ValueError, match="结局"):
        log.end_run("unknown")
    with pytest.raises(RuntimeError, match="没有开着的运行"):
        log.end_run("ok")

    log.info("散行\r\n第二行\r第三行")
    r1 = log.start_run("批次\n一")
    log.warn("警告")
    # 未显式 end_run 直接开启 r2：r1 应自动标记 stopped
    r2 = log.start_run("批次二")
    log.error("出错")
    log.end_run("error", "导出失败")

    snap = log.since(0)
    assert [line["text"] for line in snap["lines"]] == ["散行\n第二行\n第三行", "警告", "出错"]
    assert snap["lines"][0]["run"] is None
    assert snap["lines"][1]["run"] == r1
    assert snap["lines"][2]["run"] == r2
    runs_by_id = {r["id"]: r for r in snap["runs"]}
    assert set(runs_by_id[r1].keys()) == {"id", "name", "start", "status", "result"}
    assert runs_by_id[r1]["name"] == "批次 一" and runs_by_id[r1]["status"] == "stopped"
    assert runs_by_id[r2]["status"] == "error" and runs_by_id[r2]["result"] == "导出失败"

    cursor = snap["last"]
    assert log.since(cursor) == {"lines": [], "runs": [], "last": cursor}

    # 超过 max_runs=2 时只裁最旧已结束运行，保留当前进行中运行；超 max_lines=3 裁最旧行
    r3 = log.start_run("批次三")
    log.info("新行")
    delta = log.since(cursor)
    assert [line["text"] for line in delta["lines"]] == ["新行"]
    assert [r["id"] for r in delta["runs"]] == [r3]
    all_after = log.since(0)
    assert len(all_after["lines"]) == 3
    assert [r["id"] for r in all_after["runs"]] == [r2, r3]


def test_legacy_runlog_file_roundtrip_crlf_and_corrupt_rejection(tmp_path: Path) -> None:
    clock = _FixedClock(dt.datetime(2026, 12, 14, 10, 30, 45))
    log = _legacy_runlog.RunLog(log_dir=tmp_path, clock=clock)

    log.info("散行消息")
    log.start_run("巡检任务")
    log.warn("第一行\n第二行")
    log.error("失败详情")
    log.end_run("ok", "完成")

    log_file = log.log_file_path()
    assert log_file == tmp_path / "2026-12-14.log"
    assert log_file is not None and log_file.is_file()

    entries = _legacy_runlog.read_log_file(log_file)
    assert entries == [
        {"date": "2026-12-14", "time": "10:30:45", "level": "info", "run": "", "text": "散行消息"},
        {"date": "2026-12-14", "time": "10:30:45", "level": "warn", "run": "巡检任务", "text": "第一行\n第二行"},
        {"date": "2026-12-14", "time": "10:30:45", "level": "error", "run": "巡检任务", "text": "失败详情"},
    ]

    # 兼容 Windows 手改保存成的 CRLF 行尾
    crlf_file = tmp_path / "crlf.log"
    crlf_file.write_bytes(log_file.read_bytes().replace(b"\n", b"\r\n"))
    assert _legacy_runlog.read_log_file(crlf_file) == entries

    # 损坏/非程序写出的行必须拒绝并带出错行内容
    bad_file = tmp_path / "bad.log"
    bad_file.write_text("不是合法页眉也不是缩进行\n", encoding="utf-8")
    with pytest.raises(ValueError, match="认不出来"):
        _legacy_runlog.read_log_file(bad_file)


def test_legacy_runlog_write_failure_warns_once_and_describes_errors(tmp_path: Path) -> None:
    blocker = tmp_path / "not_a_dir"
    blocker.write_text("occupied", encoding="utf-8")
    log = _legacy_runlog.RunLog(log_dir=blocker, clock=_FixedClock(dt.datetime(2026, 12, 14, 11, 0, 0)))

    log.info("第一条")
    log.info("第二条")
    lines = log.since(0)["lines"]
    warn_lines = [line for line in lines if line["level"] == "warn"]
    assert len(warn_lines) == 1
    assert "日志路径不是可用目录" in warn_lines[0]["text"]

    # 直接核对面向业务用户的中文错误文案映射（防英文 errno/路径泄露）
    assert _legacy_runlog._describe_write_error(PermissionError("denied")) == "没有写入权限"
    assert _legacy_runlog._describe_write_error(FileNotFoundError("gone")) == "目录不存在或已被移除"
    assert _legacy_runlog._describe_write_error(OSError(errno.ENOSPC, "full")) == "磁盘空间不足"
    assert _legacy_runlog._describe_write_error(OSError(errno.EROFS, "ro")) == "所在位置只读"
    assert _legacy_runlog._describe_write_error(OSError(errno.EIO, "io")) == "磁盘写入异常"


def test_legacy_runlog_handler_maps_levels_and_swallows_emit_errors(monkeypatch: pytest.MonkeyPatch) -> None:
    log = _legacy_runlog.RunLog(clock=_FixedClock(dt.datetime(2026, 12, 14, 12, 0, 0)))
    handler = _legacy_runlog.RunLogHandler(log)
    logger = logging.getLogger("test.msui.legacy_runlog_guard")
    monkeypatch.setattr(logger, "handlers", [handler])
    monkeypatch.setattr(logger, "propagate", False)
    monkeypatch.setattr(logger, "level", logging.DEBUG)

    logger.debug("dbg")
    logger.info("inf")
    logger.warning("wrn")
    logger.error("err")
    logger.critical("crt")
    assert [(x["level"], x["text"]) for x in log.since(0)["lines"]] == [
        ("info", "dbg"),
        ("info", "inf"),
        ("warn", "wrn"),
        ("error", "err"),
        ("error", "crt"),
    ]

    handled: list[logging.LogRecord] = []
    handler.handleError = handled.append  # type: ignore[method-assign]

    def boom_log(*_args: object, **_kw: object) -> None:
        raise RuntimeError("boom")

    broken = _legacy_runlog.RunLog()
    broken.log = boom_log  # type: ignore[method-assign]
    handler.runlog = broken
    logger.info("trigger")
    assert len(handled) == 1


# ── _legacy_single_instance ──────────────────────────────────────────────────


@pytest.mark.skipif(os.name != "posix", reason="flock 锁文件是 POSIX 侧实现")
def test_legacy_single_instance_posix_flock_and_non_contention_error(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    fcntl = pytest.importorskip("fcntl")
    lock_file = tmp_path / "msui-demo.lock"
    first = _legacy_single_instance._acquire_posix(lock_file)
    assert first is not None
    try:
        assert _legacy_single_instance._acquire_posix(lock_file) is None
    finally:
        first.close()  # type: ignore[attr-defined]
    reacquired = _legacy_single_instance._acquire_posix(lock_file)
    assert reacquired is not None
    reacquired.close()  # type: ignore[attr-defined]

    # 非 EWOULDBLOCK 的底层 flock 错误须上抛，交给 acquire() 按「失败放行」处理
    def bad_flock(_fd: int, _op: int) -> None:
        raise OSError(errno.EOPNOTSUPP, "unsupported")

    monkeypatch.setattr(fcntl, "flock", bad_flock)
    with pytest.raises(OSError) as exc_info:
        _legacy_single_instance._acquire_posix(lock_file)
    assert exc_info.value.errno == errno.EOPNOTSUPP


def test_legacy_single_instance_acquire_names_and_fail_open(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(_legacy_single_instance, "_held", [])
    assert _legacy_single_instance.mutex_name("demo") == "Local\\msui-demo"
    assert _legacy_single_instance.lock_path("demo").name == "msui-demo.lock"

    def fail_acquire(_app_id: str) -> object | None:
        raise PermissionError("denied")

    assert _legacy_single_instance.acquire("demo", acquire_lock=lambda _: object()) is True
    assert len(_legacy_single_instance._held) == 1
    assert _legacy_single_instance.acquire("demo", acquire_lock=lambda _: None) is False
    assert _legacy_single_instance.acquire("demo", acquire_lock=fail_acquire) is True


def test_legacy_single_instance_raise_existing_window_branches() -> None:
    called: list[int] = []

    def record_raise(hwnd: int) -> bool:
        called.append(hwnd)
        return True

    def explode(_title: str) -> int:
        raise OSError("win32 api failed")

    assert _legacy_single_instance.raise_existing_window(
        "窗", platform="darwin", find_window=lambda _: 123, set_foreground=record_raise
    ) is False
    assert _legacy_single_instance.raise_existing_window(
        "窗", platform="win32", find_window=lambda _: 0, set_foreground=record_raise
    ) is False
    assert called == []

    assert _legacy_single_instance.raise_existing_window(
        "窗", platform="win32", find_window=lambda _: 42, set_foreground=record_raise
    ) is True
    assert called == [42]

    assert _legacy_single_instance.raise_existing_window(
        "窗", platform="win32", find_window=explode, set_foreground=record_raise
    ) is False


# ── bridge & resources edge cases ────────────────────────────────────────────


def test_serializer_releases_lock_on_base_exception_and_asset_path_fallback(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    records: list[tuple[str, str]] = []

    class _Recorder:
        def record(self, action: str, *, status: str, **_kw: object) -> None:
            records.append((action, status))

    serializer = bridge.Serializer(action_log=_Recorder())

    def interrupt() -> None:
        raise KeyboardInterrupt("user stop")

    with pytest.raises(KeyboardInterrupt):
        serializer.run(interrupt, action="long_task")
    # BaseException 后锁必须已释放，后续调用不再卡忙碌；且不误记为业务 error
    assert records == []
    assert serializer.run(lambda: "ok", action="next_task") == {"busy": False, "data": "ok"}
    assert records == [("next_task", "ok")]

    # 非冻结态下不存在的资产名返回包目录路径（不抛异常、不返 None），交由读取方报错
    monkeypatch.delattr(sys, "_MEIPASS", raising=False)
    missing = resources.asset_path("nonexistent-guard-asset.css")
    assert missing == resources._package_dir() / "nonexistent-guard-asset.css"
    assert not missing.exists()


@pytest.mark.parametrize("bad_id", ["", "../escape", "a/b", "a\\b", "UPPER", "has space"])
def test_legacy_single_instance_rejects_invalid_app_id(bad_id: str) -> None:
    """P2-8：含路径分隔符、..、空白或非法字符的 app_id 必须在入口直接拒绝。"""
    with pytest.raises(ValueError, match="app_id"):
        _legacy_single_instance.acquire(bad_id)
    with pytest.raises(ValueError, match="app_id"):
        _legacy_single_instance.lock_path(bad_id)
    with pytest.raises(ValueError, match="app_id"):
        _legacy_single_instance.mutex_name(bad_id)


def _install_fake_win32_ctypes(monkeypatch: pytest.MonkeyPatch, dlls: dict[str, object]):
    """在任意平台注入最小 ctypes.wintypes + WinDLL 替身，覆盖 Win32 ctypes 分支。"""
    import ctypes
    import types

    fake_wintypes = types.ModuleType("ctypes.wintypes")
    fake_wintypes.BOOL = ctypes.c_int
    fake_wintypes.HANDLE = ctypes.c_void_p
    fake_wintypes.HWND = ctypes.c_void_p
    fake_wintypes.LPCWSTR = ctypes.c_wchar_p
    monkeypatch.setitem(sys.modules, "ctypes.wintypes", fake_wintypes)
    monkeypatch.setattr(ctypes, "wintypes", fake_wintypes, raising=False)

    def fake_win_dll(name: str, use_last_error: bool = False):
        assert use_last_error is True
        return dlls[name]

    monkeypatch.setattr(ctypes, "WinDLL", fake_win_dll, raising=False)
    return fake_wintypes


def test_legacy_single_instance_acquire_windows_branches(monkeypatch: pytest.MonkeyPatch) -> None:
    """覆盖 _legacy_single_instance._acquire_windows 的成功、已存在关句柄、失败上抛及 win32 路由。"""
    import ctypes
    import types

    state = {"handle": 0x1234, "last_error": 0}
    calls: list[tuple[str, tuple[object, ...]]] = []

    class _Fn:
        def __init__(self, name: str, impl) -> None:
            self.name = name
            self.impl = impl
            self.argtypes = None
            self.restype = None

        def __call__(self, *args: object):
            calls.append((self.name, args))
            return self.impl(*args)

    fake_kernel32 = types.SimpleNamespace(
        CreateMutexW=_Fn("CreateMutexW", lambda _sa, _own, _name: state["handle"]),
        CloseHandle=_Fn("CloseHandle", lambda _h: 1),
    )
    fake_wintypes = _install_fake_win32_ctypes(monkeypatch, {"kernel32": fake_kernel32})
    monkeypatch.setattr(ctypes, "get_last_error", lambda: state["last_error"], raising=False)
    monkeypatch.setattr(
        ctypes, "WinError", lambda code: OSError(code, f"winerror {code}"), raising=False
    )
    monkeypatch.setattr(_legacy_single_instance, "_held", [])

    # 1. 首次创建成功：返回句柄并经 acquire(platform="win32") 挂入 _held
    assert _legacy_single_instance.acquire("demo", platform="win32") is True
    assert _legacy_single_instance._held == [0x1234]
    assert fake_kernel32.CreateMutexW.argtypes == [
        ctypes.c_void_p,
        fake_wintypes.BOOL,
        fake_wintypes.LPCWSTR,
    ]
    assert fake_kernel32.CreateMutexW.restype == fake_wintypes.HANDLE
    assert fake_kernel32.CloseHandle.argtypes == [fake_wintypes.HANDLE]
    assert calls == [("CreateMutexW", (None, False, "Local\\msui-demo"))]

    # 2. ERROR_ALREADY_EXISTS：关掉重复句柄并返回 None
    calls.clear()
    state["handle"] = 0x5678
    state["last_error"] = _legacy_single_instance.ERROR_ALREADY_EXISTS
    assert _legacy_single_instance._acquire_windows("demo") is None
    assert calls == [
        ("CreateMutexW", (None, False, "Local\\msui-demo")),
        ("CloseHandle", (0x5678,)),
    ]

    # 3. CreateMutexW 返回空句柄：抛 WinError；经 acquire() 时按失败放行返回 True
    calls.clear()
    state["handle"] = 0
    state["last_error"] = 5
    with pytest.raises(OSError, match="winerror 5"):
        _legacy_single_instance._acquire_windows("demo")
    assert _legacy_single_instance.acquire("demo", platform="win32") is True


@pytest.mark.parametrize(("iconic", "fg_ret", "expect_restore"), [(1, 1, True), (0, 0, False)])
def test_legacy_single_instance_find_window_and_set_foreground_ctypes(
    monkeypatch: pytest.MonkeyPatch, iconic: int, fg_ret: int, expect_restore: bool
) -> None:
    """覆盖 _legacy_single_instance._find_window 与 _set_foreground 的 Win32 ctypes 分支。"""
    import ctypes
    import types

    calls: list[tuple[str, tuple[object, ...]]] = []

    class _Fn:
        def __init__(self, name: str, ret: object) -> None:
            self.name = name
            self.ret = ret
            self.argtypes = None
            self.restype = None

        def __call__(self, *args: object):
            calls.append((self.name, args))
            return self.ret

    fake_user32 = types.SimpleNamespace(
        FindWindowW=_Fn("FindWindowW", 4242 if expect_restore else None),
        IsIconic=_Fn("IsIconic", iconic),
        ShowWindow=_Fn("ShowWindow", 1),
        SetForegroundWindow=_Fn("SetForegroundWindow", fg_ret),
    )
    fake_wintypes = _install_fake_win32_ctypes(monkeypatch, {"user32": fake_user32})

    found = _legacy_single_instance._find_window("测试窗")
    assert found == (4242 if expect_restore else 0)
    assert fake_user32.FindWindowW.argtypes == [fake_wintypes.LPCWSTR, fake_wintypes.LPCWSTR]
    assert fake_user32.FindWindowW.restype == fake_wintypes.HWND

    calls.clear()
    assert _legacy_single_instance._set_foreground(4242) is bool(fg_ret)
    assert fake_user32.IsIconic.argtypes == [fake_wintypes.HWND]
    assert fake_user32.IsIconic.restype == fake_wintypes.BOOL
    assert fake_user32.ShowWindow.argtypes == [fake_wintypes.HWND, ctypes.c_int]
    assert fake_user32.ShowWindow.restype == fake_wintypes.BOOL
    assert fake_user32.SetForegroundWindow.argtypes == [fake_wintypes.HWND]
    assert fake_user32.SetForegroundWindow.restype == fake_wintypes.BOOL
    if expect_restore:
        assert calls == [
            ("IsIconic", (4242,)),
            ("ShowWindow", (4242, _legacy_single_instance.SW_RESTORE)),
            ("SetForegroundWindow", (4242,)),
        ]
    else:
        assert calls == [
            ("IsIconic", (4242,)),
            ("SetForegroundWindow", (4242,)),
        ]
