# -*- mode: python ; coding: utf-8 -*-
# 最小消费者的 PyInstaller spec。关键点：对 msui 的资源与元数据**零配置**——
# tokens.css / base.css / tokens-light.css / theme.js / runlog.js / zoom.js / ui.js / dist-info 全由
# msui 包自带的 pyinstaller40 hook 收齐。
# datas 只声明自己持有的页面目录。
import os

a = Analysis(
    [os.path.join(SPECPATH, "app.py")],
    pathex=[],
    binaries=[],
    datas=[(os.path.join(SPECPATH, "pages"), "pages")],
    hiddenimports=[],
    hookspath=[],
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
)

# 开发机上冒烟落地过的 tokens.css / base.css / tokens-light.css / theme.js / runlog.js / zoom.js / ui.js 副本
# （gitignored、但在盘上）会被 pages/ 整目录收集顺手带进产物——纯冗余：运行时
# copy_assets 每次启动都无条件覆盖，产物里那几份副本永远不会被用到。按目的地
# 路径剔掉；CI 的干净 checkout 本来就没有它们，此过滤不改变 CI 产物。
def _is_landed_asset(dest: str) -> bool:
    parts = dest.replace("\\", "/").split("/")
    return parts[0] == "pages" and parts[-1] in (
        "tokens.css", "base.css", "tokens-light.css", "theme.js", "runlog.js", "zoom.js", "ui.js",
    )

a.datas = [entry for entry in a.datas if not _is_landed_asset(entry[0])]

pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="app",
    debug=False,
    strip=False,
    upx=False,
    console=False,  # 真实小程序是窗口程序；冒烟只看退出码，不需要控制台
    icon=os.path.join(SPECPATH, "assets", "icon.ico"),  # assets/make_icon.py 生成
)
coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    name="app",
)
