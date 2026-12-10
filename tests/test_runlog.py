"""运行日志缓冲（票 #29）：只经公开接口测——记一条、开始 / 结束一次运行、
增量读取的返回形状、上限丢旧、多线程、logging.Handler、按天落文件能读回。

时间用注入的假时钟，返回里的「时间」才是可断言的字面量。
"""
from __future__ import annotations

import datetime as dt
import errno
import json
import logging
import shutil
import subprocess
import threading
from pathlib import Path

import pytest

from msui.resources import RUNLOG_JS_NAME, asset_path
from msui.runlog import RunLog, RunLogHandler, read_log_file


class FakeClock:
    """每次取时间往后走一秒，起点 2026-11-18 09:00:00。"""

    def __init__(self, start: dt.datetime = dt.datetime(2026, 11, 18, 9, 0, 0)) -> None:
        self.now = start

    def __call__(self) -> dt.datetime:
        current = self.now
        self.now += dt.timedelta(seconds=1)
        return current


# ---------------------------------------------------------------------------
# 记行与增量读取的形状
# ---------------------------------------------------------------------------


def test_a_logged_line_comes_back_with_seq_time_level_text_and_no_run():
    log = RunLog(clock=FakeClock())
    log.info("程序已启动")

    got = log.since(0)

    assert got == {
        "lines": [
            {"seq": 1, "time": "09:00:00", "level": "info", "text": "程序已启动", "run": None},
        ],
        "runs": [],
        "last": 1,
    }
    json.dumps(got)  # 桥直接转发：必须 JSON 可序列化


def test_three_levels_and_unknown_level_is_rejected():
    log = RunLog(clock=FakeClock())
    log.log("info", "甲")
    log.warn("乙")
    log.error("丙")
    assert [line["level"] for line in log.since(0)["lines"]] == ["info", "warn", "error"]
    with pytest.raises(ValueError):
        log.log("debug", "不认识的等级")


def test_since_returns_only_what_came_after_the_given_seq():
    log = RunLog(clock=FakeClock())
    log.info("一")
    first = log.since(0)
    log.info("二")
    log.info("三")

    later = log.since(first["last"])

    assert [line["text"] for line in later["lines"]] == ["二", "三"]
    assert later["last"] == 3
    assert log.since(later["last"]) == {"lines": [], "runs": [], "last": 3}


# ---------------------------------------------------------------------------
# 运行：开始 / 结束，期间的行挂进这一组
# ---------------------------------------------------------------------------


def test_lines_logged_during_a_run_carry_its_id_and_the_run_is_reported():
    log = RunLog(clock=FakeClock())
    log.info("运行之外的散行")
    run_id = log.start_run("读取数据")
    log.info("读到 6 张表")

    got = log.since(0)

    assert [line["run"] for line in got["lines"]] == [None, run_id]
    assert got["runs"] == [
        {"id": run_id, "name": "读取数据", "start": "09:00:01", "status": "running", "result": ""},
    ]


def test_ending_a_run_reports_its_status_and_result_as_a_change():
    log = RunLog(clock=FakeClock())
    run_id = log.start_run("导出")
    log.error("目标文件被占用")
    seen = log.since(0)["last"]

    log.end_run("error", "导出失败：目标文件被占用")
    log.info("之后的散行")

    got = log.since(seen)
    # 结束本身也推进序号：只轮询「上次之后」的页面也收得到这次变化
    assert got["runs"] == [
        {"id": run_id, "name": "导出", "start": "09:00:00", "status": "error",
         "result": "导出失败：目标文件被占用"},
    ]
    assert [line["run"] for line in got["lines"]] == [None]  # 结束之后的行不再挂进去
    assert got["last"] > seen


def test_unchanged_runs_are_not_repeated():
    log = RunLog(clock=FakeClock())
    log.start_run("甲")
    log.end_run("ok", "完成")
    seen = log.since(0)["last"]
    log.info("散行")
    assert log.since(seen)["runs"] == []


@pytest.mark.parametrize("status", ["ok", "error", "stopped"])
def test_three_end_statuses_are_accepted(status: str):
    log = RunLog(clock=FakeClock())
    log.start_run("甲")
    log.end_run(status, "一句结果")
    assert log.since(0)["runs"][0]["status"] == status


