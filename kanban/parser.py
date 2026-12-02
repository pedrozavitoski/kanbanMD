"""Parse and serialize Obsidian-Kanban-compatible markdown boards.

Board dict shape (what the UI receives and sends back):
{
  "frontmatter": str | None,   # raw text between the --- lines (None = no frontmatter)
  "preamble": [str],           # lines between frontmatter and first column
  "columns": [Column],
  "archive": Column | None,    # the "## Archive" column after a *** line
  "settings": str | None,      # raw "%% kanban:settings ... %%" block
  "trailer": [str],            # lines after the settings block
  "lanes": [str],              # from frontmatter kanbanmd-lanes
  "tag_colors": {tag: color},  # from frontmatter kanbanmd-tag-colors
}
Column = {"title": str, "complete": bool, "extra": [str], "cards": [Card]}
Card   = {"id": str, "done": bool, "title": str, "indent": str,
          "body": [{"type": "text", "text": str} | {"type": "check", "done": bool, "text": str}]}
"""
from __future__ import annotations

import itertools
import json
import re

CARD_RE = re.compile(r"^[-*+] \[( |x|X)\](?: (.*))?$")
CHECK_RE = re.compile(r"^[-*+] \[( |x|X)\](?: (.*))?$")
PLAIN_BULLET_RE = re.compile(r"^(?:[-*+]|\d+[.)])\s+(.*)$")
HEADING_RE = re.compile(r"^(#{1,6})\s+(.*?)\s*#*\s*$")
TAG_RE = re.compile(r"(?<![\w#])#([\w][\w\-/]*)", re.UNICODE)

DEFAULT_COLUMNS = ["A fazer", "Fazendo", "Feito"]
SETTINGS_BLOCK = '%% kanban:settings\n```\n{"kanban-plugin":"board","list-collapse":[]}\n```\n%%'

_ids = itertools.count(1)


def _new_id() -> str:
    return f"c{next(_ids)}"


def tags_of(title: str) -> list[str]:
    return [t for t in TAG_RE.findall(title) if not t.isdigit()]


# ---------------------------------------------------------------- frontmatter

def _split_frontmatter(lines: list[str]) -> tuple[str | None, list[str], int]:
    """Return (frontmatter_raw, remaining_lines, line_offset)."""
    if lines and lines[0].strip() == "---":
        for i in range(1, len(lines)):
            if lines[i].strip() in ("---", "..."):
                return "\n".join(lines[1:i]), lines[i + 1:], i + 1
    return None, lines, 0


def _fm_get(fm: str | None, key: str) -> str | None:
    if not fm:
        return None
    for line in fm.split("\n"):
        m = re.match(rf"^{re.escape(key)}\s*:\s*(.*)$", line)
        if m:
            return m.group(1).strip()
    return None


LANES_KEY = "kanbanmd-lanes"
COLORS_KEY = "kanbanmd-tag-colors"


def _fm_set(fm: str | None, key: str, value: str | None) -> str | None:
    lines = fm.split("\n") if fm else []
    out, found = [], False
    for line in lines:
        if re.match(rf"^{re.escape(key)}\s*:", line):
            found = True
            if value is not None:
                out.append(f"{key}: {value}")
            continue
        out.append(line)
    if not found and value is not None:
        out.append(f"{key}: {value}")
    if fm is None and not out:
        return None
    return "\n".join(out)


def _unquote(s: str) -> str:
    s = s.strip()
    if len(s) >= 2 and s[0] == s[-1] and s[0] in "\"'":
        return s[1:-1]
    return s


def _parse_flow_list(v: str | None) -> list[str]:
    if not v:
        return []
    v = v.strip()
    if v.startswith("[") and v.endswith("]"):
        v = v[1:-1]
    return [_unquote(x).lstrip("#") for x in v.split(",") if x.strip()]


def _parse_flow_map(v: str | None) -> dict[str, str]:
    if not v:
        return {}
    v = v.strip()
    if v.startswith("{") and v.endswith("}"):
        v = v[1:-1]
    out = {}
    for part in v.split(","):
        if ":" in part:
            k, val = part.split(":", 1)
            out[_unquote(k).lstrip("#")] = _unquote(val)
    return out


def _fmt_list(items: list[str]) -> str:
    return "[" + ", ".join(items) + "]"


def _fmt_map(d: dict[str, str]) -> str:
    return "{" + ", ".join(f'{k}: "{v}"' for k, v in d.items()) + "}"


# ---------------------------------------------------------------- parse

def _leading_ws(line: str) -> str:
    return line[: len(line) - len(line.lstrip(" \t"))]


