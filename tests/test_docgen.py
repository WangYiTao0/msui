"""文档生成器（msui.docgen，票 #30）：只从命令行入口和产物看行为。

全部用本文件里现写的专用测试 md（tmp_path 下），不碰任何真实项目文档。
断言看的是：退出码、输出里点名的问题、产物目录里有没有文件、产物 html 的内容。
"""
from __future__ import annotations

import os
import re
import shutil
import sys
import time
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import url2pathname

import pytest

from msui import docgen
from msui.resources import parse_tokens

PKG = Path(docgen.__file__).resolve().parent

# 一份过得了全部核查的说明：文首概述、一节带「例 N」段落、一节带「例」三级标题、
# 一节自动豁免的「请你回复」。
GOOD = """# 示例说明

这份说明讲样例程序怎么算件数，数据取自 2026-11-18 的样例数据文件。

## 1. 怎么数件数

每行算一件。

**例 1：三行数据**

| 输入 | 结果 |
|---|---|
| 3 行 | 3 件 |

## 2. 空行怎么办

### 例 2：空行不算

| 输入 | 结果 |
|---|---|
| 2 行 + 1 空行 | 2 件 |

## 请你回复

1. 空行要不要算？推荐不算。
"""


def _write(root: Path, files: dict[str, str]) -> Path:
    root.mkdir(parents=True, exist_ok=True)
    for name, text in files.items():
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
    return root


def _run(capsys, *argv: str) -> tuple[int, str]:
    code = docgen.main([str(a) for a in argv])
    out = capsys.readouterr()
    return code, out.out + out.err


# ---- 产物：侧栏、锚点、配色 ----


def test_generates_one_page_per_md_with_sidebar_and_anchors(tmp_path, capsys):
    src = _write(tmp_path / "docs", {"README.md": GOOD, "第二篇.md": GOOD.replace("示例说明", "第二篇说明")})
    out = tmp_path / "html"

    code, text = _run(capsys, src, out)

    assert code == 0, text
    assert sorted(p.name for p in out.iterdir()) == ["index.html", "第二篇.html"]
    page = (out / "index.html").read_text(encoding="utf-8")
    nav = re.search(r"<nav[^>]*>(.*?)</nav>", page, re.S).group(1)
    # 站内多页导航：两份文档都在，标题取各自的一级标题；当前页标出来
    assert 'href="%E7%AC%AC%E4%BA%8C%E7%AF%87.html"' in nav
    assert "第二篇说明" in nav and "示例说明" in nav
    assert 'class="cur"' in nav
    # 本页大纲：二级标题链到正文里同名锚点（GitHub 写法：小写、去标点、空格变连字符）
    assert 'href="#1-怎么数件数"' in nav
    assert 'id="1-怎么数件数"' in page
    assert 'id="例-2空行不算"' in page
    assert "<table>" in page


def test_page_inlines_both_token_sets_and_follows_system_scheme(tmp_path, capsys):
    src = _write(tmp_path / "docs", {"README.md": GOOD})
    out = tmp_path / "html"

    code, text = _run(capsys, src, out)

    assert code == 0, text
    page = (out / "index.html").read_text(encoding="utf-8")
    dark = parse_tokens((PKG / "tokens.css").read_text(encoding="utf-8"))
    light = parse_tokens((PKG / "tokens-light.css").read_text(encoding="utf-8"))
    head, _, scheme = page.partition("@media (prefers-color-scheme: light)")
    assert scheme, "没有跟随系统浅色的那段"
    assert f"--win: {dark['win']};" in head
    assert f"--text: {dark['text']};" in head
    assert f"--win: {light['win']};" in scheme
    assert f"--text: {light['text']};" in scheme
    # 样式里不写游离色值：除了 token 声明本身，颜色一律 var(--…)
    style = re.search(r"<style>(.*?)</style>", page, re.S).group(1)
    rules = re.sub(r"--[\w-]+:\s*[^;]+;", "", style)
    assert not re.findall(r"#[0-9a-fA-F]{3,8}\b", rules)