def test_bad_end_status_and_ending_with_no_open_run_are_errors():
    log = RunLog(clock=FakeClock())
    with pytest.raises(RuntimeError):
        log.end_run("ok", "没开始就结束")
    log.start_run("甲")
    with pytest.raises(ValueError):
        log.end_run("done", "不认识的状态")


def test_starting_a_new_run_stops_the_one_still_open():
    """上一次运行没结束（比如中途抛异常没走到 end_run）就开始下一次：上一次记成
    stopped，免得页面上永远挂着一个「运行中」。"""
    log = RunLog(clock=FakeClock())
    first = log.start_run("甲")
    second = log.start_run("乙")
    runs = {run["id"]: run for run in log.since(0)["runs"]}
    assert runs[first]["status"] == "stopped"
    assert runs[second]["status"] == "running"
    assert second != first


# ---------------------------------------------------------------------------
# 上限：超了丢最旧的，序号不回退
# ---------------------------------------------------------------------------


def test_memory_cap_drops_the_oldest_lines_and_seq_never_goes_back():
    log = RunLog(max_lines=3, clock=FakeClock())
    for n in range(5):
        log.info(f"第 {n} 行")

    got = log.since(0)

    assert [line["text"] for line in got["lines"]] == ["第 2 行", "第 3 行", "第 4 行"]
    assert [line["seq"] for line in got["lines"]] == [3, 4, 5]
    assert got["last"] == 5
    log.info("第 5 行")
    assert log.since(5)["lines"][0]["seq"] == 6


# ---------------------------------------------------------------------------
# 线程安全
# ---------------------------------------------------------------------------


def test_concurrent_writers_lose_nothing_and_seqs_are_unique_and_ordered():
    log = RunLog(max_lines=10_000, clock=lambda: dt.datetime(2026, 11, 18, 9, 0, 0))
    threads, per_thread = 8, 250
    start = threading.Barrier(threads)

    def write(tag: int) -> None:
        start.wait()
        for n in range(per_thread):
            log.info(f"{tag}-{n}")

    workers = [threading.Thread(target=write, args=(t,)) for t in range(threads)]
    for worker in workers:
        worker.start()
    for worker in workers:
        worker.join(timeout=10)

    lines = log.since(0)["lines"]
    seqs = [line["seq"] for line in lines]
    assert len(lines) == threads * per_thread
    assert seqs == sorted(seqs) and len(set(seqs)) == len(seqs)
    for tag in range(threads):  # 同一线程写的行，先后不乱
        mine = [line["text"] for line in lines if line["text"].startswith(f"{tag}-")]
        assert mine == [f"{tag}-{n}" for n in range(per_thread)]


# ---------------------------------------------------------------------------
# logging.Handler：标准 logging 的等级映射进来
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("std_level", "expected"),
    [
        (logging.DEBUG, "info"),
        (logging.INFO, "info"),
        (logging.WARNING, "warn"),
        (logging.ERROR, "error"),
        (logging.CRITICAL, "error"),
    ],
)
def test_handler_maps_standard_levels(std_level: int, expected: str):
    log = RunLog(clock=FakeClock())
    logger = logging.getLogger(f"test_runlog.handler.{std_level}")
    logger.propagate = False
    logger.setLevel(logging.DEBUG)
    handler = RunLogHandler(log)
    logger.addHandler(handler)
    try:
        logger.log(std_level, "第 %d 张表读不到", 3)
    finally:
        logger.removeHandler(handler)

    assert log.since(0)["lines"] == [
        {"seq": 1, "time": "09:00:00", "level": expected, "text": "第 3 张表读不到", "run": None},
    ]


# ---------------------------------------------------------------------------
# 按天落文件：一行页眉 + 原话每行缩进四格，能读回
# ---------------------------------------------------------------------------


def test_no_log_dir_means_no_file(tmp_path):
    log = RunLog(clock=FakeClock())
    log.info("只在内存里")
    assert log.log_dir is None
    assert list(tmp_path.iterdir()) == []


