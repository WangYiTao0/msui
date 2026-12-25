import { useCallback, useEffect, useRef, useState } from "react";
import type { BridgeClient } from "../types";
import { unwrapBridgeReply } from "./bridge";

export const ZOOM_MIN = 75;
export const ZOOM_MAX = 150;
export const ZOOM_STEP = 10;
export const ZOOM_DEFAULT = 100;
export const ZOOM_PRESETS = [75, 80, 90, 100, 110, 120, 130, 140, 150] as const;
export const ZOOM_STORAGE_KEY = "msui.ui_zoom";
export const WHEEL_DEBOUNCE_MS = 120;
const DEFAULT_TOAST_MS = 1500;

export interface ZoomActionOptions {
  showToast?: boolean;
}

export interface UseZoomOptions {
  bridge?: BridgeClient;
  storageKey?: string;
  toastDurationMs?: number;
}

export interface ZoomState {
  percent: number;
  isDefault: boolean;
  canZoomIn: boolean;
  canZoomOut: boolean;
  toastVisible: boolean;
  setZoom: (next: number, opts?: ZoomActionOptions) => void;
  zoomIn: (opts?: ZoomActionOptions) => void;
  zoomOut: (opts?: ZoomActionOptions) => void;
  resetZoom: (opts?: ZoomActionOptions) => void;
}

export function clampZoom(
  percent: number,
  min: number = ZOOM_MIN,
  max: number = ZOOM_MAX,
): number {
  const lo = Number.isFinite(min) ? min : ZOOM_MIN;
  const hi = Number.isFinite(max) ? max : ZOOM_MAX;
  if (typeof percent !== "number" || !Number.isFinite(percent)) {
    return Math.min(hi, Math.max(lo, ZOOM_DEFAULT));
  }
  return Math.min(hi, Math.max(lo, Math.round(percent)));
}

export function applyZoom(percent: number): number {
  const clamped = clampZoom(percent);
  if (typeof document !== "undefined") {
    const root = document.documentElement;
    root.style.zoom = String(clamped / 100);
    root.dataset.zoom = String(clamped);
  }
  return clamped;
}

export function readStoredZoom(storageKey: string = ZOOM_STORAGE_KEY): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return null;
    return clampZoom(parsed);
  } catch {
    return null;
  }
}

export function writeStoredZoom(
  percent: number,
  storageKey: string = ZOOM_STORAGE_KEY,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey, String(clampZoom(percent)));
  } catch {
    // 隐私模式或受限宿主里不可写时静默降级
  }
}

export function useZoom(options: UseZoomOptions = {}): ZoomState {
  const {
    bridge,
    storageKey = ZOOM_STORAGE_KEY,
    toastDurationMs = DEFAULT_TOAST_MS,
  } = options;

  const [percent, setPercent] = useState<number>(
    () => readStoredZoom(storageKey) ?? ZOOM_DEFAULT,
  );
  const [toastVisible, setToastVisible] = useState(false);

  const percentRef = useRef(percent);
  percentRef.current = percent;
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const userTouchedRef = useRef(false);

  const flashToast = useCallback(() => {
    setToastVisible(true);
    if (toastTimerRef.current !== null) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      toastTimerRef.current = null;
      setToastVisible(false);
    }, toastDurationMs);
  }, [toastDurationMs]);

  useEffect(() => {
    applyZoom(percent);
  }, [percent]);

  useEffect(
    () => () => {
      if (toastTimerRef.current !== null) clearTimeout(toastTimerRef.current);
    },
    [],
  );

  // 可选桥接读取壳层落盘缩放值
  useEffect(() => {
    if (!bridge) return;
    let alive = true;
    Promise.resolve()
      .then(() => bridge.call("ui_zoom"))
      .then((reply) => {
        if (!alive || userTouchedRef.current) return;
        const data = unwrapBridgeReply<number>(reply);
        if (typeof data !== "number" || !Number.isFinite(data)) return;
        const clamped = clampZoom(data);
        writeStoredZoom(clamped, storageKey);
        setPercent(clamped);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [bridge, storageKey]);

  const setZoom = useCallback(
    (rawNext: number, opts: ZoomActionOptions = {}) => {
      userTouchedRef.current = true;
      const next = clampZoom(rawNext);
      percentRef.current = next;
      applyZoom(next);
      writeStoredZoom(next, storageKey);
      setPercent(next);
      if (opts.showToast) flashToast();
      if (bridge) {
        Promise.resolve()
          .then(() => bridge.call("ui_zoom_set", next))
          .catch(() => {});
      }
    },
    [bridge, storageKey, flashToast],
  );

  const zoomIn = useCallback(
    (opts?: ZoomActionOptions) => setZoom(percentRef.current + ZOOM_STEP, opts),
    [setZoom],
  );

  const zoomOut = useCallback(
    (opts?: ZoomActionOptions) => setZoom(percentRef.current - ZOOM_STEP, opts),
    [setZoom],
  );

  const resetZoom = useCallback(
    (opts?: ZoomActionOptions) => setZoom(ZOOM_DEFAULT, opts),
    [setZoom],
  );

  // 监听 Ctrl/Cmd + +/-/0 与 Ctrl/Cmd + 滚轮（120ms 防抖）
  useEffect(() => {
    if (typeof document === "undefined") return;
    let lastWheel = -1e9;

    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      if (e.key === "+" || e.key === "=" || e.code === "NumpadAdd") {
        e.preventDefault();
        zoomIn({ showToast: true });
      } else if (e.key === "-" || e.key === "_" || e.code === "NumpadSubtract") {
        e.preventDefault();
        zoomOut({ showToast: true });
      } else if (e.key === "0" || e.code === "Numpad0") {
        e.preventDefault();
        resetZoom({ showToast: true });
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      e.preventDefault();
      const now =
        Number.isFinite(e.timeStamp) && e.timeStamp > 0 ? e.timeStamp : Date.now();
      if (!e.deltaY || now - lastWheel < WHEEL_DEBOUNCE_MS) return;
      lastWheel = now;
      if (e.deltaY < 0) zoomIn({ showToast: true });
      else zoomOut({ showToast: true });
    };

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("wheel", onWheel);
    };
  }, [zoomIn, zoomOut, resetZoom]);

  return {
    percent,
    isDefault: percent === ZOOM_DEFAULT,
    canZoomIn: percent < ZOOM_MAX,
    canZoomOut: percent > ZOOM_MIN,
    toastVisible,
    setZoom,
    zoomIn,
    zoomOut,
    resetZoom,
  };
}