def test_links_between_docs_point_at_the_generated_pages(tmp_path, capsys):
    other = "# 另一篇\n\n## 目标节\n\n<!-- 无需例子：只是跳转目标 -->\n"
    src = _write(tmp_path / "docs", {"README.md": GOOD + "\n见[另一篇](另一篇.md#目标节)。\n",
                                     "另一篇.md": other})
    out = tmp_path / "html"

    code, text = _run(capsys, src, out)

    assert code == 0, text
    page = (out / "index.html").read_text(encoding="utf-8")
    hrefs = [docgen.unquote(h) for h in re.findall(r'href="([^"]+)"', page)]
    assert "另一篇.html#目标节" in hrefs
    assert 'id="目标节"' in (out / "另一篇.html").read_text(encoding="utf-8")


def test_details_fold_and_blockquote_render(tmp_path, capsys):
    extra = "\n> 补充：空行指整行没有内容。\n\n<details><summary>附录：原始数据</summary>\n\n| a |\n|---|\n| 1 |\n\n</details>\n"
    src = _write(tmp_path / "docs", {"README.md": GOOD + extra})
    out = tmp_path / "html"

    code, text = _run(capsys, src, out)

    assert code == 0, text
    page = (out / "index.html").read_text(encoding="utf-8")
    assert "<blockquote>" in page
    assert "<details><summary>附录：原始数据</summary>" in page


# ---- 核查：不过就点名、退出码非零、不写产物 ----


def _assert_blocked(capsys, tmp_path, files: dict[str, str], *expected: str, extra_args=()) -> str:
    src = _write(tmp_path / "docs", files)
    out = tmp_path / "html"
    code, text = _run(capsys, src, out, *extra_args)
    assert code == 1, text
    assert not out.exists(), "核查没过却写了产物"
    for piece in expected:
        assert piece in text, f"输出里没点到「{piece}」：\n{text}"
    return text


def test_section_without_example_is_named_with_file_and_line(tmp_path, capsys):
    bad = GOOD + "\n## 3. 去重规则\n\n同一编号只算一次。\n"
    text = _assert_blocked(capsys, tmp_path, {"README.md": bad}, "「3. 去重规则」这一节没有例子")
    line = bad.splitlines().index("## 3. 去重规则") + 1
    assert re.search(rf"README\.md:{line}: ", text), text
    # 过了的节不被误点
    assert "怎么数件数" not in text and "请你回复" not in text


def test_exemption_with_reason_passes(tmp_path, capsys):
    ok = GOOD + "\n## 3. 名词\n\n<!-- 无需例子：只解释名词，没有规则 -->\n\n件：一行数据。\n"
    src = _write(tmp_path / "docs", {"README.md": ok})
    code, text = _run(capsys, src, tmp_path / "html")
    assert code == 0, text


def test_exemption_with_empty_reason_is_blocked(tmp_path, capsys):
    bad = GOOD + "\n## 3. 名词\n\n<!-- 无需例子： -->\n\n件：一行数据。\n"
    _assert_blocked(capsys, tmp_path, {"README.md": bad}, "「3. 名词」的豁免注释没写理由", "「3. 名词」这一节没有例子")


def test_auto_exempt_sections_and_preface_pass(tmp_path, capsys):
    doc = ("# 说明\n\n文首概述，没有例子也行。\n\n## 1. 规则\n\n**例 1**：有。\n\n"
           "## 附：原始字段\n\n字段表。\n\n## 5. 请你回复\n\n1. 推荐 A。\n")
    src = _write(tmp_path / "docs", {"README.md": doc})
    code, text = _run(capsys, src, tmp_path / "html")
    assert code == 0, text


def test_example_marker_inside_code_block_does_not_count(tmp_path, capsys):
    bad = GOOD + "\n## 3. 去重\n\n```text\n**例 3** 这是代码\n### 例 4\n```\n"
    _assert_blocked(capsys, tmp_path, {"README.md": bad}, "「3. 去重」这一节没有例子")


