/*
 * 通用交互组件脚本（opt-in）：Toast 轻提示、Drawer 侧抽屉、Dropdown 下拉菜单、
 * 异步确认弹窗（confirmAction）与帮助/更新日志弹窗（openHelpModal / closeHelpModal）。
 *
 * 零外部依赖、零构建，引入即自动绑定声明式标记，并暴露 window.msui：
 *   - msui.toast("已保存", "ok")
 *   - msui.toast({ title, desc, tone: "info"|"ok"|"warn"|"error", duration: 3500, action: { label, onClick } })
 *   - msui.openDrawer(selectorOrEl) / msui.closeDrawer(selectorOrEl)
 *   - msui.closeAllMenus()
 *   - msui.confirmAction({ title, summary, details, confirmLabel, cancelLabel, danger }) -> Promise<boolean>
 *   - msui.openHelpModal({ title, version, intro, steps, changelog, closeLabel }) / msui.closeHelpModal()
 *
 * 声明式约定：
 *   - 侧抽屉：<button data-drawer-open="#detail"> / <button data-drawer-close>
 *   - 帮助弹窗：<button data-help-open="#help-dialog"> / <button data-help-close>
 *   - 下拉菜单：<div class="menu" data-menu><button data-menu-trigger>…</button><div class="menu-panel" role="menu" hidden>…</div></div>
 */
