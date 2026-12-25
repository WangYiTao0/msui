"""单实例守卫（msui.single_instance）的测试。

三层：

  1. **真锁语义**——不注入任何替身，在开发机（POSIX）上用真 flock 跑：同 id
     第二次拿不到、不同 id 互不干扰、持有者进程一死锁立刻可再拿（无 stale）。
     Windows 侧的命名 mutex 语义与这几条一一对应，靠形态测试钉住名字与分支
     选择——真机行为在冻结冒烟里验（见 tests/smoke/probe.py）。
  2. **分支选择与降级**——platform 与底层调用可注入，Mac 上照样走 Windows 分支。
  3. **带前台**——FindWindow/SetForegroundWindow 两个缝注入，钉住「找不到就
     不硬来」「失败只降级」。
"""
from __future__ import annotations

import ctypes
import errno
import os
import subprocess
import sys
import tempfile
import textwrap
import types
from pathlib import Path

import pytest

from msui import single_instance


# ---------------------------------------------------------------------------
# 真锁语义：POSIX 侧 flock，不注入替身
# ---------------------------------------------------------------------------
#
# 整节 POSIX only：Windows 上没有 fcntl，`_acquire_posix` 会 ImportError 走
# acquire 的「降级放行」分支，这几条断言会读出 True——那是纪律生效，不是
# 锁坏了。Windows 侧的真锁语义由下面那节的命名 mutex 负责。

posix_only = pytest.mark.skipif(os.name != "posix", reason="flock 锁文件是 POSIX 侧实现")


@pytest.fixture(autouse=True)
def _release_held_locks():
    """测试结束后释放本用例挂进 single_instance._held 的锁句柄，避免退出时报 ResourceWarning。"""
    start = len(single_instance._held)
    try:
        yield
    finally:
        while len(single_instance._held) > start:
            handle = single_instance._held.pop()
            close = getattr(handle, "close", None)
            if callable(close):
                close()


def _real_posix_acquire(tmp_path):
    """把锁文件挪进 tmp_path 的 acquire_lock：真加锁，只是不共用系统临时目录。"""
    return lambda app_id: single_instance._acquire_posix(tmp_path / f"{app_id}.lock")


@posix_only
def test_first_instance_acquires_the_lock(tmp_path):
    """头一个实例拿得到锁 → True = 「可以开窗」。"""
    assert single_instance.acquire("solo-a", acquire_lock=_real_posix_acquire(tmp_path))


@posix_only
def test_second_acquire_of_the_same_id_fails(tmp_path):
    """同 id 再拿一次就拿不到——这正是「第二实例不开新窗」的判据。

    用 flock 而不是 fcntl.lockf 就是为了这一条：POSIX record lock（lockf）
    按**进程**记账，同一进程再拿一次会成功，守卫在「用户双击两下、第二个
    进程还没起来」之外的任何同进程复核里都会假绿；flock 绑在 open file
    description 上，同进程的另一个 fd 一样被挡。
    """
    acquire_lock = _real_posix_acquire(tmp_path)
    assert single_instance.acquire("solo-b", acquire_lock=acquire_lock) is True
    assert single_instance.acquire("solo-b", acquire_lock=acquire_lock) is False


@posix_only
def test_different_ids_do_not_collide(tmp_path):
    """锁按 app_id 分——计数器开着不该挡住另一个小程序。"""
    acquire_lock = _real_posix_acquire(tmp_path)
    assert single_instance.acquire("solo-c", acquire_lock=acquire_lock) is True
    assert single_instance.acquire("solo-d", acquire_lock=acquire_lock) is True


# ---------------------------------------------------------------------------
# 双实例实测：真起子进程，钉住跨进程互斥与「持有者一死就没有 stale」
# ---------------------------------------------------------------------------