def test_employee_names_and_user_paths_are_blocked(tmp_path, capsys):
    bad = GOOD + "\n联系 Synthetic.Person，文件在 C:\\Users\\synthetic\\a.xlsx。\n"
    _assert_blocked(capsys, tmp_path, {"README.md": bad}, "疑似员工姓名或个人路径 Synthetic.Person",
                    "C:\\Users\\synthetic")


def test_names_file_entries_are_blocked(tmp_path, capsys):
    names = tmp_path / "名单.txt"
    names.write_text("# 名单\n张样例\n", encoding="utf-8")
    bad = GOOD + "\n这一版由张样例确认。\n"
    _assert_blocked(capsys, tmp_path, {"README.md": bad}, "张样例", extra_args=("--names", names))


def test_code_symbols_are_not_names(tmp_path, capsys):
    ok = GOOD + "\n用 Table.AddColumn 加列；`Synthetic.Symbol` 用 --allow 放行。\n"
    src = _write(tmp_path / "docs", {"README.md": ok})
    code, text = _run(capsys, src, tmp_path / "html", "--allow", "Synthetic.Symbol")
    assert code == 0, text


def test_broken_link_and_anchor_are_blocked(tmp_path, capsys):
    bad = GOOD + "\n[坏链](不存在.md) [坏锚](#没有这节) [好锚](#1-怎么数件数)\n"
    text = _assert_blocked(capsys, tmp_path, {"README.md": bad},
                           "本地链接指向的文件不存在 不存在.md", "锚点不存在 #没有这节")
    assert "#1-怎么数件数" not in text


def test_unclosed_details_is_blocked(tmp_path, capsys):
    _assert_blocked(capsys, tmp_path, {"README.md": GOOD + "\n<details><summary>附</summary>\n\n没关\n"},
                    "<details> 没有闭合")


def test_check_mode_writes_nothing_even_when_clean(tmp_path, capsys):
    src = _write(tmp_path / "docs", {"README.md": GOOD})
    out = tmp_path / "html"
    code, text = _run(capsys, src, out, "--check")
    assert code == 0, text
    assert not out.exists()


def test_check_mode_fails_on_problems(tmp_path, capsys):
    _assert_blocked(capsys, tmp_path, {"README.md": GOOD + "\n## 3. 漏例子\n\n规则。\n"}, "没有例子",
                    extra_args=("--check",))


def test_one_bad_page_blocks_all_pages(tmp_path, capsys):
    _assert_blocked(capsys, tmp_path, {"README.md": GOOD, "坏.md": "# 坏\n\n## 规则\n\n没例子。\n"},
                    "坏.md:3: ")


# ---- 自证 ----


def test_self_test_passes_and_reports_negatives(capsys):
    code, text = _run(capsys, "--self-test")
    assert code == 0, text
    assert "自证通过" in text


def test_self_test_fails_when_a_guard_is_blind(capsys, monkeypatch):
    """把例子核查弄瞎：自证必须红（它不是永远绿的摆设）。"""
    monkeypatch.setattr(docgen, "_check_examples", lambda md, text: [])
    code, text = _run(capsys, "--self-test")
    assert code == 1
    assert "负样本没拦住（应报「没有例子」）" in text


# ---- d2 ----

D2_DOC = GOOD + "\n## 3. 流程\n\n**例 3**：读表到出数。\n\n```d2\n读表 -> 出数\n```\n"


def test_d2_block_without_d2_installed_fails_clearly(tmp_path, capsys, monkeypatch):
    monkeypatch.setenv("PATH", str(tmp_path / "空"))
    text = _assert_blocked(capsys, tmp_path, {"README.md": D2_DOC}, "本机没装 d2")
    line = D2_DOC.splitlines().index("```d2") + 1
    assert f"README.md:{line}: " in text


