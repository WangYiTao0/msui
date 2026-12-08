"""同一进程共享真实 mskit；隔离进程覆盖没有可选包的旧程序。"""
import os
from pathlib import Path
import subprocess
import sys
import textwrap
import zipfile

import pytest

ROOT = Path(__file__).resolve().parents[1]


def test_real_mskit_modules_and_objects_are_shared():
    import mskit.runlog
    import mskit.single_instance
    import msui.runlog
    import msui.single_instance

    assert msui.runlog is mskit.runlog
    assert msui.runlog.RunLog is mskit.runlog.RunLog
    assert msui.runlog.RunLogHandler is mskit.runlog.RunLogHandler
    assert msui.single_instance is mskit.single_instance
    assert msui.single_instance.acquire is mskit.single_instance.acquire


def isolated(code):
    env = {**os.environ, "PYTHONPATH": str(ROOT / "src")}
    result = subprocess.run(
        [sys.executable, "-c", textwrap.dedent(code)],
        env=env, capture_output=True, text=True,
    )
    assert result.returncode == 0, result.stdout + result.stderr


def test_absent_mskit_keeps_legacy_logging_and_lock(tmp_path):
    isolated('''
        import sys
        from pathlib import Path
        import tempfile
        sys.modules["mskit"] = None
        from msui.runlog import RunLog, read_log_file
        from msui import single_instance
        with tempfile.TemporaryDirectory() as directory:
            log = RunLog(log_dir=directory)
            log.start_run("旧程序")
            log.info("正常记录")
            log.end_run("ok", "完成")
            assert log.since(0)["lines"][0]["text"] == "正常记录"
            assert read_log_file(next(Path(directory).glob("*.log")))
            assert single_instance.acquire("legacy", acquire_lock=lambda _: object())
            assert not single_instance.acquire("legacy", acquire_lock=lambda _: None)
    ''')


@pytest.mark.parametrize("module", ["runlog", "single_instance"])
def test_broken_mskit_is_not_silently_hidden(tmp_path, module):
    package = tmp_path / "mskit"
    package.mkdir()
    (package / "__init__.py").write_text(
        'raise ModuleNotFoundError("missing internal dependency", name="internal_dependency")'
    )
    isolated(f'''
        import sys
        sys.path.insert(0, {str(tmp_path)!r})
        try:
            import msui.{module}
        except ModuleNotFoundError as exc:
            assert exc.name == "internal_dependency"
        else:
            raise AssertionError("broken install was hidden")
    ''')


def test_minimal_api_exports_real_redacted_zip(tmp_path, monkeypatch):
    from examples.minimal.app import Api
    from msui.runlog import RunLog

    monkeypatch.setenv("MSLAUNCHPAD_DATA_DIR", str(tmp_path))
    log_dir = tmp_path / "logs"
    log = RunLog(log_dir=log_dir)
    log.info("测试路径 /Users/PrivatePerson/private.txt")
    reply = Api(log, log_dir).export_log()
    assert reply["busy"] is False
    assert reply["data"]["ok"] is True
    with zipfile.ZipFile(reply["data"]["zip_path"]) as archive:
        assert "summary.json" in archive.namelist()
        logs = [name for name in archive.namelist() if name.startswith("logs/")]
        assert logs
        assert "PrivatePerson" not in archive.read(logs[0]).decode()


def test_minimal_api_export_failure_is_logged_to_disk(tmp_path, monkeypatch):
    from unittest.mock import Mock

    import mskit
    from examples.minimal.app import Api
    from msui.runlog import RunLog, read_log_file

    export = Mock(side_effect=PermissionError("Permission denied: private-path"))
    monkeypatch.setattr(mskit, "export_diagnostic_zip", export)
    log_dir = tmp_path / "logs"
    log = RunLog(log_dir=log_dir)
    api = Api(log, log_dir)

    reply = api.export_log()

    assert reply == {
        "busy": False,
        "data": {
            "ok": False,
            "error": "导出诊断日志失败：没有写入权限，请检查诊断包保存目录的权限。",
        },
    }
    export.assert_called_once()
    lines = log.since(0)["lines"]
    assert len(lines) == 1
    assert lines[0]["level"] == "error"
    assert reply["data"]["error"] in lines[0]["text"]
    assert "PermissionError: Permission denied: private-path" in lines[0]["text"]
    persisted = read_log_file(next(log_dir.glob("*.log")))
    assert persisted[0]["text"] == lines[0]["text"]
    assert persisted[0]["level"] == "error"
    # 失败也要释放串行锁，后续桥接调用仍可执行。
    assert api.ping() == {"busy": False, "data": "pong 来自 Python"}
