"""调用桥骨架：串行化器（忙碌信封）、前端日志口、进度百分比纯函数。

这里只有「桥」的通用机制，不含任何业务语义——测试也只用假的可调用对象，
不出现任何具体业务类型。
"""

from __future__ import annotations

import json
import logging
import threading

import pytest

from msui import bridge


class BlockingCall:
    """卡在临界区里的假调用：进入后阻塞，直到测试主动放行。

    用来在测试里制造「锁正被占着」的窗口。
    """

    def __init__(self, result: dict | None = None) -> None:
        self.entered = threading.Event()
        self.release = threading.Event()
        self.calls = 0
        self._result = result if result is not None else {"ok": True}

    def __call__(self) -> dict:
        self.calls += 1
        self.entered.set()
        assert self.release.wait(timeout=5), "测试没放行 BlockingCall"
        return self._result


# ---------------------------------------------------------------------------
# 忙碌信封
# ---------------------------------------------------------------------------


def test_busy_reply_is_a_structured_json_serializable_envelope():
    """忙碌应答是结构化信封：busy=True 且带一句人话，前端拿到直接显示。"""
    reply = bridge.busy_reply()
    assert reply["busy"] is True
    assert isinstance(reply["message"], str)
    assert reply["message"]
    json.dumps(reply)


# ---------------------------------------------------------------------------
# 串行化器：非阻塞 acquire，抢不到立即回忙碌信封（不排队、不抛异常）
# ---------------------------------------------------------------------------


def test_concurrent_calls_only_one_enters_other_gets_busy_reply_immediately():
    """双线程竞争同一把串行化器：只有一个进入临界区，另一个立即拿忙碌信封。"""
    serializer = bridge.Serializer()
    blocking = BlockingCall()
    results: dict[str, dict] = {}

    worker = threading.Thread(target=lambda: results.update(first=serializer.run(blocking)))
    worker.start()
    try:
        assert blocking.entered.wait(timeout=5), "第一个调用没进临界区"
        # 第一个还卡在临界区里，这时候的并发调用必须立即被拒，不排队
        second = serializer.run(lambda: {"ok": False})
        assert second["busy"] is True
        assert second["message"]
        assert blocking.calls == 1  # 临界区只被进入一次
    finally:
        blocking.release.set()
        worker.join(timeout=5)

    assert results["first"] == {"busy": False, "data": {"ok": True}}


def test_serializer_wraps_result_in_data_envelope():
    """成功应答统一是 {"busy": False, "data": <调用返回值>} 信封，可 json.dumps。"""
    serializer = bridge.Serializer()
    reply = serializer.run(lambda: {"items": [1, 2]})
    assert reply == {"busy": False, "data": {"items": [1, 2]}}
    json.dumps(reply)


def test_lock_is_released_after_each_call():
    """串行化不是一次性的：上一个调用结束后，下一个照常进来。"""
    serializer = bridge.Serializer()
    assert serializer.run(lambda: 1)["busy"] is False
    assert serializer.run(lambda: 2)["busy"] is False
    assert serializer.run(lambda: 3)["busy"] is False


def test_lock_is_released_even_when_call_raises():
    """被包的调用抛异常：异常照常冒泡（不在这里吞），锁必须释放。"""
    serializer = bridge.Serializer()

    def explode() -> dict:
        raise RuntimeError("临界区内部炸了")

    with pytest.raises(RuntimeError):
        serializer.run(explode)
    # 锁没被卡死：下一个调用照常
    assert serializer.run(lambda: {"ok": True})["busy"] is False


def test_two_serializers_are_independent_busy_lines():
    """消费者按需建 N 把锁：一把被占着，另一把照常放行（两条独立的忙碌线）。"""
    line_a = bridge.Serializer()
    line_b = bridge.Serializer()
    blocking = BlockingCall()

    worker = threading.Thread(target=lambda: line_a.run(blocking))
    worker.start()
    try:
        assert blocking.entered.wait(timeout=5)
        assert line_a.run(lambda: 1)["busy"] is True  # 自己这条线忙
        assert line_b.run(lambda: 2) == {"busy": False, "data": 2}  # 别的线不受影响
    finally:
        blocking.release.set()
        worker.join(timeout=5)


# ---------------------------------------------------------------------------
# 前端日志口：不进任何业务锁、条数与单条长度上限可配、超限静默丢
# ---------------------------------------------------------------------------