@pytest.mark.skipif(shutil.which("d2") is None, reason="本机没装 d2：d2 渲染只在装了 d2 的机器上测")
def test_d2_block_renders_inline_svg(tmp_path, capsys):
    src = _write(tmp_path / "docs", {"README.md": D2_DOC})
    out = tmp_path / "html"
    code, text = _run(capsys, src, out)
    assert code == 0, text
    page = (out / "index.html").read_text(encoding="utf-8")
    assert '<div class="d2"><svg' in page
    assert "language-d2" not in page


# ---- 打开文档 ----


def test_open_doc_opens_file_url_with_anchor(tmp_path, monkeypatch):
    monkeypatch.setattr(docgen.sys, "platform", "darwin")
    page = tmp_path / "index.html"
    page.write_text("<h2 id='x'>x</h2>", encoding="utf-8")
    opened: list[str] = []

    result = docgen.open_doc(page, "1-怎么数件数", opener=opened.append)

    assert result["opened"] is True
    assert opened == [result["url"]]
    assert opened[0].startswith(page.resolve().as_uri() + "#")
    assert docgen.unquote(docgen.urlsplit(opened[0]).fragment) == "1-怎么数件数"


def test_open_doc_on_windows_goes_through_a_redirect_page_keeping_the_anchor(tmp_path, monkeypatch):
    monkeypatch.setattr(docgen.sys, "platform", "win32")
    monkeypatch.setattr(docgen.tempfile, "gettempdir", lambda: str(tmp_path / "tmp"))
    page = tmp_path / "index.html"
    page.write_text("x", encoding="utf-8")
    opened: list[str] = []

    result = docgen.open_doc(page, "节", opener=opened.append)

    assert result["opened"] is True and "#" in result["url"]
    assert opened[0] != result["url"]
    redirect = Path(url2pathname(urlsplit(opened[0]).path))
    assert result["url"] in redirect.read_text(encoding="utf-8")


def test_open_doc_missing_file_does_not_open(tmp_path):
    opened: list[str] = []
    result = docgen.open_doc(tmp_path / "没有.html", "x", opener=opened.append)
    assert result["opened"] is False and opened == []
    assert "没有.html" in result["message"]
    assert str(tmp_path) not in result["message"]


def test_open_doc_reports_false_when_opener_returns_false_or_raises_oserror(tmp_path, monkeypatch):
    monkeypatch.setattr(docgen.sys, "platform", "darwin")
    page = tmp_path / "index.html"
    page.write_text("x", encoding="utf-8")

    r_false = docgen.open_doc(page, opener=lambda _u: False)
    assert r_false["opened"] is False
    assert r_false["url"] == page.resolve().as_uri()
    assert "浏览器" in r_false["message"]

    def broken_opener(_u):
        raise OSError("no browser")

    r_err = docgen.open_doc(page, opener=broken_opener)
    assert r_err["opened"] is False
    assert "浏览器" in r_err["message"]


def test_open_doc_catches_redirect_page_oserror_on_windows(tmp_path, monkeypatch):
    monkeypatch.setattr(docgen.sys, "platform", "win32")
    page = tmp_path / "index.html"
    page.write_text("x", encoding="utf-8")
    monkeypatch.setattr(
        docgen, "_redirect_page", lambda _u: (_ for _ in ()).throw(OSError("readonly temp"))
    )

    result = docgen.open_doc(page, "锚点", opener=lambda _u: True)
    assert result["opened"] is False
    assert "浏览器" in result["message"]


def test_redirect_page_cleans_up_entries_older_than_24_hours(tmp_path, monkeypatch):
    monkeypatch.setattr(docgen.tempfile, "gettempdir", lambda: str(tmp_path))
    folder = tmp_path / "msui-open-doc"
    folder.mkdir()
    stale = folder / "open-stale.html"
    fresh = folder / "open-fresh.html"
    stale.write_text("old", encoding="utf-8")
    fresh.write_text("new", encoding="utf-8")
    old_ts = time.time() - 25 * 3600
    os.utime(stale, (old_ts, old_ts))

    created = docgen._redirect_page("file:///example.html#sec")
    assert created.is_file()
    assert not stale.exists()
    assert fresh.exists()


