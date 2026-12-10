import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

CONN_DIR = Path(__file__).resolve().parent
if str(CONN_DIR) not in sys.path:
    sys.path.insert(0, str(CONN_DIR))

import nasa_power
import open_meteo_era5
import faostat

BASE_DIR = CONN_DIR.parent.parent
SOURCES_META_PATH = BASE_DIR / "data" / "metadata" / "sources.json"


def run_all(include_era5_sync: bool = False) -> None:
    now_utc = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    nasa_res = nasa_power.run()
    fao_res = faostat.run()

    era5_path = BASE_DIR / "data" / "external" / "era5" / "latest.json"
    if include_era5_sync or not era5_path.exists():
        era5_res = open_meteo_era5.run(sync_normals_20y=include_era5_sync)
    else:
        era5_res = json.loads(era5_path.read_text(encoding="utf-8"))

    registry = {
        "schema": "agriknow.sources.v1",
        "updated_at_utc": now_utc,
        "active_connectors": [
            {
                "id": "open_meteo_forecast",
                "name": "Open-Meteo Forecast API",
                "auth_required": False,
                "status": "active",
                "cadence": "weekly/monthly",
                "usage": "Son 7/30 gün gerçekleşen hava ve 14 günlük erken uyarı tahmini",
                "output": "data/reports/weekly/latest.json",
            },
            {
                "id": "nasa_power",
                "name": "NASA POWER Agroclimatology API",
                "auth_required": False,
                "status": "active" if nasa_res.get("count", 0) > 0 else "degraded",
                "last_sync_utc": nasa_res.get("updated_at_utc"),
                "cadence": "weekly",
                "usage": "Güneş radyasyonu, yüzey toprak ıslaklığı, bağıl nem ve düzeltilmiş yağış",
                "output": "data/external/nasa_power/latest.json",
            },
            {
                "id": "open_meteo_era5",
                "name": "Copernicus ERA5 (Open-Meteo Archive)",
                "auth_required": False,
                "status": "active" if era5_res.get("regions") else "degraded",
                "last_sync_utc": era5_res.get("updated_at_utc"),
                "cadence": "monthly",
                "usage": "20 yıllık ERA5 reanaliz sıcaklık/yağış normalleri ve aylık GDD",
                "output": "data/external/era5/latest.json",
            },
            {
                "id": "faostat",
                "name": "FAOSTAT (QCL — Türkiye Bitkisel Üretim)",
                "auth_required": False,
                "status": "active" if fao_res.get("crops") else "degraded",
                "last_sync_utc": fao_res.get("updated_at_utc"),
                "cadence": "monthly",
                "usage": "Türkiye ürün bazlı ekim alanı, verim (kg/da) ve üretim referansları",
                "output": "data/external/faostat/latest.json",
            },
        ],
        "planned_institutional_connectors": [
            {"id": "mgm", "name": "Meteoroloji Genel Müdürlüğü (MGM)", "status": "reference_only"},
            {"id": "tuik", "name": "TÜİK Bitkisel Üretim İstatistikleri", "status": "planned"},
            {"id": "sentinel_2", "name": "Copernicus Sentinel-2 (NDVI/NDWI)", "status": "planned_cdse_key"},
            {"id": "sentinel_1", "name": "Copernicus Sentinel-1 (SAR Nem/Taşkın)", "status": "planned_cdse_key"},
            {"id": "tarim_orman", "name": "Tarım ve Orman Bakanlığı (Teknik Talimatlar)", "status": "rss_active_rules_planned"},
        ],
    }

    SOURCES_META_PATH.parent.mkdir(parents=True, exist_ok=True)
    SOURCES_META_PATH.write_text(json.dumps(registry, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--sync-era5", action="store_true", help="20 yıllık ERA5 reanalizini tazele")
    args = parser.parse_args()
    run_all(include_era5_sync=args.sync_era5)