_CHILD = textwrap.dedent(
    """
    import sys, time
    from pathlib import Path
    sys.path.insert(0, {src!r})
    from msui import single_instance
    lock = Path({lock!r})
    got = single_instance.acquire("child", acquire_lock=lambda a: single_instance._acquire_posix(lock))
    print("GOT" if got else "BLOCKED", flush=True)
    time.sleep(float(sys.argv[1]))
    """
)


def _child(lock, hold_seconds: float) -> subprocess.Popen:
    src = str(single_instance.__file__).rsplit("/msui/", 1)[0]
    code = _CHILD.format(src=src, lock=str(lock))
    return subprocess.Popen(
        [sys.executable, "-c", code, str(hold_seconds)],
        stdout=subprocess.PIPE,
        text=True,
    )


@pytest.mark.skipif(os.name != "posix", reason="子进程实测走 POSIX 锁文件路径")
def test_two_processes_only_one_gets_the_lock(tmp_path):
    """两个进程抢同一把锁：先到的 GOT，后到的 BLOCKED。"""
    lock = tmp_path / "child.lock"
    with _child(lock, hold_seconds=5) as first:
        try:
            assert first.stdout is not None
            assert first.stdout.readline().strip() == "GOT"

            with _child(lock, hold_seconds=0) as second:
                assert second.stdout is not None
                assert second.stdout.readline().strip() == "BLOCKED"
                second.wait(timeout=10)
        finally:
            first.kill()
            first.wait(timeout=10)


@pytest.mark.skipif(os.name != "posix", reason="子进程实测走 POSIX 锁文件路径")
def test_lock_dies_with_the_holder_process(tmp_path):
    """持有者进程一没，锁立刻可再拿——不选锁文件「存在即占用」的理由就是这个：
    内核持锁没有 stale 态，上一次崩溃/被任务管理器杀掉不会把小程序永久锁死。"""
    lock = tmp_path / "child.lock"
    with _child(lock, hold_seconds=60) as first:
        try:
            assert first.stdout is not None
            assert first.stdout.readline().strip() == "GOT"
        finally:
            first.kill()
            first.wait(timeout=10)

    with _child(lock, hold_seconds=0) as after:
        assert after.stdout is not None
        assert after.stdout.readline().strip() == "GOT"
        after.wait(timeout=10)


# ---------------------------------------------------------------------------
# 真锁语义：Windows 侧命名 mutex，不注入替身（只在 Windows CI 上跑得到）
# ---------------------------------------------------------------------------


@pytest.mark.skipif(sys.platform != "win32", reason="命名 mutex 只有 Windows 有")
def test_named_mutex_blocks_the_second_acquire():
    """同 id 第二次 CreateMutexW 拿 ERROR_ALREADY_EXISTS → False。

    与 POSIX 那节的 `test_second_acquire_of_the_same_id_fails` 是同一条语义在
    另一个平台上的实现——两边都真跑，「行为对齐」才不是一句口号。id 掺 pid
    避免与同机上别的 runner/进程撞名（mutex 名是整个登录会话共享的）。
    """
    app_id = f"solo-win-{os.getpid()}"

    assert single_instance.acquire(app_id) is True
    assert single_instance.acquire(app_id) is False


# ---------------------------------------------------------------------------
# 名字与路径形态：Windows 侧只能靠这条钉住（开发机跑不出真 mutex）
# ---------------------------------------------------------------------------


def test_mutex_name_is_session_local_and_namespaced():
    """`Local\\msui-<id>`：Local = 当前登录会话内唯一（多用户各开各的），
    msui- 前缀避免与别的程序撞名。"""
    assert single_instance.mutex_name("counter") == "Local\\msui-counter"


def test_lock_path_lives_in_the_system_temp_dir():
    """POSIX 锁文件落系统临时目录，不往调用方的数据目录里塞东西。"""
    path = single_instance.lock_path("counter")
    assert path.name == "msui-counter.lock"
    assert path.parent == Path(tempfile.gettempdir())


# ---------------------------------------------------------------------------
# 分支选择与降级：platform 可注入，Mac 上照样测 Windows 分支
# ---------------------------------------------------------------------------


