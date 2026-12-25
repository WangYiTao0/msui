"""Node 真执行导出交互，覆盖直接/信封应答、忙碌、失败及无桥环境。"""
from pathlib import Path
import shutil
import subprocess

import pytest


@pytest.mark.skipif(shutil.which("node") is None, reason="需要 node 运行导出交互测试")
def test_export_log_interaction():
    script = r'''
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const code = fs.readFileSync(process.argv[1], 'utf8');
function node() {
  return {
    textContent: '', disabled: false, attrs: {}, children: [], listeners: [],
    getAttribute(k) { return this.attrs[k] || ''; },
    setAttribute(k, v) { this.attrs[k] = v; },
    appendChild(n) { this.children.push(n); },
    querySelector() { return this.children[0] || null; },
    addEventListener(k, fn) { this.listeners.push(fn); },
    closest() { return null; },
    click() { this.listeners.forEach(fn => fn({preventDefault() {}})); }
  };
}
async function flush() { for(let i=0;i<10;i++) await Promise.resolve(); }
(async () => {
  const owner = node(), button = node();
  button.parentElement = owner;
  button.textContent = '导出诊断日志';
  const ctx = { Promise, document: {
    readyState: 'complete',
    createElement: node,
    querySelectorAll: s => s === '[data-msui-export-log]' ? [button] : [],
  }};
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  vm.runInContext(code, ctx);
  assert.equal(button.listeners.length, 1);
  assert.equal(owner.children.length, 1);
  const status = owner.children[0];
  assert.equal(status.attrs.role, 'status');
  button.click();
  assert.match(status.textContent, /暂不可用/);
  let calls = 0, resolve;
  const api = { export_log() { calls++; assert.equal(this, api); return new Promise(r => resolve = r); } };
  ctx.pywebview = {api};
  button.click(); button.click();
  assert.equal(calls, 1);
  assert.equal(button.disabled, true);
  assert.equal(button.textContent, '导出中…');
  resolve({busy: false, data: {ok: true, zip_path: '<b>诊断.zip</b>'}});
  await flush();
  assert.equal(status.textContent, '已导出诊断日志：<b>诊断.zip</b>');
  assert.equal(button.disabled, false);
  assert.equal(button.textContent, '导出诊断日志');
  assert.equal(button.attrs['aria-busy'], 'false');
  for (const reply of [{busy:true}, {ok:true, zip_path:'direct.zip'}, {ok:false,error:'SECRET ENGLISH'}, null, {ok:true}]) {
    api.export_log = () => reply;
    button.click(); await flush();
    if (reply && reply.busy) assert.match(status.textContent, /正在处理，请稍候/);
    else if (reply && reply.zip_path) assert.match(status.textContent, /direct.zip/);
    else assert.match(status.textContent, /未能导出/);
    assert(!status.textContent.includes('SECRET'));
    assert.equal(button.disabled, false);
  }
  for (const fn of [() => {throw Error('SECRET');}, () => Promise.reject(Error('SECRET'))]) {
    api.export_log = fn; button.click(); await flush();
    assert.match(status.textContent, /未能导出/);
    assert(!status.textContent.includes('SECRET'));
    assert.equal(button.disabled, false);
  }
  button.attrs['data-msui-export-log'] = 'custom';
  api.custom = () => ({ok:true,zip_path:'custom.zip'});
  button.click(); await flush();
  assert.match(status.textContent, /custom.zip/);
  // 日志区内按钮复用指定状态栏，折叠不影响结果。
  const section = node(), status2 = node(), button2 = node();
  section.appendChild(status2); section.hidden = false;
  button2.closest = () => section;
  ctx.document.querySelectorAll = s => s === '[data-msui-export-log]' ? [button2] : [];
  api.export_log = () => ({ok:true,zip_path:'section.zip'});
  vm.runInContext(code, ctx);
  button2.click(); await flush();
  assert.equal(section.children.length, 1);
  assert.match(status2.textContent, /section.zip/);
  console.log('export interactions passed');
})().catch(e => { console.error(e); process.exit(1); });
'''
    result = subprocess.run(
        ["node", "-e", script, str(Path(__file__).resolve().parents[1] / "src/msui/runlog.js")],
        capture_output=True, text=True,
    )
    assert result.returncode == 0, result.stdout + result.stderr


