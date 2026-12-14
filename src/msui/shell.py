"""pywebview 壳的启动层：建窗、挂钩子、起主循环，业务一概不管。

这一层只做装配，全部输入靠调用方注入：

  - `url`：要加载的页面（调用方自己的 index.html 路径）；
  - `js_api`：调用方组装好的桥对象本身，壳原封不动递给 pywebview；
  - `version`：调用方的版本号字符串，只被陈旧缓存清理消费——本包**不**从
    任何发行版元数据取版本号，宿主是谁、装没装、冻结没冻结都与壳无关；
  - `storage_dir`：显式的持久化目录。**没有默认路径**——共享运行时不许替
    调用方发明数据目录；不传就完全不定制存储，也不做清理。

窗口几何（宽/高/最小尺寸）与标题全是带默认值的关键字参数，默认标题是包名
这种中性占位——品牌由调用方自己传。

`import webview` 放在 `run()` 函数体内：没装 pywebview 的环境 import 本模块
照常成功，只有真要开窗时才炸出「缺 pywebview」。
"""
from __future__ import annotations

import hashlib
import logging
import os
import shutil
import socket
import sys
from collections.abc import Callable
from pathlib import Path
from typing import Literal

# 起个别名：`single_instance` 这个名字留给 run() 的同名参数（票 12 定的 API
# 形态），模块本体在函数体里按 `guard.` 访问，不被参数遮蔽。
from msui import single_instance as guard
from msui.chrome import apply_dark_chrome
from msui.zoom import fit_window_size, read_work_area

__all__ = [
    "HEADLESS_SIGNAL_ENV",
    "HeadlessWindowRefused",
    "pick_http_port",
    "purge_stale_webview_storage",
    "run",
]

# 专属本地 HTTP 端口段（用于 private_mode=False 时隔离各应用的 origin）。
# 避开 pywebview 默认的 42001，也避开常见的 Windows 动态端口段（49152–65535）。
_PYWEBVIEW_DEFAULT_HTTP_PORT = 42001
_APP_PORT_BASE = 42100
_APP_PORT_SPAN = 6900  # 42100..48999
_WSAEADDRINUSE = 10048
_WSAECONNREFUSED = 10061
_SIO_TCP_INITIAL_RTO = 0x98000011
_TCP_INITIAL_RTO_UNSPECIFIED_RTT = 0xFFFF
_TCP_INITIAL_RTO_NO_SYN_RETRANSMISSIONS = 0xFE


def _preferred_port_for_app(app_id: str) -> int:
    """由 app_id 确定性算出一个专属候选端口（不碰网络）。"""
    digest = hashlib.sha256(app_id.encode("utf-8")).digest()
    offset = int.from_bytes(digest[:4], "big") % _APP_PORT_SPAN
    return _APP_PORT_BASE + offset


def _disable_windows_syn_retransmissions(sock: socket.socket) -> None:
    """在 Windows 10 1709+ / 11 上关闭回环探测的 SYN 重传，使未监听端口毫秒级返回 10061。"""
    import ctypes
    from ctypes import wintypes

    class _TcpInitialRtoParams(ctypes.Structure):
        _fields_ = [
            ("Rtt", ctypes.c_ushort),
            ("MaxSynRetransmissions", ctypes.c_ubyte),
        ]

    try:
        ws2_32 = ctypes.WinDLL("ws2_32")
        params = _TcpInitialRtoParams(
            _TCP_INITIAL_RTO_UNSPECIFIED_RTT,
            _TCP_INITIAL_RTO_NO_SYN_RETRANSMISSIONS,
        )
        bytes_returned = wintypes.DWORD(0)
        ws2_32.WSAIoctl(
            ctypes.c_size_t(sock.fileno()),
            wintypes.DWORD(_SIO_TCP_INITIAL_RTO),
            ctypes.byref(params),
            wintypes.DWORD(ctypes.sizeof(params)),
            None,
            wintypes.DWORD(0),
            ctypes.byref(bytes_returned),
            None,
            None,
        )
    except Exception:  # noqa: BLE001 - 老系统或受限环境降级靠 2.5s 超时兜底
        pass