def test_windows_platform_uses_the_named_mutex(monkeypatch):
    """platform=win32 → 走 `_acquire_windows`，收到的就是 app_id 本身。"""
    seen: list[str] = []
    monkeypatch.setattr(
        single_instance, "_acquire_windows", lambda app_id: seen.append(app_id) or object()
    )

    assert single_instance.acquire("counter", platform="win32") is True
    assert seen == ["counter"]


def test_non_windows_platform_uses_the_lock_file(monkeypatch):
    """非 Windows → 走 flock 锁文件，路径就是 `lock_path(app_id)`（不是别处）。"""
    seen: list[Path] = []
    monkeypatch.setattr(
        single_instance, "_acquire_posix", lambda path: seen.append(path) or object()
    )

    assert single_instance.acquire("counter", platform="darwin") is True
    assert seen == [single_instance.lock_path("counter")]


def test_acquire_degrades_to_allow_when_locking_itself_blows_up():
    """加锁机制自己炸了 → 放行（True）。守卫是来拦多余的窗的，不能反过来
    成为「小程序打不开」的新理由。"""

    def boom(_app_id):
        raise OSError("临时目录不可写")

    assert single_instance.acquire("counter", acquire_lock=boom) is True


def test_acquired_lock_is_kept_alive_by_the_module():
    """拿到的句柄被模块挂住——不挂就会被 GC 回收，文件一关 flock 当场消失，
    「唯一实例」几秒后自己失效。"""
    token = object()
    single_instance.acquire("kept-alive", acquire_lock=lambda _a: token)

    assert any(held is token for held in single_instance._held)


# ---------------------------------------------------------------------------
# 带前台：尽力而为，带不动就静默退出
# ---------------------------------------------------------------------------


def test_raise_existing_window_is_a_noop_off_windows():
    """非 Windows 直接 no-op——开发机上连 FindWindow 都不碰。"""
    assert single_instance.raise_existing_window("某个小程序", platform="darwin") is False


def test_raise_existing_window_focuses_the_window_found_by_title():
    """按标题找到窗口 → 对着那个 HWND 抢前台，成功返回 True。"""
    focused: list[int] = []
    ok = single_instance.raise_existing_window(
        "某个小程序",
        platform="win32",
        find_window=lambda title: 4242 if title == "某个小程序" else 0,
        set_foreground=lambda hwnd: focused.append(hwnd) or True,
    )

    assert ok is True
    assert focused == [4242]


def test_raise_existing_window_does_not_touch_anything_when_no_window_matches():
    """找不到（HWND 0）就不硬来——对 0 号句柄调 SetForegroundWindow 是在
    乱指别人的窗口。"""
    focused: list[int] = []
    ok = single_instance.raise_existing_window(
        "某个小程序",
        platform="win32",
        find_window=lambda _title: 0,
        set_foreground=lambda hwnd: focused.append(hwnd) or True,
    )

    assert ok is False
    assert focused == []


def test_raise_existing_window_reports_a_refused_foreground_switch():
    """SetForegroundWindow 被系统拒绝（前台权限限制，只闪任务栏）→ False。
    调用方据此记日志，但**不因此弹错误框**。"""
    ok = single_instance.raise_existing_window(
        "某个小程序",
        platform="win32",
        find_window=lambda _title: 4242,
        set_foreground=lambda _hwnd: False,
    )

    assert ok is False


def test_raise_existing_window_degrades_on_exceptions():
    """任何异常都只降级——带前台失败绝不能变成第二实例崩溃退出。"""

    def boom(_title):
        raise OSError("user32 不在")

    ok = single_instance.raise_existing_window(
        "某个小程序", platform="win32", find_window=boom
    )

    assert ok is False


