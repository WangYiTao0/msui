"""样式资产的两态定位与 tokens 解析。

这个模块管三份 css 与四份 js：`tokens.css`（唯一色源，见该文件头注释）、
`tokens-light.css`（官方浅色主题：只在 `:root[data-theme="light"]` 下覆写
同名 token，消费者 opt-in）、`base.css`（通用组件默认样式，色彩只许
var(--…) 引用 tokens）与 `theme.js`（深浅切换：读写 localStorage 的 `theme`
键、开窗前设好主题，消费者 opt-in）、`runlog.js`（运行日志区：按 js_api 方法名
增量轮询 `msui.runlog.RunLog`、两层折叠，消费者 opt-in）、`zoom.js`（整页缩放与
Ctrl 快捷键助手，消费者 opt-in）、`ui.js`（Toast / Drawer / Menu 交互助手，消费者 opt-in）。

**资源定位是 dev / frozen 两态**：

  冻结产物   ``sys._MEIPASS/msui/<文件名>``（PyInstaller ``--add-data`` 收进去
             的那份 —— 收集条目请用 ``asset_datas()``，datas 的目的地必须是
             ``BUNDLE_DIR``。在打包配置里手抄第二份路径字符串，就会造成
             「收进去了但程序不去那儿找」）
  开发机     这个包自己所在目录（源码树 / wheel 安装下就是这一份）

谁先存在算谁；都不存在时返回开发机那份路径 —— 调用方（页面装配、测试）
应当当场读不到、当场失败，而不是拿到一个悄悄糊弄出来的空路径。
"""
from __future__ import annotations

import atexit
import contextlib
import logging
import os
import re
import shutil
import stat
import sys
import tempfile
from pathlib import Path

__all__ = [
    "ASSET_NAMES",
    "BASE_CSS_NAME",
    "BUNDLE_DIR",
    "TOKENS_CSS_NAME",
    "THEME_JS_NAME",
    "RUNLOG_JS_NAME",
    "TOKENS_LIGHT_CSS_NAME",
    "UI_JS_NAME",
    "ZOOM_JS_NAME",
    "asset_datas",
    "asset_path",
    "base_css_path",
    "copy_assets",
    "parse_tokens",
    "tokens_css_path",
    "version_banner",
]

_log = logging.getLogger(__name__)

# 资产文件名 —— 只写这一处，别处从这里取。
TOKENS_CSS_NAME = "tokens.css"
TOKENS_LIGHT_CSS_NAME = "tokens-light.css"
BASE_CSS_NAME = "base.css"
THEME_JS_NAME = "theme.js"
RUNLOG_JS_NAME = "runlog.js"
ZOOM_JS_NAME = "zoom.js"
UI_JS_NAME = "ui.js"

# 全部静态资产。**逐文件列名，不用目录通配**：目录通配会把 .py / __pycache__
# 一起收进 datas，而且「收了哪些文件」就没有单一来源可查了。
# 往包里新加静态资产必须同步进这里 —— tests/test_resources.py 与
# tests/test_wheel.py 都盯着。
# tokens-light.css 无条件跟着落地：没 <link> 它、或没打开 data-theme 开关的
# 页面里它就是一份不起作用的文件，深色外观一个像素不变。theme.js（深浅切换，
# 票 #27）同理：页面不 <script> 它就什么都不做。版本横幅是 `/* … */` 块注释，
# 在 JS 里同样合法。runlog.js（运行日志区，票 #29）同理：页面没有 [data-runlog]
# 标记、不 <script> 它就什么都不做。
ASSET_NAMES = (
    TOKENS_CSS_NAME, BASE_CSS_NAME, TOKENS_LIGHT_CSS_NAME, THEME_JS_NAME, RUNLOG_JS_NAME, ZOOM_JS_NAME, UI_JS_NAME,
)

# 冻结产物里这个包的相对目录（"msui"）。从 __package__ 算，不手抄：
# PyInstaller datas 的目的地与运行时查找路径同出这一处。
BUNDLE_DIR = (__package__ or "msui").replace(".", "/")


def _package_dir() -> Path:
    """这个包自己所在的目录（源码树 / wheel 安装下就是这一份）。"""
    return Path(__file__).resolve().parent


