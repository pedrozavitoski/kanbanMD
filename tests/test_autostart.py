"""Run-entry repair logic, with the registry replaced by fakes (never touches HKCU)."""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from kanban import autostart  # noqa: E402


@pytest.fixture
def fake(monkeypatch, tmp_path):
    state = {"cmd": None, "writes": 0}
    exe = tmp_path / "new" / "kanbanMD.exe"
    exe.parent.mkdir()
    exe.write_text("")
    monkeypatch.setattr(sys, "frozen", True, raising=False)
    monkeypatch.setattr(sys, "executable", str(exe))
    monkeypatch.setattr(autostart, "registered_command", lambda: state["cmd"])

    def set_enabled(on):
        state["writes"] += 1
        state["cmd"] = autostart.command() if on else None
    monkeypatch.setattr(autostart, "set_enabled", set_enabled)
    state["tmp"] = tmp_path
    return state


def test_exe_of():
    assert autostart.exe_of(r'"C:\A B\kanbanMD.exe" --hidden') == r"C:\A B\kanbanMD.exe"
    assert autostart.exe_of(r"C:\x\k.exe --hidden") == r"C:\x\k.exe"


def test_repairs_when_registered_exe_is_gone(fake):
    fake["cmd"] = f'"{fake["tmp"] / "old" / "kanbanMD.exe"}" --hidden'
    assert autostart.repair() is True
    assert fake["cmd"] == autostart.command()


def test_leaves_other_existing_copy_alone(fake):
    other = fake["tmp"] / "other" / "kanbanMD.exe"
    other.parent.mkdir()
    other.write_text("")
    fake["cmd"] = f'"{other}" --hidden'
    assert autostart.repair() is False
    assert fake["writes"] == 0


def test_nothing_when_off_or_current(fake):
    assert autostart.repair() is False
    fake["cmd"] = autostart.command()
    assert autostart.repair() is False
    assert fake["writes"] == 0


def test_never_from_source(fake, monkeypatch):
    monkeypatch.setattr(sys, "frozen", False)
    fake["cmd"] = r'"C:\gone\kanbanMD.exe" --hidden'
    assert autostart.repair() is False
