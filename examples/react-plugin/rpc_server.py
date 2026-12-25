"""Tauri v2 工作台插件极简无头 Python RPC Sidecar 样板。

仅依赖 Python 标准库，严格对齐 Tauri 宿主 `plugin_host.rs` 协议：
- GET  /health    -> {"ok": true}
- POST /rpc       -> 请求 {"method": "...", "args": [...]}，返回 {"ok": true, "result": ...}
- POST /shutdown  -> {"ok": true} 后优雅退出进程
- 请求头校验 x-mslaunchpad-token（HTTP 头大小写不敏感；环境变量 MSLAUNCHPAD_RPC_TOKEN 非空时启用）
"""

from __future__ import annotations

import argparse
from collections import deque
from datetime import datetime
import hmac
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import threading
import time
from typing import Any

TOKEN_HEADER = "x-mslaunchpad-token"
MAX_BODY_BYTES = 1024 * 1024  # 1 MiB
MAX_LOG_LINES = 2000
MAX_LOG_RUNS = 500
ALLOWED_METHODS: frozenset[str] = frozenset({"ping", "run_demo_task", "get_log"})


class SimpleRunLog:
    """线程安全的轻量运行日志缓冲，返回结构与 @msui/react RunLogSincePayload 完全对齐。"""

    def __init__(self, max_lines: int = MAX_LOG_LINES, max_runs: int = MAX_LOG_RUNS) -> None:
        self._lock = threading.Lock()
        self._seq = 0
        self._lines: deque[dict[str, Any]] = deque(maxlen=max_lines)
        self._runs: deque[dict[str, Any]] = deque(maxlen=max_runs)
        self._runs_by_id: dict[int, dict[str, Any]] = {}

    @staticmethod
    def _now() -> str:
        return datetime.now().strftime("%H:%M:%S")

    def start_run(self, name: str) -> int:
        with self._lock:
            self._seq += 1
            run_id = self._seq
            if self._runs.maxlen is not None and len(self._runs) >= self._runs.maxlen:
                evicted = self._runs.popleft()
                self._runs_by_id.pop(evicted["id"], None)
            entry = {
                "id": run_id,
                "name": name,
                "start": self._now(),
                "status": "running",
                "result": "",
                "_updated": run_id,
            }
            self._runs.append(entry)
            self._runs_by_id[run_id] = entry
            return run_id

    def append(self, level: str, text: str, run_id: int | None = None) -> int:
        with self._lock:
            self._seq += 1
            seq = self._seq
            self._lines.append(
                {
                    "seq": seq,
                    "time": self._now(),
                    "level": level if level in ("info", "warn", "error") else "info",
                    "text": text,
                    "run": run_id,
                }
            )
            return seq

    def finish_run(self, run_id: int, status: str, result: str = "") -> None:
        with self._lock:
            run = self._runs_by_id.get(run_id)
            if not run:
                return
            self._seq += 1
            run["status"] = status if status in ("ok", "error", "stopped") else "ok"
            run["result"] = result
            run["_updated"] = self._seq

    def since(self, seq: int = 0) -> dict[str, Any]:
        with self._lock:
            lines = [line for line in self._lines if line["seq"] > seq]
            runs = [
                {
                    "id": r["id"],
                    "name": r["name"],
                    "start": r["start"],
                    "status": r["status"],
                    "result": r["result"],
                }
                for r in self._runs
                if r["_updated"] > seq
            ]
            return {"lines": lines, "runs": runs, "last": self._seq}


