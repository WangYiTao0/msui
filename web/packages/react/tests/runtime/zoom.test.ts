import { createElement } from "react";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyZoom,
  clampZoom,
  createBridge,
  MsuiProvider,
  useMsuiZoom,
  useZoom,
  ZOOM_DEFAULT,
  ZOOM_MAX,
  ZOOM_MIN,
  ZOOM_STORAGE_KEY,
  type BridgeHost,
} from "../../src/runtime";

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

describe("zoom runtime", () => {
  beforeEach(() => {
    installMemoryStorage();
    document.documentElement.style.zoom = "";
    delete document.documentElement.dataset.zoom;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("clamps zoom within 75-150 and applies documentElement style + dataset", () => {
    expect(ZOOM_MIN).toBe(75);
    expect(ZOOM_MAX).toBe(150);
    expect(clampZoom(50)).toBe(75);
    expect(clampZoom(200)).toBe(150);
    expect(clampZoom(114.6)).toBe(115);
    expect(clampZoom(Number.NaN)).toBe(ZOOM_DEFAULT);

    const applied = applyZoom(120);
    expect(applied).toBe(120);
    expect(document.documentElement.style.zoom).toBe("1.2");
    expect(document.documentElement.dataset.zoom).toBe("120");
  });

  it("responds to Ctrl+= / Ctrl+- / Ctrl+0 shortcuts and persists to localStorage", () => {
    const { result } = renderHook(() => useZoom());
    expect(result.current.percent).toBe(100);
    expect(result.current.isDefault).toBe(true);

    act(() => {
      fireEvent.keyDown(document, { key: "=", ctrlKey: true });
    });
    expect(result.current.percent).toBe(110);
    expect(result.current.toastVisible).toBe(true);
    expect(window.localStorage.getItem(ZOOM_STORAGE_KEY)).toBe("110");

    act(() => {
      fireEvent.keyDown(document, { key: "-", ctrlKey: true });
    });
    expect(result.current.percent).toBe(100);

    act(() => {
      fireEvent.keyDown(document, { key: "-", ctrlKey: true });
    });
    expect(result.current.percent).toBe(90);

    act(() => {
      fireEvent.keyDown(document, { key: "0", ctrlKey: true });
    });
    expect(result.current.percent).toBe(100);
    expect(result.current.isDefault).toBe(true);
  });

  it("syncs with bridge ui_zoom / ui_zoom_set and renders zoom toast inside MsuiProvider", async () => {
    const zoomSetCalls: number[] = [];
    const host = new EventTarget() as BridgeHost;
    host.__TAURI__ = {
      core: {
        invoke: vi.fn().mockImplementation((_cmd: string, payload: { method: string; args: unknown[] }) => {
          if (payload.method === "ui_zoom") return Promise.resolve({ busy: false, data: 120 });
          if (payload.method === "ui_zoom_set") {
            zoomSetCalls.push(Number(payload.args[0]));
            return Promise.resolve({ busy: false, data: null });
          }
          if (payload.method === "settings_view") return Promise.resolve({ busy: false, data: { theme: "dark" } });
          return Promise.resolve({ busy: false, data: null });
        }),
      },
    };
    const bridge = createBridge({ host });

    function Probe() {
      const zoom = useMsuiZoom();
      return createElement(
        "button",
        { type: "button", onClick: () => zoom.zoomIn({ showToast: true }) },
        `当前 ${zoom.percent}%`,
      );
    }

    render(createElement(MsuiProvider, { bridge }, createElement(Probe)));

    await waitFor(() => {
      expect(screen.getByRole("button")).toHaveTextContent("当前 120%");
    });

    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByRole("button")).toHaveTextContent("当前 130%");
    expect(screen.getByRole("status")).toHaveTextContent("130%");

    await waitFor(() => {
      expect(zoomSetCalls).toContain(130);
    });
  });
});
