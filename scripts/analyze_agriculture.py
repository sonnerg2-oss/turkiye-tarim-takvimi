import argparse
import json
from datetime import datetime, timezone
from pathlib import Path
import requests

BASE_DIR = Path(__file__).resolve().parent.parent
NORMS_99_PATH = BASE_DIR / "data" / "norms" / "normals_99y.json"
NORMS_20_PATH = BASE_DIR / "data" / "norms" / "normals_20y.json"
CALENDAR_PATH = BASE_DIR / "data" / "crops" / "regional_calendar.json"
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


def fetch_weather(lat: float, lon: float, past_days: int = 7, forecast_days: int = 7) -> dict:
    url = (
        "https://api.open-meteo.com/v1/forecast"
        f"?latitude={lat}&longitude={lon}"
        "&daily=temperature_2m_mean,precipitation_sum"
        f"&past_days={past_days}&forecast_days={forecast_days}"
        "&timezone=Europe%2FIstanbul"
    )
    resp = requests.get(url, timeout=20)
    resp.raise_for_status()
    return resp.json()


def build_warnings(avg_temp: float, total_precip: float, norm_99: dict, norm_20: dict) -> list[str]:
    warnings = []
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

    return warnings


def generate_report(period: str = "weekly") -> dict:
    now = datetime.now(timezone.utc)
    month_key = str(now.month)
    iso_year, iso_week, _ = now.isocalendar()

    norms_99 = load_json(NORMS_99_PATH)["regions"]
    norms_20 = load_json(NORMS_20_PATH)["regions"]
    calendar = load_json(CALENDAR_PATH)["calendar"]

    past_days = 7 if period == "weekly" else 30
    forecast_days = 7 if period == "weekly" else 14

    region_reports = []
    for key, info in REGIONS.items():
        norm_99 = norms_99[key]["months"][month_key]
        norm_20 = norms_20[key]["months"][month_key]
        activities = calendar.get(key, {}).get(month_key, [])

        try:
            weather = fetch_weather(info["lat"], info["lon"], past_days=past_days, forecast_days=forecast_days)
            temps = [t for t in weather.get("daily", {}).get("temperature_2m_mean", [])[:past_days] if t is not None]
            precips = [p for p in weather.get("daily", {}).get("precipitation_sum", [])[:past_days] if p is not None]
            avg_temp = round(sum(temps) / len(temps), 1) if temps else norm_20["temp_c"]
            total_precip = round(sum(precips), 1) if precips else 0.0
            data_status = "live_open_meteo"
        except Exception:
            avg_temp = norm_20["temp_c"]
            total_precip = round(norm_20["precip_mm"] / 4.0, 1)
            data_status = "fallback_norm_20y"

        report_item = {
            "region_id": key,
            "region_name": info["name"],
            "data_status": data_status,
            "observed_avg_temp_c": avg_temp,
            "observed_precip_mm": total_precip,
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
            "scheduled_activities": activities,
            "warnings": build_warnings(avg_temp, total_precip, norm_99, norm_20),
        }
        region_reports.append(report_item)

    period_label = f"{iso_year}-W{iso_week:02d}" if period == "weekly" else f"{now.year}-{now.month:02d}"
    output = {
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
    parser = argparse.ArgumentParser(description="Bölgesel tarımsal süreç raporu üretici")
    parser.add_argument("--period", choices=["weekly", "monthly"], default="weekly")
    args = parser.parse_args()
    generate_report(period=args.period)


if __name__ == "__main__":
    main()