(function () {
  "use strict";

  var MAX_TOASTS = 4;
  var DEFAULT_DURATION = 3500;
  var TOAST_TONES = { info: true, ok: true, warn: true, error: true, neutral: true };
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
    var rawTone = typeof opts.tone === "string" ? opts.tone.trim() : "";
    var tone = Object.prototype.hasOwnProperty.call(TOAST_TONES, rawTone) ? rawTone : "info";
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
      var prevLen = stack.children.length;
      var oldest = stack.firstElementChild;
      if (oldest && typeof oldest._msuiClose === "function") oldest._msuiClose();
      else if (oldest) oldest.remove();
      if (stack.children.length >= prevLen) break;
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
    if (!dlg.open) {
      try {
        dlg.showModal();
      } catch (_err) {
        dlg._msuiReturnFocus = null;
        return false;
      }
    }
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

  function captureReturnFocus(explicitEl) {
    if (explicitEl) return explicitEl;
    if (
      document.activeElement &&
      document.activeElement !== document.body &&
      document.activeElement !== document.documentElement
    ) {
      return document.activeElement;
    }
    return null;
  }

  function restoreReturnFocus(el) {
    if (el && document.contains(el) && typeof el.focus === "function") {
      el.focus();
    }
  }

  /* ---- 异步确认弹窗 confirmAction ---- */
  var activeConfirm = null;

  function confirmAction(options) {
    var opts =
      typeof options === "string"
        ? { summary: options }
        : Object.assign({}, options || {});

    if (!document.body) return Promise.resolve(false);

    if (activeConfirm) {
      var prev = activeConfirm;
      activeConfirm = null;
      prev.cancel();
    }

    var titleText = opts.title || "确认操作";
    var summaryText = opts.summary || "";
    var detailsList = [];
    if (Array.isArray(opts.details)) {
      for (var i = 0; i < opts.details.length; i++) {
        if (opts.details[i] !== null && opts.details[i] !== undefined && String(opts.details[i]) !== "") {
          detailsList.push(String(opts.details[i]));
        }
      }
    } else if (opts.details) {
      detailsList.push(String(opts.details));
    }
    var confirmLabel = opts.confirmLabel || "确定";
    var cancelLabel = opts.cancelLabel || "取消";
    var isDanger = Boolean(opts.danger);
    var returnFocus = captureReturnFocus(null);

    return new Promise(function (resolve) {
      var dlg = document.createElement("dialog");
      dlg.className = "msui-dialog";
      dlg.setAttribute("role", "alertdialog");
      dlg.setAttribute("aria-modal", "true");
      dlg.setAttribute("data-msui-confirm-dialog", "true");

      var titleEl = document.createElement("h2");
      titleEl.className = "msui-dialog-title";
      titleEl.textContent = titleText;
      dlg.appendChild(titleEl);

      if (summaryText) {
        var summaryEl = document.createElement("p");
        summaryEl.className = "msui-dialog-summary";
        summaryEl.textContent = summaryText;
        dlg.appendChild(summaryEl);
      }

      if (detailsList.length) {
        var ul = document.createElement("ul");
        ul.className = "msui-dialog-details";
        for (var j = 0; j < detailsList.length; j++) {
          var li = document.createElement("li");
          li.textContent = detailsList[j];
          ul.appendChild(li);
        }
        dlg.appendChild(ul);
      }

      var actions = document.createElement("div");
      actions.className = "actions msui-dialog-actions";

      var cancelBtn = document.createElement("button");
      cancelBtn.type = "button";
      cancelBtn.textContent = cancelLabel;
      cancelBtn.setAttribute("data-msui-confirm-cancel", "true");

      var confirmBtn = document.createElement("button");
      confirmBtn.type = "button";
      confirmBtn.className = isDanger ? "danger" : "primary";
      confirmBtn.textContent = confirmLabel;
      confirmBtn.setAttribute("data-msui-confirm-ok", "true");

      actions.appendChild(cancelBtn);
      actions.appendChild(confirmBtn);
      dlg.appendChild(actions);

      var settled = false;
      var result = false;

      function settle() {
        if (settled) return;
        settled = true;
        if (activeConfirm && activeConfirm.dlg === dlg) {
          activeConfirm = null;
        }
        dlg.remove();
        restoreReturnFocus(returnFocus);
        resolve(result);
      }

      function finish(accepted) {
        result = Boolean(accepted);
        if (dlg.open && typeof dlg.close === "function") {
          dlg.close(result ? "confirm" : "cancel");
        }
        settle();
      }

      cancelBtn.addEventListener("click", function () {
        finish(false);
      });
      confirmBtn.addEventListener("click", function () {
        finish(true);
      });
      dlg.addEventListener("close", function () {
        settle();
      });

      activeConfirm = {
        dlg: dlg,
        cancel: function () {
          finish(false);
        },
      };

      document.body.appendChild(dlg);
      if (typeof dlg.showModal !== "function") {
        finish(false);
        return;
      }
      try {
        dlg.showModal();
      } catch (_err) {
        finish(false);
        return;
      }
      if (isDanger && typeof cancelBtn.focus === "function") {
        cancelBtn.focus();
      }
    });
  }

  /* ---- 帮助与更新日志弹窗 openHelpModal / closeHelpModal ---- */
  var activeHelp = null;

  function renderHelpItem(li, item) {
    if (item && typeof item === "object") {
      if (item.title) {
        var strong = document.createElement("span");
        strong.className = "msui-help-item-title";
        strong.textContent = String(item.title);
        li.appendChild(strong);
      }
      if (item.desc) {
        if (item.title) {
          li.appendChild(document.createTextNode("："));
        }
        li.appendChild(document.createTextNode(String(item.desc)));
      }
      return;
    }
    li.textContent = String(item);
  }

  function closeHelpModal() {
    if (!activeHelp) return false;
    var current = activeHelp;
    activeHelp = null;
    if (current.dlg && current.dlg.open && typeof current.dlg.close === "function") {
      current.dlg.close();
    } else if (current.cleanup) {
      current.cleanup();
    }
    return true;
  }

  function openHelpModal(options) {
    var opts = Object.assign(
      {
        title: "使用说明与更新日志",
        version: "",
        intro: "",
        steps: [],
        changelog: [],
        closeLabel: "我知道了",
      },
      options || {}
    );

    if (!document.body) return null;
    closeHelpModal();

    var returnFocus = captureReturnFocus(null);
    var dlg = document.createElement("dialog");
    dlg.className = "msui-dialog msui-help-dialog";
    dlg.setAttribute("aria-modal", "true");
    dlg.setAttribute("data-msui-help-dialog", "true");

    var head = document.createElement("div");
    head.className = "msui-dialog-head";

    var titleEl = document.createElement("h2");
    titleEl.className = "msui-dialog-title";
    titleEl.textContent = opts.title || "使用说明与更新日志";
    head.appendChild(titleEl);

    if (opts.version) {
      var verEl = document.createElement("span");
      verEl.className = "pill msui-help-version";
      verEl.textContent = String(opts.version);
      head.appendChild(verEl);
    }

    var iconCloseBtn = document.createElement("button");
    iconCloseBtn.type = "button";
    iconCloseBtn.className = "icon ghost msui-dialog-close";
    iconCloseBtn.setAttribute("aria-label", "关闭说明");
    iconCloseBtn.innerHTML = CLOSE_SVG;
    iconCloseBtn.addEventListener("click", function () {
      closeHelpModal();
    });
    head.appendChild(iconCloseBtn);
    dlg.appendChild(head);

    if (opts.intro) {
      var introEl = document.createElement("p");
      introEl.className = "msui-dialog-summary";
      introEl.textContent = String(opts.intro);
      dlg.appendChild(introEl);
    }

    if (Array.isArray(opts.steps) && opts.steps.length) {
      var stepsSec = document.createElement("section");
      stepsSec.className = "msui-help-section";
      var stepsHeading = document.createElement("h3");
      stepsHeading.textContent = "使用步骤";
      stepsSec.appendChild(stepsHeading);
      var ol = document.createElement("ol");
      ol.className = "msui-help-steps";
      for (var i = 0; i < opts.steps.length; i++) {
        var stepLi = document.createElement("li");
        renderHelpItem(stepLi, opts.steps[i]);
        ol.appendChild(stepLi);
      }
      stepsSec.appendChild(ol);
      dlg.appendChild(stepsSec);
    }

    if (Array.isArray(opts.changelog) && opts.changelog.length) {
      var logSec = document.createElement("section");
      logSec.className = "msui-help-section";
      var logHeading = document.createElement("h3");
      logHeading.textContent = "本版更新（What's New）";
      logSec.appendChild(logHeading);
      var ul = document.createElement("ul");
      ul.className = "msui-help-changelog";
      for (var j = 0; j < opts.changelog.length; j++) {
        var logLi = document.createElement("li");
        renderHelpItem(logLi, opts.changelog[j]);
        ul.appendChild(logLi);
      }
      logSec.appendChild(ul);
      dlg.appendChild(logSec);
    }

    var actions = document.createElement("div");
    actions.className = "actions msui-dialog-actions";
    var closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "primary";
    closeBtn.textContent = opts.closeLabel || "我知道了";
    closeBtn.setAttribute("data-msui-help-close", "true");
    closeBtn.addEventListener("click", function () {
      closeHelpModal();
    });
    actions.appendChild(closeBtn);
    dlg.appendChild(actions);

    var cleaned = false;
    function cleanup() {
      if (cleaned) return;
      cleaned = true;
      if (activeHelp && activeHelp.dlg === dlg) {
        activeHelp = null;
      }
      dlg.remove();
      restoreReturnFocus(returnFocus);
    }

    dlg.addEventListener("close", cleanup);
    activeHelp = { dlg: dlg, owned: true, cleanup: cleanup };

    document.body.appendChild(dlg);
    if (typeof dlg.showModal !== "function") {
      cleanup();
      return null;
    }
    try {
      dlg.showModal();
    } catch (_err) {
      cleanup();
      return null;
    }
    return dlg;
  }

  function openDeclarativeHelpDialog(target, returnFocusEl) {
    var dlg = resolveEl(target);
    if (!dlg || typeof dlg.showModal !== "function") return false;
    if (typeof document.contains === "function" && !document.contains(dlg)) return false;
    if (activeHelp && activeHelp.dlg !== dlg) {
      closeHelpModal();
    }
    bindDrawerCloseReturnFocus(dlg);
    dlg._msuiReturnFocus = captureReturnFocus(returnFocusEl);
    activeHelp = {
      dlg: dlg,
      owned: false,
      cleanup: function () {
        if (activeHelp && activeHelp.dlg === dlg) activeHelp = null;
      },
    };
    if (!dlg._msuiHelpClearBound) {
      dlg._msuiHelpClearBound = true;
      dlg.addEventListener("close", function () {
        if (activeHelp && activeHelp.dlg === dlg) activeHelp = null;
      });
    }
    if (!dlg.open) {
      try {
        dlg.showModal();
      } catch (_err) {
        if (activeHelp && activeHelp.dlg === dlg) activeHelp = null;
        dlg._msuiReturnFocus = null;
        return false;
      }
    }
    return true;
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
        (event.target.classList.contains("drawer") ||
          event.target.classList.contains("msui-help-dialog")) &&
        isOnBackdrop(event.target, event.clientX, event.clientY)
      ) {
        backdropDownTarget = event.target;
      } else {
        backdropDownTarget = null;
      }
    });

    document.addEventListener("pointercancel", function () {
      backdropDownTarget = null;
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

      // 1b. 声明式打开帮助弹窗（指向已有 <dialog> 选择器时调用 showModal）
      var helpOpenBtn = target ? target.closest("[data-help-open]") : null;
      if (helpOpenBtn) {
        event.preventDefault();
        var helpOwnerMenu = helpOpenBtn.closest("[data-menu]");
        var helpReturnFocus = helpOwnerMenu
          ? helpOwnerMenu.querySelector("[data-menu-trigger]")
          : helpOpenBtn;
        closeAllMenus(null);
        var helpTarget = helpOpenBtn.getAttribute("data-help-open");
        if (helpTarget) {
          openDeclarativeHelpDialog(helpTarget, helpReturnFocus);
        }
        return;
      }

      // 2. 声明式关闭抽屉 / 帮助弹窗
      var closeBtn = target ? target.closest("[data-drawer-close], [data-help-close]") : null;
      if (closeBtn) {
        var parentDlg = closeBtn.closest("dialog");
        if (parentDlg) closeDrawer(parentDlg);
        return;
      }

      // 3. 点击抽屉或帮助弹窗遮罩空白处关闭（仅当 pointerdown 与 click 均落在遮罩上，防拖选误关）
      if (
        rawTarget &&
        rawTarget === backdropDownTarget &&
        rawTarget.open !== false &&
        rawTarget.tagName === "DIALOG" &&
        rawTarget.classList &&
        (rawTarget.classList.contains("drawer") ||
          rawTarget.classList.contains("msui-help-dialog")) &&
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
    confirmAction: confirmAction,
    openHelpModal: openHelpModal,
    closeHelpModal: closeHelpModal,
  });
})();
