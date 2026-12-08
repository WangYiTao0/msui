"""兼容入口：优先共享 mskit，未安装时使用冻结的旧版实现。"""
import sys

try:
    from mskit import single_instance as _implementation
except ModuleNotFoundError as exc:
    # 仅缺少可选包时回退；安装损坏或内部依赖错误不能悄悄隐藏。
    if exc.name != "mskit":
        raise
    from msui import _legacy_single_instance as _implementation

# 模块也共用，确保函数全局状态（尤其是单实例锁）和对象身份完全一致。
sys.modules[__name__] = _implementation
