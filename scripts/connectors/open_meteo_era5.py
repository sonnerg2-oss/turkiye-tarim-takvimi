import argparse
import json
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
import requests

BASE_DIR = Path(__file__).resolve().parent.parent.parent
NORMS_20_PATH = BASE_DIR / "data" / "norms" / "normals_20y.json"
OUT_PATH = BASE_DIR / "data" / "external" / "era5" / "latest.json"

ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"

REGIONS = {
    "ic_anadolu": {"name": "İç Anadolu", "lat": 39.92, "lon": 32.85},
    "akdeniz": {"name": "Akdeniz", "lat": 36.89, "lon": 30.71},
    "karadeniz": {"name": "Karadeniz", "lat": 41.28, "lon": 36.33},
    "ege": {"name": "Ege", "lat": 38.42, "lon": 27.14},
    "marmara": {"name": "Marmara", "lat": 40.18, "lon": 29.06},
    "dogu_anadolu": {"name": "Doğu Anadolu", "lat": 39.90, "lon": 41.27},
    "guneydogu": {"name": "Güneydoğu Anadolu", "lat": 37.91, "lon": 40.23},
}


def fetch_era5_series(lat: float, lon: float, start_date: str, end_date: str) -> dict:
    resp = requests.get(
        ARCHIVE_URL,
        params={
            "latitude": lat,
            "longitude": lon,
            "start_date": start_date,
            "end_date": end_date,
            "daily": "temperature_2m_mean,precipitation_sum",
            "models": "era5_seamless",
            "timezone": "Europe/Istanbul",
        },
        timeout=45,
    )
    resp.raise_for_status()
    return resp.json()


def aggregate_monthly_normals(daily: dict, years_count: int) -> dict:
    temps_by_month = defaultdict(list)
    precip_by_month = defaultdict(float)
    gdd_by_month = defaultdict(float)

    dates = daily.get("time", [])
    temps = daily.get("temperature_2m_mean", [])
    precips = daily.get("precipitation_sum", [])

    for d_str, t_val, p_val in zip(dates, temps, precips):
        month_key = str(int(d_str.split("-")[1]))
        if t_val is not None:
            temps_by_month[month_key].append(float(t_val))
            gdd_by_month[month_key] += max(0.0, float(t_val) - 5.0)
        if p_val is not None:
            precip_by_month[month_key] += float(p_val)

    months_out = {}
    for m in range(1, 13):
        mk = str(m)
        t_list = temps_by_month[mk]
        months_out[mk] = {
            "temp_c": round(sum(t_list) / len(t_list), 2) if t_list else None,
            "precip_mm": round(precip_by_month[mk] / years_count, 1),
            "avg_monthly_gdd_base5": round(gdd_by_month[mk] / years_count, 1),
        }
    return months_out


def run(sync_normals_20y: bool = False) -> dict:
    now = datetime.now(timezone.utc)
    end_year = now.year - 1
    start_year = end_year - 19
    start_date = f"{start_year}-01-01"
    end_date = f"{end_year}-12-31"
    years_count = end_year - start_year + 1

    regions_out = {}
    errors = []

    for reg_id, info in REGIONS.items():
        try:
            raw = fetch_era5_series(info["lat"], info["lon"], start_date, end_date)
            months_norm = aggregate_monthly_normals(raw.get("daily", {}), years_count)
            regions_out[reg_id] = {
                "name": info["name"],
                "lat": info["lat"],
                "lon": info["lon"],
                "months": months_norm,
            }
        except Exception as exc:
            errors.append({"region_id": reg_id, "error": str(exc)})

    payload = {
        "source": "Open-Meteo Historical Weather API (ERA5 Seamless Reanalysis)",
        "source_url": "https://open-meteo.com/en/docs/historical-weather-api",
        "auth_required": False,
        "period": f"{start_year}-{end_year}",
        "years_count": years_count,
        "updated_at_utc": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "regions": regions_out,
        "errors": errors,
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    if sync_normals_20y and NORMS_20_PATH.exists() and regions_out:
        existing = json.loads(NORMS_20_PATH.read_text(encoding="utf-8"))
        existing.setdefault("metadata", {})["era5_synced_period"] = f"{start_year}-{end_year}"
        existing["metadata"]["era5_synced_at_utc"] = payload["updated_at_utc"]
        for reg_id, era_reg in regions_out.items():
            if reg_id not in existing.get("regions", {}):
                continue
            for mk, m_vals in era_reg["months"].items():
                target = existing["regions"][reg_id]["months"].get(mk)
                if target and m_vals["temp_c"] is not None:
                    target["temp_c"] = round(m_vals["temp_c"], 1)
                    target["precip_mm"] = round(m_vals["precip_mm"])
                    target["avg_monthly_gdd_base5"] = m_vals["avg_monthly_gdd_base5"]
        NORMS_20_PATH.write_text(json.dumps(existing, ensure_ascii=False, indent=2), encoding="utf-8")

    return payload


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Open-Meteo ERA5 20 yıllık reanaliz bağlayıcısı")
    parser.add_argument("--sync-normals-20y", action="store_true")
    args = parser.parse_args()
    run(sync_normals_20y=args.sync_normals_20y)