def test_daily_file_has_a_header_line_and_four_space_indented_text(tmp_path):
    log = RunLog(log_dir=tmp_path / "日志", clock=FakeClock())
    log.info("程序已启动")
    log.start_run("导出")
    log.error("目标文件被占用：\nD:/数据/结果.xlsx")

    path = tmp_path / "日志" / "2026-11-18.log"
    assert path.read_text(encoding="utf-8") == (
        "2026-11-18 09:00:00 [信息]\n"
        "    程序已启动\n"
        "2026-11-18 09:00:02 [失败] 导出\n"
        "    目标文件被占用：\n"
        "    D:/数据/结果.xlsx\n"
    )


def test_a_new_day_goes_into_a_new_file(tmp_path):
    clock = FakeClock(dt.datetime(2026, 11, 18, 23, 59, 59))
    log = RunLog(log_dir=tmp_path, clock=clock)
    log.info("前一天")
    log.warn("后一天")
    assert sorted(p.name for p in tmp_path.iterdir()) == ["2026-11-18.log", "2026-11-19.log"]


def test_the_file_reads_back_into_entries(tmp_path):
    log = RunLog(log_dir=tmp_path, clock=FakeClock())
    log.info("散行")
    log.start_run("导出")
    log.warn("第一行\n  第二行带缩进")

    entries = read_log_file(tmp_path / "2026-11-18.log")

    assert entries == [
        {"date": "2026-11-18", "time": "09:00:00", "level": "info", "run": "", "text": "散行"},
        {"date": "2026-11-18", "time": "09:00:02", "level": "warn", "run": "导出",
         "text": "第一行\n  第二行带缩进"},
    ]


def test_reading_a_hand_broken_file_says_which_line(tmp_path):
    path = tmp_path / "2026-11-18.log"
    path.write_text("2026-11-18 09:00:00 [信息]\n    好的\n这行没缩进\n", encoding="utf-8")
    with pytest.raises(ValueError, match="这行没缩进"):
        read_log_file(path)


def test_log_file_path_points_at_todays_file(tmp_path):
    log = RunLog(log_dir=tmp_path, clock=FakeClock())
    assert log.log_file_path(dt.date(2026, 11, 18)) == tmp_path / "2026-11-18.log"


# ---------------------------------------------------------------------------
# 审查修复（#29）：怪字符读得回、文件写不进只提示一次、并发落文件不乱序
# ---------------------------------------------------------------------------


def test_carriage_returns_form_feeds_and_newlines_in_run_names_still_read_back(tmp_path):
    """splitlines 会在 \\r、\\x0c 这类字符上断行，整份读不回。写入前 \\r\\n / \\r 统一成
    \\n、运行名里的换行换成空格，读回按 \\n 切。"""
    log = RunLog(log_dir=tmp_path, clock=FakeClock())
    log.start_run("导出\n第二段")
    log.info("甲\r\n乙\r丙\x0c丁\x0b戊")

    entries = read_log_file(tmp_path / "2026-11-18.log")

    assert entries == [
        {"date": "2026-11-18", "time": "09:00:01", "level": "info", "run": "导出 第二段",
         "text": "甲\n乙\n丙\x0c丁\x0b戊"},
    ]


def test_unwritable_log_dir_warns_once_in_memory_and_keeps_logging(tmp_path):
    blocker = tmp_path / "不是目录"
    blocker.write_text("占位", encoding="utf-8")
    log = RunLog(log_dir=blocker / "日志", clock=FakeClock())

    log.info("一")
    log.info("二")

    got = [(line["level"], line["text"]) for line in log.since(0)["lines"]]
    assert got[0] == ("info", "一")
    assert got[1][0] == "warn" and got[1][1].startswith("日志文件写不进：")
    assert got[2:] == [("info", "二")]  # 只提示一次


def test_concurrent_writers_land_in_the_file_in_seq_order(tmp_path):
    log = RunLog(log_dir=tmp_path, clock=lambda: dt.datetime(2026, 11, 18, 9, 0, 0))
    threads, per_thread = 6, 100
    start = threading.Barrier(threads)

    def write(tag: int) -> None:
        start.wait()
        for n in range(per_thread):
            log.info(f"{tag}-{n}")

    workers = [threading.Thread(target=write, args=(t,)) for t in range(threads)]
    for worker in workers:
        worker.start()
    for worker in workers:
        worker.join(timeout=10)

    in_memory = [line["text"] for line in log.since(0)["lines"]]
    in_file = [entry["text"] for entry in read_log_file(tmp_path / "2026-11-18.log")]
    assert in_file == in_memory


