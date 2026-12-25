import { createContext, useContext, type ReactNode } from "react";
import type { BridgeClient } from "../types";
import { BridgeProvider, useBridge, type CreateBridgeOptions } from "./bridge";
import { useTheme, type ThemeState, type UseThemeOptions } from "./theme";
import { useZoom, type UseZoomOptions, type ZoomState } from "./zoom";

const ThemeContext = createContext<ThemeState | null>(null);
const ZoomContext = createContext<ZoomState | null>(null);

export interface MsuiProviderProps {
  bridge?: BridgeClient;
  bridgeOptions?: CreateBridgeOptions;
  themeOptions?: Omit<UseThemeOptions, "bridge">;
  zoomOptions?: Omit<UseZoomOptions, "bridge">;
  /** 是否在缩放快捷键触发时于右下角渲染轻量百分比浮标（默认 true） */
  showZoomToast?: boolean;
  /** 是否把桥接接入主题同步（默认：仅显式传入 bridge 时启用） */
  syncThemeWithBridge?: boolean;
  /** 是否把桥接接入缩放同步（默认：仅显式传入 bridge 时启用） */
  syncZoomWithBridge?: boolean;
  children?: ReactNode;
}

interface MsuiShellInnerProps {
  themeOptions?: Omit<UseThemeOptions, "bridge">;
  zoomOptions?: Omit<UseZoomOptions, "bridge">;
  showZoomToast: boolean;
  syncThemeWithBridge: boolean;
  syncZoomWithBridge: boolean;
  children: ReactNode;
}

function MsuiShellInner({
  themeOptions,
  zoomOptions,
  showZoomToast,
  syncThemeWithBridge,
  syncZoomWithBridge,
  children,
}: MsuiShellInnerProps) {
  const bridge = useBridge();
  const theme = useTheme({
    ...themeOptions,
    bridge: syncThemeWithBridge ? bridge : undefined,
  });
  const zoom = useZoom({
    ...zoomOptions,
    bridge: syncZoomWithBridge ? bridge : undefined,
  });

  return (
    <ThemeContext.Provider value={theme}>
      <ZoomContext.Provider value={zoom}>
        {children}
        {showZoomToast && zoom.toastVisible ? (
          <div
            role="status"
            aria-live="polite"
            data-msui-zoom-toast=""
            className="pointer-events-none fixed right-4 bottom-4 z-50 rounded-md border border-border bg-card px-2.5 py-1 font-mono text-xs font-medium text-text msui-surface-card"
          >
            {zoom.percent}%
          </div>
        ) : null}
      </ZoomContext.Provider>
    </ThemeContext.Provider>
  );
}

export function MsuiProvider({
  bridge,
  bridgeOptions,
  themeOptions,
  zoomOptions,
  showZoomToast = true,
  syncThemeWithBridge,
  syncZoomWithBridge,
  children,
}: MsuiProviderProps) {
  const defaultSync = Boolean(bridge);
  return (
    <BridgeProvider bridge={bridge} options={bridgeOptions}>
      <MsuiShellInner
        themeOptions={themeOptions}
        zoomOptions={zoomOptions}
        showZoomToast={showZoomToast}
        syncThemeWithBridge={syncThemeWithBridge ?? defaultSync}
        syncZoomWithBridge={syncZoomWithBridge ?? defaultSync}
      >
        {children}
      </MsuiShellInner>
    </BridgeProvider>
  );
}

export function useMsuiTheme(): ThemeState {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useMsuiTheme 必须在 <MsuiProvider> 内部使用");
  }
  return ctx;
}

export function useMsuiZoom(): ZoomState {
  const ctx = useContext(ZoomContext);
  if (!ctx) {
    throw new Error("useMsuiZoom 必须在 <MsuiProvider> 内部使用");
  }
  return ctx;
}
