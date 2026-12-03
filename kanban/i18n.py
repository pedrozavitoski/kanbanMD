"""Translations for the Python side, read from the same files the UI uses.

Strings live in ui/locales/<lang>.json, in i18next's JSON v4 format:
nested keys ("panel.title"), {{name}} interpolation and plural suffixes
(_zero, _one, _other) picked by `count`. Keeping that format means the
files work as-is with i18next, Weblate or Crowdin if the project ever
moves to a full library. To add a language, drop a new <lang>.json in
ui/locales and add it to SUPPORTED.
"""
from __future__ import annotations

import ctypes
import json
import re
import sys
from pathlib import Path

BASE = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parents[1]))
LOCALES = BASE / "ui" / "locales"
SUPPORTED = ("pt-BR", "en")
FALLBACK = "en"

_lang = FALLBACK
_cache: dict[str, dict] = {}


def system_language() -> str:
    """pt-BR when Windows' display language is Portuguese, English otherwise."""
    try:
        langid = ctypes.windll.kernel32.GetUserDefaultUILanguage()
    except (AttributeError, OSError):
        return FALLBACK
    return "pt-BR" if (langid & 0x3FF) == 0x16 else "en"  # 0x16 = LANG_PORTUGUESE


def resolve(pref: str | None) -> str:
    return pref if pref in SUPPORTED else system_language()


def strings(lang: str | None = None) -> dict:
    lang = lang or _lang
    if lang not in _cache:
        _cache[lang] = json.loads((LOCALES / f"{lang}.json").read_text(encoding="utf-8"))
    return _cache[lang]


def set_language(pref: str | None) -> str:
    global _lang
    _lang = resolve(pref)
    return _lang


def current() -> str:
    return _lang


def _plural_category(lang: str, n: int) -> str:
    # Same categories Intl.PluralRules gives for these languages (CLDR).
    if lang.startswith("pt"):
        return "one" if n in (0, 1) else "other"
    return "one" if n == 1 else "other"


def _lookup(d: dict, key: str):
    node = d
    for part in key.split("."):
        if not isinstance(node, dict) or part not in node:
            return None
        node = node[part]
    return node


def t(key: str, **vars) -> str:
    """Translate ``key`` (dotted path) with {{var}} interpolation and plurals via ``count``."""
    value = None
    for lang in (_lang, FALLBACK):
        d = strings(lang)
        if "count" in vars:
            n = vars["count"]
            candidates = ([f"{key}_zero"] if n == 0 else []) + [f"{key}_{_plural_category(lang, n)}", key]
        else:
            candidates = [key]
        for k in candidates:
            value = _lookup(d, k)
            if isinstance(value, str):
                break
        if isinstance(value, str):
            break
    if not isinstance(value, str):
        return key
    return re.sub(r"\{\{\s*(\w+)\s*\}\}", lambda m: str(vars.get(m.group(1), m.group(0))), value)


def default_columns() -> list[str]:
    return [t("columns.todo"), t("columns.doing"), t("columns.done")]