def test_reading_a_file_saved_with_crlf_line_ends(tmp_path):
    # Windows 上手动打开改过再存，行尾会变成 CRLF；读回结果不变。
    path = tmp_path / "2026-11-18.log"
    path.write_bytes("2026-11-18 09:00:00 [信息]\r\n    好的\r\n".encode("utf-8"))
    assert read_log_file(path) == [
        {"date": "2026-11-18", "time": "09:00:00", "level": "info", "run": "", "text": "好的"},
    ]


# ---------------------------------------------------------------------------
# 体检修复回归：慢盘并发不阻塞 since()、写盘告警说人话、runlog.js Node VM 行为
# ---------------------------------------------------------------------------


def test_slow_disk_with_concurrent_writers_never_blocks_since(tmp_path, monkeypatch):
    """慢盘写一条时，另一线程并发写日志与前端轮询 since() 都不应被文件锁挡住，且落盘顺序与 seq 一致。"""
    log = RunLog(log_dir=tmp_path, clock=lambda: dt.datetime(2026, 11, 18, 9, 0, 0))
    entered_first_write = threading.Event()
    release_first_write = threading.Event()
    real_append_file = log._append_file

    def slow_append_file(now, level, run_name, text):
        if text == "慢写-1":
            entered_first_write.set()
            assert release_first_write.wait(timeout=5), "等待释放超时"
        return real_append_file(now, level, run_name, text)

    monkeypatch.setattr(log, "_append_file", slow_append_file)

    t1 = threading.Thread(target=log.info, args=("慢写-1",))
    t1.start()
    assert entered_first_write.wait(timeout=5)

    # 线程 1 正卡在慢盘里；此时启动线程 2 并发写，它会在内存入队后等待文件锁，绝不持内存锁阻塞 since()
    t2 = threading.Thread(target=log.info, args=("并发-2",))
    t2.start()

    # 轮询等待线程 2 至少把 "并发-2" 写进内存；如果线程 2 像旧实现那样持 _lock 等 _file_lock，这里必然死锁超时
    got_lines: list[str] = []
    since_done = threading.Event()

    def poll_since() -> None:
        while not since_done.is_set():
            texts = [line["text"] for line in log.since(0)["lines"]]
            if "并发-2" in texts:
                got_lines.extend(texts)
                since_done.set()
                return

    reader = threading.Thread(target=poll_since)
    reader.start()
    try:
        assert since_done.wait(timeout=2.0), "慢盘期间 since() 被并发写线程阻塞"
        assert got_lines == ["慢写-1", "并发-2"]
    finally:
        release_first_write.set()
        t1.join(timeout=5)
        t2.join(timeout=5)
        since_done.set()
        reader.join(timeout=5)

    in_file = [entry["text"] for entry in read_log_file(tmp_path / "2026-11-18.log")]
    assert in_file == ["慢写-1", "并发-2"]


@pytest.mark.parametrize(
    ("exc", "expected_reason"),
    [
        (PermissionError(errno.EACCES, "Permission denied", "/secret/path"), "没有写入权限"),
        (FileNotFoundError(errno.ENOENT, "No such file", "/secret/path"), "目录不存在或已被移除"),
        (IsADirectoryError(errno.EISDIR, "Is a directory", "/secret/path"), "日志路径不是可用目录"),
        (OSError(errno.ENOSPC, "No space left on device"), "磁盘空间不足"),
        (OSError(errno.EROFS, "Read-only file system"), "所在位置只读"),
    ],
)
def test_unwritable_log_warning_uses_plain_chinese_without_raw_error_or_path(
    tmp_path, monkeypatch, exc: OSError, expected_reason: str
):
    log = RunLog(log_dir=tmp_path / "internal_secret_dir", clock=FakeClock())
    monkeypatch.setattr(log, "_append_file", lambda *_a: exc)

    log.info("触发写盘")

    warn_lines = [line["text"] for line in log.since(0)["lines"] if line["level"] == "warn"]
    assert len(warn_lines) == 1
    msg = warn_lines[0]
    assert msg.startswith("日志文件写不进：")
    assert expected_reason in msg
    assert "界面仍正常显示" in msg
    assert "internal_secret_dir" not in msg
    assert "Errno" not in msg
    assert "Permission denied" not in msg


