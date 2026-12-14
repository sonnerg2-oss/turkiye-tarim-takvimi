import csv
import io
import json
import zipfile
from datetime import datetime, timezone
from pathlib import Path
import requests

BASE_DIR = Path(__file__).resolve().parent.parent.parent
OUT_PATH = BASE_DIR / "data" / "external" / "faostat" / "latest.json"

FAOSTAT_BULK_ASIA_URL = "https://bulks-faostat.fao.org/production/Production_Crops_Livestock_E_Asia.zip"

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
    "5412": "yield_kg_per_ha",
    "5419": "yield_hg_per_ha",
    "5510": "production_tonnes",
}


def fetch_faostat_turkey(years: list[int]) -> list[dict]:
    resp = requests.get(
        FAOSTAT_BULK_ASIA_URL,
        timeout=60,
        headers={"User-Agent": "AgriknowBot/1.0"},
    )
    resp.raise_for_status()

    year_strs = {str(y) for y in years}
    rows: list[dict] = []

    with zipfile.ZipFile(io.BytesIO(resp.content)) as zf:
        csv_names = [n for n in zf.namelist() if n.lower().endswith(".csv") and "flags" not in n.lower() and "areacodes" not in n.lower() and "itemcodes" not in n.lower()]
        if not csv_names:
            return rows
        target_csv = max(csv_names, key=lambda n: zf.getinfo(n).file_size)
        with zf.open(target_csv) as raw_f:
            reader = csv.DictReader(io.TextIOWrapper(raw_f, encoding="utf-8-sig", errors="replace"))
            fieldnames = reader.fieldnames or []
            is_wide = any(fn.startswith("Y") and fn[1:].isdigit() for fn in fieldnames)

            for rec in reader:
                area_code = str(rec.get("Area Code", "")).strip()
                if area_code != "223":
                    continue
                item_code = str(rec.get("Item Code", "")).strip()
                elem_code = str(rec.get("Element Code", "")).strip()
                if item_code not in CROP_ITEMS or elem_code not in ELEMENT_MAP:
                    continue

                if is_wide:
                    for y_str in year_strs:
                        val = rec.get(f"Y{y_str}")
                        if val is not None and str(val).strip() != "":
                            rows.append({
                                "Item Code": item_code,
                                "Element Code": elem_code,
                                "Year": y_str,
                                "Value": val,
                            })
                else:
                    y_str = str(rec.get("Year", "")).strip()
                    val = rec.get("Value")
                    if y_str in year_strs and val is not None and str(val).strip() != "":
                        rows.append({
                            "Item Code": item_code,
                            "Element Code": elem_code,
                            "Year": y_str,
                            "Value": val,
                        })

    return rows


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
            if metric_key == "yield_kg_per_ha":
                crops_summary[crop_id]["years"][year]["yield_kg_per_da"] = round(num_val / 10.0, 1)
            elif metric_key == "yield_hg_per_ha":
                crops_summary[crop_id]["years"][year]["yield_kg_per_da"] = round(num_val / 100.0, 1)

        for crop_entry in crops_summary.values():
            for y_metrics in crop_entry["years"].values():
                if "yield_kg_per_da" not in y_metrics:
                    area = y_metrics.get("area_harvested_ha")
                    prod = y_metrics.get("production_tonnes")
                    if area and prod and area > 0:
                        y_metrics["yield_kg_per_da"] = round((prod * 1000.0) / (area * 10.0), 1)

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