@pytest.fixture
def bridge_log(caplog):
    # 返回 caplog 本体而不是 records 列表：caplog 按测试阶段分桶，
    # setup 阶段拿到的列表收不到 call 阶段的记录。
    caplog.set_level(logging.INFO, logger="msui.bridge")
    return caplog


def test_frontend_log_lands_at_info_with_the_frontend_prefix(bridge_log):
    """检查点落 info 级日志、前缀「前端:」——grep 这个前缀就是页面侧的全部时间线。"""
    log = bridge.FrontendLog()

    log("boot")

    hits = [r for r in bridge_log.records if r.getMessage() == "前端: boot"]
    assert len(hits) == 1
    assert hits[0].levelno == logging.INFO


def test_frontend_log_truncates_to_500_chars_by_default(bridge_log):
    """默认单条截断 500 字符：页面 onerror 可能带整段堆栈，不许撑爆日志文件。"""
    log = bridge.FrontendLog()

    log("x" * 600)

    assert bridge_log.records[0].getMessage() == "前端: " + "x" * 500


def test_frontend_log_caps_at_100_lines_by_default(bridge_log):
    """默认每会话限 100 条：轮询心跳失控不许刷屏。超限静默丢、绝不抛——
    抛出去会变成页面侧 promise 的 reject，日志口自己成了新故障源。
    """
    log = bridge.FrontendLog()

    for i in range(150):
        log(f"msg {i}")

    assert len(bridge_log.records) == 100
    assert bridge_log.records[-1].getMessage() == "前端: msg 99"


def test_frontend_log_limits_are_configurable(bridge_log):
    """条数与单条长度上限都是构造参数，消费者按自己的日志预算配。"""
    log = bridge.FrontendLog(max_lines=3, max_chars=5)

    for i in range(10):
        log(f"abcdefgh {i}")

    assert len(bridge_log.records) == 3
    assert all(r.getMessage() == "前端: abcde" for r in bridge_log.records)


def test_frontend_log_coerces_non_string_payloads(bridge_log):
    """页面侧什么都可能递过来（null / 对象），str() 兜住，不抛。"""
    log = bridge.FrontendLog()

    log(None)
    log({"status": "idle"})

    assert len(bridge_log.records) == 2
    assert bridge_log.records[0].getMessage() == "前端: None"


def test_frontend_log_works_while_business_lock_is_held(bridge_log):
    """不变量：日志口不进任何业务锁。业务锁被占住时，检查点照常落日志——
    诊断通道要是被业务锁堵死，最需要日志的那段时间恰好没有日志。
    """
    serializer = bridge.Serializer()
    log = bridge.FrontendLog()
    blocking = BlockingCall()

    worker = threading.Thread(target=lambda: serializer.run(blocking))
    worker.start()
    try:
        assert blocking.entered.wait(timeout=5), "占锁的调用没进临界区"
        # 此刻业务锁确实被占着（动作口全被拒）……
        assert serializer.run(lambda: 1)["busy"] is True
        # ……而日志口照常工作
        log("忙碌期间的检查点")
        hits = [r for r in bridge_log.records if "忙碌期间的检查点" in r.getMessage()]
        assert len(hits) == 1
    finally:
        blocking.release.set()
        worker.join(timeout=5)


# ---------------------------------------------------------------------------
# 进度百分比纯函数
# ---------------------------------------------------------------------------


def test_progress_percent_is_a_pure_clamped_percentage():
    """纯函数：字节数 → 0-100 或 None（不知道总长就是不定态，不编造数字）。"""
    assert bridge.progress_percent(0, 100) == 0
    assert bridge.progress_percent(50, 200) == 25
    assert bridge.progress_percent(100, 100) == 100
    assert bridge.progress_percent(10, None) is None  # 服务器没给总长 → 不定态
    assert bridge.progress_percent(10, 0) is None  # 总长 0 没法算百分比，同不定态
    assert bridge.progress_percent(300, 200) == 100  # 上限钳住，不出现 150%


# ---------------------------------------------------------------------------
# 可选注入 action_log：鸭子类型、ok/busy/error、记录异常绝不干扰业务
# ---------------------------------------------------------------------------


class FakeActionLog:
    def __init__(self, *, fail: bool = False) -> None:
        self.events: list[tuple[str, dict]] = []
        self._fail = fail

    def record(self, action: str, **kwargs) -> None:
        if self._fail:
            raise RuntimeError("action_log 写盘失败")
        self.events.append((action, kwargs))