class PluginApi:
    """暴露给前端 window.pywebview.api / useBridge() 的业务方法集合。"""

    def __init__(self) -> None:
        self._log = SimpleRunLog()
        self._log.append("info", "插件后台服务已启动，等待页面指令。")

    def ping(self, name: str = "世界") -> dict[str, Any]:
        """连通性自检示例。"""
        return {
            "ok": True,
            "message": f"你好，{name}！来自 Python RPC Sidecar。",
            "pid": os.getpid(),
            "time": datetime.now().strftime("%H:%M:%S"),
        }

    def run_demo_task(
        self,
        task_name: str = "示例批处理任务",
        should_fail: bool = False,
    ) -> dict[str, Any]:
        """启动一个后台演示任务，向 RunLogViewer 推送增量日志。"""
        run_id = self._log.start_run(task_name)
        self._log.append("info", f"开始执行「{task_name}」…", run_id=run_id)

        def worker() -> None:
            time.sleep(0.25)
            self._log.append("info", "正在校验输入参数与本地工作目录…", run_id=run_id)
            time.sleep(0.25)
            if should_fail:
                self._log.append(
                    "error",
                    "检测到演示异常：目标表格被其他程序占用，请关闭后重试。",
                    run_id=run_id,
                )
                self._log.finish_run(run_id, "error", "写入失败")
            else:
                self._log.append("info", "已处理 3 份样例文件，全部校验通过。", run_id=run_id)
                self._log.finish_run(run_id, "ok", "处理 3 项")

        threading.Thread(target=worker, daemon=True).start()
        return {"ok": True, "run_id": run_id}

    def get_log(self, since: int = 0) -> dict[str, Any]:
        """按序号增量拉取运行日志（兼容 BridgeReply 信封格式）。"""
        return {"busy": False, "data": self._log.since(int(since or 0))}


def build_server(host: str, port: int, token: str, api: PluginApi) -> ThreadingHTTPServer:
    class RpcHandler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            # 无头 Sidecar 静默运行，避免往已关闭的 stderr 写日志
            return

        def _send_json(self, status: int, payload: dict[str, Any]) -> None:
            raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def _check_token(self) -> bool:
            if not token:
                return True
            incoming = self.headers.get(TOKEN_HEADER, "")
            if hmac.compare_digest(incoming, token):
                return True
            self._send_json(401, {"ok": False, "error": "RPC 令牌校验失败"})
            return False

        def do_GET(self) -> None:  # noqa: N802
            if not self._check_token():
                return
            if self.path == "/health":
                self._send_json(200, {"ok": True})
                return
            self._send_json(404, {"ok": False, "error": "接口不存在"})

        def do_POST(self) -> None:  # noqa: N802
            if not self._check_token():
                return
            if self.path == "/shutdown":
                self._send_json(200, {"ok": True})
                threading.Thread(target=self.server.shutdown, daemon=True).start()
                return
            if self.path != "/rpc":
                self._send_json(404, {"ok": False, "error": "接口不存在"})
                return

            try:
                length = int(self.headers.get("Content-Length", "0"))
                if length < 0 or length > MAX_BODY_BYTES:
                    self._send_json(413, {"ok": False, "error": "请求体超过大小限制（最大 1 MiB）"})
                    return
                body = json.loads(self.rfile.read(length).decode("utf-8"))
                method = body.get("method", "")
                args = body.get("args", [])
                if not isinstance(method, str) or method not in ALLOWED_METHODS:
                    raise ValueError(f"不允许调用的方法：{method}")
                fn = getattr(api, method, None)
                if not callable(fn):
                    raise ValueError(f"未找到方法：{method}")
                if not isinstance(args, list):
                    raise ValueError("args 必须为数组")
                result = fn(*args)
                self._send_json(200, {"ok": True, "result": result})
            except Exception as exc:  # noqa: BLE001
                self._send_json(200, {"ok": False, "error": str(exc)})

    return ThreadingHTTPServer((host, port), RpcHandler)


def main() -> None:
    parser = argparse.ArgumentParser(description="Tauri 工作台 React 插件模板 RPC Sidecar")
    parser.add_argument(
        "--host",
        default=os.environ.get("MSLAUNCHPAD_RPC_HOST", "127.0.0.1"),
    )
    parser.add_argument(
        "--port",
        type=int,
        default=int(os.environ.get("MSLAUNCHPAD_RPC_PORT", "0")),
    )
    args = parser.parse_args()
    token = os.environ.get("MSLAUNCHPAD_RPC_TOKEN", "")

    server = build_server(args.host, args.port, token, PluginApi())
    try:
        server.serve_forever()
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