def _candidates(name: str) -> list[Path]:
    """两态候选路径，冻结态优先。"""
    found: list[Path] = []
    meipass = getattr(sys, "_MEIPASS", None)  # 只有 PyInstaller 冻结后才有
    if meipass:
        found.append(Path(meipass) / BUNDLE_DIR / name)
    found.append(_package_dir() / name)
    return found


def asset_datas() -> list[tuple[str, str]]:
    """PyInstaller ``datas`` 用的条目：把全部静态资产收进冻结产物。

    目的地就是上面的 ``BUNDLE_DIR``，与运行时 ``_candidates()`` 的冻结态
    查找路径**同出一处** —— 在 spec 里手写第二份路径字符串，文件会被收进
    产物，但程序不去那儿找。
    """
    return [(str(_package_dir() / name), BUNDLE_DIR) for name in ASSET_NAMES]


def asset_path(name: str) -> Path:
    """这次运行能读到的那份资产文件；候选都不存在时返回开发机那份。

    不抛异常也不返回 None：文件真缺了，让调用方在**读取**的那一刻炸出来，
    错误信息里自然带着它期望的路径。
    """
    candidates = _candidates(name)
    for candidate in candidates:
        if candidate.is_file():
            return candidate
    return candidates[-1]


def version_banner() -> str:
    """落进页面目录的每份 css 头部预置的版本横幅：``/* msui X.Y.Z */``。

    这是消费者契约里的版本标记：产物文件系统里 ``head -1 pages/tokens.css``
    直接可读，页面 devtools 的 Sources 面板里也看得见。版本值取
    :func:`msui.get_version`（安装元数据，单一来源）——未安装/元数据缺失时
    横幅如实写 ``0.0.0+unknown``，不冒充正常号。

    形态是 css 注释：`parse_tokens` 整块剔注释、横幅里没有十六进制色值，
    所以 tokens 解析与样式闸门都不受它影响（tests/test_copy_assets.py 钉着）。
    """
    import msui

    return f"/* msui {msui.get_version()} */\n"


def _write_text_atomic(dest: Path, content: str) -> None:
    """原子覆写文本文件：内容一致时跳过写盘，否则写同目录临时文件后 os.replace。

    显式指定 ``newline="\\n"``：保证 Windows 上也按 LF 落盘，既与 ``payload`` 字节比对
    口径一致（避免每次启动重复重写），又保持跨平台 LF 行尾一致。
    """
    normalized = content.replace("\r\n", "\n").replace("\r", "\n")
    payload = normalized.encode("utf-8")
    try:
        if dest.is_file() and dest.read_bytes() == payload:
            return
    except OSError:
        pass
    fd, tmp_name = tempfile.mkstemp(dir=dest.parent, prefix=f".{dest.name}.", suffix=".tmp")
    os.close(fd)
    tmp = Path(tmp_name)
    try:
        tmp.write_text(normalized, encoding="utf-8", newline="\n")
        os.replace(tmp, dest)
    except BaseException:
        with contextlib.suppress(OSError):
            tmp.unlink()
        raise


def _cleanup_temp_dir(staging: Path) -> None:
    if not staging.exists():
        return
    if not staging.is_symlink():
        with contextlib.suppress(OSError):
            staging.chmod(staging.stat().st_mode | stat.S_IRUSR | stat.S_IWUSR | stat.S_IXUSR)
    for item in staging.rglob("*"):
        if item.is_symlink():
            continue
        with contextlib.suppress(OSError):
            item.chmod(item.stat().st_mode | stat.S_IRUSR | stat.S_IWUSR | stat.S_IXUSR)
    shutil.rmtree(staging, ignore_errors=True)


def _copy_assets_into(target_dir: Path) -> None:
    """把全部静态资产覆盖复制进 `target_dir`（头部加版本横幅）；
    任何一步失败原样抛 OSError。"""
    banner = version_banner()
    for name in ASSET_NAMES:
        source_text = asset_path(name).read_text(encoding="utf-8")
        _write_text_atomic(target_dir / name, banner + source_text)


