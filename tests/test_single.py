import os
import sys

import pytest

pytestmark = pytest.mark.skipif(sys.platform != "win32", reason="Windows named objects")


def test_second_copy_signals_the_first(tmp_path):
    from kanban import single

    shown = []
    folder = tmp_path / f"kanbanMD-{os.getpid()}"
    assert single.acquire(folder) is True
    import threading
    hit = threading.Event()
    single.listen(folder, lambda: (shown.append(1), hit.set()))
    assert single.acquire(folder) is False
    assert hit.wait(2)
    assert shown == [1]


def test_other_settings_folder_is_independent(tmp_path):
    from kanban import single

    assert single.acquire(tmp_path / "a") is True
    assert single.acquire(tmp_path / "b") is True


def test_names_ignore_case(tmp_path):
    from kanban import single

    assert single.names(r"C:\X\kanbanMD") == single.names(r"c:\x\KANBANMD")