@pytest.mark.skipif(shutil.which("node") is None, reason="需要 node 运行导出交互测试")
def test_export_log_coexists_with_runlog_and_nested_list():
    script = r'''
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const code = fs.readFileSync(process.argv[1], 'utf8');

function createEl(tag, attrs = {}) {
  const el = {
    tag,
    attrs: { ...attrs },
    children: [],
    parentNode: null,
    parentElement: null,
    className: '',
    textContent: '',
    hidden: false,
    disabled: false,
    scrollTop: 0,
    scrollHeight: 0,
    clientHeight: 0,
    listeners: {},
    classList: { toggle() {} },
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    matches(sel) {
      const m = /^\[([^\]]+)\]$/.exec(sel);
      return !!(m && (m[1] in this.attrs));
    },
    closest(sel) {
      let cur = this;
      while (cur) {
        if (cur.matches(sel)) return cur;
        cur = cur.parentElement;
      }
      return null;
    },
    appendChild(child) {
      child.parentNode = this;
      child.parentElement = this;
      this.children.push(child);
      return child;
    },
    insertBefore(child, ref) {
      if (ref == null) return this.appendChild(child);
      const idx = this.children.indexOf(ref);
      if (idx === -1) {
        const err = new Error('NotFoundError: reference node is not a child of this node');
        err.name = 'NotFoundError';
        throw err;
      }
      child.parentNode = this;
      child.parentElement = this;
      this.children.splice(idx, 0, child);
      return child;
    },
    querySelectorAll(sel) {
      const out = [];
      const walk = node => {
        for (const c of node.children) {
          if (c.matches(sel)) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
  };
  return el;
}

function runScenario(root) {
  let getLogCalls = 0;
  let intervalCalls = 0;
  const ctx = {
    Promise,
    setInterval() { intervalCalls++; return intervalCalls; },
    clearInterval() {},
    pywebview: { api: { get_log() { getLogCalls++; return { lines: [], runs: [], last: 0 }; } } },
    document: {
      readyState: 'complete',
      body: root,
      createElement: tag => createEl(tag),
      querySelectorAll: sel => root.querySelectorAll(sel),
      querySelector: sel => root.querySelector(sel),
    },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return { getLogCalls, intervalCalls };
}

// 场景 1：独立导出按钮与 section[data-runlog] 共用父容器
{
  const body = createEl('body');
  const main = body.appendChild(createEl('main'));
  const button = main.appendChild(createEl('button', { 'data-msui-export-log': '' }));
  const section = main.appendChild(createEl('section', { 'data-runlog': 'get_log' }));
  const logList = section.appendChild(createEl('div', { 'data-runlog-list': '' }));

  const { getLogCalls, intervalCalls } = runScenario(body);
  assert.equal(button._msuiExportBound, true);
  assert.equal(section._msuiRunlogBound, true);
  assert.equal(getLogCalls, 1);
  assert.equal(intervalCalls, 1);
  const status = main.querySelector('[data-msui-export-status]');
  assert.ok(status);
  assert.equal(status.parentNode, main);
  assert.equal(status.getAttribute('role'), 'status');
  assert.deepEqual(section.children, [logList]);
}

// 场景 2：[data-runlog-list] 嵌套在包装容器内
{
  const body = createEl('body');
  const section = body.appendChild(createEl('section', { 'data-runlog': 'get_log' }));
  const header = section.appendChild(createEl('div'));
  const button = header.appendChild(createEl('button', { 'data-msui-export-log': '' }));
  const wrap = section.appendChild(createEl('div'));
  const logList = wrap.appendChild(createEl('div', { 'data-runlog-list': '' }));

  const { getLogCalls, intervalCalls } = runScenario(body);
  assert.equal(button._msuiExportBound, true);
  assert.equal(section._msuiRunlogBound, true);
  assert.equal(getLogCalls, 1);
  assert.equal(intervalCalls, 1);
  const status = section.querySelector('[data-msui-export-status]');
  assert.ok(status);
  assert.equal(status.parentNode, wrap);
  assert.equal(status.getAttribute('role'), 'status');
  assert.deepEqual(wrap.children, [status, logList]);
}

console.log('coexist & nested list passed');
'''
    result = subprocess.run(
        ["node", "-e", script, str(Path(__file__).resolve().parents[1] / "src/msui/runlog.js")],
        capture_output=True, text=True,
    )
    assert result.returncode == 0, result.stdout + result.stderr