def test_token_css_uses_msui_resources_meipass_resolution(tmp_path, monkeypatch):
    bundle = tmp_path / "msui"
    bundle.mkdir(parents=True)
    (bundle / "tokens.css").write_text(":root { --win: #112233; }", encoding="utf-8")
    (bundle / "tokens-light.css").write_text(
        ':root[data-theme="light"] { --win: #ddeeff; }', encoding="utf-8"
    )
    monkeypatch.setattr(sys, "_MEIPASS", str(tmp_path), raising=False)

    css = docgen._token_css()
    assert "--win: #112233;" in css
    assert "--win: #ddeeff;" in css


def test_without_markdown_it_the_command_says_how_to_install(tmp_path, capsys, monkeypatch):
    import builtins

    real_import = builtins.__import__

    def no_markdown_it(name, *args, **kwargs):
        if name.startswith("markdown_it"):
            raise ModuleNotFoundError(name)
        return real_import(name, *args, **kwargs)

    monkeypatch.setattr(builtins, "__import__", no_markdown_it)
    src = _write(tmp_path / "docs", {"README.md": GOOD})
    code, text = _run(capsys, src, tmp_path / "html")
    assert code == 2
    assert 'pip install "msui[docs]"' in text
    assert not (tmp_path / "html").exists()


def test_h3_that_only_starts_with_the_character_li_is_not_an_example(tmp_path, capsys):
    """「例外情况」「例如」不是例子；「例：…」「例 3」才是。"""
    bad = GOOD + "\n## 3. 去重\n\n### 例外情况\n\n空。\n\n### 例如这样\n\n空。\n"
    _assert_blocked(capsys, tmp_path, {"README.md": bad}, "「3. 去重」这一节没有例子")


def test_exemption_without_colon_does_not_count(tmp_path, capsys):
    bad = GOOD + "\n## 3. 名词\n\n<!-- 无需例子 只是名词 -->\n"
    _assert_blocked(capsys, tmp_path, {"README.md": bad}, "「3. 名词」这一节没有例子")


def test_short_ascii_names_in_names_file_match_whole_words_only(tmp_path, capsys):
    names = tmp_path / "名单.txt"
    names.write_text("Li\n", encoding="utf-8")
    ok = GOOD + "\nLine 和 List 里含 Li 两个字母不算。\n".replace(" Li ", " ")
    src = _write(tmp_path / "docs", {"README.md": ok})
    code, text = _run(capsys, src, tmp_path / "html", "--names", names)
    assert code == 0, text
    _assert_blocked(capsys, tmp_path / "b", {"README.md": GOOD + "\n由 Li 确认。\n"}, "Li",
                    extra_args=("--names", names))


def test_link_examples_inside_code_blocks_are_left_alone(tmp_path, capsys):
    doc = GOOD + "\n```html\n<a href='另一篇.md'>示例</a>\n```\n\n[真链接](另一篇.md)\n"
    other = "# 另一篇\n"
    src = _write(tmp_path / "docs", {"README.md": doc, "另一篇.md": other})
    out = tmp_path / "html"
    code, text = _run(capsys, src, out)
    assert code == 0, text
    page = (out / "index.html").read_text(encoding="utf-8")
    assert "&lt;a href='另一篇.md'&gt;" in page, "代码块里的示例被改写了"
    hrefs = [docgen.unquote(h) for h in re.findall(r'href="([^"]+)"', page)]
    assert "另一篇.html" in hrefs


