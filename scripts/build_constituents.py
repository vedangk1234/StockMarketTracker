import csv
import json
import os


def _read(path):
    with open(path, encoding="utf-8-sig") as fh:
        return {row["Symbol"].strip(): row["Company Name"].strip()
                for row in csv.DictReader(fh) if row.get("Symbol")}


def build_constituents(nifty50_csv: str, nifty100_csv: str) -> list[dict]:
    fifty = _read(nifty50_csv)
    hundred = _read(nifty100_csv)
    symbols = {}
    for sym, name in {**hundred, **fifty}.items():
        symbols[sym] = name
    rows = []
    for sym in sorted(symbols):
        in50 = sym in fifty
        rows.append({
            "symbol": sym,
            "name": symbols[sym],
            "in_nifty50": in50,
            "in_nifty100": True if in50 else (sym in hundred),
        })
    return rows


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    rows = build_constituents(
        os.path.join(root, "ind_nifty50list.csv"),
        os.path.join(root, "ind_nifty100list.csv"),
    )
    out = os.path.join(root, "data", "constituents.json")
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(rows, fh, indent=2)
        fh.write("\n")
    print(f"Wrote {len(rows)} constituents to {out}")


if __name__ == "__main__":
    main()
