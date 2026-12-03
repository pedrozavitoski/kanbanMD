import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from kanban import i18n, parser  # noqa: E402

LOCALES = Path(__file__).resolve().parents[1] / "ui" / "locales"


def _keys(d, prefix=""):
    out = set()
    for k, v in d.items():
        out |= _keys(v, f"{prefix}{k}.") if isinstance(v, dict) else {prefix + k}
    return out


def _base(keys):
    # _zero is optional (only languages that need it); _one/_other must match.
    return {k for k in keys if not k.endswith("_zero")}


def test_every_locale_has_the_same_keys():
    files = sorted(LOCALES.glob("*.json"))
    assert {f.stem for f in files} == set(i18n.SUPPORTED)
    ref = _base(_keys(json.loads((LOCALES / f"{i18n.FALLBACK}.json").read_text(encoding="utf-8"))))
    for f in files:
        keys = _base(_keys(json.loads(f.read_text(encoding="utf-8"))))
        assert keys == ref, f"{f.name}: missing {sorted(ref - keys)}, extra {sorted(keys - ref)}"


def test_placeholders_match_across_locales():
    ph = lambda s: sorted(set(re.findall(r"\{\{\s*(\w+)\s*\}\}", s)))  # noqa: E731
    flat = {}
    for f in LOCALES.glob("*.json"):
        d = json.loads(f.read_text(encoding="utf-8"))
        flat[f.stem] = {k: i18n._lookup(d, k) for k in _keys(d)}
    for key, value in flat[i18n.FALLBACK].items():
        for lang, strings in flat.items():
            if key in strings:
                assert ph(strings[key]) == ph(value), f"{lang}:{key}"


def test_translate_with_plural_and_vars():
    i18n.set_language("en")
    assert i18n.t("common.cards", count=1) == "1 card"
    assert i18n.t("common.cards", count=3) == "3 cards"
    assert i18n.t("issues.exists", name="a.md").startswith("A file named a.md")
    i18n.set_language("pt-BR")
    assert i18n.t("common.cards", count=0) == "0 cards"
    assert i18n.t("common.cards", count=1) == "1 card"
    assert i18n.t("nope.missing") == "nope.missing"


def test_new_board_columns_follow_language():
    i18n.set_language("en")
    assert [c["title"] for c in parser.parse(parser.new_board_text())["columns"]] == ["To do", "Doing", "Done"]
    i18n.set_language("pt-BR")
    assert [c["title"] for c in parser.parse(parser.new_board_text())["columns"]] == ["A fazer", "Fazendo", "Feito"]
