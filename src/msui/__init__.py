"""msui —— 小程序共享 UI 运行时与样式（pywebview + WebView2）。

模块一览（消费者契约与从零跑起来的步骤见仓库 README）：

  - :mod:`msui.webview2` —— WebView2 运行时检测与静默引导安装；
  - :mod:`msui.resources` —— tokens / tokens-light / base 三份共享样式与 theme.js / runlog.js / zoom.js / ui.js 的定位、解析与
    ``copy_assets``（启动时落进页面目录，头部带版本横幅）；
  - :mod:`msui.shell` —— ``run(...)`` 一行开 pywebview 窗口；
  - :mod:`msui.zoom` —— 150% 高分屏可用区适配与整页缩放挑档（配同包落地的 zoom.js）；
  - :mod:`msui.chrome` —— Windows 原生标题栏按 tokens 染深（run 内部已接）；
  - :mod:`msui.single_instance` —— 单实例守卫（``run(single_instance=id)``
    内部已接：连点图标只开一扇窗）；
  - :mod:`msui.bridge` —— js_api 桥的通用件（串行化、忙碌应答、前端日志）；
  - :mod:`msui.runlog` —— 运行日志缓冲（按「一次运行」分组、增量读取、按天落
    文件、logging.Handler），页面侧配同包落地的 runlog.js；
  - :mod:`msui.docgen` —— 说明文档生成器（md → 统一侧栏 html，生成前核查例子、姓名、
    链接和锚点；命令 ``msui-docs``，要装可选组 ``docs``）与 ``open_doc``（系统浏览器
    打开文档并跳到锚点，运行时可用）；
  - :mod:`msui.testing` —— 样式闸门函数库（对比度校验、防游离色值扫描）与图标检查
    （``icon_problems``：ico 四档、spec 挂 icon、toml 的 icon 指向 256×256 PNG）。

包自带 PyInstaller hook：下游 spec 对 msui 的资源与元数据零配置。
"""
from __future__ import annotations

import importlib.metadata


def get_version() -> str:
    """从安装元数据报出版本号；单一来源是 pyproject.toml 的 version。

    未安装（源码直接跑、冻结产物缺元数据）时返回带 unknown 标记的兜底值，
    不抛异常，也不冒充一个看起来正常的号。
    """
    try:
        return importlib.metadata.version("msui")
    except importlib.metadata.PackageNotFoundError:
        return "0.0.0+unknown"


__version__ = get_version()
