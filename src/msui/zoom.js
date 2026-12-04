/*
 * 整页缩放助手（opt-in）。由 copy_assets 每次启动落进页面目录、不入仓。
 *
 * 提供轻量全局对象 `window.msuiZoom`：
 *   - `apply(percent)`：校验有限正数后施加 `document.documentElement.style.zoom` 与 `dataset.zoom`；
 *   - `clamp(percent, min, max)`：按上下限夹紧百分比（非有限数值回退 `100`）；
 *   - `bindShortcuts({ getCurrent, onTemp, onReset, min, max, step })`：接管
 *     Windows 习惯的 Ctrl + +/-、Ctrl + 0 与 Ctrl + 滚轮（120ms 防抖），返回解绑函数。
 */
(function () {
  "use strict";

  function isFiniteNum(v) {
    return typeof v === "number" && Number.isFinite(v);
  }

  function clamp(percent, min, max) {
    var lo = isFiniteNum(min) ? min : 60;
    var hi = isFiniteNum(max) ? max : 130;
    if (!isFiniteNum(percent)) return Math.min(hi, Math.max(lo, 100));
    return Math.min(hi, Math.max(lo, percent));
  }

  function apply(percent) {
    if (!isFiniteNum(percent) || percent <= 0) return false;
    var root = document.documentElement;
    root.style.zoom = String(percent / 100);
    root.dataset.zoom = String(percent);
    return true;
  }

  function bindShortcuts(opts) {
    var cfg = opts || {};
    var step = isFiniteNum(cfg.step) && cfg.step > 0 ? cfg.step : 10;
    var lastWheel = -1e9;

    function stepBy(dir) {
      if (typeof cfg.getCurrent !== "function") return false;
      var cur = cfg.getCurrent();
      if (!isFiniteNum(cur)) return false;
      var next = clamp(cur + dir * step, cfg.min, cfg.max);
      if (typeof cfg.onTemp === "function") cfg.onTemp(next);
      else apply(next);
      return true;
    }

    function onKeyDown(e) {
      if (!e.ctrlKey || e.altKey || e.metaKey) return;
      var handled = false;
      if (e.key === "+" || e.key === "=" || e.code === "NumpadAdd") handled = stepBy(1);
      else if (e.key === "-" || e.key === "_" || e.code === "NumpadSubtract") handled = stepBy(-1);
      else if ((e.key === "0" || e.code === "Numpad0") && typeof cfg.onReset === "function") {
        cfg.onReset();
        handled = true;
      }
      if (handled) e.preventDefault();
    }

    function onWheel(e) {
      if (!e.ctrlKey || typeof cfg.getCurrent !== "function") return;
      e.preventDefault();
      var now = isFiniteNum(e.timeStamp) ? e.timeStamp : Date.now();
      if (!e.deltaY || now - lastWheel < 120) return;
      lastWheel = now;
      stepBy(e.deltaY < 0 ? 1 : -1);
    }

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("wheel", onWheel, { passive: false });
    return function unbind() {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("wheel", onWheel);
    };
  }

  window.msuiZoom = {
    apply: apply,
    clamp: clamp,
    bindShortcuts: bindShortcuts,
  };
})();