def parse(text: str) -> dict:
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    if text.startswith("﻿"):
        text = text[1:]
    lines = text.split("\n")
    if lines and lines[-1] == "":
        lines = lines[:-1]

    fm, rest, _ = _split_frontmatter(lines)
    board = {
        "frontmatter": fm,
        "preamble": [],
        "columns": [],
        "archive": None,
        "settings": None,
        "trailer": [],
        "lanes": _parse_flow_list(_fm_get(fm, LANES_KEY) or _fm_get(fm, "md-kanban-lanes")),
        "tag_colors": _parse_flow_map(_fm_get(fm, COLORS_KEY) or _fm_get(fm, "md-kanban-tag-colors")),
    }

    col = None
    card = None
    archive_next = False
    i = 0
    while i < len(rest):
        line = rest[i]
        stripped = line.strip()

        if stripped.startswith("%% kanban:settings"):
            block = [line]
            j = i + 1
            while j < len(rest):
                block.append(rest[j])
                if rest[j].strip() == "%%":
                    break
                j += 1
            board["settings"] = "\n".join(block)
            board["trailer"] = rest[j + 1:]
            while board["trailer"] and not board["trailer"][0].strip():
                board["trailer"].pop(0)
            break

        if stripped == "***" and col is not None:
            archive_next = True
            card = None
            i += 1
            continue

        m = re.match(r"^##\s+(.*?)\s*$", line)
        if m and not line.startswith("###"):
            col = {"title": m.group(1), "complete": False, "extra": [], "cards": []}
            if archive_next:
                board["archive"] = col
                archive_next = False
            else:
                board["columns"].append(col)
            card = None
            i += 1
            continue

        if col is None:
            board["preamble"].append(line)
            i += 1
            continue

        if not stripped:
            card = None if not (i + 1 < len(rest) and rest[i + 1][:1] in (" ", "\t") and card) else card
            i += 1
            continue

        indent = _leading_ws(line)
        if indent and card is not None:
            if not card["indent"]:
                card["indent"] = indent
            base = card["indent"]
            body_line = line[len(base):] if line.startswith(base) else line.lstrip(" \t")
            cm = CHECK_RE.match(body_line)
            if cm:
                card["body"].append({"type": "check", "done": cm.group(1) != " ", "text": cm.group(2) or ""})
            else:
                card["body"].append({"type": "text", "text": body_line})
            i += 1
            continue

        cm = CARD_RE.match(line)
        if cm and not indent:
            card = {"id": _new_id(), "done": cm.group(1) != " ", "title": cm.group(2) or "",
                    "indent": "", "body": []}
            col["cards"].append(card)
            i += 1
            continue

        if stripped == "**Complete**" and not col["cards"]:
            col["complete"] = True
            i += 1
            continue

        col["extra"].append(line)
        card = None
        i += 1

    while board["preamble"] and not board["preamble"][-1].strip():
        board["preamble"].pop()
    while board["preamble"] and not board["preamble"][0].strip():
        board["preamble"].pop(0)
    return board


# ---------------------------------------------------------------- serialize

def _card_lines(card: dict) -> list[str]:
    mark = "x" if card.get("done") else " "
    title = card.get("title", "")
    out = [f"- [{mark}] {title}".rstrip() if title else f"- [{mark}]"]
    indent = card.get("indent") or "\t"
    for item in card.get("body", []):
        if item["type"] == "check":
            m = "x" if item.get("done") else " "
            out.append(f"{indent}- [{m}] {item.get('text', '')}".rstrip())
        else:
            out.append(f"{indent}{item.get('text', '')}".rstrip())
    return out


def _column_lines(col: dict) -> list[str]:
    out = [f"## {col['title']}", ""]
    out.extend(col.get("extra", []))
    if col.get("complete"):
        out.append("**Complete**")
    for card in col.get("cards", []):
        out.extend(_card_lines(card))
    out.append("")
    out.append("")
    return out


def serialize(board: dict) -> str:
    fm = board.get("frontmatter")
    lanes = board.get("lanes") or []
    colors = board.get("tag_colors") or {}
    if fm is not None or lanes or colors:
        if fm:  # boards made before the rename used md-kanban-*; rename those keys in place
            fm = re.sub(r"(?m)^md-kanban-(lanes|tag-colors)(\s*:)", r"kanbanmd-\1\2", fm)
        fm = _fm_set(fm, LANES_KEY, _fmt_list(lanes) if lanes else None)
        fm = _fm_set(fm, COLORS_KEY, _fmt_map(colors) if colors else None)

    out: list[str] = []
    if fm is not None:
        out += ["---", "", *[l for l in fm.split("\n") if l.strip()], "", "---", ""]
    if board.get("preamble"):
        out += board["preamble"] + [""]
    for col in board.get("columns", []):
        out += _column_lines(col)
    if board.get("archive"):
        out += ["***", ""]
        out += _column_lines(board["archive"])
    if board.get("settings"):
        out += [board["settings"]]
    if board.get("trailer"):
        out += board["trailer"]
    while out and out[-1] == "":
        out.pop()
    return "\n".join(out) + "\n"


def new_board_text() -> str:
    board = {
        "frontmatter": "kanban-plugin: board",
        "preamble": [],
        "columns": [{"title": t, "complete": t == DEFAULT_COLUMNS[-1], "extra": [], "cards": []}
                    for t in DEFAULT_COLUMNS],
        "archive": None,
        "settings": SETTINGS_BLOCK,
        "trailer": [],
        "lanes": [],
        "tag_colors": {},
    }
    return serialize(board)


# ---------------------------------------------------------------- validate / fix