def _is_port_available(port: int) -> bool:
    """探活 `127.0.0.1:port` 此刻能否被 pywebview（WSGIServer）监听。

    WSGIServer 设了 `allow_reuse_address = 1`，页面加载完关窗后常留下 TIME_WAIT
    连接：
      - POSIX：设 `SO_REUSEADDR` 可绕过 TIME_WAIT 且仍拒绝活跃监听，与 WSGIServer 对齐；
      - Windows：不设 `SO_REUSEADDR` 防止抢绑；若报 WSAEADDRINUSE，再通过 `connect_ex`
        区分活跃监听者（返回 0）与仅剩 TIME_WAIT（返回 WSAECONNREFUSED = 10061，
        此时 WSGIServer 可安全重绑）。探测前尽量关闭 SYN 重传以免等 2 秒，同时留
        2.5 秒兜底超时兼容不支持该 ioctl 的旧系统。
    """
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
        if sys.platform != "win32":
            probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            probe.bind(("127.0.0.1", port))
            return True
        except OSError as exc:
            if sys.platform != "win32" or getattr(exc, "winerror", None) != _WSAEADDRINUSE:
                return False
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as conn:
        _disable_windows_syn_retransmissions(conn)
        conn.settimeout(2.5)
        return conn.connect_ex(("127.0.0.1", port)) == _WSAECONNREFUSED


def _pick_free_port() -> int:
    """请操作系统分配一个当下空闲且非 42001 的本地端口。"""
    port = _PYWEBVIEW_DEFAULT_HTTP_PORT
    for _ in range(16):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
            probe.bind(("127.0.0.1", 0))
            port = int(probe.getsockname()[1])
        if port != _PYWEBVIEW_DEFAULT_HTTP_PORT:
            return port
    return port


def pick_http_port(app_id: str | None = None) -> int:
    """为 `webview.start(private_mode=False, http_port=…)` 挑一个当下空闲的本地端口。

    机理（pywebview 6.2.1 源码 `webview/__init__.py`）：
    `private_mode=False` 且没传 `http_port`（或传了 0/None）时，内置 HTTP 服务
    固定落在 `settings['DEFAULT_HTTP_PORT']`（42001）。同一台机器上开着两个开启
    持久化的应用时，后起进程在 42001 上 bind 失败（后台服务线程静默退出），窗口
    仍导航到 `http://127.0.0.1:42001/…`——直接加载出先起应用的页面。

    策略：
      - 给了 `app_id`（即 `single_instance` 字符串）：先按 `app_id` 确定性映射到
        42100–48999 内的专属端口，空闲就直接用它——不同应用互不撞车，且同一应用
        重启后 origin 不变，localStorage（如深浅主题）照样留得住。
      - 专属端口被本机其他进程占用，或没给 `app_id`（`single_instance=False`）：
        回退向操作系统申请一个当下空闲的端口，绝不连到别人家的服务。
    """
    if app_id:
        candidate = _preferred_port_for_app(app_id)
        if _is_port_available(candidate):
            return candidate
        _log.info("应用专属端口 %d 已被占用（id=%s），改用系统分配空闲端口", candidate, app_id)
    return _pick_free_port()

#: 宿主的定时路径交下来的无头信号。名字是接入契约定死的**字面量**，写在这里而
#: 不是 import 宿主的常量：本包不依赖任何宿主的代码，只依赖那份契约上的字面约定。
HEADLESS_SIGNAL_ENV = "MSLAUNCHPAD_SCHEDULED"

# 日志走 "msui.shell"：挂本包自己的名字空间，宿主应用配自己的日志树时经
# propagate 决定收不收，本包不往任何宿主的树里挂。
_log = logging.getLogger(__name__)