def test_sidebar_title_ignores_hash_comments_in_code_blocks(tmp_path, capsys):
    doc = "```python\n# 这是注释\n```\n\n" + GOOD
    src = _write(tmp_path / "docs", {"README.md": doc})
    out = tmp_path / "html"
    code, text = _run(capsys, src, out)
    assert code == 0, text
    assert "<title>示例说明</title>" in (out / "index.html").read_text(encoding="utf-8")


def test_open_doc_on_windows_uses_a_fresh_redirect_page_each_time(tmp_path, monkeypatch):
    monkeypatch.setattr(docgen.sys, "platform", "win32")
    monkeypatch.setattr(docgen.tempfile, "gettempdir", lambda: str(tmp_path / "tmp"))
    a, b = tmp_path / "a.html", tmp_path / "b.html"
    a.write_text("a", encoding="utf-8")
    b.write_text("b", encoding="utf-8")
    opened: list[str] = []
    first = docgen.open_doc(a, "x", opener=opened.append)
    docgen.open_doc(b, "y", opener=opened.append)
    assert opened[0] != opened[1]
    redirect = Path(url2pathname(urlsplit(opened[0]).path))
    assert first["url"] in redirect.read_text(encoding="utf-8")


def test_generated_doc_has_color_scheme_focus_ring_and_clear_heading_scale(tmp_path, capsys):
    src = _write(tmp_path / "docs", {"README.md": GOOD})
    out = tmp_path / "html"

    code, text = _run(capsys, src, out)

    assert code == 0, text
    page = (out / "index.html").read_text(encoding="utf-8")
    assert "color-scheme:dark" in page and "color-scheme:light" in page
    assert ":focus-visible{outline:2px solid var(--focus-ring)" in page
    assert "::selection{background:var(--text);color:var(--win)}" in page
    assert "nav a.cur::selection{background:var(--on-brand);color:var(--brand)}" in page
    h1_size = int(re.search(r"h1\{[^}]*font-size:(\d+)px", page).group(1))
    h2_size = int(re.search(r"h2\{[^}]*font-size:(\d+)px", page).group(1))
    assert h1_size / h2_size >= 1.25


def test_redirect_page_escapes_script_close_tag():
    """P2-9：URL/锚点中含 </script> 时转义 < 为 \\u003c，防止提前闭合脚本标签。"""
    evil_url = "file:///tmp/doc.html#</script><script>alert(1)</script>"
    page = docgen._redirect_page(evil_url)
    try:
        html_text = page.read_text(encoding="utf-8")
        assert "</script><script>" not in html_text
        assert "\\u003c/script>" in html_text
    finally:
        page.unlink(missing_ok=True)


def test_rewrite_links_falls_back_on_cross_drive_relpath_valueerror(tmp_path, monkeypatch):
    """P2-9：Windows 跨盘符 os.path.relpath 抛 ValueError 时回退到 file:// URI，不中断文档生成。"""
    docs = tmp_path / "docs"
    docs.mkdir()
    extra = tmp_path / "other.txt"
    extra.write_text("hi", encoding="utf-8")
    page_md = docs / "README.md"
    page_md.write_text("# 标题\n\n[外部](../other.txt)\n", encoding="utf-8")

    def cross_drive(*_args, **_kwargs):
        raise ValueError("path is on mount 'D:', start on mount 'C:'")

    monkeypatch.setattr(docgen.os.path, "relpath", cross_drive)
    page = docgen.Page(src=page_md, out_name="index.html", title="标题")
    rewritten = docgen._rewrite_links('<a href="../other.txt#sec">外部</a>', page, tmp_path / "out", {})
    assert extra.resolve().as_uri() in rewritten
    assert "#sec" in rewritten


