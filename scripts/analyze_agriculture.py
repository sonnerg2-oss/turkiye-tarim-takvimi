import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
import requests

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from risk_engine import compute_risk_index

BASE_DIR = SCRIPT_DIR.parent
NORMS_99_PATH = BASE_DIR / "data" / "norms" / "normals_99y.json"
NORMS_20_PATH = BASE_DIR / "data" / "norms" / "normals_20y.json"
CALENDAR_PATH = BASE_DIR / "data" / "crops" / "regional_calendar.json"
PHENOLOGY_PATH = BASE_DIR / "data" / "crops" / "phenology_matrix.json"
NASA_POWER_PATH = BASE_DIR / "data" / "external" / "nasa_power" / "latest.json"
REPORTS_DIR = BASE_DIR / "data" / "reports"

REGIONS = {
    "ic_anadolu": {"name": "İç Anadolu", "lat": 39.92, "lon": 32.85},
    "akdeniz": {"name": "Akdeniz", "lat": 36.89, "lon": 30.71},
    "karadeniz": {"name": "Karadeniz", "lat": 41.28, "lon": 36.33},
    "ege": {"name": "Ege", "lat": 38.42, "lon": 27.14},
    "marmara": {"name": "Marmara", "lat": 40.18, "lon": 29.06},
    "dogu_anadolu": {"name": "Doğu Anadolu", "lat": 39.90, "lon": 41.27},
    "guneydogu": {"name": "Güneydoğu Anadolu", "lat": 37.91, "lon": 40.23},
}


def load_json(path: Path) -> dict:
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


def load_nasa_soil_map() -> dict:
    if not NASA_POWER_PATH.exists():
        return {}
    try:
        data = load_json(NASA_POWER_PATH)
        return {z["zone_id"]: z for z in data.get("zones", [])}
    except Exception:
        return {}


def fetch_weather(lat: float, lon: float, past_days: int = 7, forecast_days: int = 7) -> dict:
    url = (
        "https://api.open-meteo.com/v1/forecast"
        f"?latitude={lat}&longitude={lon}"
        "&daily=temperature_2m_mean,temperature_2m_max,temperature_2m_min,"
        "precipitation_sum,relative_humidity_2m_mean"
        f"&past_days={past_days}&forecast_days={forecast_days}"
        "&timezone=Europe%2FIstanbul"
    )
    resp = requests.get(url, timeout=20)
    resp.raise_for_status()
    return resp.json()


def build_warnings(
    weather_summary: dict,
    norm_99: dict,
    norm_20: dict,
    regional_max_risk: int,
    dominant_label: str,
) -> list[str]:
    warnings = []
    avg_temp = weather_summary["avg_temp_c"]
    total_precip = weather_summary["total_precip_mm"]
    delta_99_temp = avg_temp - norm_99["temp_c"]
    delta_20_temp = avg_temp - norm_20["temp_c"]
    trend_shift_temp = norm_20["temp_c"] - norm_99["temp_c"]

    if delta_99_temp >= 2.5:
        warnings.append(
            f"99 yıllık ortalamaya göre +{delta_99_temp:.1f}°C sıcaklık sapması: Erken fenolojik uyanma ve nem kaybı riski."
        )
    elif delta_99_temp <= -2.5:
        warnings.append(
            f"99 yıllık ortalamaya göre {delta_99_temp:.1f}°C soğuk sapma: Don riski ve ekim/saha işlemlerinde gecikme ihtimali."
        )

    if abs(delta_20_temp) >= 2.0:
        direction = "üzerinde" if delta_20_temp > 0 else "altında"
        warnings.append(
            f"Son 20 yıllık normallerin {abs(delta_20_temp):.1f}°C {direction}: Yakın dönem iklim seyriyle belirgin fark."
        )

    if trend_shift_temp >= 0.8:
        warnings.append(
            f"20 yıllık normal, 99 yıllık referansın +{trend_shift_temp:.1f}°C üzerinde: Uzun vadeli ısınma eğilimi dikkate alınmalı."
        )

    if total_precip < (norm_99["precip_mm"] / 4.0) * 0.4:
        warnings.append("Dönemsel yağış düşük seyrediyor: Toprak nemi ve sulama/ekim penceresi yakından izlenmeli.")

    if regional_max_risk >= 55:
        warnings.append(
            f"AGRIKNOW Risk Uyarısı ({regional_max_risk}/100): Bölgede baskın risk '{dominant_label}' seviyesinde."
        )

    return warnings


