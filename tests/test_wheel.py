"""构建出的 wheel 里确实有 msui 包，且文件名带的版本号来自 pyproject.toml。

防的是打包配置写错（packages 指错路径）时 CI 照样绿、发出去的 wheel 却是
空壳——pip install 成功、import msui 才 ModuleNotFoundError。
"""
from __future__ import annotations

import re
import subprocess
import sys
import tomllib
import zipfile
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parent.parent


def _version_from_pyproject() -> str:
    data = tomllib.loads((REPO_ROOT / "pyproject.toml").read_text(encoding="utf-8"))
    return data["project"]["version"]


@pytest.fixture(scope="module")
def wheel(tmp_path_factory):
    tmp_path = tmp_path_factory.mktemp("wheel")
    # --no-isolation：hatchling 已在 dev 环境里，省一次隔离环境搭建
    subprocess.run(
        [sys.executable, "-m", "build", "--wheel", "--no-isolation",
         "--outdir", str(tmp_path)],
        cwd=REPO_ROOT,
        check=True,
        capture_output=True,
    )

    version = _version_from_pyproject()
    wheels = list(tmp_path.glob("msui-*.whl"))
    assert len(wheels) == 1, f"应恰好构建出一个 wheel，实际：{wheels}"

    whl = wheels[0]
    # wheel 文件名里的版本号也来自 pyproject（hatchling 保证，这里钉死防漂移）
    assert whl.name == f"msui-{version}-py3-none-any.whl"
    return whl


def test_wheel_contains_msui_package(wheel):
    whl = wheel
    version = _version_from_pyproject()
    names = zipfile.ZipFile(whl).namelist()
    assert "msui/__init__.py" in names, f"wheel 里没有 msui 包，实际内容：{names}"

    # 两份样式资产也必须进 wheel。hatchling 把包目录里的非 .py 文件一并收进
    # wheel 是实测行为、不是官方文档承诺——所以这里真构建一次、解包断言钉死，
    # 换构建后端或改打包配置时资产悄悄掉出去会当场红。
    assert "msui/tokens.css" in names, f"wheel 里没有 tokens.css，实际内容：{names}"
    assert "msui/base.css" in names, f"wheel 里没有 base.css，实际内容：{names}"
    assert "msui/tokens-light.css" in names, (
        f"wheel 里没有 tokens-light.css，实际内容：{names}"
    )
    # 第一份 JS 资产（票 #27 的主题切换）：同样靠「包目录里的非 .py 文件」
    # 这条实测行为进 wheel，后缀换成 .js 不该改变它——钉死。
    assert "msui/theme.js" in names, f"wheel 里没有 theme.js，实际内容：{names}"
    # 运行日志区脚本（票 #29）与它的 Python 半边一起进 wheel。
    assert "msui/runlog.js" in names, f"wheel 里没有 runlog.js，实际内容：{names}"
    assert "msui/zoom.js" in names, f"wheel 里没有 zoom.js，实际内容：{names}"
    assert "msui/ui.js" in names, f"wheel 里没有 ui.js，实际内容：{names}"
    assert "msui/runlog.py" in names, f"wheel 里没有 runlog.py，实际内容：{names}"

    # PyInstaller hook 也必须进 wheel：hook-msui.py 文件名带连字符、不是可
    # import 的模块，构建后端会不会收它同样是实测行为——掉出去的话下游冻结
    # 产物就收不齐资源，且 CI 全绿（hook 发现是运行 pyinstaller 时的事）。
    assert "msui/_pyinstaller/__init__.py" in names, "wheel 里没有 _pyinstaller 包"
    assert "msui/_pyinstaller/hook-msui.py" in names, "wheel 里没有 hook-msui.py"

    # entry point 登记也要跟着进 dist-info——PyInstaller 靠它发现 hook 目录，
    # 少了这条下游 spec 零配置就不成立。
    entry_points = zipfile.ZipFile(whl).read(
        f"msui-{version}.dist-info/entry_points.txt"
    ).decode("utf-8")
    assert "[pyinstaller40]" in entry_points
    assert "hook-dirs = msui._pyinstaller:get_hook_dirs" in entry_points

    # 文档生成器（票 #30）：模块进 wheel、命令行入口登记了；它的依赖 markdown-it-py
    # 只在可选组 docs 里，**运行时依赖不含它**——小程序本体和冻结产物用不到它。
    assert "msui/docgen.py" in names
    assert "msui-docs = msui.docgen:main" in entry_points
    metadata = zipfile.ZipFile(whl).read(f"msui-{version}.dist-info/METADATA").decode("utf-8")
    requires = [line.split(":", 1)[1].strip() for line in metadata.splitlines()
                if line.startswith("Requires-Dist:")]
    runtime = [r for r in requires if "extra ==" not in r]
    assert runtime == ["pywebview"], f"运行时依赖只该有 pywebview，实际：{runtime}"
    docs_extra = [r for r in requires if "extra == 'docs'" in r or 'extra == "docs"' in r]
    assert any(r.startswith("markdown-it-py") for r in docs_extra), requires
    assert "Provides-Extra: docs" in metadata


def test_wheel_has_no_user_paths(wheel):
    # 与 Windows 发布扫描的 Select-String 默认忽略大小写口径一致。
    pattern = re.compile(rb"C:\\Users\\|/Users/", re.IGNORECASE)
    with zipfile.ZipFile(wheel) as zf:
        hits = [name for name in zf.namelist() if pattern.search(zf.read(name))]
    assert hits == [], f"wheel 文件含用户路径（含 METADATA）：{hits}"
