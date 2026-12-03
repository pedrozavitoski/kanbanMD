import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from kanban import i18n, parser  # noqa: E402

i18n.set_language("pt-BR")  # fixtures and messages below are in Portuguese

CANONICAL = """---

kanban-plugin: board
kanbanmd-lanes: [trabalho, pessoal]
kanbanmd-tag-colors: {trabalho: "#3b82f6"}

---

## A fazer

- [ ] Preparar apresentação #trabalho #urgente
\tNota livre do card
\t- [ ] Subtarefa 1
\t- [x] Subtarefa 2
- [ ] Marcar dentista #pessoal


## Fazendo



## Feito

**Complete**
- [x] Pagar IPVA #pessoal


***

## Archive

- [x] Coisa antiga


%% kanban:settings
```
{"kanban-plugin":"board","list-collapse":[]}
```
%%
"""


def test_round_trip_is_identical():
    assert parser.serialize(parser.parse(CANONICAL)) == CANONICAL


def test_round_trip_crlf_input():
    assert parser.serialize(parser.parse(CANONICAL.replace("\n", "\r\n"))) == CANONICAL


def test_structure():
    b = parser.parse(CANONICAL)
    assert [c["title"] for c in b["columns"]] == ["A fazer", "Fazendo", "Feito"]
    assert b["lanes"] == ["trabalho", "pessoal"]
    assert b["tag_colors"] == {"trabalho": "#3b82f6"}
    card = b["columns"][0]["cards"][0]
    assert card["title"].startswith("Preparar")
    assert card["body"][0] == {"type": "text", "text": "Nota livre do card"}
    assert card["body"][2] == {"type": "check", "done": True, "text": "Subtarefa 2"}
    assert b["columns"][2]["complete"] is True
    assert b["archive"]["cards"][0]["title"] == "Coisa antiga"
    assert parser.tags_of(card["title"]) == ["trabalho", "urgente"]


def test_changing_lanes_rewrites_frontmatter_only():
    b = parser.parse(CANONICAL)
    b["lanes"] = ["estudo"]
    out = parser.serialize(b)
    assert "kanbanmd-lanes: [estudo]" in out
    assert "kanban-plugin: board" in out
    assert parser.parse(out)["lanes"] == ["estudo"]


def test_new_board_is_valid_and_empty():
    text = parser.new_board_text()
    assert [i for i in parser.validate(text) if i["level"] == "error"] == []
    b = parser.parse(text)
    assert [c["title"] for c in b["columns"]] == ["A fazer", "Fazendo", "Feito"]
    assert all(not c["cards"] for c in b["columns"])
    assert b["settings"]


def test_tags_ignore_numbers_and_headings():
    assert parser.tags_of("Issue #123 do #projeto-x e #a/b") == ["projeto-x", "a/b"]


def test_validate_reports_lines():
    text = "# Minhas tarefas\n\n## A fazer\n\n- comprar pão\nalgo solto\n- [ ] ok\n\tnota\n"
    issues = parser.validate(text)
    msgs = {(i["level"], i["line"]) for i in issues}
    assert ("warning", None) in msgs  # no frontmatter
    assert ("error", 1) in msgs       # wrong heading level before columns
    assert ("error", 5) in msgs       # bullet without checkbox
    assert ("error", 6) in msgs       # loose text
    assert not any(i["line"] == 8 for i in issues)  # card body is fine


def test_validate_no_columns():
    issues = parser.validate("só texto\n")
    assert issues[0]["level"] == "error" and "coluna" in issues[0]["msg"].lower()


def test_fix_keeps_text_and_becomes_valid():
    text = "# Coisas\n- comprar pão\n- [x] feito\n\tnota\nlembrar disso\n"
    fixed = parser.fix(text)
    assert [i for i in parser.validate(fixed) if i["level"] == "error"] == []
    b = parser.parse(fixed)
    titles = [c["title"] for col in b["columns"] for c in col["cards"]]
    assert titles == ["comprar pão", "feito", "lembrar disso"]
    assert b["columns"][0]["title"] == "Coisas"
    assert b["columns"][0]["cards"][1]["body"] == [{"type": "text", "text": "nota"}]
    assert "kanban-plugin: board" in fixed and "%% kanban:settings" in fixed


def test_fix_plain_text_without_columns():
    fixed = parser.fix("tarefa um\ntarefa dois\n")
    b = parser.parse(fixed)
    assert b["columns"][0]["title"] == "A fazer"
    assert [c["title"] for c in b["columns"][0]["cards"]] == ["tarefa um", "tarefa dois"]


def test_preamble_and_extra_preserved():
    text = "---\n\nkanban-plugin: board\n\n---\n\nIntro\n\n## A\n\n- [ ] x\n\n\n"
    out = parser.serialize(parser.parse(text))
    assert "Intro" in out and "- [ ] x" in out


def test_legacy_frontmatter_keys_are_read_and_renamed():
    text = "---\n\nkanban-plugin: board\nmd-kanban-lanes: [casa]\n\n---\n\n## A fazer\n\n- [ ] Lavar #casa\n\n\n"
    b = parser.parse(text)
    assert b["lanes"] == ["casa"]
    out = parser.serialize(b)
    assert "kanbanmd-lanes: [casa]" in out and "md-kanban-lanes" not in out