def test_readme_and_index_coexist_produce_distinct_pages_and_valid_cross_links(tmp_path, capsys):
    readme = "# 总览\n\n## 总览节\n\n<!-- 无需例子：用于互链测试 -->\n\n见[主页](index.md#主页节)。\n"
    index = "# 主页\n\n## 主页节\n\n<!-- 无需例子：用于互链测试 -->\n\n见[总览](README.md#总览节)。\n"
    src = _write(tmp_path / "docs", {"README.md": readme, "index.md": index})
    out = tmp_path / "html"

    code, text = _run(capsys, src, out)

    assert code == 0, text
    assert sorted(p.name for p in out.iterdir()) == ["README.html", "index.html"]
    index_html = (out / "index.html").read_text(encoding="utf-8")
    readme_html = (out / "README.html").read_text(encoding="utf-8")
    assert "<title>主页</title>" in index_html
    assert "<title>总览</title>" in readme_html
    assert 'href="README.html#%E6%80%BB%E8%A7%88%E8%8A%82"' in index_html
    assert 'href="index.html#%E4%B8%BB%E9%A1%B5%E8%8A%82"' in readme_html
    nav = re.search(r"<nav[^>]*>(.*?)</nav>", index_html, re.S).group(1)
    page_hrefs = [h for h in re.findall(r'href="([^"]+)"', nav) if not h.startswith("#")]
    assert page_hrefs == ["index.html", "README.html"]


def test_only_index_md_still_outputs_index_html(tmp_path, capsys):
    src = _write(tmp_path / "docs", {"index.md": GOOD})
    out = tmp_path / "html"

    code, text = _run(capsys, src, out)

    assert code == 0, text
    assert sorted(p.name for p in out.iterdir()) == ["index.html"]


@pytest.mark.parametrize("home_name", ["README.md", "index.md"])
def test_single_home_doc_outputs_index_html_first_in_sidebar(tmp_path, capsys, home_name):
    src = _write(
        tmp_path / "docs",
        {
            "00-other.md": GOOD.replace("示例说明", "其他说明"),
            home_name: GOOD.replace("示例说明", "首页说明"),
        },
    )
    out = tmp_path / "html"

    code, text = _run(capsys, src, out)

    assert code == 0, text
    assert sorted(p.name for p in out.iterdir()) == ["00-other.html", "index.html"]
    page = (out / "index.html").read_text(encoding="utf-8")
    nav = re.search(r"<nav[^>]*>(.*?)</nav>", page, re.S).group(1)
    nav_pages = [h for h in re.findall(r'href="([^"]+)"', nav) if not h.startswith("#")]
    assert nav_pages == ["index.html", "00-other.html"]


def test_find_pages_ignores_md_directories(tmp_path, capsys):
    src = _write(tmp_path / "docs", {"README.md": GOOD})
    (src / "notes.md").mkdir()
    (src / "notes.md" / "inner.md").write_text("# 内部\n", encoding="utf-8")
    (src / "index.md").mkdir()
    out = tmp_path / "html"

    pages = docgen.find_pages(src)
    assert [p.out_name for p in pages] == ["index.html"]
    assert [p.src.name for p in pages] == ["README.md"]

    code, text = _run(capsys, src, out)
    assert code == 0, text
    assert sorted(p.name for p in out.iterdir()) == ["index.html"]


def test_check_output_parses_each_page_html_info_once(tmp_path, monkeypatch):
    """20 页多标题站点中，_check_output 只对每页解析一次 _HtmlInfo（不随链接数平方增长）。"""
    page_count = 20
    section_count = 20
    files: dict[str, str] = {}
    for i in range(page_count):
        name = "README.md" if i == 0 else f"page-{i:02d}.md"
        next_name = "README.md" if i == page_count - 1 else f"page-{i + 1:02d}.md"
        lines = [f"# 页面 {i}", ""]
        for j in range(1, section_count + 1):
            lines.append(f"## 节 {j}")
            lines.append("")
            lines.append("<!-- 无需例子：性能回归桩页 -->")
            lines.append("")
            lines.append(f"[本页](#节-{j}) [下页]({next_name}#节-{j})")
            lines.append("")
        files[name] = "\n".join(lines)

    src = _write(tmp_path / "docs", files)
    out = tmp_path / "html"
    pages = docgen.find_pages(src)
    assert len(pages) == page_count

    written, problems = docgen._assemble(pages, out)
    assert problems == []

    real_html_info = docgen._HtmlInfo
    calls = 0

    class CountingHtmlInfo(real_html_info):
        def __init__(self, text: str):
            nonlocal calls
            calls += 1
            super().__init__(text)

    monkeypatch.setattr(docgen, "_HtmlInfo", CountingHtmlInfo)
    assert docgen._check_output(written, out) == []
    assert calls == len(pages)

    # 坏锚点在缓存下依然会被准确拦截
    broken = dict(written)
    broken["index.html"] = broken["index.html"].replace("</body>", '<a href="page-01.html#不存在">坏锚</a></body>')
    bad_problems = docgen._check_output(broken, out)
    assert any("锚点不存在" in p and "page-01.html#不存在" in p for p in bad_problems)


