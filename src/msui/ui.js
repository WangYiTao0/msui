/*
 * 通用交互组件脚本（opt-in）：Toast 轻提示、Drawer 侧抽屉、Dropdown 下拉菜单。
 *
 * 零外部依赖、零构建，引入即自动绑定声明式标记，并暴露 window.msui：
 *   - msui.toast("已保存", "ok")
 *   - msui.toast({ title, desc, tone: "info"|"ok"|"warn"|"error", duration: 3500, action: { label, onClick } })
 *   - msui.openDrawer(selectorOrEl) / msui.closeDrawer(selectorOrEl)
 *   - msui.closeAllMenus()
 *
 * 声明式约定：
 *   - 侧抽屉：<button data-drawer-open="#detail"> / <button data-drawer-close>
 *   - 下拉菜单：<div class="menu" data-menu><button data-menu-trigger>…</button><div class="menu-panel" role="menu" hidden>…</div></div>
 */
(function () {
  "use strict";

  var MAX_TOASTS = 4;
  var DEFAULT_DURATION = 3500;
  var CLOSE_SVG =
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">' +
    '<path d="M4 4l8 8M12 4l-8 8"/></svg>';

  function resolveEl(target) {
    if (!target) return null;
    if (typeof target === "string") {
      try {
        return document.querySelector(target);
      } catch (_err) {
        return null;
      }
    }
    return target;
  }

  /* ---- Toast 轻提示 ---- */
  function ensureToastStack() {
    var stack = document.querySelector(".toast-stack");
    if (!stack && document.body) {
      stack = document.createElement("div");
      stack.className = "toast-stack";
      stack.setAttribute("aria-live", "polite");
      document.body.appendChild(stack);
    }
    return stack;
  }

  function toast(input, toneArg) {
    var opts =
      typeof input === "string"
        ? { title: input, tone: toneArg || "info" }
        : Object.assign({ tone: "info" }, input || {});
    var titleText = opts.title || "";
    var descText = opts.desc || "";
    var tone = opts.tone || "info";
    var duration;
    if (opts.duration === Infinity) {
      duration = 0;
    } else if (typeof opts.duration === "number" && Number.isFinite(opts.duration)) {
      duration = opts.duration;
    } else {
      duration = DEFAULT_DURATION;
    }

    var stack = ensureToastStack();
    if (!stack) return { close: function () {}, el: null };
    while (stack.children.length >= MAX_TOASTS) {
      var oldest = stack.firstElementChild;
      if (oldest && typeof oldest._msuiClose === "function") oldest._msuiClose();
      else if (oldest) oldest.remove();
    }

    var el = document.createElement("div");
    el.className = "toast" + (tone && tone !== "neutral" ? " " + tone : "");
    el.setAttribute("role", tone === "error" ? "alert" : "status");

    var dot = document.createElement("span");
    dot.className = "toast-dot";
    dot.setAttribute("aria-hidden", "true");
    el.appendChild(dot);

    var content = document.createElement("div");
    content.className = "toast-content";
    if (titleText) {
      var titleEl = document.createElement("div");
      titleEl.className = "toast-title";
      titleEl.textContent = titleText;
      content.appendChild(titleEl);
    }
    if (descText) {
      var descEl = document.createElement("div");
      descEl.className = "toast-desc";
      descEl.textContent = descText;
      content.appendChild(descEl);
    }
    el.appendChild(content);

    var closed = false;
    var timer = null;
    var remaining = duration;
    var startedAt = 0;
    var hovering = false;
    var focused = false;

    function close() {
      if (closed) return;
      closed = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      el.remove();
    }
    el._msuiClose = close;

    if (opts.action && opts.action.label) {
      var actBtn = document.createElement("button");
      actBtn.type = "button";
      actBtn.className = "toast-act";
      actBtn.textContent = opts.action.label;
      actBtn.addEventListener("click", function () {
        try {
          if (typeof opts.action.onClick === "function") opts.action.onClick();
        } finally {
          close();
        }
      });
      el.appendChild(actBtn);
    }

    var closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "icon ghost toast-close";
    closeBtn.setAttribute("aria-label", "关闭提示");
    closeBtn.innerHTML = CLOSE_SVG;
    closeBtn.addEventListener("click", close);
    el.appendChild(closeBtn);

    function startTimer() {
      if (duration <= 0 || closed || hovering || focused) return;
      if (timer) clearTimeout(timer);
      startedAt = Date.now();
      timer = setTimeout(close, remaining);
    }

    function pauseTimer() {
      if (!timer) return;
      clearTimeout(timer);
      timer = null;
      remaining = Math.max(0, remaining - (Date.now() - startedAt));
    }

    el.addEventListener("mouseenter", function () {
      hovering = true;
      pauseTimer();
    });
    el.addEventListener("mouseleave", function () {
      hovering = false;
      startTimer();
    });
    el.addEventListener("focusin", function () {
      focused = true;
      pauseTimer();
    });
    el.addEventListener("focusout", function (event) {
      if (!el.contains(event.relatedTarget)) {
        focused = false;
        startTimer();
      }
    });

    stack.appendChild(el);
    startTimer();
    return { close: close, el: el };
  }

  /* ---- Drawer 侧抽屉 ---- */
  function bindDrawerCloseReturnFocus(dlg) {
    if (dlg._msuiCloseBound) return;
    dlg._msuiCloseBound = true;
    dlg.addEventListener("close", function () {
      var ret = dlg._msuiReturnFocus;
      dlg._msuiReturnFocus = null;
      if (ret && document.contains(ret) && typeof ret.focus === "function") {
        ret.focus();
      }
    });
  }

  function openDrawer(target, returnFocusEl) {
    var dlg = resolveEl(target);
    if (!dlg || typeof dlg.showModal !== "function") return false;
    if (typeof document.contains === "function" && !document.contains(dlg)) return false;
    bindDrawerCloseReturnFocus(dlg);
    if (returnFocusEl) {
      dlg._msuiReturnFocus = returnFocusEl;
    } else if (
      !dlg.open &&
      document.activeElement &&
      document.activeElement !== document.body &&
      document.activeElement !== document.documentElement
    ) {
      dlg._msuiReturnFocus = document.activeElement;
    }
    if (!dlg.open) dlg.showModal();
    return true;
  }

  function closeDrawer(target) {
    var dlg = resolveEl(target);
    if (!dlg || typeof dlg.close !== "function") return false;
    if (dlg.open) dlg.close();
    return true;
  }

  function isOnBackdrop(dlg, clientX, clientY) {
    var rect = dlg.getBoundingClientRect();
    return (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    );
  }

  /* ---- Dropdown 下拉菜单 ---- */
  function menuItems(panel) {
    return Array.prototype.slice.call(
      panel.querySelectorAll('.menu-item:not(:disabled):not([aria-disabled="true"]):not([hidden])')
    );
  }

  function closeMenu(menu, restoreFocus) {
    if (!menu) return;
    var trigger = menu.querySelector("[data-menu-trigger]");
    var panel = menu.querySelector(".menu-panel");
    if (panel) panel.hidden = true;
    if (trigger) {
      trigger.setAttribute("aria-expanded", "false");
      if (restoreFocus) trigger.focus();
    }
  }

  function closeAllMenus(exceptMenu) {
    var panels = document.querySelectorAll("[data-menu] .menu-panel:not([hidden])");
    for (var i = 0; i < panels.length; i++) {
      var menu = panels[i].closest("[data-menu]");
      if (menu && menu !== exceptMenu) closeMenu(menu, false);
    }
  }

  function openMenu(menu, focusMode) {
    if (!menu) return;
    closeAllMenus(menu);
    var trigger = menu.querySelector("[data-menu-trigger]");
    var panel = menu.querySelector(".menu-panel");
    if (!panel) return;
    panel.hidden = false;
    if (trigger) trigger.setAttribute("aria-expanded", "true");
    if (focusMode) {
      var items = menuItems(panel);
      if (items.length) {
        items[focusMode === "last" ? items.length - 1 : 0].focus();
      }
    }
  }

  function bindGlobalEvents() {
    if (window.__msuiUiBound) return;
    window.__msuiUiBound = true;
    ensureToastStack();

    var backdropDownTarget = null;
    document.addEventListener("pointerdown", function (event) {
      if (
        event.target &&
        event.target.tagName === "DIALOG" &&
        event.target.classList &&
        event.target.classList.contains("drawer") &&
        isOnBackdrop(event.target, event.clientX, event.clientY)
      ) {
        backdropDownTarget = event.target;
      } else {
        backdropDownTarget = null;
      }
    });

    document.addEventListener("click", function (event) {
      var rawTarget = event.target;
      var target =
        rawTarget && typeof rawTarget.closest === "function"
          ? rawTarget
          : (rawTarget && rawTarget.parentElement) || null;

      // 1. 声明式打开抽屉（若位于菜单内，先收起菜单并记住触发器以备关闭后归还焦点）
      var openBtn = target ? target.closest("[data-drawer-open]") : null;
      if (openBtn) {
        event.preventDefault();
        var ownerMenu = openBtn.closest("[data-menu]");
        var returnFocus = ownerMenu ? ownerMenu.querySelector("[data-menu-trigger]") : openBtn;
        closeAllMenus(null);
        openDrawer(openBtn.getAttribute("data-drawer-open"), returnFocus);
        return;
      }

      // 2. 声明式关闭抽屉
      var closeBtn = target ? target.closest("[data-drawer-close]") : null;
      if (closeBtn) {
        var parentDlg = closeBtn.closest("dialog");
        if (parentDlg) closeDrawer(parentDlg);
        return;
      }

      // 3. 点击抽屉遮罩空白处关闭（仅当 pointerdown 与 click 均落在遮罩上，防拖选误关）
      if (
        rawTarget &&
        rawTarget === backdropDownTarget &&
        rawTarget.tagName === "DIALOG" &&
        rawTarget.classList &&
        rawTarget.classList.contains("drawer") &&
        isOnBackdrop(rawTarget, event.clientX, event.clientY)
      ) {
        backdropDownTarget = null;
        closeDrawer(rawTarget);
        return;
      }
      backdropDownTarget = null;

      // 4. 下拉菜单触发器
      var trigger = target ? target.closest("[data-menu-trigger]") : null;
      if (trigger) {
        var menu = trigger.closest("[data-menu]");
        var panel = menu && menu.querySelector(".menu-panel");
        if (panel) {
          if (panel.hidden) openMenu(menu, false);
          else closeMenu(menu, false);
        }
        return;
      }

      // 5. 点击菜单项后自动收起（键盘激活时归还焦点到触发器，鼠标点击不强加焦点环）
      var item = target ? target.closest(".menu-item") : null;
      if (item && !item.disabled && item.getAttribute("aria-disabled") !== "true") {
        var itemMenu = item.closest("[data-menu]");
        if (itemMenu) closeMenu(itemMenu, event.detail === 0);
        return;
      }

      // 6. 点击菜单外区域关闭全部菜单
      if (!target || !target.closest("[data-menu]")) {
        closeAllMenus(null);
      }
    });

    document.addEventListener("focusout", function (event) {
      var activeMenu = event.target && event.target.closest ? event.target.closest("[data-menu]") : null;
      if (!activeMenu) return;
      var next = event.relatedTarget;
      if (next && !activeMenu.contains(next)) {
        closeMenu(activeMenu, false);
      }
    });

    document.addEventListener("keydown", function (event) {
      if (event.isComposing || event.keyCode === 229) return;
      var activeMenu = event.target && event.target.closest ? event.target.closest("[data-menu]") : null;
      if (!activeMenu) {
        if (event.key === "Escape") closeAllMenus(null);
        return;
      }
      var panel = activeMenu.querySelector(".menu-panel");
      if (!panel) return;
      var trigger = activeMenu.querySelector("[data-menu-trigger]");

      if (event.key === "Escape" && !panel.hidden) {
        event.preventDefault();
        closeMenu(activeMenu, true);
        return;
      }

      if (panel.hidden) {
        if (event.target === trigger && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
          event.preventDefault();
          openMenu(activeMenu, event.key === "ArrowUp" ? "last" : "first");
        }
        return;
      }

      var items = menuItems(panel);
      if (!items.length) return;
      var idx = items.indexOf(document.activeElement);

      if (event.key === "ArrowDown") {
        event.preventDefault();
        items[idx < 0 ? 0 : (idx + 1) % items.length].focus();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        items[idx < 0 ? items.length - 1 : (idx - 1 + items.length) % items.length].focus();
      } else if (event.key === "Home") {
        event.preventDefault();
        items[0].focus();
      } else if (event.key === "End") {
        event.preventDefault();
        items[items.length - 1].focus();
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindGlobalEvents);
  } else {
    bindGlobalEvents();
  }

  window.msui = Object.assign(window.msui || {}, {
    toast: toast,
    openDrawer: openDrawer,
    closeDrawer: closeDrawer,
    closeAllMenus: closeAllMenus,
  });
})();