def test_serializer_records_ok_with_function_name_lambda_fallback_and_explicit_action():
    action_log = FakeActionLog()
    serializer = bridge.Serializer(action_log=action_log)

    def sync_orders() -> str:
        return "done"

    assert serializer.run(sync_orders) == {"busy": False, "data": "done"}
    assert serializer.run(lambda: 42) == {"busy": False, "data": 42}
    assert serializer.run(
        lambda: "ok", action="export_report", target="sheet-1", detail={"rows": 10}
    ) == {"busy": False, "data": "ok"}

    assert len(action_log.events) == 3

    name0, kw0 = action_log.events[0]
    assert name0 == "sync_orders"
    assert kw0["source"] == "bridge"
    assert kw0["target"] == ""
    assert kw0["status"] == "ok"
    assert kw0["detail"] is None
    assert isinstance(kw0["duration_ms"], int) and kw0["duration_ms"] >= 0

    name1, kw1 = action_log.events[1]
    assert name1 == "bridge_call"
    assert kw1["status"] == "ok"

    name2, kw2 = action_log.events[2]
    assert name2 == "export_report"
    assert kw2["source"] == "bridge"
    assert kw2["target"] == "sheet-1"
    assert kw2["status"] == "ok"
    assert kw2["detail"] == {"rows": 10}


def test_serializer_records_busy_when_lock_is_held():
    action_log = FakeActionLog()
    serializer = bridge.Serializer(action_log=action_log)
    blocking = BlockingCall()

    worker = threading.Thread(
        target=lambda: serializer.run(blocking, action="long_task", target="job-1")
    )
    worker.start()
    try:
        assert blocking.entered.wait(timeout=5)
        reply = serializer.run(
            lambda: "ignored", action="quick_click", target="btn-go", detail={"click": 2}
        )
        assert reply["busy"] is True
    finally:
        blocking.release.set()
        worker.join(timeout=5)

    busy_events = [(a, kw) for a, kw in action_log.events if kw.get("status") == "busy"]
    assert len(busy_events) == 1
    assert busy_events[0] == (
        "quick_click",
        {
            "source": "bridge",
            "target": "btn-go",
            "status": "busy",
            "duration_ms": 0,
            "detail": {"click": 2},
        },
    )


def test_serializer_records_error_and_reraises_original_exception():
    action_log = FakeActionLog()
    serializer = bridge.Serializer(action_log=action_log)

    def boom() -> None:
        raise ValueError("参数非法")

    with pytest.raises(ValueError, match="参数非法"):
        serializer.run(boom, target="form-a")

    assert len(action_log.events) == 1
    action_name, kwargs = action_log.events[0]
    assert action_name == "boom"
    assert kwargs["source"] == "bridge"
    assert kwargs["target"] == "form-a"
    assert kwargs["status"] == "error"
    assert kwargs["detail"] == {"error_type": "ValueError"}
    assert isinstance(kwargs["duration_ms"], int) and kwargs["duration_ms"] >= 0
    # 锁已释放，后续调用正常
    assert serializer.run(lambda: "recovered") == {"busy": False, "data": "recovered"}


def test_serializer_ignores_action_log_exceptions_across_ok_busy_and_error():
    broken_log = FakeActionLog(fail=True)
    serializer = bridge.Serializer(action_log=broken_log)

    # ok 路径不受干扰
    assert serializer.run(lambda: "fine", action="ok_case") == {"busy": False, "data": "fine"}

    # error 路径仍抛业务异常，不被 action_log 异常覆盖
    def business_err() -> None:
        raise KeyError("missing_key")

    with pytest.raises(KeyError, match="missing_key"):
        serializer.run(business_err)

    # busy 路径仍返回忙碌信封
    blocking = BlockingCall()
    worker = threading.Thread(target=lambda: serializer.run(blocking))
    worker.start()
    try:
        assert blocking.entered.wait(timeout=5)
        assert serializer.run(lambda: 1)["busy"] is True
    finally:
        blocking.release.set()
        worker.join(timeout=5)

    # 传入没有可调用 record 方法的对象也不报错
    noop_serializer = bridge.Serializer(action_log=object())
    assert noop_serializer.run(lambda: "ok") == {"busy": False, "data": "ok"}


