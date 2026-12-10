import json
from datetime import datetime, timezone
from pathlib import Path
import requests

BASE_DIR = Path(__file__).resolve().parent.parent.parent
OUT_PATH = BASE_DIR / "data" / "external" / "faostat" / "latest.json"

FAOSTAT_QCL_URL = "https://faostatservices.fao.org/api/v1/en/data/QCL"

CROP_ITEMS = {
    "15": {"crop_id": "bugday", "crop_name": "Buğday"},
    "56": {"crop_id": "misir", "crop_name": "Mısır"},
    "260": {"crop_id": "zeytin", "crop_name": "Zeytin"},
    "225": {"crop_id": "findik", "crop_name": "Fındık"},
    "267": {"crop_id": "aycicegi", "crop_name": "Ayçiçeği"},
    "526": {"crop_id": "kayisi", "crop_name": "Kayısı"},
    "223": {"crop_id": "antep_fistigi", "crop_name": "Antep Fıstığı"},
    "490": {"crop_id": "narenciye", "crop_name": "Portakal / Narenciye"},
}

ELEMENT_MAP = {
    "5312": "area_harvested_ha",
    "5419": "yield_hg_per_ha",
    "5510": "production_tonnes",
}


def fetch_faostat_turkey(years: list[int]) -> list[dict]:
    resp = requests.get(
        FAOSTAT_QCL_URL,
        params={
            "area": "223",
            "item": ",".join(CROP_ITEMS.keys()),
            "element": ",".join(ELEMENT_MAP.keys()),
            "year": ",".join(str(y) for y in years),
            "output_type": "objects",
        },
        timeout=35,
        headers={"User-Agent": "AgriknowBot/1.0"},
    )
    resp.raise_for_status()
    body = resp.json()
    return body.get("data", []) if isinstance(body, dict) else []


def run() -> dict:
    now = datetime.now(timezone.utc)
    target_years = list(range(now.year - 6, now.year))
    errors = []
    crops_summary = {}

    try:
        rows = fetch_faostat_turkey(target_years)
        for row in rows:
            item_code = str(row.get("Item Code", ""))
            elem_code = str(row.get("Element Code", ""))
            year = str(row.get("Year", ""))
            val = row.get("Value")

            if item_code not in CROP_ITEMS or elem_code not in ELEMENT_MAP or val is None:
                continue

            crop_meta = CROP_ITEMS[item_code]
            crop_id = crop_meta["crop_id"]
            if crop_id not in crops_summary:
                crops_summary[crop_id] = {
                    "crop_id": crop_id,
                    "crop_name": crop_meta["crop_name"],
                    "faostat_item_code": item_code,
                    "years": {},
                }
            if year not in crops_summary[crop_id]["years"]:
                crops_summary[crop_id]["years"][year] = {}

            metric_key = ELEMENT_MAP[elem_code]
            try:
                num_val = float(val)
            except (TypeError, ValueError):
                continue

            crops_summary[crop_id]["years"][year][metric_key] = round(num_val, 2)
            if metric_key == "yield_hg_per_ha":
                crops_summary[crop_id]["years"][year]["yield_kg_per_da"] = round(num_val / 100.0, 1)

        status = "live_faostat" if crops_summary else "empty_response"
    except Exception as exc:
        errors.append(str(exc))
        status = "fetch_error"
        if OUT_PATH.exists():
            cached = json.loads(OUT_PATH.read_text(encoding="utf-8"))
            cached["last_attempt_utc"] = now.strftime("%Y-%m-%dT%H:%M:%SZ")
            cached["errors"] = errors
            OUT_PATH.write_text(json.dumps(cached, ensure_ascii=False, indent=2), encoding="utf-8")
            return cached

    payload = {
        "source": "FAOSTAT Crops and Livestock Products (QCL)",
        "source_url": "https://www.fao.org/faostat/en/#data/QCL",
        "country": "Türkiye (FAO Area 223)",
        "auth_required": False,
        "status": status,
        "updated_at_utc": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "crops": list(crops_summary.values()),
        "errors": errors,
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return payload


if __name__ == "__main__":
    run()