def generate_report(period: str = "weekly") -> dict:
    now = datetime.now(timezone.utc)
    month_key = str(now.month)
    iso_year, iso_week, _ = now.isocalendar()

    norms_99 = load_json(NORMS_99_PATH)["regions"]
    norms_20 = load_json(NORMS_20_PATH)["regions"]
    calendar = load_json(CALENDAR_PATH)["calendar"]
    phenology_profiles = (
        load_json(PHENOLOGY_PATH).get("profiles", []) if PHENOLOGY_PATH.exists() else []
    )
    nasa_zone_map = load_nasa_soil_map()

    past_days = 7 if period == "weekly" else 30
    forecast_days = 7 if period == "weekly" else 14

    region_reports = []
    for key, info in REGIONS.items():
        norm_99 = norms_99[key]["months"][month_key]
        norm_20 = norms_20[key]["months"][month_key]
        activities = calendar.get(key, {}).get(month_key, [])

        try:
            weather = fetch_weather(info["lat"], info["lon"], past_days=past_days, forecast_days=forecast_days)
            daily = weather.get("daily", {})
            temps = [t for t in daily.get("temperature_2m_mean", [])[:past_days] if t is not None]
            tmins = [t for t in daily.get("temperature_2m_min", [])[:past_days] if t is not None]
            tmaxs = [t for t in daily.get("temperature_2m_max", [])[:past_days] if t is not None]
            precips = [p for p in daily.get("precipitation_sum", [])[:past_days] if p is not None]
            rhs = [r for r in daily.get("relative_humidity_2m_mean", [])[:past_days] if r is not None]

            avg_temp = round(sum(temps) / len(temps), 1) if temps else norm_20["temp_c"]
            min_temp = round(min(tmins), 1) if tmins else round(avg_temp - 4.0, 1)
            max_temp = round(max(tmaxs), 1) if tmaxs else round(avg_temp + 5.0, 1)
            total_precip = round(sum(precips), 1) if precips else 0.0
            max_daily_precip = round(max(precips), 1) if precips else 0.0
            avg_rh = round(sum(rhs) / len(rhs), 1) if rhs else 60.0
            data_status = "live_open_meteo"
        except Exception:
            avg_temp = norm_20["temp_c"]
            min_temp = round(avg_temp - 4.0, 1)
            max_temp = round(avg_temp + 5.0, 1)
            total_precip = round(norm_20["precip_mm"] * (past_days / 30.0), 1)
            max_daily_precip = round(total_precip * 0.4, 1)
            avg_rh = 60.0
            data_status = "fallback_norm_20y"

        weather_summary = {
            "avg_temp_c": avg_temp,
            "min_temp_c": min_temp,
            "max_temp_c": max_temp,
            "total_precip_mm": total_precip,
            "max_daily_precip_mm": max_daily_precip,
            "avg_rh_pct": avg_rh,
        }

        region_phenology = []
        for prof in phenology_profiles:
            if prof.get("region_id") != key:
                continue
            month_data = prof.get("months", {}).get(month_key)
            if not month_data:
                continue

            nasa_extra = nasa_zone_map.get(prof["sub_zone_id"], {})
            profile_weather = dict(weather_summary)
            if nasa_extra.get("surface_soil_wetness") is not None:
                profile_weather["surface_soil_wetness"] = nasa_extra["surface_soil_wetness"]

            risk_result = compute_risk_index(
                weather_summary=profile_weather,
                norm_99=norm_99,
                risk_weights=month_data["risk_weights"],
                period_days=past_days,
            )
            region_phenology.append(
                {
                    "profile_id": prof["profile_id"],
                    "crop_id": prof["crop_id"],
                    "crop_name": prof["crop_name"],
                    "sub_zone_id": prof["sub_zone_id"],
                    "stage_code": month_data["stage_code"],
                    "stage_name": month_data["stage_name"],
                    "category": month_data["category"],
                    "sensitivity": month_data["sensitivity"],
                    "operations": month_data["operations"],
                    "nasa_power_soil_wetness": nasa_extra.get("surface_soil_wetness"),
                    "risk_index": risk_result,
                }
            )

        if region_phenology:
            top_profile = max(region_phenology, key=lambda x: x["risk_index"]["total_risk"])
            regional_risk_summary = {
                "max_total_risk": top_profile["risk_index"]["total_risk"],
                "level": top_profile["risk_index"]["level"],
                "dominant_risk": top_profile["risk_index"]["dominant_risk"],
                "dominant_risk_label": top_profile["risk_index"]["dominant_risk_label"],
                "critical_crop": top_profile["crop_name"],
            }
        else:
            regional_risk_summary = {
                "max_total_risk": 0,
                "level": "Düşük",
                "dominant_risk": "none",
                "dominant_risk_label": "Veri Yok",
                "critical_crop": "-",
            }

        report_item = {
            "region_id": key,
            "region_name": info["name"],
            "data_status": data_status,
            "observed_avg_temp_c": avg_temp,
            "observed_min_temp_c": min_temp,
            "observed_max_temp_c": max_temp,
            "observed_precip_mm": total_precip,
            "observed_avg_rh_pct": avg_rh,
            "reference_99y": {
                "temp_c": norm_99["temp_c"],
                "precip_mm": norm_99["precip_mm"],
                "delta_temp_c": round(avg_temp - norm_99["temp_c"], 1),
                "note": norm_99["note"],
            },
            "reference_20y": {
                "temp_c": norm_20["temp_c"],
                "precip_mm": norm_20["precip_mm"],
                "delta_temp_c": round(avg_temp - norm_20["temp_c"], 1),
                "trend_note": norm_20["trend_note"],
            },
            "regional_risk_summary": regional_risk_summary,
            "phenology_profiles": region_phenology,
            "scheduled_activities": activities,
            "warnings": build_warnings(
                weather_summary,
                norm_99,
                norm_20,
                regional_risk_summary["max_total_risk"],
                regional_risk_summary["dominant_risk_label"],
            ),
        }
        region_reports.append(report_item)

    period_label = f"{iso_year}-W{iso_week:02d}" if period == "weekly" else f"{now.year}-{now.month:02d}"
    output = {
        "schema_version": "2.0.0",
        "report_id": f"{period}-{period_label}",
        "period": period,
        "period_label": period_label,
        "month": now.month,
        "generated_at_utc": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "regions": region_reports,
    }

    target_dir = REPORTS_DIR / period
    target_dir.mkdir(parents=True, exist_ok=True)
    dated_file = target_dir / f"{period_label}.json"
    latest_file = target_dir / "latest.json"

    for path in (dated_file, latest_file):
        with path.open("w", encoding="utf-8") as f:
            json.dump(output, f, ensure_ascii=False, indent=2)

    return output


def main():
    parser = argparse.ArgumentParser(description="AGRIKNOW bölgesel fenoloji ve risk raporu üretici")
    parser.add_argument("--period", choices=["weekly", "monthly"], default="weekly")
    args = parser.parse_args()
    generate_report(period=args.period)


if __name__ == "__main__":
    main()
