import json


def load_constituents(path: str = "data/constituents.json") -> list[dict]:
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def diff_constituents(old: list[dict], new: list[dict]) -> dict:
    old_symbols = {r["symbol"] for r in old}
    new_symbols = {r["symbol"] for r in new}
    return {
        "added": sorted(new_symbols - old_symbols),
        "removed": sorted(old_symbols - new_symbols),
    }