@pytest.mark.skipif(shutil.which("node") is None, reason="需要 node 运行 runlog.js 行为测试")
def test_runlog_js_behavior_reinit_guard_and_runs_pruning_via_node():
    """Node VM 真跑 runlog.js：覆盖重复加载防重绑、信封解包、自动展开与 runs 映射裁剪。"""
    js_path = Path(asset_path(RUNLOG_JS_NAME))
    script = r"""
const fs = require("fs");
const vm = require("vm");
const code = fs.readFileSync(process.argv[1], "utf8");

function makeNode(tag, attrs = {}) {
  const listeners = {};
  const node = {
    tagName: tag.toUpperCase(),
    attrs: { ...attrs },
    children: [],
    parent: null,
    className: attrs.class || "",
    hidden: false,
    scrollTop: 0,
    clientHeight: 100,
    scrollHeight: 100,
    _text: "",
    get textContent() { return this._text; },
    set textContent(v) {
      this._text = String(v);
      if (this._text === "") this.children = [];
    },
    classList: {
      _set: new Set((attrs.class || "").split(/\s+/).filter(Boolean)),
      toggle(c, on) {
        if (on) this._set.add(c); else this._set.delete(c);
        node.className = Array.from(this._set).join(" ");
      },
      contains(c) { return this._set.has(c); },
    },
    getAttribute(k) { return this.attrs[k] ?? null; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); },
    dispatch(t, ev = {}) { (listeners[t] || []).forEach((fn) => fn(ev)); },
    appendChild(child) { child.parent = this; this.children.push(child); return child; },
    remove() {
      if (this.parent) {
        const idx = this.parent.children.indexOf(this);
        if (idx >= 0) this.parent.children.splice(idx, 1);
        this.parent = null;
      }
    },
    get firstChild() { return this.children[0] || null; },
    querySelector(sel) {
      const cls = sel.startsWith(".") ? sel.slice(1) : null;
      const walk = (n) => {
        for (const c of n.children) {
          if (cls && (c.className || "").split(/\s+/).includes(cls)) return c;
          const found = walk(c);
          if (found) return found;
        }
        return null;
      };
      return walk(this);
    },
  };
  return node;
}

const list = makeNode("div", { class: "runlog-list" });
const count = makeNode("span");
const toggle = makeNode("button");
const clearBtn = makeNode("button");
const section = makeNode("section", { "data-runlog": "get_log" });
section.querySelector = (sel) => ({
  "[data-runlog-list]": list,
  "[data-runlog-count]": count,
  "[data-runlog-toggle]": toggle,
  "[data-runlog-clear]": clearBtn,
}[sel] || null);

const intervals = [];
const replies = [
  // 首轮（历史）：带一条 error 也不应把折叠状态展开
  { busy: false, data: {
    runs: [{ id: 1, name: "历史", start: "09:00:00", status: "ok", result: "完成" }],
    lines: [{ seq: 2, time: "09:00:01", level: "error", text: "旧错", run: 1 }],
    last: 2,
  }},
  // 第二轮：busy 信封应被跳过
  { busy: true },
  // 第三轮（新到）：warn 触发自动展开（不写回 localStorage）
  {
    runs: [{ id: 3, name: "本次", start: "09:01:00", status: "running", result: "" }],
    lines: [{ seq: 4, time: "09:01:01", level: "warn", text: "新告警", run: 3 }],
    last: 4,
  },
  // 第四轮：清空后运行中任务的新行仍能重建组头
  {
    runs: [],
    lines: [{ seq: 5, time: "09:01:02", level: "info", text: "清后新行", run: 3 }],
    last: 5,
  },
];

let replyIdx = 0;
const storage = { "runlog-collapsed": "1" };

const ctx = {
  window: {},
  Promise,
  localStorage: {
    getItem: (k) => (k in storage ? storage[k] : null),
    setItem: (k, v) => { storage[k] = String(v); },
  },
  setInterval(fn, ms) { intervals.push({ fn, ms }); return intervals.length; },
  document: {
    readyState: "complete",
    createElement: (tag) => makeNode(tag),
    querySelectorAll: (sel) => (sel === "[data-runlog]" ? [section] : []),
    addEventListener() {},
  },
};
ctx.window = ctx;
ctx.pywebview = { api: { get_log: () => replies[replyIdx++] || { lines: [], runs: [], last: 5 } } };

async function flush() {
  for (let i = 0; i < 6; i++) await Promise.resolve();
}

(async () => {
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  // 重复加载 runlog.js：不应建第二个 setInterval 或重复绑事件
  vm.runInContext(code, ctx);
  if (intervals.length !== 1) {
    throw new Error("重复加载 runlog.js 建了多个定时器：" + intervals.length);
  }
  await flush();
  if (!list.hidden) throw new Error("首轮历史告警不应自动展开");
  if (count.textContent !== "1 行") throw new Error("首轮行数不对：" + count.textContent);

  // 第二轮 busy：跳过
  intervals[0].fn();
  await flush();
  if (!list.hidden) throw new Error("busy 轮不应改变折叠态");

  // 第三轮新告警：自动展开但不写回 localStorage
  intervals[0].fn();
  await flush();
  if (list.hidden) throw new Error("新到告警应自动展开");
  if (storage["runlog-collapsed"] !== "1") throw new Error("自动展开不应改写 localStorage");

  // 组头回车在输入法组合态下应忽略
  const groupNode = list.children[1];
  const head = groupNode.children[0];
  const wasOpen = groupNode.className.includes("open");
  head.dispatch("keydown", { key: "Enter", isComposing: true, keyCode: 229, preventDefault() {} });
  if (groupNode.className.includes("open") !== wasOpen) {
    throw new Error("IME isComposing 回车不应翻开合状态");
  }

  // 清空显示后，正在运行的 id=3 仍保留元信息，后续行应能重建组头；已结束的 id=1 不再占用 runs
  clearBtn.dispatch("click");
  if (list.children.length !== 0 || count.textContent !== "") {
    throw new Error("清空显示后列表未清零");
  }
  intervals[0].fn();
  await flush();
  if (list.children.length !== 1 || list.children[0].getAttribute("data-run") !== "3") {
    throw new Error("清空后运行中任务的新行未重建组头");
  }

  // 验证超 MAX_LINES 裁剪时会连同删除已结束的旧组与 runs 映射
  const bigLines = [];
  const bigRuns = [];
  for (let r = 100; r < 105; r++) {
    bigRuns.push({ id: r, name: "旧批-" + r, start: "09:02:00", status: "ok", result: "好" });
    bigLines.push({ seq: r * 1000, time: "09:02:01", level: "info", text: "旧行-" + r, run: r });
  }
  for (let k = 0; k < 2005; k++) {
    bigLines.push({ seq: 200000 + k, time: "09:03:00", level: "info", text: "新行-" + k, run: null });
  }
  replies.push({ runs: bigRuns, lines: bigLines, last: 300000 });
  intervals[0].fn();
  await flush();
  if (!count.textContent.includes("显示最近 2000 行")) {
    throw new Error("超上限裁剪计数不对：" + count.textContent);
  }
  const hasOldGroup = list.children.some((n) => n.getAttribute("data-run") === "100");
  if (hasOldGroup) throw new Error("被裁空的旧运行组未从 DOM 移除");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
"""
    res = subprocess.run(["node", "-e", script, str(js_path)], capture_output=True, text=True)
    assert res.returncode == 0, res.stderr or res.stdout


