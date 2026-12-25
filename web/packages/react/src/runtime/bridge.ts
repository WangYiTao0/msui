import {
  createContext,
  createElement,
  useContext,
  useMemo,
  type ReactNode,
} from "react";
import type { BridgeCallOptions, BridgeClient, BridgeReply } from "../types";

export type ApiMethod = (...args: unknown[]) => unknown | Promise<unknown>;

export interface TauriCore {
  invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
}

export interface BridgeHost extends EventTarget {
  pywebview?: { api?: Record<string, ApiMethod> };
  __TAURI__?: { core?: TauriCore };
}

export type MockHandler = (...args: unknown[]) => unknown | Promise<unknown>;

export interface CreateBridgeOptions {
  host?: BridgeHost;
  defaultTimeoutMs?: number;
  mockHandlers?: Record<string, MockHandler>;
}

export const DEFAULT_TIMEOUT_MS = 15_000;
export const BRIDGE_TIMEOUT_MESSAGE =
  "程序响应超时，请稍后重试；若反复出现，请导出诊断日志发给维护人。";
export const GENERIC_ERROR_MESSAGE =
  "操作暂时没能完成，请稍后重试；若反复出现，请导出诊断日志发给维护人。";

export class BridgeTimeoutError extends Error {
  readonly method: string;
  readonly timeoutMs: number;

  constructor(method: string, timeoutMs: number) {
    super(BRIDGE_TIMEOUT_MESSAGE);
    this.name = "BridgeTimeoutError";
    this.method = method;
    this.timeoutMs = timeoutMs;
  }
}

export class BridgeMockError extends Error {
  readonly method: string;

  constructor(method: string) {
    super(
      `当前处于浏览器预览模式，未提供「${method}」的模拟处理函数；请在桌面端运行或为 createBridge 传入 mockHandlers。`,
    );
    this.name = "BridgeMockError";
    this.method = method;
  }
}

/** 判断值是否符合 Python Serializer 返回的 `{ busy, data, error? }` 信封格式。 */
export function isBridgeReply<T = unknown>(value: unknown): value is BridgeReply<T> {
  return (
    typeof value === "object" &&
    value !== null &&
    "busy" in value &&
    typeof (value as { busy?: unknown }).busy === "boolean"
  );
}

/**
 * 解包 Python Serializer `{ busy, data, error? }` 应答信封：
 * - `busy: true` 返回 `null`（表示上一轮尚未完成，由调用方决定跳过或重试）；
 * - `error` 非空时抛出对应错误；
 * - 非信封数据原样返回。
 */
export function unwrapBridgeReply<T = unknown>(reply: unknown): T | null {
  if (reply == null) return null;
  if (isBridgeReply<T>(reply)) {
    if (reply.busy) return null;
    if (typeof reply.error === "string" && reply.error.trim().length > 0) {
      throw new Error(reply.error);
    }
    return reply.data ?? null;
  }
  return reply as T;
}

/** 把桥底层技术异常转为面向业务同事的白话中文提示，原始异常记入 console.error。 */
export function formatUserError(
  err: unknown,
  fallback: string = GENERIC_ERROR_MESSAGE,
  timeoutFallback?: string,
): string {
  if (err instanceof BridgeTimeoutError) {
    console.error(`[bridge timeout] method=${err.method} timeoutMs=${err.timeoutMs}`, err);
    return timeoutFallback ?? err.message;
  }
  if (err instanceof BridgeMockError) {
    console.error(`[bridge mock] method=${err.method}`, err);
    return err.message;
  }
  console.error("[bridge error]", err);
  return fallback;
}

function isWorkbenchProxyApi(api: Record<string, ApiMethod> | undefined): boolean {
  if (!api) return false;
  try {
    return Object.keys(api).includes("__workbench_proxy__");
  } catch {
    return false;
  }
}

function tauriInvoke(host: BridgeHost | undefined): TauriCore["invoke"] | undefined {
  const invoke = host?.__TAURI__?.core?.invoke;
  return typeof invoke === "function" ? invoke : undefined;
}

function apiIfReady(host: BridgeHost | undefined): Record<string, ApiMethod> | undefined {
  const api = host?.pywebview?.api;
  if (!api) return undefined;
  if (isWorkbenchProxyApi(api)) return api;
  return Object.values(api).some((v) => typeof v === "function") ? api : undefined;
}

/** 识别当前宿主运行模式：Tauri 插件代理优先走 pywebview，其次 Tauri 主壳、传统 pywebview，最终降级为 mock。 */
export function detectBridgeMode(host?: BridgeHost): BridgeClient["mode"] {
  if (!host) return "mock";
  if (isWorkbenchProxyApi(host.pywebview?.api)) return "pywebview";
  if (tauriInvoke(host)) return "tauri";
  if (host.pywebview !== undefined) return "pywebview";
  return "mock";
}