def test_frontend_log_forwards_to_action_log_and_ignores_record_errors(bridge_log):
    action_log = FakeActionLog()
    log = bridge.FrontendLog(max_lines=2, max_chars=5, action_log=action_log)

    log("abcdefg")
    log("123")
    log("dropped")

    assert len(bridge_log.records) == 2
    assert action_log.events == [
        (
            "frontend_log",
            {
                "source": "frontend",
                "target": "",
                "status": "info",
                "duration_ms": None,
                "detail": "abcde",
            },
        ),
        (
            "frontend_log",
            {
                "source": "frontend",
                "target": "",
                "status": "info",
                "duration_ms": None,
                "detail": "123",
            },
        ),
    ]

    broken = FakeActionLog(fail=True)
    safe_log = bridge.FrontendLog(action_log=broken)
    safe_log("still logged")
    assert any(r.getMessage() == "前端: still logged" for r in bridge_log.records)


class StrictActionLog:
    """严格签名记录器：缺参或多参都会直接抛 TypeError。"""

    def __init__(self) -> None:
        self.events: list[tuple[str, dict]] = []

    def record(
        self,
        action: str,
        *,
        source: str,
        target: str,
        status: str,
        duration_ms: int | None,
        detail: object,
    ) -> None:
        self.events.append(
            (
                action,
                {
                    "source": source,
                    "target": target,
                    "status": status,
                    "duration_ms": duration_ms,
                    "detail": detail,
                },
            )
        )


def test_strict_action_log_contract_across_ok_busy_error_and_frontend():
    """四条路径均按统一精确签名调用 action_log.record(...)，异常分支保留调用方 detail。"""
    strict_log = StrictActionLog()
    serializer = bridge.Serializer(action_log=strict_log)
    flog = bridge.FrontendLog(action_log=strict_log)

    # 1. ok
    assert serializer.run(lambda: "ok", action="run_ok", target="t1", detail={"k": 1}) == {
        "busy": False,
        "data": "ok",
    }

    # 2. busy
    blocking = BlockingCall()
    worker = threading.Thread(target=lambda: serializer.run(blocking, action="hold", target="t0"))
    worker.start()
    try:
        assert blocking.entered.wait(timeout=5)
        assert serializer.run(lambda: "skip", action="run_busy", target="t2", detail="dup")[
            "busy"
        ] is True
    finally:
        blocking.release.set()
        worker.join(timeout=5)

    # 3. error（带调用方 detail 与 falsy detail=0）
    def fail_now() -> None:
        raise RuntimeError("boom")

    with pytest.raises(RuntimeError, match="boom"):
        serializer.run(fail_now, action="run_err", target="t3", detail={"step": 2})

    with pytest.raises(RuntimeError, match="boom"):
        serializer.run(fail_now, action="run_err_zero", target="t4", detail=0)

    # 4. frontend
    flog("ready")

    by_action = {action: kw for action, kw in strict_log.events}
    expected_keys = {"source", "target", "status", "duration_ms", "detail"}
    for _action, kw in strict_log.events:
        assert set(kw.keys()) == expected_keys

    assert by_action["run_ok"]["status"] == "ok"
    assert isinstance(by_action["run_ok"]["duration_ms"], int)
    assert by_action["run_busy"] == {
        "source": "bridge",
        "target": "t2",
        "status": "busy",
        "duration_ms": 0,
        "detail": "dup",
    }
    assert by_action["run_err"]["status"] == "error"
    assert by_action["run_err"]["detail"] == {"error_type": "RuntimeError", "detail": {"step": 2}}
    assert by_action["run_err_zero"]["detail"] == {"error_type": "RuntimeError", "detail": 0}
    assert by_action["frontend_log"] == {
        "source": "frontend",
        "target": "",
        "status": "info",
        "duration_ms": None,
        "detail": "ready",
    }


def test_getattr_failure_on_action_log_is_isolated_and_logged_at_debug(caplog):
    """action_log.record 属性访问本身抛错时，不影响业务调用，且在 debug 留痕。"""

    class BrokenAttrActionLog:
        @property
        def record(self):
            raise RuntimeError("property record exploded")

    caplog.set_level(logging.DEBUG, logger="msui.bridge")
    broken = BrokenAttrActionLog()
    serializer = bridge.Serializer(action_log=broken)
    flog = bridge.FrontendLog(action_log=broken)

    assert serializer.run(lambda: "alive", action="ok_case") == {"busy": False, "data": "alive"}

    def biz_fail() -> None:
        raise ValueError("业务报错")

    with pytest.raises(ValueError, match="业务报错"):
        serializer.run(biz_fail, action="err_case")

    flog("checkpoint")

    debug_hits = [
        r for r in caplog.records if r.levelno == logging.DEBUG and r.getMessage() == "action_log 记录失败"
    ]
    assert len(debug_hits) == 3
    assert all(r.exc_info is not None for r in debug_hits)