@pytest.mark.skipif(shutil.which("node") is None, reason="需要 node 运行 runlog.js 行为测试")
def test_runlog_js_export_revealed_frontend_errors_and_action_delegation():
    """Node VM 真跑 runlog.js：覆盖 revealed 导出提示、全局前端异常上报与 data-msui-action 委托。"""
    js_path = Path(asset_path(RUNLOG_JS_NAME))
    script = r"""
const assert = require("assert");
const fs = require("fs");
const vm = require("vm");
const code = fs.readFileSync(process.argv[1], "utf8");

function makeNode(tag, attrs = {}) {
  const listeners = {};
  const node = {
    tagName: tag.toUpperCase(),
    id: attrs.id || "",
    attrs: { ...attrs },
    children: [],
    parentElement: null,
    disabled: false,
    textContent: "",
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    appendChild(child) { child.parentElement = this; this.children.push(child); return child; },
    querySelector(sel) {
      if (sel === "[data-msui-export-status]") {
        return this.children.find((c) => "data-msui-export-status" in c.attrs) || null;
      }
      return null;
    },
    closest(sel) {
      let cur = this;
      while (cur) {
        if (sel === "[data-msui-action]" && cur.attrs && "data-msui-action" in cur.attrs) return cur;
        cur = cur.parentElement;
      }
      return null;
    },
    addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); },
    dispatch(t, ev = {}) { (listeners[t] || []).forEach((fn) => fn(ev)); },
  };
  return node;
}

const owner = makeNode("div");
const exportBtn = makeNode("button", { "data-msui-export-log": "" });
exportBtn.textContent = "导出诊断日志";
owner.appendChild(exportBtn);

const winListeners = {};
const docListeners = {};

const ctx = {
  Promise,
  addEventListener(t, fn) { (winListeners[t] = winListeners[t] || []).push(fn); },
  document: {
    readyState: "complete",
    createElement: (tag) => makeNode(tag),
    querySelectorAll: (sel) => (sel === "[data-msui-export-log]" ? [exportBtn] : []),
    addEventListener(t, fn) { (docListeners[t] = docListeners[t] || []).push(fn); },
  },
};
ctx.window = ctx;

async function flush() {
  for (let i = 0; i < 8; i++) await Promise.resolve();
}

(async () => {
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  // 重复加载：error / unhandledrejection / click 委托都只绑定一次
  vm.runInContext(code, ctx);
  assert.equal((winListeners.error || []).length, 1);
  assert.equal((winListeners.unhandledrejection || []).length, 1);
  assert.equal((docListeners.click || []).length, 1);

  const errorCalls = [];
  const actionCalls = [];
  let exportReply = { ok: true, zip_path: "diag-1.zip", revealed: true };

  ctx.pywebview = {
    api: {
      export_log: () => exportReply,
      record_frontend_error: (msg, target) => { errorCalls.push({ msg, target }); },
      record_action: (action, target, detail) => { actionCalls.push({ action, target, detail }); },
    },
  };

  // 1. setupExport: revealed === true vs false / omitted
  exportBtn.dispatch("click", { preventDefault() {} });
  await flush();
  const status = owner.querySelector("[data-msui-export-status]");
  assert.equal(status.textContent, "已导出诊断日志并打开所在位置：diag-1.zip");

  exportReply = { ok: true, zip_path: "diag-2.zip", revealed: false };
  exportBtn.dispatch("click", { preventDefault() {} });
  await flush();
  assert.equal(status.textContent, "已导出诊断日志：diag-2.zip");

  exportReply = { busy: false, data: { ok: true, zip_path: "diag-3.zip", revealed: true } };
  exportBtn.dispatch("click", { preventDefault() {} });
  await flush();
  assert.equal(status.textContent, "已导出诊断日志并打开所在位置：diag-3.zip");

  // 2. 全局前端异常上报：截断 500 字符、unhandledrejection、最多 50 条
  const longMsg = "E".repeat(700);
  winListeners.error[0]({ message: longMsg, filename: "app.js", lineno: 42 });
  winListeners.unhandledrejection[0]({ reason: new Error("异步失败") });
  await flush();
  assert.equal(errorCalls.length, 2);
  assert.equal(errorCalls[0].msg.length, 500);
  assert.equal(errorCalls[0].target, "app.js:42");
  assert.equal(errorCalls[1].msg, "异步失败");
  assert.equal(errorCalls[1].target, "unhandledrejection");

  // 再触发 60 次，总量严格封顶 50
  for (let i = 0; i < 60; i++) {
    winListeners.error[0]({ message: "err-" + i });
  }
  await flush();
  assert.equal(errorCalls.length, 50);

  // 3. window.msuiRecordAction 与 [data-msui-action] 点击委托
  ctx.window.msuiRecordAction("manual_click", "tab-2", { step: 2 });
  ctx.window.msuiRecordAction("minimal_click");
  await flush();
  assert.deepEqual(actionCalls[0], { action: "manual_click", target: "tab-2", detail: { step: 2 } });
  assert.deepEqual(actionCalls[1], { action: "minimal_click", target: "", detail: null });

  const btnWithTarget = makeNode("button", { "data-msui-action": "save", "data-msui-target": "profile-form", id: "btn-save" });
  const innerSpan = makeNode("span");
  btnWithTarget.appendChild(innerSpan);
  // 点击子元素与文本节点（无 closest 方法）都能冒泡命中
  docListeners.click[0]({ target: innerSpan });
  docListeners.click[0]({ target: { parentElement: btnWithTarget } });

  const btnWithIdOnly = makeNode("button", { "data-msui-action": "refresh", id: "btn-refresh" });
  docListeners.click[0]({ target: btnWithIdOnly });

  const btnNoTarget = makeNode("button", { "data-msui-action": "reset" });
  docListeners.click[0]({ target: btnNoTarget });

  const plainBtn = makeNode("button", { id: "plain" });
  docListeners.click[0]({ target: plainBtn });

  await flush();
  assert.deepEqual(actionCalls.slice(2), [
    { action: "save", target: "profile-form", detail: null },
    { action: "save", target: "profile-form", detail: null },
    { action: "refresh", target: "btn-refresh", detail: null },
    { action: "reset", target: "", detail: null },
  ]);

  // 后端抛错或无 api.record_action 时静默忽略不报错
  ctx.pywebview.api.record_action = () => { throw new Error("bridge error"); };
  ctx.window.msuiRecordAction("will_fail", "x", null);
  ctx.pywebview = {};
  ctx.window.msuiRecordAction("no_api", "x", null);
  await flush();

  // 4. 回归：msuiRecordAction 保留 falsy detail（0 / false / ""），截断超长 action（120）与 target（200）
  const edgeActions = [];
  ctx.pywebview = {
    api: {
      record_action: (action, target, detail) => { edgeActions.push({ action, target, detail }); },
    },
  };
  ctx.window.msuiRecordAction("count_zero", "t", 0);
  ctx.window.msuiRecordAction("flag_false", "t", false);
  ctx.window.msuiRecordAction("empty_str", "t", "");
  ctx.window.msuiRecordAction("A".repeat(200), "T".repeat(300), { ok: true });
  // 异常 toString 不抛错
  ctx.window.msuiRecordAction({ toString() { throw new Error("bad action"); } }, "t", 1);
  await flush();
  assert.deepEqual(edgeActions.slice(0, 3), [
    { action: "count_zero", target: "t", detail: 0 },
    { action: "flag_false", target: "t", detail: false },
    { action: "empty_str", target: "t", detail: "" },
  ]);
  assert.equal(edgeActions.length, 4);
  assert.equal(edgeActions[3].action.length, 120);
  assert.equal(edgeActions[3].target.length, 200);
  assert.deepEqual(edgeActions[3].detail, { ok: true });

  // 5. 回归：error / unhandledrejection 遇到抛错的 getter / toString 绝不二次抛出
  const badErrorEvent = {
    get message() { throw new Error("getter exploded"); },
  };
  const badErrorToString = {
    message: "",
    error: { toString() { throw new Error("toString exploded"); } },
  };
  const badRejectionGetter = {
    get reason() { throw new Error("reason getter exploded"); },
  };
  const badRejectionToString = {
    reason: { toString() { throw new Error("reason toString exploded"); } },
  };
  assert.doesNotThrow(() => winListeners.error[0](badErrorEvent));
  assert.doesNotThrow(() => winListeners.error[0](badErrorToString));
  assert.doesNotThrow(() => winListeners.unhandledrejection[0](badRejectionGetter));
  assert.doesNotThrow(() => winListeners.unhandledrejection[0](badRejectionToString));
  await flush();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
"""
    res = subprocess.run(["node", "-e", script, str(js_path)], capture_output=True, text=True)
    assert res.returncode == 0, res.stderr or res.stdout