def copy_assets(page_dir: str | Path, *, tempdir_fallback: bool = False) -> Path:
    """把包内全部静态资产（ASSET_NAMES）复制到消费者的页面目录
    （每份头部预置 :func:`version_banner` 版本横幅），返回该开窗的目录。

    这是「出路二」的落地动作（小程序自己持有页面，msui 启动时把共享样式落
    过去）：pywebview 的服务根 = 页面所在目录，任何相对路径出不了服务根，
    所以样式必须与页面同目录——页面里 ``<link href="tokens.css">`` 相对引用
    即生效。

    三条纪律：

      - **无条件覆盖**。禁止 if-not-exists——那会造成「改了共享包、页面还是
        旧样式」。每次启动都覆盖，页面样式永远跟着装的这版 msui 走。
      - **复制不动原件**。包内那份照常在原地（`tokens_css_path()` 等继续
        可读）——这是定案选「启动时复制」而不是移动/软链的核心理由。
      - **失败必须响**。页面目录写不进（只读安装位、权限问题）时 OSError
        原样冒泡，绝不裸 except 吞掉——样式没落下去还静默开窗，用户看到的
        是一个裸 HTML 窗口，比崩溃更难排查。

    `tempdir_fallback` 是显式开关、**默认关**：开了之后，页面目录写不进时
    把整个页面目录 + 样式复制到一次性临时目录，返回那个临时目录（调用方拿
    返回值去开窗，别写死 page_dir）；后备本身也失败就照常抛。默认关是刻意
    的——后备把「装在只读位置」这个事实藏起来了，消费方应当先知道自己装在
    哪，确认需要后备再显式打开。
    """
    page_dir = Path(page_dir)
    try:
        _copy_assets_into(page_dir)
        return page_dir
    except OSError:
        if not tempdir_fallback:
            raise
        _log.warning(
            "样式复制进页面目录失败，启用 tempdir 后备（页面目录：%s）",
            page_dir,
            exc_info=True,
        )

    staging = Path(tempfile.mkdtemp(prefix="msui-pages-"))
    try:
        serve_dir = staging / (page_dir.name or "pages")
        shutil.copytree(page_dir, serve_dir)
        # copytree 会连只读位一起抄过来——而走到后备这里，多半正因为源目录只读。
        # 临时副本必须可写（马上要往里落样式），把整棵副本的属主写位补回来；
        # 跳过软链，避免悬空链接报错或误改链接目标权限。
        for child in [serve_dir, *serve_dir.rglob("*")]:
            if child.is_symlink():
                continue
            child.chmod(child.stat().st_mode | stat.S_IWUSR)
        _copy_assets_into(serve_dir)
    except Exception:
        _cleanup_temp_dir(staging)
        raise
    atexit.register(_cleanup_temp_dir, staging)
    _log.info("tempdir 后备生效，页面改从 %s 端出", serve_dir)
    return serve_dir


def tokens_css_path() -> Path:
    """`tokens.css`（唯一色源）此刻应读的路径。"""
    return asset_path(TOKENS_CSS_NAME)


def base_css_path() -> Path:
    """`base.css`（通用组件默认样式）此刻应读的路径。"""
    return asset_path(BASE_CSS_NAME)


# ---------------------------------------------------------------------------
# tokens.css 的变量解析器。
#
# 典型用途：主题闸门测试解析出各变量的色值做对比度断言；原生窗口装配代码
# 取 `--win` 之类的底色去染窗口边框。解析器在这，「解析出来的值怎么用、
# 合不合法」归各自调用方判断。
# ---------------------------------------------------------------------------

# 先整块吃掉注释（`/* ... */`，含跨行），再解析变量声明 —— 这样注释写在哪、
# 跨不跨行都不影响解析，不用在变量正则里单独处理注释。
_COMMENT_RE = re.compile(r"/\*.*?\*/", re.DOTALL)
# `--name: value;`，name 允许字母数字和连字符，value 到分号为止（前后空白后面 strip）。
_VAR_RE = re.compile(r"--([a-zA-Z0-9-]+)\s*:\s*([^;]+);")


def parse_tokens(css_text: str) -> dict[str, str]:
    """把 CSS 文本里的自定义属性声明解析成 `{变量名: 值}`（名字不带前导 `--`）。

    口径说明：扫的是**全文任何位置**的 `--name: value;` 声明，不只 `:root`
    块 —— tokens.css 恰好只有一个 `:root` 块，两种口径结果相同；但若文本里
    还有别的规则块声明了变量，这里也会收进来（同名以后出现的为准）。
    容忍变量声明前后的空白、同行或独立成行的 `/* ... */` 注释。
    """
    text_without_comments = _COMMENT_RE.sub("", css_text)
    return {
        match.group(1): match.group(2).strip()
        for match in _VAR_RE.finditer(text_without_comments)
    }
