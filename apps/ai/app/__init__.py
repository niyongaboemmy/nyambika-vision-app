"""AI gateway. Settings may be kept in apps/ai/.env (not committed); the real environment wins. Tests do not read it."""
import os
import pathlib
import sys

_FILE = pathlib.Path(__file__).resolve().parents[1] / ".env"
if _FILE.is_file() and "pytest" not in sys.modules:
    for _line in _FILE.read_text().splitlines():
        _name, _eq, _value = _line.partition("=")
        if _eq and not _line.lstrip().startswith("#"):
            os.environ.setdefault(_name.strip(), _value.strip())