def purge_stale_webview_storage(storage: Path, version: str) -> bool:
    """按版本戳清理陈旧的 webview 缓存目录。

    为什么在 Python 侧做：WebView2 以 URL 为键缓存页面，裸文件路径的 URL 在
    版本之间不变，更新后老页面会被继续端出来；而在 URL 上拼版本查询串的写法
    在 Windows/WebView2 上会被 .NET 的 Uri 并进文件名去找文件，报
    ERR_FILE_NOT_FOUND 整页白屏（Mac WKWebView 兼容，开发机上验不出来）。
    所以缓存职责整个收在这里：storage 目录里放一枚版本戳文件，戳跟当前版本
    对不上就把 storage 整个推倒重建。

    行为：
      - 戳存在且内容 == version → 什么都不动，返回 False；
      - 否则（戳缺失/版本不同，含首次开窗的「无戳」态）→
        rmtree(storage)（目录本来就不存在也不算错）→ 重新建目录 →
        写入新戳 → info 日志「webview 缓存已随版本更换清理」→ 返回 True。

    rmtree 只碰得到 storage 这一棵子树：调用方放在旁边的数据文件
    （收藏、设置……）必须原封不动，有测试盯着。

    读戳、rmtree、写戳，任一步失败（权限、文件被占用……）一律 debug 降级、
    绝不让异常冒泡——这是启动前的非核心清理动作，宁可残留一份旧缓存，也不能
    因为它把整个开窗流程炸崩。
    """
    stamp = storage / "page-version.txt"
    try:
        if stamp.is_file() and stamp.read_text(encoding="utf-8").strip() == version:
            return False
    except (OSError, UnicodeDecodeError):
        _log.debug("读 webview 版本戳失败，按「戳不匹配」处理", exc_info=True)

    try:
        if storage.exists():
            shutil.rmtree(storage)
        storage.mkdir(parents=True, exist_ok=True)
        stamp.write_text(version, encoding="utf-8", newline="\n")
    except OSError:
        _log.debug("webview 缓存清理失败，降级不崩", exc_info=True)
        return False

    _log.info("webview 缓存已随版本更换清理")
    return True


class HeadlessWindowRefused(RuntimeError):
    """在无头信号下调了 :func:`run`。**这是调用方自己的实现错误**，不是环境问题。

    收到无头信号意味着此刻没有人在看屏幕：宿主在定时路径上背着用户把这个应用
    拉起来，等一个退出码。接入契约要求这一趟**不弹任何窗口**，所以正确的写法是
    在 ``main()`` 最前面分出一条无头分支，跑完业务就退，根本不调 :func:`run`。

    不拦的话，写错的后果是**静默**的，而且是最坏的那一种：窗口弹在没人看的桌面
    上；更糟的是撞上单实例守卫——用户手动开着这个应用时它抢不到锁，于是把那扇窗
    带到前台然后 `return`，函数**正常返回**、进程**退出码是 0**，宿主据此记一条
    「成功」，而这一趟什么都没做。从运行记录上看不出任何异常。

    抛异常而不是自己 `sys.exit`：退出码该由调用方的顶层 try/except 决定（契约给的
    形状示例就是那样），库不替调用方决定进程怎么结束。
    """


def _refuse_when_headless() -> None:
    """无头信号在 → 拒绝开窗（见 :class:`HeadlessWindowRefused`）。

    判的是 ``== "1"``：契约写死了这个值。宽松地「非空即真」会把 ``"0"`` 也当成
    无头，那样用户手动点开反而打不开——比它要防的问题更糟。
    """
    if os.environ.get(HEADLESS_SIGNAL_ENV, "").strip() == "1":
        raise HeadlessWindowRefused(
            f"{HEADLESS_SIGNAL_ENV}=1（宿主的定时路径）下不能开窗口：此刻没有人在"
            "看屏幕。请在 main() 最前面分出无头分支，跑完业务就退，不要调"
            " msui.shell.run —— 形状见接入契约的无头义务一节。"
        )