function whenPywebviewReady(
  host: BridgeHost,
  signal?: AbortSignal,
): Promise<Record<string, ApiMethod>> {
  const existing = apiIfReady(host);
  if (existing) return Promise.resolve(existing);

  return new Promise((resolve, reject) => {
    const cleanup = () => {
      host.removeEventListener("pywebviewready", onReady);
      signal?.removeEventListener("abort", onAbort);
    };
    const onReady = () => {
      const ready = apiIfReady(host);
      if (!ready) return;
      cleanup();
      resolve(ready);
    };
    const onAbort = () => {
      cleanup();
      reject(new Error("pywebview ready wait aborted"));
    };
    if (signal?.aborted) {
      onAbort();
      return;
    }
    host.addEventListener("pywebviewready", onReady);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function makeInflightKey(method: string, args: unknown[]): string {
  try {
    return JSON.stringify([method, args]);
  } catch {
    return `${method}::${Date.now()}::${Math.random()}`;
  }
}

function defaultHost(): BridgeHost | undefined {
  return typeof window !== "undefined" ? (window as unknown as BridgeHost) : undefined;
}

export function createBridge(options: CreateBridgeOptions = {}): BridgeClient {
  const host = options.host ?? defaultHost();
  const defaultTimeoutMs = options.defaultTimeoutMs ?? DEFAULT_TIMEOUT_MS;
  const mockHandlers = options.mockHandlers;
  const inflight = new Map<string, Promise<unknown>>();

  function dispatchCall(
    method: string,
    args: unknown[],
    signal?: AbortSignal,
  ): Promise<unknown> {
    const mode = detectBridgeMode(host);
    if (mode === "tauri" && host) {
      const invoke = tauriInvoke(host);
      if (invoke) {
        return invoke("bridge_call", { method, args });
      }
    }
    if (mode === "pywebview" && host) {
      return whenPywebviewReady(host, signal).then((api) => {
        const fn = api[method];
        if (typeof fn !== "function") {
          throw new Error(`未找到桥接方法「${method}」`);
        }
        return fn.apply(api, args);
      });
    }
    const handler = mockHandlers?.[method];
    if (typeof handler === "function") {
      return Promise.resolve().then(() => handler(...args));
    }
    return Promise.reject(new BridgeMockError(method));
  }

  function callWith<T = unknown>(
    callOptions: BridgeCallOptions,
    method: string,
    ...args: unknown[]
  ): Promise<T> {
    const timeoutMs = callOptions.timeoutMs ?? defaultTimeoutMs;
    const key = makeInflightKey(method, args);
    const existing = inflight.get(key);
    if (existing) return existing as Promise<T>;

    const controller = typeof AbortController !== "undefined" ? new AbortController() : undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const timeout = new Promise<never>((_, reject) => {
      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          controller?.abort();
          reject(new BridgeTimeoutError(method, timeoutMs));
        }, timeoutMs);
      }
    });

    const result = Promise.race([
      dispatchCall(method, args, controller?.signal),
      timeout,
    ]).finally(() => {
      if (timer !== undefined) clearTimeout(timer);
      inflight.delete(key);
    }) as Promise<T>;

    inflight.set(key, result);
    return result;
  }

  function call<T = unknown>(method: string, ...args: unknown[]): Promise<T> {
    return callWith<T>({ timeoutMs: defaultTimeoutMs }, method, ...args);
  }

  function isReady(): boolean {
    const mode = detectBridgeMode(host);
    if (mode === "tauri") return true;
    if (mode === "pywebview") return Boolean(apiIfReady(host));
    return true;
  }

  return {
    call,
    callWith,
    isReady,
    get mode(): BridgeClient["mode"] {
      return detectBridgeMode(host);
    },
  };
}

let fallbackBridge: BridgeClient | null = null;

function getFallbackBridge(): BridgeClient {
  if (!fallbackBridge) {
    fallbackBridge = createBridge();
  }
  return fallbackBridge;
}

const BridgeContext = createContext<BridgeClient | null>(null);

export interface BridgeProviderProps {
  bridge?: BridgeClient;
  options?: CreateBridgeOptions;
  children?: ReactNode;
}

export function BridgeProvider({ bridge, options, children }: BridgeProviderProps) {
  const client = useMemo(
    () => bridge ?? createBridge(options),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bridge, options?.host, options?.defaultTimeoutMs, options?.mockHandlers],
  );
  return createElement(BridgeContext.Provider, { value: client }, children);
}

export function useBridge(): BridgeClient {
  return useContext(BridgeContext) ?? getFallbackBridge();
}
