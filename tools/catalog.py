"""Build the server-only equity directory from a pinned FinanceDatabase snapshot."""

import base64
import bz2
import csv
import gzip
import io
import json
from pathlib import Path
from urllib.request import urlopen

revision = "f702f24bf603decca2afc407f47c79fed9d0594a"
base = f"https://raw.githubusercontent.com/JerBouma/FinanceDatabase/{revision}/"
target = Path(__file__).resolve().parents[1] / "server"

with urlopen(base + "compression/equities.bz2", timeout=90) as res:
    data = io.TextIOWrapper(bz2.BZ2File(io.BytesIO(res.read())), encoding="utf-8-sig")

rows = []
for row in csv.DictReader(data):
    if row["delisted"] != "False" or not all(row[k] for k in ("name", "symbol", "market")):
        continue
    fields = ("symbol", "name", "mic", "market", "currency", "isin", "country", "sector", "market_cap")
    rows.append("\t".join(" ".join(row[k].split()) for k in fields))

if not 50000 < len(rows) < 250000:
    raise ValueError("Unexpected listing count")

# Compressed JSON import: works with serverless bundlers, never fetched by the phone.
packed = gzip.compress("\n".join(rows).encode(), compresslevel=9, mtime=0)
snapshot = {"revision": revision, "count": len(rows), "data": base64.b64encode(packed).decode()}
with urlopen(base + "LICENSE", timeout=30) as res:
    (target / "FinanceDatabase.LICENSE").write_bytes(res.read())
(target / "equities.json").write_text(json.dumps(snapshot) + "\n")
print(f"{len(rows)} listings, {len(packed)} bytes compressed")
