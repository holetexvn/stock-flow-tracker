"""Lấy dữ liệu khớp lệnh (tick) của phiên gần nhất cho các mã theo dõi, ghi ra docs/data.

Nguồn: KBS (KB Securities) qua thư viện vnstock (giấy phép cá nhân, phi thương mại).
KBS chỉ trả khớp lệnh của phiên gần nhất, nên lịch sử tuần/tháng được tích luỹ bằng cách
chạy script này sau mỗi phiên (sau 15:10 giờ Việt Nam, thứ Hai đến thứ Sáu).

Chạy:  <python có vnstock> collector/collect.py
"""
from __future__ import annotations

import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "docs" / "data"
CONFIG = json.loads((ROOT / "collector" / "symbols.json").read_text(encoding="utf-8"))

SIDE = {"buy": 1, "sell": -1, "ato": 2, "atc": 3}


def fetch(symbol: str):
    from vnstock.explorer.kbs.quote import Quote

    df = Quote(symbol=symbol).intraday(page_size=50000, page=1)
    if df is None or len(df) == 0:
        return None, []
    df = df.sort_values("time", kind="stable")
    days = sorted({t.strftime("%Y-%m-%d") for t in df["time"]})
    if len(days) != 1:
        raise RuntimeError(f"{symbol}: dữ liệu trải nhiều ngày {days}")
    rows = []
    for t, price, vol, mt in zip(df["time"], df["price"], df["volume"], df["match_type"]):
        side = SIDE.get(str(mt).lower(), 0)
        sec = t.hour * 3600 + t.minute * 60 + t.second
        # giá KBS tính theo nghìn đồng -> lưu theo đồng (số nguyên)
        rows.append([sec, int(round(float(price) * 1000)), int(vol), side])
    return days[0], rows


def main() -> int:
    manifest_path = DATA / "manifest.json"
    manifest = (
        json.loads(manifest_path.read_text(encoding="utf-8"))
        if manifest_path.exists()
        else {"symbols": [], "dates": {}}
    )
    errors = []
    for item in CONFIG["symbols"]:
        sym = item["symbol"]
        try:
            day, rows = fetch(sym)
        except Exception as exc:  # noqa: BLE001 - ghi lỗi từng mã, chạy tiếp mã khác
            errors.append(f"{sym}: {exc}")
            continue
        if not day:
            errors.append(f"{sym}: không có dữ liệu")
            continue
        out = DATA / sym / f"{day}.json"
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps({"symbol": sym, "date": day, "ticks": rows}, separators=(",", ":")), encoding="utf-8")
        dates = set(manifest["dates"].get(sym, []))
        dates.add(day)
        manifest["dates"][sym] = sorted(dates)
        print(f"{sym} {day}: {len(rows)} lệnh khớp")
        time.sleep(1.5)
    manifest["symbols"] = CONFIG["symbols"]
    manifest["rankingNote"] = CONFIG.get("note", "")
    manifest["updatedAt"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")
    for e in errors:
        print("LỖI", e, file=sys.stderr)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
