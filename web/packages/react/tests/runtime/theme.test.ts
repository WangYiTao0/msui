import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyThemeAttribute,
  createBridge,
  resolveTheme,
  THEME_STORAGE_KEY,
  useTheme,
  type BridgeHost,
} from "../../src/runtime";

function installMatchMedia(initialLight: boolean) {
  let matches = initialLight;
  const listeners = new Set<() => void>();
  const mq = {
    get matches() {
      return matches;
    },
    media: "(prefers-color-scheme: light)",
    addEventListener: (_type: string, cb: () => void) => {
      listeners.add(cb);
    },
    removeEventListener: (_type: string, cb: () => void) => {
      listeners.delete(cb);
    },
  };
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => mq),
  );
  return {
    setLight(next: boolean) {
      matches = next;
      for (const cb of listeners) cb();
    },
  };
}

function installMemoryStorage() {
  const store = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(window, "localStorage", {
    value: storage,
    configurable: true,
    writable: true,
  });
}

describe("theme runtime", () => {
  beforeEach(() => {
    installMemoryStorage();
    document.documentElement.removeAttribute("data-theme");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("resolves theme preference and toggles data-theme attribute correctly", () => {
    expect(resolveTheme("system", true)).toBe("light");
    expect(resolveTheme("system", false)).toBe("dark");
    expect(resolveTheme("light", false)).toBe("light");
    expect(resolveTheme("dark", true)).toBe("dark");

    applyThemeAttribute("light");
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");

    applyThemeAttribute("dark");
    expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
  });

  it("follows system color-scheme changes in real time and persists manual selection", () => {
    const media = installMatchMedia(false);

    const { result } = renderHook(() => useTheme());
    expect(result.current.preference).toBe("system");
    expect(result.current.effectiveTheme).toBe("dark");
    expect(document.documentElement.hasAttribute("data-theme")).toBe(false);

    act(() => {
      media.setLight(true);
    });
    expect(result.current.effectiveTheme).toBe("light");
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");

    act(() => {
      result.current.toggleTheme();
    });
    expect(result.current.preference).toBe("dark");
    expect(result.current.effectiveTheme).toBe("dark");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
  });

  it("waits for bridge settings_view before applying attribute and deduplicates theme_changed", async () => {
    installMatchMedia(true);

    let resolveSettings!: (val: unknown) => void;
    const settingsPromise = new Promise((resolve) => {
      resolveSettings = resolve;
    });
    const themeChangedCalls: string[] = [];

    const host = new EventTarget() as BridgeHost;
    host.__TAURI__ = {
      core: {
        invoke: vi.fn().mockImplementation((_cmd: string, payload: { method: string; args: unknown[] }) => {
          if (payload.method === "settings_view") return settingsPromise;
          if (payload.method === "theme_changed") {
            themeChangedCalls.push(String(payload.args[0]));
            return Promise.resolve({ ok: true });
          }
          return Promise.resolve(null);
        }),
      },
    };
    const bridge = createBridge({ host });

    const { result } = renderHook(() => useTheme({ bridge }));

    // settings_view 返回前不抢跑改 DOM，也不上报 theme_changed
    expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
    expect(themeChangedCalls).toEqual([]);

    await act(async () => {
      resolveSettings({ busy: false, data: { theme: "light" } });
      await settingsPromise;
    });

    await waitFor(() => {
      expect(result.current.preference).toBe("light");
      expect(document.documentElement.getAttribute("data-theme")).toBe("light");
      expect(themeChangedCalls).toEqual(["light"]);
    });

    // 切回 system（系统本来就是 light）——生效主题未变化，不重复上报 theme_changed
    act(() => {
      result.current.setPreference("system");
    });
    expect(result.current.effectiveTheme).toBe("light");
    expect(themeChangedCalls).toEqual(["light"]);

    // 切到 dark——生效主题变化，上报一次
    act(() => {
      result.current.setPreference("dark");
    });
    await waitFor(() => {
      expect(themeChangedCalls).toEqual(["light", "dark"]);
    });
  });
});