@posix_only
@pytest.mark.parametrize("err_no", [errno.EOPNOTSUPP, errno.ENOLCK, errno.EIO])
def test_acquire_posix_re_raises_real_os_errors_so_acquire_allows_launch(
    tmp_path, monkeypatch, err_no: int
):
    """非锁竞争的 flock OSError（如文件系统不支持 flock / 锁表满）必须上抛，
    由 acquire() 按「失败放行」纪律允许开窗，绝不能被误判为「已有实例」。"""
    import fcntl

    lock_file = tmp_path / "broken.lock"

    def fail_flock(_fd, _op):
        raise OSError(err_no, "simulated flock failure")

    monkeypatch.setattr(fcntl, "flock", fail_flock)

    with pytest.raises(OSError) as excinfo:
        single_instance._acquire_posix(lock_file)
    assert excinfo.value.errno == err_no

    assert single_instance.acquire(
        "broken-app",
        acquire_lock=lambda _aid: single_instance._acquire_posix(lock_file),
    ) is True


@posix_only
def test_acquire_posix_returns_none_on_blocking_io_error(tmp_path, monkeypatch):
    """锁竞争（BlockingIOError / EAGAIN）仍就地返回 None，acquire() 返回 False。"""
    import fcntl

    lock_file = tmp_path / "busy.lock"

    def busy_flock(_fd, _op):
        raise BlockingIOError(errno.EAGAIN, "Resource temporarily unavailable")

    monkeypatch.setattr(fcntl, "flock", busy_flock)

    assert single_instance._acquire_posix(lock_file) is None
    assert single_instance.acquire(
        "busy-app",
        acquire_lock=lambda _aid: single_instance._acquire_posix(lock_file),
    ) is False


@pytest.mark.parametrize(("iconic", "expect_restore"), [(1, True), (0, False)])
def test_set_foreground_only_restores_when_window_is_minimized(
    monkeypatch, iconic: int, expect_restore: bool
):
    """仅最小化（IsIconic 为真）时才调 ShowWindow(SW_RESTORE)，避免把最大化窗口还原缩小。"""
    calls: list[tuple[str, tuple]] = []

    class _Fn:
        def __init__(self, name: str, ret: int) -> None:
            self.name = name
            self.ret = ret
            self.argtypes = None
            self.restype = None

        def __call__(self, *args):
            calls.append((self.name, args))
            return self.ret

    fake_user32 = types.SimpleNamespace(
        IsIconic=_Fn("IsIconic", iconic),
        ShowWindow=_Fn("ShowWindow", 1),
        SetForegroundWindow=_Fn("SetForegroundWindow", 1),
    )
    fake_wintypes = types.ModuleType("ctypes.wintypes")
    fake_wintypes.HWND = ctypes.c_void_p
    fake_wintypes.BOOL = ctypes.c_int

    monkeypatch.setitem(sys.modules, "ctypes.wintypes", fake_wintypes)
    monkeypatch.setattr(ctypes, "wintypes", fake_wintypes, raising=False)
    monkeypatch.setattr(
        ctypes,
        "WinDLL",
        lambda name, use_last_error=False: fake_user32 if name == "user32" and use_last_error else None,
        raising=False,
    )

    assert single_instance._set_foreground(4242) is True
    assert fake_user32.IsIconic.argtypes == [fake_wintypes.HWND]
    assert fake_user32.IsIconic.restype == fake_wintypes.BOOL
    assert fake_user32.ShowWindow.argtypes == [fake_wintypes.HWND, ctypes.c_int]
    assert fake_user32.ShowWindow.restype == fake_wintypes.BOOL
    assert fake_user32.SetForegroundWindow.argtypes == [fake_wintypes.HWND]
    assert fake_user32.SetForegroundWindow.restype == fake_wintypes.BOOL
    if expect_restore:
        assert calls == [
            ("IsIconic", (4242,)),
            ("ShowWindow", (4242, single_instance.SW_RESTORE)),
            ("SetForegroundWindow", (4242,)),
        ]
    else:
        assert calls == [
            ("IsIconic", (4242,)),
            ("SetForegroundWindow", (4242,)),
        ]
