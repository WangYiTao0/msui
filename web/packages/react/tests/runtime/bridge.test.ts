import { createElement } from "react";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BRIDGE_TIMEOUT_MESSAGE,
  BridgeMockError,
  BridgeProvider,
  BridgeTimeoutError,
  createBridge,
  formatUserError,
  GENERIC_ERROR_MESSAGE,
  unwrapBridgeReply,
  useBridge,
  type BridgeHost,
} from "../../src/runtime";

function createFakeHost(): BridgeHost {
  return new EventTarget() as BridgeHost;
}

describe("bridge runtime", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("detects tauri mode and invokes bridge_call", async () => {
    const host = createFakeHost();
    const invoke = vi.fn().mockResolvedValue({ ok: true, value: 42 });
    host.__TAURI__ = { core: { invoke } };

    const bridge = createBridge({ host });
    expect(bridge.mode).toBe("tauri");
    expect(bridge.isReady()).toBe(true);

    const res = await bridge.call<{ ok: boolean; value: number }>("ping", "hello", 1);
    expect(res).toEqual({ ok: true, value: 42 });
    expect(invoke).toHaveBeenCalledWith("bridge_call", {
      method: "ping",
      args: ["hello", 1],
    });
  });

  it("detects pywebview mode and waits for pywebviewready before calling api", async () => {
    const host = createFakeHost();
    host.pywebview = { api: {} };

    const bridge = createBridge({ host });
    expect(bridge.mode).toBe("pywebview");
    expect(bridge.isReady()).toBe(false);

    const pending = bridge.call<string>("greet", "世界");

    const greet = vi.fn().mockResolvedValue("你好，世界");
    host.pywebview = { api: { greet } };
    host.dispatchEvent(new Event("pywebviewready"));

    expect(bridge.isReady()).toBe(true);
    await expect(pending).resolves.toBe("你好，世界");
    expect(greet).toHaveBeenCalledWith("世界");
  });

  it("prefers pywebview proxy in Tauri plugin sub-windows when __workbench_proxy__ is present", async () => {
    const host = createFakeHost();
    const tauriInvoke = vi.fn().mockResolvedValue("from-shell");
    host.__TAURI__ = { core: { invoke: tauriInvoke } };

    const pluginPing = vi.fn().mockResolvedValue("from-plugin-rpc");
    const proxyApi = new Proxy(
      {},
      {
        get(_target, prop) {
          if (prop === "ping") return pluginPing;
          return undefined;
        },
        ownKeys() {
          return ["__workbench_proxy__"];
        },
        getOwnPropertyDescriptor() {
          return { enumerable: true, configurable: true, value: () => {} };
        },
      },
    ) as Record<string, (...args: unknown[]) => unknown>;
    host.pywebview = { api: proxyApi };

    const bridge = createBridge({ host });
    expect(bridge.mode).toBe("pywebview");
    await expect(bridge.call("ping", 123)).resolves.toBe("from-plugin-rpc");
    expect(pluginPing).toHaveBeenCalledWith(123);
    expect(tauriInvoke).not.toHaveBeenCalled();
  });

  it("uses mockHandlers in mock mode and rejects with friendly Chinese error when missing", async () => {
    const host = createFakeHost();
    const bridge = createBridge({
      host,
      mockHandlers: {
        ping: (name) => `pong:${String(name)}`,
      },
    });

    expect(bridge.mode).toBe("mock");
    expect(bridge.isReady()).toBe(true);
    await expect(bridge.call("ping", "demo")).resolves.toBe("pong:demo");

    await expect(bridge.call("unknown_api")).rejects.toThrow(BridgeMockError);
    await expect(bridge.call("unknown_api")).rejects.toThrow("浏览器预览模式");
  });

  it("deduplicates concurrent inflight calls with identical method and args", async () => {
    const host = createFakeHost();
    const resolvers: Array<(val: string) => void> = [];
    const invoke = vi.fn().mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          resolvers.push(resolve);
        }),
    );
    host.__TAURI__ = { core: { invoke } };

    const bridge = createBridge({ host });
    const p1 = bridge.call<string>("load_list", { page: 1 });
    const p2 = bridge.call<string>("load_list", { page: 1 });
    const p3 = bridge.call<string>("load_list", { page: 2 });

    expect(p1).toBe(p2);
    expect(p1).not.toBe(p3);
    expect(invoke).toHaveBeenCalledTimes(2);

    resolvers[0]("done-1");
    resolvers[1]("done-2");
    await expect(p1).resolves.toBe("done-1");
    await expect(p2).resolves.toBe("done-1");
    await expect(p3).resolves.toBe("done-2");

    // 完成后再次调用不再复用旧 Promise
    const p4 = bridge.call<string>("load_list", { page: 1 });
    expect(p4).not.toBe(p1);
    expect(invoke).toHaveBeenCalledTimes(3);
    resolvers[2]("done-3");
    await expect(p4).resolves.toBe("done-3");
  });

  it("rejects with BridgeTimeoutError on timeout and formats user-friendly Chinese messages", async () => {
    vi.useFakeTimers();
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const host = createFakeHost();
    host.__TAURI__ = {
      core: {
        invoke: vi.fn().mockImplementation(() => new Promise(() => {})),
      },
    };

    const bridge = createBridge({ host, defaultTimeoutMs: 500 });
    const promise = bridge.call("slow_op");

    vi.advanceTimersByTime(500);
    await expect(promise).rejects.toBeInstanceOf(BridgeTimeoutError);

    const err = await promise.catch((e: unknown) => e);
    expect(formatUserError(err)).toBe(BRIDGE_TIMEOUT_MESSAGE);
    expect(formatUserError(err, undefined, "自定义超时提示")).toBe("自定义超时提示");
    expect(formatUserError(new Error("ECONNREFUSED"))).toBe(GENERIC_ERROR_MESSAGE);
    expect(formatUserError(new BridgeMockError("demo"))).toContain("浏览器预览模式");
    expect(consoleSpy).toHaveBeenCalled();
  });

  it("unwraps Python Serializer BridgeReply envelopes cleanly", () => {
    expect(unwrapBridgeReply({ busy: true, data: { x: 1 } })).toBeNull();
    expect(unwrapBridgeReply({ busy: false, data: { x: 1 } })).toEqual({ x: 1 });
    expect(unwrapBridgeReply({ busy: false, data: null })).toBeNull();
    expect(unwrapBridgeReply({ plain: "raw" })).toEqual({ plain: "raw" });
    expect(unwrapBridgeReply(null)).toBeNull();
    expect(() =>
      unwrapBridgeReply({ busy: false, data: null, error: "文件被占用" }),
    ).toThrow("文件被占用");
  });

  it("provides bridge via BridgeProvider and useBridge", () => {
    const customBridge = createBridge({
      host: createFakeHost(),
      mockHandlers: { ping: () => "ok" },
    });

    function Probe() {
      const b = useBridge();
      return createElement("span", { "data-testid": "mode" }, b.mode);
    }

    render(
      createElement(BridgeProvider, { bridge: customBridge }, createElement(Probe)),
    );
    expect(screen.getByTestId("mode")).toHaveTextContent("mock");
  });
});