def test_check_caches_html_info_per_target_file(tmp_path, monkeypatch):
    """check() 对同一目标文件（md 或本地 html）只解析一次 _HtmlInfo，不随链接数重复解析。"""
    ext_html = (
        "<!doctype html><html><body>"
        "<!-- EXT_TARGET_MARKER -->"
        '<h2 id="a1">A1</h2><h2 id="a2">A2</h2><h2 id="a3">A3</h2>'
        "</body></html>"
    )
    other_md = "\n".join([
        "# 目标页",
        "",
        "## 目标节 1",
        "<!-- 无需例子：测试 -->",
        "",
        "## 目标节 2",
        "<!-- 无需例子：测试 -->",
        "",
        "## 目标节 3",
        "<!-- 无需例子：测试 -->",
        "",
        "[回首页 1](README.md#首页节-1) [回首页 2](README.md#首页节-2)",
        "[外部 1](ext.html#a1) [外部 2](ext.html#a2) [外部 3](ext.html#a3)",
    ])
    readme_md = "\n".join([
        "# 首页",
        "",
        "## 首页节 1",
        "<!-- 无需例子：测试 -->",
        "",
        "## 首页节 2",
        "<!-- 无需例子：测试 -->",
        "",
        "[本页 1](#首页节-1) [本页 2](#首页节-2)",
        "[目标 1](other.md#目标节-1) [目标 2](other.md#目标节-2) [目标 3](other.md#目标节-3)",
        "[外部 1](ext.html#a1) [外部 2](ext.html#a2) [外部 3](ext.html#a3)",
    ])
    src = _write(tmp_path / "docs", {"README.md": readme_md, "other.md": other_md, "ext.html": ext_html})
    pages = docgen.find_pages(src)

    real_html_info = docgen._HtmlInfo
    parsed_texts: list[str] = []

    class RecordingHtmlInfo(real_html_info):
        def __init__(self, text: str):
            parsed_texts.append(text)
            super().__init__(text)

    monkeypatch.setattr(docgen, "_HtmlInfo", RecordingHtmlInfo)
    assert docgen.check(pages) == []

    # ext.html 被两页共引用 6 次，只解析 1 次
    assert sum("EXT_TARGET_MARKER" in t for t in parsed_texts) == 1
    # 渲染后带标题 id 的 README.md / other.md 各自只被 check() 解析 1 次
    assert sum('id="首页节-1"' in t for t in parsed_texts) == 1
    assert sum('id="目标节-1"' in t for t in parsed_texts) == 1
    # 总调用：2 份 md 各在 _render 内 1 次 + check() 缓存 1 次 + ext.html 1 次 = 5
    assert len(parsed_texts) == 2 * len(pages) + 1

    # 坏锚点在缓存下依然会被准确拦截
    (src / "README.md").write_text(readme_md + "\n[坏锚](other.md#没有这节) [坏外锚](ext.html#missing)\n", encoding="utf-8")
    bad = docgen.check(docgen.find_pages(src))
    assert any("锚点不存在 other.md#没有这节" in p for p in bad)
    assert any("锚点不存在 ext.html#missing" in p for p in bad)