def run(
    url: str | Path,
    *,
    js_api: object | None = None,
    title: str = "msui",
    width: int = 560,
    height: int = 520,
    min_size: tuple[int, int] = (460, 360),
    icon: str | Path | None = None,
    storage_dir: str | Path | None = None,
    version: str | None = None,
    hidden: bool = False,
    text_select: bool = True,
    fit_work_area: bool = False,
    single_instance: str | Literal[False],
    before_start: Callable[..., object] | None = None,
    on_ready: Callable[..., object] | None = None,
) -> None:
    """开一个 pywebview 窗口跑起来，阻塞到窗口关闭。

    **必须在主线程调用**（webview.start 跑 GUI 主循环）。

    `url`：要加载的页面。收 Path 也行，递给 pywebview 时转成字符串。

    `js_api`：调用方组装好的桥对象本身（方法在 pywebview 的后台线程被并发
    调用，串行化/忙碌应答之类的纪律归桥对象自己）。不传就是纯展示页面。

    `title`/`width`/`height`/`min_size`：窗口标题与几何，全是带默认值的
    关键字参数；默认标题是中性占位「msui」，品牌调用方自己传。
    尺寸是**逻辑像素**（pywebview 在 Windows/WebView2 下不吃物理像素）。

    `storage_dir` 与 `version`——持久化与陈旧缓存清理，全靠显式注入：

      - `storage_dir=None`（默认）：不递 `private_mode` / `storage_path`，
        全按 pywebview 自己的默认走；也不做任何清理。
      - `storage_dir` 给了：落 ``webview.start(private_mode=False,
        storage_path=…)``。pywebview 默认 `private_mode=True` 会在**关窗时
        rmtree 整个用户数据目录**（localStorage 统统清掉）；不显式给
        storage_path 则落到所有 pywebview 应用共享的 ``%APPDATA%\\pywebview``。
        两个参数缺一个，「页面数据在版本更新后仍在」就不成立。目录这里先
        建好——建目录是壳的装配活，不留给 pywebview 的实现细节去猜。
      - `version` 也给了：建目录**之前**先按版本戳调
        `purge_stale_webview_storage`（顺序有测试钉着：先建目录 purge 就
        永远看不到「首次开窗」态）。没给 version 就不清理——没有版本可
        比对，「陈旧」无从谈起。

    `icon`：窗口图标文件路径，经 `webview.start(icon=…)` 递进去；不传就递
    None——Windows 上 pywebview 会退回从 exe 资源段提取（冻结产物里就是打包
    时嵌进去的那份）。

    `hidden`：窗口建起来但**不上屏**（`create_window(hidden=True)`），给
    无人值守验证用的缝；默认 False = 可见。注意隐藏模式下 rAF 停摆、CSS
    transition 不推进（macOS/WKWebView 实测），挂在动画终态上的断言不能指望它。

    `text_select`：页面文字能不能选中复制，原样递给 ``create_window``；默认
    **True**。pywebview 自己的默认是 False——它会往页面注入
    ``body { user-select: none }``（``webview/js/customize.js``），日志、告警
    就复制不出来，消费者只好各自在 CSS 里硬压（票 #17）。按钮、分段、开关、
    标签这些控件「点击时不误选中」由 base.css 自己声明 ``user-select: none``，
    不靠这个开关。确实不想让文字可选的程序传 False。

    `fit_work_area`：为 True 时开窗前先读主屏逻辑可用区（:func:`msui.zoom.read_work_area`），
    将初始 ``width`` / ``height`` / ``min_size`` 限制在可用区内，防止 150% 缩放笔记本开窗出屏；
    默认 False（保持既有调用方的精确几何尺寸）。

    `before_start(window)`：窗口**已建、主循环未起**那个空档里的钩子，在
    **主线程**上同步调用。必须先于循环存在的东西（比如托盘）挂这里：早于
    create_window 没有窗口可交给它，晚于 `webview.start()` 则根本轮不到——
    那一句进去就是主循环、不返回。不传就是纯开窗。

    `on_ready(window)`：窗口起来后在 pywebview 的后台线程里被调用的钩子，
    给自动驾驶/无头驱动用；不传就是纯开窗。

    `single_instance`：**必填**，没有默认值——不报上 id 就开不了窗。单实例是
    默认模式而不是可选装饰，所以漏接入在编码期就 TypeError，不留到用户连点
    图标开出 N 个窗才发现。

      - **id 字符串**：开守卫。值用 miniprog.toml 的 id（全局唯一现成）。
        同 id 已有实例在跑时，本次调用**什么都不做直接返回**——不建窗、不碰
        storage、连 pywebview 都不 import；先尽力把已开的那扇窗按 `title` 带到
        前台，带不动就静默退出（日志一行，绝不弹错误框：用户的语义是「我想
        打开它」）。机制与降级纪律见 :mod:`msui.single_instance`。
      - **`False`**：显式放弃单例，守卫整段跳过。给极少数真需要多开的场景。
        它与「漏传」的区别就是这条规矩的意义所在：多开必须是写下来的决定。
      - **空串 / 纯空白**：`ValueError`，在装配任何东西之前。空 id 会让 mutex
        名退化成裸前缀 `Local\\msui-`，两个不同的小程序于是共用同一把锁、互相
        顶掉窗口——比不设守卫更糟，且是静默的。

    **同一个进程里第二次 `run()` 用同一个 id 会被自己第一次的锁挡住**：锁挂在
    :mod:`msui.single_instance` 的模块级 `_held` 上、随进程活到死，没有释放
    函数（刻意的——mutex 与 flock 都随进程消亡自动释放，不写清理代码）。测试
    里连开两扇窗要给不同 id，或者干脆传 `False`。
    """
    if single_instance is not False:
        if not isinstance(single_instance, str):
            raise TypeError(
                "single_instance 必须是应用 id 字符串（miniprog.toml 的 id），"
                f"或显式传 False 放弃单例；收到 {type(single_instance).__name__}"
            )
        if not single_instance.strip():
            # 校验放在最前面：晚一步就会先把 storage 推倒重建，然后才炸。
            raise ValueError(
                "single_instance 不能是空串或纯空白：空 id 会让不同小程序共用同一把锁。"
                " 传本小程序的 id（miniprog.toml 的 id），或显式传 False 放弃单例。"
            )
    _refuse_when_headless()
    # 守卫判在最前面：晚于 purge 的话，第二实例会把**第一实例正开着的窗**的
    # webview 缓存整个推倒重建（有测试钉着顺序）。
    if single_instance is not False and not guard.acquire(single_instance):
        try:
            raised = guard.raise_existing_window(title)
        except Exception:  # noqa: BLE001 - 带前台是尽力而为，炸了也只是静默退出
            raised = False
        _log.info(
            "单实例守卫：已有实例在跑（id=%s），带前台%s，本实例退出",
            single_instance,
            "成功" if raised else "未成功",
        )
        return

    import webview

    storage: Path | None = Path(storage_dir) if storage_dir is not None else None
    if storage is not None:
        if version is not None:
            purge_stale_webview_storage(storage, version)
        storage.mkdir(parents=True, exist_ok=True)

    if fit_work_area:
        width, height, min_size = fit_window_size(width, height, min_size, read_work_area())

    window = webview.create_window(
        title,
        str(url),
        js_api=js_api,
        width=width,
        height=height,
        min_size=min_size,
        hidden=hidden,
        text_select=text_select,
    )

    # 标题栏深色化：挂在 before_show 上——winforms 在 Form.__init__ 里就创建了
    # Handle，before_show 是 should_lock=True 的同步事件，Show() 之前染好，
    # 白标题栏一帧都不闪。平台判断/降级全在 chrome 模块里，这里不设防：
    # 非 Windows 它自己 no-op，失败它自己记 info 日志。
    # 「before_show 已触发」单独记一行：日志里这行缺席 = winforms 某条路径
    # 压根没触发 before_show——标题栏白的第一个可判据断点。
    def _darken_chrome() -> None:
        _log.info("before_show 已触发")
        apply_dark_chrome(window)

    window.events.before_show += _darken_chrome

    # 窗口已建、主循环未起：必须先于循环存在的钩子挂在这个空档里，理由见
    # docstring。同步调用，就在主线程上。
    if before_start is not None:
        before_start(window)

    start_kwargs: dict = {"icon": str(icon) if icon is not None else None}
    if storage is not None:
        http_port = pick_http_port(single_instance if single_instance is not False else None)
        _log.info("webview 本地页面端口: %d", http_port)
        start_kwargs["private_mode"] = False
        start_kwargs["storage_path"] = str(storage)
        start_kwargs["http_port"] = http_port
    if on_ready is None:
        webview.start(**start_kwargs)
    else:
        webview.start(func=on_ready, args=(window,), **start_kwargs)
