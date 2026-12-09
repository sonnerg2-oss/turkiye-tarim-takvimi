import json
from datetime import datetime, timezone
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
REPORTS_DIR = BASE_DIR / "data" / "reports"
INDEX_PATH = REPORTS_DIR / "index.json"


def collect_period_items(period: str) -> list[dict]:
    period_dir = REPORTS_DIR / period
    if not period_dir.exists():
        return []

    items = []
    for file_path in sorted(period_dir.glob("*.json"), reverse=True):
        if file_path.name == "latest.json":
            continue
        try:
            data = json.loads(file_path.read_text(encoding="utf-8"))
            items.append({
                "report_id": data.get("report_id", file_path.stem),
                "period_label": data.get("period_label", file_path.stem),
                "month": data.get("month"),
                "generated_at_utc": data.get("generated_at_utc"),
                "path": f"data/reports/{period}/{file_path.name}",
            })
        except Exception:
            continue
    return items


def main() -> None:
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    index_payload = {
        "updated_at_utc": now,
        "weekly": collect_period_items("weekly"),
        "monthly": collect_period_items("monthly"),
    }
    INDEX_PATH.parent.mkdir(parents=True, exist_ok=True)
    INDEX_PATH.write_text(json.dumps(index_payload, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
