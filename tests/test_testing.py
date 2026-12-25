"""`msui.testing`（样式闸门函数库）的自测，含全部自证测试。

`msui.testing` 本体不依赖 pytest —— 消费者在自己仓里用三五行 pytest 调它。
这里做三件事：

  1. 对包内 `tokens.css` + `base.css` 自身把一遍闸门（对比度全绿、无游离
     色值）—— 共享侧一次把关，消费者不必替包内文件负责；
  2. 验证库函数本身（WCAG 公式、合并、扫描、白名单校验）的行为；
  3. 自证：喂坏 token 必红、允许清单外的十六进制必红、白名单双向核验 ——
     一条永远不会红的检查等于没有检查。
"""
from __future__ import annotations

import re
from pathlib import Path

import pytest

from msui import testing as msui_testing
from msui.resources import (
    ASSET_NAMES,
    BASE_CSS_NAME,
    RUNLOG_JS_NAME,
    THEME_JS_NAME,
    TOKENS_CSS_NAME,
    TOKENS_LIGHT_CSS_NAME,
    asset_path,
    base_css_path,
    parse_tokens,
    tokens_css_path,
)
from msui.testing import (
    ALLOWED_HEX_FILE_NAMES,
    BASE_TOKEN_PAIRS,
    CONTROL_MINIMUM,
    DISABLED_MINIMUM,
    HEX_COLOR_RE,
    NON_HEX_TOKENS,
    SEPARATOR_MINIMUM,
    TEXT_MINIMUM,
    THEMES,
    TokenPair,
    contrast_failures,
    contrast_ratio,
    format_contrast_failures,
    format_stray_hex,
    hex_tokens,
    merge_tokens,
    relative_luminance,
    scan_stray_hex,
    theme_colors,
)


