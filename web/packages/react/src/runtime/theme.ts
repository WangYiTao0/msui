import { useCallback, useEffect, useRef, useState } from "react";
import type { BridgeClient, EffectiveTheme, ThemePreference } from "../types";
import { unwrapBridgeReply } from "./bridge";

export const THEME_STORAGE_KEY = "msui.theme";

export interface ThemeMediaQuery {
  matches: boolean;
  addEventListener(type: "change", cb: () => void): void;
  removeEventListener(type: "change", cb: () => void): void;
}

export interface UseThemeOptions {
  bridge?: BridgeClient;
  storageKey?: string;
  defaultPreference?: ThemePreference;
}

export interface ThemeState {
  preference: ThemePreference;
  effectiveTheme: EffectiveTheme;
  setPreference: (next: ThemePreference) => void;
  toggleTheme: () => void;
}

function parsePreference(raw: unknown): ThemePreference | null {
  return raw === "system" || raw === "light" || raw === "dark" ? raw : null;
}

export function resolveTheme(
  preference: ThemePreference,
  systemLight: boolean,
): EffectiveTheme {
  return preference === "system" ? (systemLight ? "light" : "dark") : preference;
}

export function applyThemeAttribute(effective: EffectiveTheme): void {
  if (typeof document === "undefined") return;
  if (effective === "light") {
    document.documentElement.setAttribute("data-theme", "light");
  } else {
    document.documentElement.removeAttribute("data-theme");
  }
}

export function readStoredTheme(storageKey: string = THEME_STORAGE_KEY): ThemePreference | null {
  if (typeof window === "undefined") return null;
  try {
    return parsePreference(window.localStorage.getItem(storageKey));
  } catch {
    return null;
  }
}

export function writeStoredTheme(
  preference: ThemePreference,
  storageKey: string = THEME_STORAGE_KEY,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey, preference);
  } catch {
    // 存储受限时静默降级，不阻断主题切换
  }
}

function getSystemLightQuery(): ThemeMediaQuery | undefined {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return undefined;
  }
  return window.matchMedia("(prefers-color-scheme: light)") as unknown as ThemeMediaQuery;
}

export function useTheme(options: UseThemeOptions = {}): ThemeState {
  const {
    bridge,
    storageKey = THEME_STORAGE_KEY,
    defaultPreference = "system",
  } = options;

  // 有桥接时初值为 null，等 settings_view 读回后再施加属性与上报，防止启动抢跑闪色
  const [loadedPreference, setLoadedPreference] = useState<ThemePreference | null>(() =>
    bridge ? null : (readStoredTheme(storageKey) ?? defaultPreference),
  );
  const [systemLight, setSystemLight] = useState<boolean>(
    () => getSystemLightQuery()?.matches ?? false,
  );

  const userTouchedRef = useRef(false);
  const lastReportedRef = useRef<EffectiveTheme | null>(null);

  // 监听系统深浅切换
  useEffect(() => {
    const mq = getSystemLightQuery();
    if (!mq) return;
    setSystemLight(mq.matches);
    const onChange = () => setSystemLight(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // 有桥接时从壳层读取持久化偏好
  useEffect(() => {
    if (!bridge) return;
    let alive = true;
    const fallback = readStoredTheme(storageKey) ?? defaultPreference;
    Promise.resolve()
      .then(() => bridge.call("settings_view"))
      .then((reply) => {
        if (!alive || userTouchedRef.current) return;
        const data = unwrapBridgeReply<{ theme?: unknown }>(reply);
        const parsed = parsePreference(data?.theme);
        setLoadedPreference(parsed ?? fallback);
      })
      .catch(() => {
        if (!alive || userTouchedRef.current) return;
        setLoadedPreference(fallback);
      });
    return () => {
      alive = false;
    };
  }, [bridge, storageKey, defaultPreference]);

  const preference = loadedPreference ?? defaultPreference;
  const effectiveTheme = resolveTheme(preference, systemLight);

  // 仅在偏好就绪后同步 DOM 属性，并去重向壳层上报生效主题
  useEffect(() => {
    if (loadedPreference === null) return;
    applyThemeAttribute(effectiveTheme);
    if (bridge && effectiveTheme !== lastReportedRef.current) {
      lastReportedRef.current = effectiveTheme;
      Promise.resolve()
        .then(() => bridge.call("theme_changed", effectiveTheme))
        .catch(() => {});
    }
  }, [bridge, loadedPreference, effectiveTheme]);

  const setPreference = useCallback(
    (next: ThemePreference) => {
      userTouchedRef.current = true;
      writeStoredTheme(next, storageKey);
      setLoadedPreference(next);
    },
    [storageKey],
  );

  const toggleTheme = useCallback(() => {
    const next: ThemePreference = effectiveTheme === "light" ? "dark" : "light";
    setPreference(next);
  }, [effectiveTheme, setPreference]);

  return {
    preference,
    effectiveTheme,
    setPreference,
    toggleTheme,
  };
}
