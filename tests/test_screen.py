import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from kanban import config, screen  # noqa: E402


def test_minimized_position_is_detected():
    assert screen.is_minimized_pos(-32000, -32000)
    assert screen.is_minimized_pos(-32000, 10)
    assert not screen.is_minimized_pos(-1900, 100)  # a real monitor to the left
    assert not screen.is_minimized_pos(None, None)


def test_place_inside_centers_and_pins_large_windows():
    assert screen.place_inside((0, 0, 300, 800), (0, 0, 2560, 1040)) == (1130, 120)
    assert screen.place_inside((0, 0, 3000, 2000), (-1920, 0, 0, 1040)) == (-1920, 0)


def test_load_drops_position_saved_while_minimized(tmp_path, monkeypatch):
    path = tmp_path / "config.json"
    path.write_text(json.dumps({"bounds": {"mini": {"width": 300, "height": 823, "x": -32000, "y": -32000},
                                           "full": {"width": 1135, "height": 823, "x": 763, "y": 101}}}),
                    encoding="utf-8")
    monkeypatch.setattr(config, "PATH", path)
    cfg = config.load()
    assert (cfg["bounds"]["mini"]["x"], cfg["bounds"]["mini"]["y"]) == (None, None)
    assert cfg["bounds"]["mini"]["width"] == 300
    assert (cfg["bounds"]["full"]["x"], cfg["bounds"]["full"]["y"]) == (763, 101)


def test_load_accepts_a_bom(tmp_path, monkeypatch):
    path = tmp_path / "config.json"
    path.write_text(json.dumps({"file": "C:/x/TASKS.md", "mini": True}), encoding="utf-8-sig")
    monkeypatch.setattr(config, "PATH", path)
    cfg = config.load()
    assert cfg["file"] == "C:/x/TASKS.md" and cfg["mini"] is True


def test_unreadable_config_is_kept_aside(tmp_path, monkeypatch):
    path = tmp_path / "config.json"
    path.write_text('{"file": "C:/x/TASKS.md",', encoding="utf-8")  # cut off
    monkeypatch.setattr(config, "PATH", path)
    cfg = config.load()
    assert cfg["file"] is None
    assert (tmp_path / "config.unreadable.json").read_text(encoding="utf-8").startswith('{"file"')