@pytest.fixture(scope="module")
def all_tokens() -> dict[str, str]:
    return parse_tokens(tokens_css_path().read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def colors(all_tokens: dict[str, str]) -> dict[str, str]:
    return hex_tokens(all_tokens)


# ---------------------------------------------------------------------------
# WCAG 公式本身
# ---------------------------------------------------------------------------


def test_contrast_ratio_hits_the_two_ends_of_the_scale():
    assert contrast_ratio("#000000", "#ffffff") == pytest.approx(21.0, abs=0.01)
    assert contrast_ratio("#141417", "#141417") == pytest.approx(1.0, abs=0.001)


def test_contrast_ratio_does_not_care_which_one_is_the_foreground():
    assert contrast_ratio("#f4f4f5", "#141417") == pytest.approx(
        contrast_ratio("#141417", "#f4f4f5")
    )


def test_relative_luminance_rejects_malformed_colors():
    for bad in ("#fff", "#12345", "rgba(0,0,0,.5)", ""):
        with pytest.raises(ValueError):
            relative_luminance(bad)


# ---------------------------------------------------------------------------
# merge_tokens：对比度检查吃「合成后」的字典，合并由这里代办
# ---------------------------------------------------------------------------


def test_merge_tokens_override_wins_and_new_keys_join():
    base = {"brand": "#db021d", "text": "#f4f4f5"}
    override = {"brand": "#0055aa", "extra": "#123456"}
    merged = merge_tokens(base, override)
    assert merged == {"brand": "#0055aa", "text": "#f4f4f5", "extra": "#123456"}
    # 两个入参都不被改动
    assert base["brand"] == "#db021d"
    assert "text" not in override


def test_contrast_gate_consumes_the_merged_dict(all_tokens: dict[str, str]):
    """闸门读的是合成结果：override 把 muted 改到看不见，合成后必红；不合并则绿。"""
    override = {"muted": "#1c1c20"}  # 几乎等于 --card 的 #1a1a1f
    merged_colors = hex_tokens(merge_tokens(all_tokens, override))
    failures = contrast_failures(merged_colors)
    assert failures, "override 合成进去之后闸门必须看得见它"
    assert any("弱化文字" in pair.what for pair in failures)
    # 同一份 tokens 不合并 override 时全绿——红确实是合并带来的
    assert not contrast_failures(hex_tokens(all_tokens))


# ---------------------------------------------------------------------------
# 非十六进制白名单：双向自证
# ---------------------------------------------------------------------------


def test_whitelist_members_actually_exist_and_are_non_hex(all_tokens: dict[str, str]):
    """方向一：白名单不能是摆设——每个成员真在 tokens.css 里、且真不是 hex。"""
    for name in NON_HEX_TOKENS:
        assert name in all_tokens, f"白名单里的 --{name} 在 tokens.css 里不存在了"
        assert not HEX_COLOR_RE.match(all_tokens[name]), (
            f"--{name} 现在是合法 hex 值了，应从 NON_HEX_TOKENS 移出、"
            "正常参与对比度断言"
        )


def test_every_declared_token_is_either_hex_or_explicitly_whitelisted(
    all_tokens: dict[str, str],
):
    """包内 tokens.css 不许漏出一个闸门完全不知道的怪值。"""
    for name, value in all_tokens.items():
        assert HEX_COLOR_RE.match(value) or name in NON_HEX_TOKENS, (
            f"--{name}: {value!r} 既不是 #rrggbb，也没登记进 NON_HEX_TOKENS"
        )


def test_display_font_token_registered_and_base_css_consumes_it(
    all_tokens: dict[str, str],
):
    """展示型字号档（大读数界面用）：--font-display 三处齐活。

    tokens.css 里有它、值是 px 字号（不是色值，所以必须登记进
    NON_HEX_TOKENS 白名单，否则 hex_tokens 当场炸）、base.css 的 .display
    类真的消费它——三处少一处，「零自定义样式也能承载大读数」就不成立。
    """
    assert all_tokens.get("font-display", "").endswith("px"), (
        "tokens.css 里缺 --font-display 字号档"
    )
    assert "font-display" in NON_HEX_TOKENS, (
        "--font-display 不是色值，必须登记进 NON_HEX_TOKENS 白名单"
    )
    base = base_css_path().read_text(encoding="utf-8")
    assert ".display" in base, "base.css 里没有承载大读数的 .display 类"
    assert "var(--font-display)" in base, ".display 的字号必须走 --font-display 档"


def test_field_label_token_registered_and_base_css_consumes_it(
    all_tokens: dict[str, str],
):
    """表单行的标签列宽 --field-label：三处齐活，与 --font-display 同一口径。

    tokens.css 里有它、值是 px 量值（不是色值，所以必须登记进 NON_HEX_TOKENS，
    否则 hex_tokens 当场炸）、base.css 的 .field 真的消费它——三处少一处，
    「多行表单的输入框左边缘对齐」就没有唯一来源了。
    """
    assert all_tokens.get("field-label", "").endswith("px"), (
        "tokens.css 里缺 --field-label 标签列宽"
    )
    assert "field-label" in NON_HEX_TOKENS, (
        "--field-label 不是色值，必须登记进 NON_HEX_TOKENS 白名单"
    )
    base = base_css_path().read_text(encoding="utf-8")
    assert ".field" in base, "base.css 里没有承载表单行的 .field 类"
    assert "var(--field-label)" in base, "标签列宽必须走 --field-label 档"


def test_font_mono_token_registered_and_base_css_consumes_it(
    all_tokens: dict[str, str],
):
    """日志区的等宽字体族 --font-mono：三处齐活，与 --font-display 同一口径。

    tokens.css 里有它、值是一串字体族（不是色值，所以必须登记进 NON_HEX_TOKENS，
    否则 hex_tokens 当场炸）、base.css 的 .log 真的消费它——三处少一处，日志区
    就会退回正文那套比例字体，路径与时间戳对不齐。
    """
    value = all_tokens.get("font-mono", "")
    assert "," in value, "tokens.css 里缺 --font-mono 等宽字体族"
    assert value.rstrip().endswith("monospace"), (
        "字体族的最后一档必须是通用的 monospace：前面那些具体字体名在哪个平台"
        "缺席都可能，兜底那一档不能少"
    )
    assert "font-mono" in NON_HEX_TOKENS, (
        "--font-mono 不是色值，必须登记进 NON_HEX_TOKENS 白名单"
    )
    base = base_css_path().read_text(encoding="utf-8")
    assert ".log" in base, "base.css 里没有承载日志区的 .log 类"
    assert "var(--font-mono)" in base, "日志区的字体必须走 --font-mono 档"


def test_scrim_token_registered_and_base_css_consumes_it(all_tokens: dict[str, str]):
    """模态遮罩 --scrim：半透明晕染（所以进白名单、不参与对比度断言），
    消费者是 base.css 的 dialog::backdrop。"""
    assert all_tokens.get("scrim", "").startswith("rgba("), (
        "遮罩必须是半透明的——不透光的话底层整个消失，用户失去上下文"
    )
    assert "scrim" in NON_HEX_TOKENS
    base = base_css_path().read_text(encoding="utf-8")
    assert "dialog::backdrop" in base and "var(--scrim)" in base


def test_hex_tokens_raises_on_unregistered_non_hex_value():
    """方向二：没登记的非 hex 值当场报错，不被闸门悄悄放过。"""
    with pytest.raises(ValueError, match="rogue"):
        hex_tokens({"rogue": "rgba(0, 0, 0, 0.5)"})


def test_hex_tokens_accepts_a_caller_supplied_whitelist():
    """消费者的 override 可以带自己的非 hex 变量，用显式入参登记。"""
    result = hex_tokens(
        {"rogue": "rgba(0, 0, 0, 0.5)", "text": "#f4f4f5"},
        non_hex={"rogue"} | NON_HEX_TOKENS,
    )
    assert result == {"text": "#f4f4f5"}


# ---------------------------------------------------------------------------
# 对比度闸门：包内 tokens.css + 基础登记表，全绿
# ---------------------------------------------------------------------------


def test_every_registered_pair_in_package_tokens_is_readable(colors: dict[str, str]):
    """共享侧一次把关：基础登记表对包内 tokens.css 全部达标。"""
    failures = contrast_failures(colors)
    assert not failures, format_contrast_failures(failures, colors)


def test_the_gate_really_goes_red_when_a_token_becomes_unreadable(colors: dict[str, str]):
    """自证：故意把 muted 调到几乎融进 card 底，闸门必须红。

    断言里的字面量与登记表的 `what` 文案是配套的——改登记表文案时必须同步
    改这里，否则这条自证会静默失效、失效方式恰好是绿。前置断言先确认被喂坏
    的键真的存在，token 改名时这里当场炸、而不是悄悄测了个寂寞。
    """
    assert "muted" in colors, "token 名变了？自证喂坏的键必须真实存在"
    broken = dict(colors)
    broken["muted"] = "#1c1c20"  # 几乎等于 --card 的 #1a1a1f

    failures = contrast_failures(broken)

    assert failures, "把弱化文字调到几乎看不见，闸门居然还是绿的"
    assert any(
        pair.foreground == "muted" and "弱化文字" in pair.what for pair in failures
    )


def test_failure_message_names_the_pair_in_words(colors: dict[str, str]):
    """红了报的是登记表里的人话 + 实际比值 + 档位下限，不是两串十六进制。"""
    broken = dict(colors)
    broken["muted"] = "#1c1c20"
    message = format_contrast_failures(contrast_failures(broken), broken)
    assert "弱化文字" in message
    assert str(DISABLED_MINIMUM) in message


# ---------------------------------------------------------------------------
# 官方浅色主题 tokens-light.css（票 #23）：同一张登记表、同一套档位
# ---------------------------------------------------------------------------

LIGHT_SELECTOR = ':root[data-theme="light"]'


@pytest.fixture(scope="module")
def light_text() -> str:
    return asset_path(TOKENS_LIGHT_CSS_NAME).read_text(encoding="utf-8")


@pytest.fixture(scope="module")
def light_colors(all_tokens: dict[str, str], light_text: str) -> dict[str, str]:
    """浅色生效时页面上的那份 token：深色全集 + 浅色覆写（与层叠结果同构）。"""
    return hex_tokens(merge_tokens(all_tokens, parse_tokens(light_text)))


def test_light_theme_is_scoped_to_the_data_theme_switch_only(light_text: str):
    """整份文件只有 `:root[data-theme="light"]` 一个规则块。

    消费者 <link> 了它、但没打开开关时，页面必须与深色**一个像素不差**——
    文件里但凡多出一个 `:root { … }` 块，就会悄悄改掉深色下的值。
    """
    without_comments = re.sub(r"/\*.*?\*/", "", light_text, flags=re.DOTALL)
    selectors = [s.strip() for s in re.findall(r"([^{}]+)\{", without_comments)]
    assert selectors == [LIGHT_SELECTOR]


def test_light_theme_overrides_every_colour_token_and_invents_none(
    all_tokens: dict[str, str], light_text: str
):
    """浅色只覆写 tokens.css 里已有的颜色 token，且一个不漏。

    漏一个 = 浅色页面里混进一块深色值（比如一条深色的分隔线）；多一个 = 组件
    样式吃不到它，白写。量值 token（间距、字号、列宽、字体族）与主题无关，
    不在覆写范围里。
    """
    light = parse_tokens(light_text)
    measures = {
        name for name in NON_HEX_TOKENS
        if not all_tokens[name].startswith("rgba(")
    }
    colour_tokens = set(all_tokens) - measures
    assert set(light) == colour_tokens, (
        f"浅色漏覆写：{sorted(colour_tokens - set(light))}；"
        f"多出来的：{sorted(set(light) - colour_tokens)}"
    )


def test_every_registered_pair_in_light_theme_is_readable(light_colors: dict[str, str]):
    """浅色过的是同一张 BASE_TOKEN_PAIRS、同一套档位——不为浅色另开一张宽松的表。"""
    failures = contrast_failures(light_colors)
    assert not failures, format_contrast_failures(failures, light_colors)


def test_light_gate_really_goes_red_on_a_light_specific_regression(
    light_colors: dict[str, str],
):
    """自证：把浅色的 on-brand 写成浅色的 --text（黑），闸门必须点名主按钮文字。

    这正是票 #23 撞出来的那个缺口——红底黑字——在闸门里的样子。
    """
    broken = {**light_colors, "on-brand": light_colors["text"]}
    failed = {(p.foreground, p.background) for p in contrast_failures(broken)}
    assert ("on-brand", "brand") in failed


def test_text_on_brand_stays_light_in_the_light_theme(light_colors: dict[str, str]):
    """浅色下 --text 是深色字，--on-brand 仍是浅色字：两者必须分家。"""
    assert light_colors["on-brand"] != light_colors["text"]
    assert relative_luminance(light_colors["on-brand"]) > relative_luminance(
        light_colors["text"]
    )


# ---------------------------------------------------------------------------
# theme_colors：消费者的登记项（MY_PAIRS）深色、浅色各过一遍
# ---------------------------------------------------------------------------

OTHER_BRAND = "#0055aa"


def test_themes_cover_dark_and_light():
    """示例闸门按 THEMES 参数化——少了 light，消费者的 MY_PAIRS 就又只按深色算。"""
    assert THEMES == ("dark", "light")


def test_theme_colors_without_override_match_the_packaged_themes(
    colors: dict[str, str], light_colors: dict[str, str]
):
    assert theme_colors("dark") == colors
    assert theme_colors("light") == light_colors
    assert theme_colors("light") != theme_colors("dark")


def test_theme_colors_rejects_an_unknown_theme():
    with pytest.raises(ValueError):
        theme_colors("sepia")


def test_plain_root_override_is_shadowed_by_the_light_theme(light_colors: dict[str, str]):
    """`:root { --brand }` 只管深色：浅色下 `:root[data-theme="light"]` 更具体，
    页面上画的是浅色那份品牌色——闸门也得按它算，不拿一个不生效的值糊弄。"""
    override = f":root {{ --brand: {OTHER_BRAND}; }}"
    assert theme_colors("dark", override)["brand"] == OTHER_BRAND
    assert theme_colors("light", override)["brand"] == light_colors["brand"]


def test_override_written_for_both_themes_wins_in_both():
    override = f':root, :root[data-theme="light"] {{ --brand: {OTHER_BRAND}; }}'
    assert theme_colors("dark", override)["brand"] == OTHER_BRAND
    assert theme_colors("light", override)["brand"] == OTHER_BRAND


def test_light_only_override_leaves_dark_alone(colors: dict[str, str]):
    override = f":root[data-theme='light'] {{ --brand: {OTHER_BRAND}; }}"
    assert theme_colors("dark", override)["brand"] == colors["brand"]
    assert theme_colors("light", override)["brand"] == OTHER_BRAND


def test_consumer_pair_that_only_breaks_in_light_goes_red_in_light():
    """自证：消费者登记「白字画在卡片上」——深色下卡片是深的、过；浅色下卡片
    是白的、白字白底。只按深色算会漏掉，按 THEMES 两遍算必须在浅色那遍红。"""
    my_pairs = (TokenPair("自登记：白字写在卡片上", "on-brand", "card", TEXT_MINIMUM),)
    assert contrast_failures(theme_colors("dark"), my_pairs) == []
    assert contrast_failures(theme_colors("light"), my_pairs) == list(my_pairs)


def test_theme_colors_parses_root_overrides_after_charset_and_import_and_triggers_gate():
    """override.css 顶部含 @charset / @import 分号语句时，不能把随后的 :root 块吞掉导致闸门假绿。"""
    override = """
    @charset "UTF-8";
    @import url("https://example.com/fonts.css?a=1;b=2");
    @import "extra.css" screen;
    :root { --muted: #1c1c20; }
    @media (prefers-contrast: more) {
      :root { --muted: #ffffff; }
      :root[data-theme="light"] { --muted: #000000; }
    }
    :root[data-theme="light"] { --muted: #f5f5f7; }
    """
    dark_colors = theme_colors("dark", override)
    light_colors = theme_colors("light", override)

    assert dark_colors["muted"] == "#1c1c20"
    assert light_colors["muted"] == "#f5f5f7"

    dark_failures = contrast_failures(dark_colors)
    light_failures = contrast_failures(light_colors)
    assert any(pair.foreground == "muted" for pair in dark_failures)
    assert any(pair.foreground == "muted" for pair in light_failures)


def test_theme_colors_preserves_cascade_after_top_level_at_statements(
    light_colors: dict[str, str],
):
    """顶层分号 @ 语句之后，深浅主题层叠规则与嵌套 @ 块忽略行为保持不变。"""
    override = f"""
    @charset "UTF-8";
    @import url(data:text/css;charset=utf-8,body{{color:red}});
    @layer base, theme;
    @layer theme {{
      :root {{ --brand: #998877; }}
    }}
    :root {{ --brand: {OTHER_BRAND}; }}
    """
    assert theme_colors("dark", override)["brand"] == OTHER_BRAND
    assert theme_colors("light", override)["brand"] == light_colors["brand"]


def test_override_with_escaped_quote_namespace_and_light_only_at_statements(
    colors: dict[str, str],
):
    """含转义引号的 @import、@namespace 及仅浅色覆写块在顶层 @ 语句之后仍能正确解析。"""
    from msui.testing import _split_override

    override = """
    @charset "UTF-8";
    @import "quoted\\";semi.css";
    @import url(data:text/css;charset=utf-8,:root{--brand:#deadbe});
    @namespace svg "http://www.w3.org/2000/svg";
    :root { --brand: #112233; --muted: #1c1c20; }
    @media (prefers-contrast: more) {
      :root { --brand: #998877; }
    }
    :root[data-theme='light'] { --brand: #445566; }
    """
    plain, light = _split_override(override)
    assert "#112233" in plain
    assert "#deadbe" not in plain
    assert "#998877" not in plain
    assert "#445566" in light
    assert theme_colors("dark", override)["brand"] == "#112233"
    assert theme_colors("light", override)["brand"] == "#445566"

    light_only = """
    @charset "UTF-8";
    @import url("light;extra.css");
    @media (max-width: 700px) {
      :root[data-theme='light'] { --brand: #998877; }
    }
    :root[data-theme='light'] { --brand: #445566; }
    """
    plain2, light2 = _split_override(light_only)
    assert plain2 == ""
    assert "#445566" in light2
    assert "#998877" not in light2
    assert theme_colors("dark", light_only)["brand"] == colors["brand"]
    assert theme_colors("light", light_only)["brand"] == "#445566"


# ---------------------------------------------------------------------------
# 登记表结构约定
# ---------------------------------------------------------------------------


def test_separator_pairs_are_held_to_the_relaxed_threshold_not_text():
    """分隔线档是有意放宽的 1.3，不是偷偷套用正文的 4.5。"""
    separator_pairs = [
        p for p in BASE_TOKEN_PAIRS if p.foreground.startswith("border")
    ]
    assert separator_pairs
    assert all(p.minimum == SEPARATOR_MINIMUM for p in separator_pairs)


def test_muted_pairs_are_held_to_three_not_the_text_minimum():
    """弱化文字档是 3.0，不是正文的 4.5——muted 系组合本来就卡在两者之间。"""
    muted_pairs = [p for p in BASE_TOKEN_PAIRS if p.foreground == "muted"]
    assert muted_pairs
    assert all(p.minimum == DISABLED_MINIMUM for p in muted_pairs)


def test_progress_fill_is_registered_against_the_colour_it_actually_touches():
    """进度条填充：档位 3.0（图形控件），底是**真正相邻**的轨道。

    填充画在轨道上、边挨边，所以是 brand vs track；轨道下面的 card / win 与
    填充中间隔着轨道，不是进度条这条相邻关系的底。本条只盯进度条那一条 ——
    brand 还有主按钮那两条（vs card / vs win），那是另一处真实相邻关系，由
    下面 test_primary_button_edges_are_registered_against_both_surfaces 管。
    """
    fill_pairs = [p for p in BASE_TOKEN_PAIRS if p.what.startswith("进度条填充")]
    assert fill_pairs, "缺少进度条填充的登记项"
    assert all(p.foreground == "brand" for p in fill_pairs)
    assert all(p.minimum == CONTROL_MINIMUM for p in fill_pairs)
    assert {p.background for p in fill_pairs} == {"track"}, (
        "填充紧挨着的是轨道 --track，不是它下面的 card / win"
    )


def test_primary_button_edges_are_registered_against_both_surfaces():
    """主按钮的形状边界：`--brand` 同时是填充与描边，四周就是卡片底或窗底。

    base.css 里 `button.primary { background: var(--brand); border-color:
    var(--brand) }` —— 这两对颜色在页面上天天边挨边，WCAG 1.4.11 要的
    「非文字内容的形状分得出来」就卡在它们身上，档位 3.0。

    这条测试是回归闸门：前一版这两条的**标签**写错成「进度条填充」，修的人
    把标签当成内容、连颜色组合一起删了，只留下 brand vs track。而 track
    (#0b0b0d) 比 card(#1a1a1f) 更暗，brand vs card 永远比 brand vs track 更
    紧 —— 删掉的正是卡关的那两条，留下的是松的那条。
    """
    backgrounds = {
        p.background
        for p in BASE_TOKEN_PAIRS
        if p.foreground == "brand" and p.minimum == CONTROL_MINIMUM
    }
    assert {"card", "win"} <= backgrounds, (
        "主按钮的填充与描边都是 --brand，四周是 card 或 win —— 两条都要登记"
    )


def test_primary_button_edges_would_fail_a_darker_brand():
    """自证：这两条不是摆设。把 --brand 换成更暗的红，闸门必须点名主按钮。

    #c00219 下 brand vs card 2.69、brand vs win 2.86，双双掉到 3.0 以下，而
    brand vs track 还有 3.06 —— 只登记 track 的那一版会报「全绿」。
    """
    colors = hex_tokens(parse_tokens(tokens_css_path().read_text(encoding="utf-8")))
    failures = contrast_failures({**colors, "brand": "#c00219"}, BASE_TOKEN_PAIRS)
    failed = {(p.foreground, p.background) for p in failures}
    assert ("brand", "card") in failed and ("brand", "win") in failed, (
        "更暗的 brand 下主按钮两条边界都该红；报文：\n"
        + format_contrast_failures(failures, {**colors, "brand": "#c00219"})
    )


def test_track_is_a_solid_colour_that_the_gate_can_actually_check(
    all_tokens: dict[str, str], colors: dict[str, str]
):
    """凹陷式轨道：--track 是实色、不在白名单里，两条相邻关系各自达标。

    三件事一起立才算数——轨道是 hex（半透明的话 contrast_ratio 根本算不了，
    只能靠白名单绕过去）、它没被登记进 NON_HEX_TOKENS（登记了就等于退出闸门）、
    以及两条真实相邻关系：填充对轨道过控件档，描边对轨道过分隔线档（「轨道
    边界看得见」这件事由描边承担，轨道自己对卡片只有 1.13:1、够不到 1.3）。
    """
    assert HEX_COLOR_RE.match(all_tokens.get("track", "")), (
        "--track 是凹陷式实色轨道，必须是 #rrggbb —— 改回半透明就等于退出闸门"
    )
    assert "track" not in NON_HEX_TOKENS, "--track 是实色，不许再挂在非 hex 白名单上"
    assert contrast_ratio(colors["brand"], colors["track"]) >= CONTROL_MINIMUM
    assert contrast_ratio(colors["border"], colors["track"]) >= SEPARATOR_MINIMUM
    assert contrast_ratio(colors["track"], colors["card"]) < SEPARATOR_MINIMUM, (
        "轨道自己要是也过了分隔线档，描边那条登记就该重新讨论——本条盯着"
        "「为什么需要描边」这个前提别在无人察觉时失效"
    )


def test_control_threshold_is_exported_as_its_own_knob():
    """控件档与弱化文字档数值相同、含义不同，所以是两个常量、都在公开面上。

    合成一个的话，日后调「弱化文字还看得见」的下限会顺手改掉「图形控件的
    形状分得出来」，反之亦然。
    """
    assert CONTROL_MINIMUM == 3.0
    assert "CONTROL_MINIMUM" in msui_testing.__all__


def test_text_on_brand_goes_through_its_own_token_and_is_registered(
    all_tokens: dict[str, str],
):
    """品牌色上的文字走 --on-brand（票 #23）：tokens 有它、base.css 主按钮吃它、
    登记表在文字档盯着它对 brand / brand-down 两种底。

    深色下 --on-brand 与 --text 同值——这是「主按钮外观与现状等价」的证据，
    已发版的三个消费者升级后一个像素都不该变。浅色主题下 --text 变黑，
    还写 var(--text) 的话就是红底黑字，所以这里不能再借道 --text。
    """
    assert all_tokens.get("on-brand") == all_tokens["text"], (
        "深色下 --on-brand 必须与 --text 同值：主按钮外观与 0.9.0 等价"
    )
    base = base_css_path().read_text(encoding="utf-8")
    primary = base[base.index("button.primary, .btn.primary {"):]
    primary = primary[: primary.index("}")]
    assert "color: var(--on-brand)" in primary, "主按钮文字应走 --on-brand"
    assert "var(--text)" not in primary, "主按钮文字不许再借道 --text"
    registered = {
        (p.foreground, p.background)
        for p in BASE_TOKEN_PAIRS
        if p.minimum == TEXT_MINIMUM
    }
    assert {("on-brand", "brand"), ("on-brand", "brand-down")} <= registered
    assert ("text", "brand") not in registered, (
        "主按钮文字已不是 --text：留着这条等于登记一对页面上不存在的组合"
    )


def test_error_and_brand_each_have_their_own_registered_combo():
    """error 与 brand 是两个变量、分立登记，永不共用同一条。"""
    error_pairs = [p for p in BASE_TOKEN_PAIRS if p.foreground == "error"]
    brand_pairs = [
        p for p in BASE_TOKEN_PAIRS if p.background in ("brand", "brand-down")
    ]
    assert error_pairs, "缺少 error 前景的组合"
    assert brand_pairs, "缺少 brand 底的组合"
    assert not (set(error_pairs) & set(brand_pairs))


# ---------------------------------------------------------------------------
# 消费者追加自己页面的登记项
# ---------------------------------------------------------------------------


def test_consumers_can_append_their_own_pairs(colors: dict[str, str]):
    """基础表是元组，消费者 `BASE_TOKEN_PAIRS + (自己的登记项,)` 即可追加。

    前景既可以写 token 名，也可以写 `#` 开头的字面色值（基础表自己不用
    字面色——base.css 禁止字面色值，但消费者页面里的固定色允许这样登记）。
    """
    appended = BASE_TOKEN_PAIRS + (
        TokenPair("消费者示例·主文字（bg 底）", "text", "bg", TEXT_MINIMUM),
        TokenPair("消费者示例·字面白（brand 底）", "#ffffff", "brand", TEXT_MINIMUM),
    )
    assert not contrast_failures(colors, appended)


def test_an_appended_unreadable_pair_turns_the_gate_red(colors: dict[str, str]):
    bad = TokenPair("消费者示例·同色对同色", "card", "card", TEXT_MINIMUM)
    failures = contrast_failures(colors, BASE_TOKEN_PAIRS + (bad,))
    assert failures == [bad]


# ---------------------------------------------------------------------------
# 防游离扫描：目录与允许清单都是显式入参
# ---------------------------------------------------------------------------


def test_package_shipped_css_has_no_stray_hex():
    """共享侧一次把关：把允许清单收窄到只剩 tokens.css，连 base.css 也要受检。

    base.css 承诺色彩只经 var(--…) 引用——这条就是盯着它的那双眼睛。
    """
    package_dir = tokens_css_path().parent
    offenders = scan_stray_hex(
        package_dir, allowed_names=(TOKENS_CSS_NAME, TOKENS_LIGHT_CSS_NAME)
    )
    assert not offenders, format_stray_hex(offenders)


def test_scan_catches_hex_in_an_unlisted_file(tmp_path: Path):
    (tmp_path / "app.css").write_text("h1 { color: #fff; }", encoding="utf-8")
    offenders = scan_stray_hex(tmp_path)
    assert list(offenders) == [tmp_path / "app.css"]
    assert offenders[tmp_path / "app.css"] == ["#fff"]


def test_scan_catches_every_hex_shape(tmp_path: Path):
    """3/4/6/8 位形态都要抓到；两位的 `#12` 不是色值、不抓。"""
    (tmp_path / "page.html").write_text(
        "<i style='color:#fff'></i> #ffff #ffffff #ffffff80 第#12条", encoding="utf-8"
    )
    offenders = scan_stray_hex(tmp_path)
    assert offenders[tmp_path / "page.html"] == ["#fff", "#ffff", "#ffffff", "#ffffff80"]


def test_scan_skips_the_landed_copies_by_default(tmp_path: Path):
    """允许清单 = tokens.css / tokens-light.css / base.css / theme.js / runlog.js 五份副本 + override.css。

    copy_assets 把包里三份 css + theme.js + runlog.js 落进消费者的页面目录、消费者再放一份改色的
    override.css，这几份里合法地含着 hex；包内文件的干净由包自己的 CI 把关，
    不用消费者管。tokens-light.css 不在清单里的话，消费者升级之后闸门当场红
    在一份不归他管的文件上。
    """
    assert set(ALLOWED_HEX_FILE_NAMES) == {
        TOKENS_CSS_NAME,
        TOKENS_LIGHT_CSS_NAME,
        BASE_CSS_NAME,
        THEME_JS_NAME,
        RUNLOG_JS_NAME,
        "zoom.js",
        "ui.js",
        "override.css",
    }
    # 由 ASSET_NAMES 派生：新增落地资产时允许清单自动跟上，不必散改
    assert set(ALLOWED_HEX_FILE_NAMES) == {*ASSET_NAMES, "override.css"}
    for name in ALLOWED_HEX_FILE_NAMES:
        (tmp_path / name).write_text(":root { --brand: #0055aa; }", encoding="utf-8")
    assert scan_stray_hex(tmp_path) == {}


def test_scan_with_empty_allowlist_flags_even_a_tokens_copy(tmp_path: Path):
    """自证：允许清单是显式入参、真的在起作用——清空它，副本立刻被抓。"""
    (tmp_path / TOKENS_CSS_NAME).write_text(":root { --brand: #0055aa; }", encoding="utf-8")
    offenders = scan_stray_hex(tmp_path, allowed_names=())
    assert offenders == {tmp_path / TOKENS_CSS_NAME: ["#0055aa"]}


def test_scan_recurses_and_only_reads_frontend_suffixes(tmp_path: Path):
    (tmp_path / "sub").mkdir()
    (tmp_path / "sub" / "deep.js").write_text("el.style.color = '#123456';", encoding="utf-8")
    (tmp_path / "notes.md").write_text("色值示例 #abcdef", encoding="utf-8")
    (tmp_path / "gen.py").write_text("COLOR = '#abcdef'", encoding="utf-8")
    offenders = scan_stray_hex(tmp_path)
    assert list(offenders) == [tmp_path / "sub" / "deep.js"]


def test_format_stray_hex_formats_empty_and_offending_files(tmp_path: Path):
    """空清单返回空串；有违规时逐行列出路径和字面色值，方便测试断言直接可读。"""
    assert format_stray_hex({}) == ""
    css_file = tmp_path / "app.css"
    js_file = tmp_path / "app.js"
    report = format_stray_hex({css_file: ["#fff", "rgb(1, 2, 3)"], js_file: ["#123456"]})
    assert "手写十六进制色值" in report
    assert f"  {css_file}: ['#fff', 'rgb(1, 2, 3)']" in report
    assert f"  {js_file}: ['#123456']" in report


# ---------------------------------------------------------------------------
# 自己的版式 layout.css：不许重定义 base.css 已有的选择器
# ---------------------------------------------------------------------------


def test_redefining_a_base_selector_is_caught_and_a_new_one_is_not():
    """「一家人」的底线：消费者自己的 css 可以加新选择器，不许改共享部件的长相。"""
    from msui.testing import redefined_base_selectors

    css = """
    .nav { display: flex; }
    button { border-radius: 0; }
    .nav button:hover { color: var(--text); }
    button { padding: 0; }
    """
    assert redefined_base_selectors(css) == ["button"], "同一条写两遍只报一次"


def test_the_comparison_is_by_whole_selector_and_survives_formatting():
    """写法差异（空白、组合符两侧空格、属性值引号、逗号分组、@media 里嵌着）
    不能让重定义漏网；反过来按「整条选择器」比对，只撞类名不算。"""
    from msui.testing import redefined_base_selectors

    css = """
    /* button { 注释里的不算 } */
    .seg   button.on,.nav{ color: var(--text); }
    @media (max-width: 700px) {
      button.switch[aria-checked=true]::after { left: 0; }
    }
    .toolbar>*+* { margin: 0; }
    .icon { width: 1px; }
    .dot { width: 1px; }
    @keyframes button { from { opacity: 0; } to { opacity: 1; } }
    """
    assert redefined_base_selectors(css) == [
        ".seg button.on",
        'button.switch[aria-checked=true]::after',
        ".toolbar>*+*",
    ]


def test_every_selector_of_base_css_counts_as_taken():
    """自证扫描没坏：把 base.css 自己当消费者文件喂进去，#22 交接清单里的
    代表（含 @media 里嵌着的、伪元素的、分组的）全部被认出。"""
    from msui.testing import redefined_base_selectors

    hits = redefined_base_selectors(base_css_path().read_text(encoding="utf-8"))
    for expected in (
        "html",
        "body",
        "button",
        "button:hover",
        ".seg button",
        ".grid tbody tr.sel",
        "td.num",
        "th.num",
        ".chip.on",
        ".search input",
        "button.icon",
        ".empty .icon",
        "button.switch[aria-checked=true]::after",
        ".dot::before",
        "body.app .cols",
        "progress::-webkit-progress-bar",
    ):
        assert expected in hits, f"{expected} 没被认作 base.css 已有选择器"
    assert ".dot" not in hits and ".icon" not in hits and "from" not in hits


def test_scan_reads_own_css_and_inline_style_but_skips_the_package_copies(tmp_path: Path):
    """消费者页面目录：layout.css（或任意名）与 html 里的内联 <style> 都受检；
    copy_assets 落下的三份副本不受检（base.css 副本当然「重定义」了全部）。"""
    from msui.resources import ASSET_NAMES
    from msui.testing import scan_base_redefinitions

    for name in ASSET_NAMES:
        (tmp_path / name).write_text("button { color: var(--text); }", encoding="utf-8")
    (tmp_path / "layout.css").write_text(
        ".nav { gap: 2px; }\n.seg button { padding: 0; }", encoding="utf-8"
    )
    (tmp_path / "sub").mkdir()
    (tmp_path / "sub" / "extra.css").write_text(".card { padding: 0; }", encoding="utf-8")
    (tmp_path / "index.html").write_text(
        "<!-- 注释里的 <style>button {}</style> 不算 --><head><style>\n"
        ".ln-ok { color: var(--ok); }\ndialog { width: 90%; }\n</style></head>"
        "<p style='color: var(--muted)'>button { }</p>",
        encoding="utf-8",
    )
    (tmp_path / "clean.html").write_text("<style>.mine { gap: 0; }</style>", encoding="utf-8")
    (tmp_path / "app.js").write_text("const css = 'button {}';", encoding="utf-8")

    assert scan_base_redefinitions(tmp_path) == {
        tmp_path / "index.html": ["dialog"],
        tmp_path / "layout.css": [".seg button"],
        tmp_path / "sub" / "extra.css": [".card"],
    }


def test_layout_css_is_the_consumers_own_file_and_its_colours_stay_scanned(tmp_path: Path):
    """layout.css 是消费者自己的、要入仓的文件：copy_assets 不落它、不碰它
    （pages/.gitignore 与 ASSET_NAMES 由契约测试钉成同一份，所以也不会被忽略）；
    它不在 hex 允许清单里——配色照旧只许 var(--token)，手写 hex 当场被抓。"""
    from msui.resources import ASSET_NAMES, copy_assets
    from msui.testing import LAYOUT_CSS_NAME

    assert LAYOUT_CSS_NAME == "layout.css"
    assert LAYOUT_CSS_NAME not in ASSET_NAMES
    assert LAYOUT_CSS_NAME not in ALLOWED_HEX_FILE_NAMES

    own = tmp_path / LAYOUT_CSS_NAME
    own.write_text(".nav button.on::after { background: #db021d; }", encoding="utf-8")
    assert copy_assets(tmp_path) == tmp_path
    assert own.read_text(encoding="utf-8") == ".nav button.on::after { background: #db021d; }"
    assert scan_stray_hex(tmp_path) == {own: ["#db021d"]}


def test_the_redefinition_report_names_file_selector_and_the_way_out(tmp_path: Path):
    from msui.testing import format_base_redefinitions

    assert format_base_redefinitions({}) == ""
    text = format_base_redefinitions({tmp_path / "layout.css": ["button", ".chip.on"]})
    assert "layout.css" in text and "'button'" in text and "'.chip.on'" in text
    assert "开票回 msui" in text


def test_scan_base_redefinitions_reads_and_parses_base_css_once(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    """扫描多个文件时，base.css 只读取并解析一次，返回结果与去重顺序不变。"""
    from msui.testing import scan_base_redefinitions

    (tmp_path / "a.css").write_text(
        ".card { padding: 0; }\nbutton { margin: 0; }\n.card { gap: 1px; }\n.mine { gap: 2px; }",
        encoding="utf-8",
    )
    (tmp_path / "b.css").write_text(
        ".seg button { border: 0; }\nbutton { color: var(--text); }\n.seg  button { padding: 0; }",
        encoding="utf-8",
    )
    (tmp_path / "c.html").write_text(
        "<style>dialog { width: 80%; } button { padding: 0; } dialog { padding: 0; }</style>",
        encoding="utf-8",
    )
    (tmp_path / "clean.html").write_text(
        "<style>.custom-only { gap: 4px; }</style>",
        encoding="utf-8",
    )
    excluded = tmp_path / "dist"
    excluded.mkdir()
    (excluded / "bundle.css").write_text("button { margin: 0; }", encoding="utf-8")

    real_base_path = base_css_path()
    real_base_text = real_base_path.read_text(encoding="utf-8")
    read_calls = 0
    parse_calls = 0

    class _CountingBasePath:
        def read_text(self, *args, **kwargs) -> str:
            nonlocal read_calls
            read_calls += 1
            return real_base_path.read_text(*args, **kwargs)

    orig_css_selectors = msui_testing._css_selectors

    def _counting_css_selectors(css: str, *, normalize: bool = True) -> list[str]:
        nonlocal parse_calls
        if css == real_base_text:
            parse_calls += 1
        return orig_css_selectors(css, normalize=normalize)

    monkeypatch.setattr(msui_testing, "base_css_path", lambda: _CountingBasePath())
    monkeypatch.setattr(msui_testing, "_css_selectors", _counting_css_selectors)

    result = scan_base_redefinitions(tmp_path, exclude_dirs=("dist",))

    assert read_calls == 1
    assert parse_calls == 1
    assert result == {
        tmp_path / "a.css": [".card", "button"],
        tmp_path / "b.css": [".seg button", "button"],
        tmp_path / "c.html": ["dialog", "button"],
    }

    # 显式传入 base_css 时，不触发 base_css_path() 读取，同样仅解析 base_css 1 次
    explicit_base = ".card { padding: 0; }\nbutton { color: var(--text); }"
    explicit_parse_calls = 0

    def _counting_explicit_selectors(css: str, *, normalize: bool = True) -> list[str]:
        nonlocal explicit_parse_calls
        if css == explicit_base:
            explicit_parse_calls += 1
        return orig_css_selectors(css, normalize=normalize)

    monkeypatch.setattr(msui_testing, "_css_selectors", _counting_explicit_selectors)
    explicit_result = scan_base_redefinitions(
        tmp_path, base_css=explicit_base, exclude_dirs=("dist",)
    )

    assert read_calls == 1
    assert explicit_parse_calls == 1
    assert explicit_result == {
        tmp_path / "a.css": [".card", "button"],
        tmp_path / "b.css": ["button"],
        tmp_path / "c.html": ["button"],
    }


def test_scan_and_redefined_skip_base_css_when_styles_blank_or_no_selectors(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    """空白样式、无 <style> 或仅有注释/空选择器时短路返回，不触发 base.css 读盘与解析。"""
    from msui.testing import redefined_base_selectors, scan_base_redefinitions

    base_text = base_css_path().read_text(encoding="utf-8")
    read_count = 0
    base_parse_count = 0

    class _StubBasePath:
        def read_text(self, *, encoding: str = "utf-8") -> str:
            nonlocal read_count
            read_count += 1
            return base_text

    orig_css_selectors = msui_testing._css_selectors

    def _spy_css_selectors(css: str, *, normalize: bool = True) -> list[str]:
        nonlocal base_parse_count
        if css == base_text:
            base_parse_count += 1
        return orig_css_selectors(css, normalize=normalize)

    monkeypatch.setattr(msui_testing, "base_css_path", lambda: _StubBasePath())
    monkeypatch.setattr(msui_testing, "_css_selectors", _spy_css_selectors)

    (tmp_path / "index.html").write_text("<main><h1>hello</h1></main>", encoding="utf-8")
    (tmp_path / "commented.html").write_text(
        "<!-- <style>button { color: red; }</style> --><p>clean</p>", encoding="utf-8"
    )
    (tmp_path / "blank_style.htm").write_text("<style>\n  \n</style>", encoding="utf-8")
    (tmp_path / "empty.css").write_text("   \n\t  ", encoding="utf-8")
    (tmp_path / "comment_only.css").write_text("/* only comment */", encoding="utf-8")

    assert scan_base_redefinitions(tmp_path) == {}
    assert redefined_base_selectors("   \n  ") == []
    assert redefined_base_selectors("/* comment */") == []
    assert read_count == 0
    assert base_parse_count == 0


def _parse_rgba(rgba: str) -> tuple[int, int, int, float]:
    match = re.fullmatch(
        r"rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([0-9.]+)\s*\)", rgba.strip()
    )
    assert match, f"不是预期的 rgba() 晕染值：{rgba!r}"
    return (
        int(match.group(1)),
        int(match.group(2)),
        int(match.group(3)),
        float(match.group(4)),
    )


def _hex_to_rgb(hex_color: str) -> tuple[float, float, float]:
    value = hex_color.lstrip("#")
    return (
        float(int(value[0:2], 16)),
        float(int(value[2:4], 16)),
        float(int(value[4:6], 16)),
    )


def _rgb_contrast(fg_rgb: tuple[float, float, float], bg_rgb: tuple[float, float, float]) -> float:
    def lum(rgb: tuple[float, float, float]) -> float:
        channels = []
        for channel in rgb:
            raw = channel / 255.0
            channels.append(raw / 12.92 if raw <= 0.03928 else ((raw + 0.055) / 1.055) ** 2.4)
        return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]

    first, second = lum(fg_rgb), lum(bg_rgb)
    lighter, darker = max(first, second), min(first, second)
    return (lighter + 0.05) / (darker + 0.05)


def _blend_stack_hex(bg_hex: str, *rgba_layers: str) -> str:
    cur = bg_hex
    for layer in rgba_layers:
        r, g, b, alpha = _parse_rgba(layer)
        br, bg, bb = int(cur[1:3], 16), int(cur[3:5], 16), int(cur[5:7], 16)
        cur = "#{:02x}{:02x}{:02x}".format(
            round(r * alpha + br * (1 - alpha)),
            round(g * alpha + bg * (1 - alpha)),
            round(b * alpha + bb * (1 - alpha)),
        )
    return cur


def _blend_stack_rgb(bg_hex: str, *rgba_layers: str) -> tuple[float, float, float]:
    r, g, b = _hex_to_rgb(bg_hex)
    for layer in rgba_layers:
        fr, fg, fb, alpha = _parse_rgba(layer)
        r = fr * alpha + r * (1.0 - alpha)
        g = fg * alpha + g * (1.0 - alpha)
        b = fb * alpha + b * (1.0 - alpha)
    return (r, g, b)


@pytest.mark.parametrize("theme", THEMES)
def test_composited_tint_surfaces_meet_wcag_aa_in_both_themes(
    theme: str, all_tokens: dict[str, str], light_text: str
):
    """单层与多层半透明叠底（含失败日志组头悬停、组内失败行、错误条重试按钮悬停）均严格 >= 4.5:1。"""
    merged = (
        all_tokens
        if theme == "dark"
        else merge_tokens(all_tokens, parse_tokens(light_text))
    )
    single_layer_cases: list[tuple[str, str, str, tuple[str, ...]]] = []
    for surface in ("win", "card", "card-hover"):
        for fg, tint in (
            ("muted", "wash"),
            ("ok", "ok-bg"),
            ("warn", "warn-bg"),
            ("info", "info-bg"),
            ("error", "error-bg"),
        ):
            single_layer_cases.append((f"{fg} @ {surface}+{tint}", fg, surface, (tint,)))

    multi_layer_cases: list[tuple[str, str, str, tuple[str, ...]]] = [
        # 失败日志组头悬停：win -> error-bg -> wash
        ("runlog error head:hover muted", "muted", "win", ("error-bg", "wash")),
        ("runlog error head:hover error", "error", "win", ("error-bg", "wash")),
        ("runlog error head:hover text", "text", "win", ("error-bg", "wash")),
        ("runlog error head:hover text-dim", "text-dim", "win", ("error-bg", "wash")),
        # 失败日志组内失败行：win -> error-bg -> error-bg
        ("runlog error+line.error muted", "muted", "win", ("error-bg", "error-bg")),
        ("runlog error+line.error error", "error", "win", ("error-bg", "error-bg")),
        ("runlog error+line.error text", "text", "win", ("error-bg", "error-bg")),
        # 失败日志组内信息/告警行：win -> error-bg
        ("runlog error+line.info lv", "info", "win", ("error-bg",)),
        ("runlog error+line.warn lv", "warn", "win", ("error-bg",)),
        # 错误提示条重试按钮悬停：card / card-hover / win -> error-bg -> error-wash
        ("notice.error btn:hover (card)", "error", "card", ("error-bg", "error-wash")),
        ("notice.error btn:hover (card-hover)", "error", "card-hover", ("error-bg", "error-wash")),
        ("notice.error btn:hover (win)", "error", "win", ("error-bg", "error-wash")),
        # 表格选中行 tr.sel（card -> wash）内嵌套 .pill / .notice.error button:hover
        ("tr.sel .pill muted", "muted", "card", ("wash", "wash")),
        ("tr.sel .pill.ok", "ok", "card", ("wash", "ok-bg")),
        ("tr.sel .pill.warn", "warn", "card", ("wash", "warn-bg")),
        ("tr.sel .pill.info", "info", "card", ("wash", "info-bg")),
        ("tr.sel .pill.error", "error", "card", ("wash", "error-bg")),
        ("tr.sel .notice.error btn:hover", "error", "card", ("wash", "error-bg", "error-wash")),
    ]

    for label, fg, surface, layers in single_layer_cases + multi_layer_cases:
        layer_values = tuple(merged[name] for name in layers)
        composited_hex = _blend_stack_hex(merged[surface], *layer_values)
        ratio_8bit = contrast_ratio(merged[fg], composited_hex)
        ratio_float = _rgb_contrast(_hex_to_rgb(merged[fg]), _blend_stack_rgb(merged[surface], *layer_values))
        assert ratio_8bit >= TEXT_MINIMUM, (
            f"{theme} 下 {label}（8-bit {merged[fg]} on {composited_hex}）"
            f" 只有 {ratio_8bit:.3f}:1，要求严格 >= {TEXT_MINIMUM}:1"
        )
        assert ratio_float >= TEXT_MINIMUM, (
            f"{theme} 下 {label}（浮点叠色）只有 {ratio_float:.3f}:1，要求严格 >= {TEXT_MINIMUM}:1"
        )

    # 禁用态表单控件（color: var(--muted) + ::placeholder: var(--muted) 画在 background: var(--win)，无 opacity 压暗）
    assert contrast_ratio(merged["muted"], merged["win"]) >= TEXT_MINIMUM
    assert contrast_ratio(merged["muted"], merged["win"]) >= DISABLED_MINIMUM

    # 全局选区（::selection: bg=--text, fg=--win）：文字严格 >= 4.5:1，选区底对所有实色与叠底表面 >= 3.0:1
    assert contrast_ratio(merged["win"], merged["text"]) >= TEXT_MINIMUM
    selection_surfaces: list[tuple[str, str, tuple[str, ...]]] = [
        ("win", "win", ()),
        ("card", "card", ()),
        ("card-hover", "card-hover", ()),
        ("card+wash (tr.sel)", "card", ("wash",)),
        ("win+wash", "win", ("wash",)),
        ("win+error-bg", "win", ("error-bg",)),
        ("win+error-bg+wash", "win", ("error-bg", "wash")),
        ("win+error-bg+error-bg", "win", ("error-bg", "error-bg")),
        ("card+error-bg+error-wash", "card", ("error-bg", "error-wash")),
        ("card-hover+error-bg+error-wash", "card-hover", ("error-bg", "error-wash")),
        ("tr.sel+wash", "card", ("wash", "wash")),
        ("tr.sel+error-bg+error-wash", "card", ("wash", "error-bg", "error-wash")),
        ("card+ok-bg", "card", ("ok-bg",)),
        ("card+warn-bg", "card", ("warn-bg",)),
        ("card+info-bg", "card", ("info-bg",)),
    ]
    for sname, base_surface, layers in selection_surfaces:
        layer_values = tuple(merged[name] for name in layers)
        comp_hex = _blend_stack_hex(merged[base_surface], *layer_values) if layers else merged[base_surface]
        comp_rgb = _blend_stack_rgb(merged[base_surface], *layer_values) if layers else _hex_to_rgb(merged[base_surface])
        r8 = contrast_ratio(merged["text"], comp_hex)
        rf = _rgb_contrast(_hex_to_rgb(merged["text"]), comp_rgb)
        assert r8 >= CONTROL_MINIMUM and rf >= CONTROL_MINIMUM, (
            f"{theme} 下 ::selection 底 --text 对 {sname} 区分度仅 {r8:.3f}/{rf:.3f}:1，要求 >= {CONTROL_MINIMUM}:1"
        )

    # 品牌红底反色选区（nav a.cur::selection / .step.done .num i::selection: bg=--on-brand, fg=--brand）
    assert contrast_ratio(merged["brand"], merged["on-brand"]) >= TEXT_MINIMUM
    for bg_name in ("brand", "brand-down"):
        assert contrast_ratio(merged["on-brand"], merged[bg_name]) >= CONTROL_MINIMUM


def test_scan_stray_hex_catches_rgb_hsl_skips_anchors_and_supports_exclude_dirs(tmp_path: Path):
    """P2-7：抓 rgb()/rgba()/hsl()、豁免注释与 URL #anchor、大小写无关后缀、支持 exclude_dirs 且报错非 UTF-8。"""
    from msui.testing import _split_override, scan_base_redefinitions

    # 1. rgb/rgba/hsl 被抓，注释与 href="#cafe" / url(#feed) 不误报
    (tmp_path / "BAD.CSS").write_text(
        "/* #123456 rgb(1,2,3) */\n"
        ".a { color: rgba(255, 0, 0, 0.5); background: hsl(120, 50%, 50%); fill: url(#feed); }\n",
        encoding="utf-8",
    )
    (tmp_path / "index.HTML").write_text(
        '<!-- #abcdef --><a href="#cafe">锚点</a>',
        encoding="utf-8",
    )
    gen_dir = tmp_path / "docs"
    gen_dir.mkdir()
    (gen_dir / "index.html").write_text("<style>button { color: #ff0000; }</style>", encoding="utf-8")

    offenders = scan_stray_hex(tmp_path, exclude_dirs=(gen_dir,))
    assert list(offenders) == [tmp_path / "BAD.CSS"]
    assert "rgba(255, 0, 0, 0.5)" in offenders[tmp_path / "BAD.CSS"]
    assert "hsl(120, 50%, 50%)" in offenders[tmp_path / "BAD.CSS"]

    redefs = scan_base_redefinitions(tmp_path, exclude_dirs=("docs",))
    assert redefs == {}

    # 2. 非 UTF-8 文件报清晰 ValueError
    (tmp_path / "broken.css").write_bytes(b"\xff\xfe")
    with pytest.raises(ValueError, match="UTF-8"):
        scan_stray_hex(tmp_path, exclude_dirs=(gen_dir,))
    (tmp_path / "broken.css").unlink()

    # 3. _split_override 不把 @media 内的 :root 误归入默认深色层
    override = """
    :root { --brand: #112233; }
    @media (prefers-contrast: more) {
      :root { --brand: #998877; }
    }
    :root[data-theme="light"] { --brand: #445566; }
    """
    plain, light = _split_override(override)
    assert "#112233" in plain
    assert "#998877" not in plain
    assert "#445566" in light