def validate(text: str) -> list[dict]:
    """Return a list of issues: {"level": "error"|"warning", "line": int|None, "msg": str}."""
    issues = []
    norm = text.replace("\r\n", "\n").lstrip("﻿")
    lines = norm.split("\n")
    fm, rest, offset = _split_frontmatter(lines)

    if fm is None:
        issues.append({"level": "warning", "line": None,
                       "msg": "Sem frontmatter (bloco --- no topo). O Obsidian não reconhecerá o arquivo como quadro Kanban."})
    elif _fm_get(fm, "kanban-plugin") != "board":
        issues.append({"level": "warning", "line": None,
                       "msg": "Frontmatter sem 'kanban-plugin: board'. O Obsidian não reconhecerá o arquivo como quadro Kanban."})

    has_column = False
    in_column = False
    in_settings = False
    card_indent_kind = None
    last_was_card_or_body = False
    for idx, line in enumerate(rest):
        n = idx + offset + 1
        s = line.strip()
        if in_settings:
            if s == "%%":
                in_settings = False
            continue
        if s.startswith("%% kanban:settings"):
            in_settings = True
            continue
        if re.match(r"^##\s+\S", line) and not line.startswith("###"):
            has_column = True
            in_column = True
            last_was_card_or_body = False
            continue
        if not s or s == "***" or s == "**Complete**":
            continue
        indent = _leading_ws(line)
        if not in_column:
            if HEADING_RE.match(line):
                issues.append({"level": "error", "line": n,
                               "msg": f"Título de nível errado: “{s[:60]}”. Colunas usam exatamente '## '."})
            else:
                issues.append({"level": "warning", "line": n,
                               "msg": f"Texto antes da primeira coluna: “{s[:60]}”. Será mantido, mas não aparece no quadro."})
            continue
        if indent:
            if not last_was_card_or_body:
                issues.append({"level": "error", "line": n,
                               "msg": f"Linha indentada fora de um card: “{s[:60]}”."})
                continue
            kind = "tab" if indent.startswith("\t") else "space"
            if card_indent_kind and kind != card_indent_kind:
                issues.append({"level": "warning", "line": n,
                               "msg": "Indentação mistura tabs e espaços dentro do card."})
            card_indent_kind = card_indent_kind or kind
            continue
        if CARD_RE.match(line):
            last_was_card_or_body = True
            card_indent_kind = None
            continue
        last_was_card_or_body = False
        if HEADING_RE.match(line):
            issues.append({"level": "error", "line": n,
                           "msg": f"Título de nível errado: “{s[:60]}”. Colunas usam exatamente '## '."})
        elif PLAIN_BULLET_RE.match(line):
            issues.append({"level": "error", "line": n,
                           "msg": f"Item sem checkbox: “{s[:60]}”. Cards precisam começar com '- [ ] '."})
        else:
            issues.append({"level": "error", "line": n,
                           "msg": f"Linha solta dentro da coluna: “{s[:60]}”. Não é um card ('- [ ] ')."})

    if not has_column:
        issues.insert(0, {"level": "error", "line": None,
                          "msg": "Nenhuma coluna encontrada. Colunas são títulos '## Nome'."})
    return issues


def fix(text: str) -> str:
    """Best-effort repair that keeps every piece of existing text."""
    norm = text.replace("\r\n", "\n").lstrip("﻿")
    lines = norm.split("\n")
    fm, rest, _ = _split_frontmatter(lines)
    fm = _fm_set(fm, "kanban-plugin", "board") if _fm_get(fm, "kanban-plugin") != "board" else fm

    body: list[str] = []
    settings: list[str] = []
    in_settings = False
    seen_column = False
    prev_card = False
    for line in rest:
        s = line.strip()
        if in_settings or s.startswith("%% kanban:settings"):
            settings.append(line)
            in_settings = not (s == "%%" and len(settings) > 1)
            continue
        if not s:
            body.append(line)
            continue
        hm = HEADING_RE.match(line)
        if hm and s != "***":
            body.append(f"## {hm.group(2)}")
            seen_column = True
            prev_card = False
            continue
        if s in ("***", "**Complete**"):
            body.append(line)
            continue
        indent = _leading_ws(line)
        if indent and prev_card:
            body.append(line)
            continue
        if not seen_column:
            body.append(f"## {DEFAULT_COLUMNS[0]}")
            body.append("")
            seen_column = True
        if CARD_RE.match(s):
            body.append(s)
        else:
            pm = PLAIN_BULLET_RE.match(s)
            body.append(f"- [ ] {pm.group(1) if pm else s}")
        prev_card = True

    if not seen_column:
        for t in DEFAULT_COLUMNS:
            body += [f"## {t}", ""]
    out = ["---", "", fm.strip(), "", "---", ""] if fm else ["---", "", "kanban-plugin: board", "", "---", ""]
    out += body
    while out and not out[-1].strip():
        out.pop()
    out += ["", ""]
    out += settings if settings else SETTINGS_BLOCK.split("\n")
    # normalize through the parser so the result is canonical
    return serialize(parse("\n".join(out) + "\n"))


def to_json(board: dict) -> str:
    return json.dumps(board, ensure_ascii=False)
