import json
from datetime import datetime, timezone
from pathlib import Path
import requests

BASE_DIR = Path(__file__).resolve().parent.parent
ZONES_PATH = BASE_DIR / "data" / "zones" / "agro_zones.json"
NORMS_99_PATH = BASE_DIR / "data" / "norms" / "normals_99y.json"
WEEKLY_LATEST = BASE_DIR / "data" / "reports" / "weekly" / "latest.json"
WARNINGS_DIR = BASE_DIR / "data" / "api" / "v1" / "warnings"


def fetch_14d_forecast(lat: float, lon: float) -> dict:
    url = (
        "https://api.open-meteo.com/v1/forecast"
        f"?latitude={lat}&longitude={lon}"
        "&daily=temperature_2m_min,temperature_2m_max,precipitation_sum,et0_fao_evapotranspiration"
        "&past_days=16&forecast_days=14"
        "&timezone=Europe%2FIstanbul"
    )
    resp = requests.get(url, timeout=20)
    resp.raise_for_status()
    return resp.json()


def severity_from_score(score: int) -> str:
    if score >= 75:
        return "Kritik"
    if score >= 50:
        return "Yüksek"
    if score >= 25:
        return "Orta"
    return "Düşük"


def build_early_warnings() -> None:
    now = datetime.now(timezone.utc)
    month_key = str(now.month)

    zones = json.loads(ZONES_PATH.read_text(encoding="utf-8")).get("regions", {})
    norms_99 = json.loads(NORMS_99_PATH.read_text(encoding="utf-8")).get("regions", {})
    weekly = json.loads(WEEKLY_LATEST.read_text(encoding="utf-8")) if WEEKLY_LATEST.exists() else {}
    period_label = weekly.get("period_label", now.strftime("%Y-W%W"))

    active_stage_by_region = {}
    for reg in weekly.get("regions", []):
        profs = reg.get("phenology_profiles") or []
        active_stage_by_region[reg["region_id"]] = [
            f"{p['crop_name']} ({p['stage_name']})" for p in profs
        ]

    zone_warnings = []

    for reg_id, reg_data in zones.items():
        norm_month = norms_99.get(reg_id, {}).get("months", {}).get(month_key, {"temp_c": 10.0, "precip_mm": 40.0})
        for sz in reg_data.get("sub_zones", []):
            signals = []
            try:
                fc = fetch_14d_forecast(sz["lat"], sz["lon"])
                daily = fc.get("daily", {})
                dates = daily.get("time", [])
                tmins = daily.get("temperature_2m_min", [])
                tmaxs = daily.get("temperature_2m_max", [])
                precips = daily.get("precipitation_sum", [])
                et0s = daily.get("et0_fao_evapotranspiration", [])

                past_precip_16d = sum(p for p in precips[:16] if p is not None)
                next_dates = dates[16:30]
                next_tmins = tmins[16:30]
                next_tmaxs = tmaxs[16:30]
                next_precips = [p for p in precips[16:30] if p is not None]
                next_et0 = sum(e for e in et0s[16:30] if e is not None)

                frost_days = [(d, t) for d, t in zip(next_dates, next_tmins) if t is not None and t <= 0.0]
                if frost_days:
                    min_date, min_val = min(frost_days, key=lambda x: x[1])
                    frost_sev = 90 if min_val <= -4.0 else (70 if min_val <= -1.5 else 45)
                    signals.append(
                        {
                            "type": "frost_14d",
                            "horizon_days": 14,
                            "severity_score": frost_sev,
                            "severity": severity_from_score(frost_sev),
                            "peak_date": min_date,
                            "summary": f"Önümüzdeki 14 günde {len(frost_days)} gün sıfır ve altı sıcaklık (en düşük {min_val:.1f}°C, {min_date}).",
                        }
                    )

                heat_days = [(d, t) for d, t in zip(next_dates, next_tmaxs) if t is not None and t >= 34.0]
                if heat_days:
                    max_date, max_val = max(heat_days, key=lambda x: x[1])
                    heat_sev = 90 if max_val >= 39.0 else (70 if max_val >= 36.0 else 45)
                    signals.append(
                        {
                            "type": "heat_stress_14d",
                            "horizon_days": 14,
                            "severity_score": heat_sev,
                            "severity": severity_from_score(heat_sev),
                            "peak_date": max_date,
                            "summary": f"Önümüzdeki 14 günde {len(heat_days)} gün ısı stresi eşiği üzeri (en yüksek {max_val:.1f}°C, {max_date}).",
                        }
                    )

                total_30d_precip = past_precip_16d + sum(next_precips)
                expected_30d = max(norm_month["precip_mm"], 5.0)
                ratio_30d = total_30d_precip / expected_30d
                water_balance = sum(next_precips) - next_et0

                if ratio_30d < 0.55 or water_balance < -35.0:
                    ws_sev = 80 if ratio_30d < 0.30 else (60 if ratio_30d < 0.50 else 40)
                    signals.append(
                        {
                            "type": "water_stress_30d",
                            "horizon_days": 30,
                            "severity_score": ws_sev,
                            "severity": severity_from_score(ws_sev),
                            "peak_date": next_dates[-1] if next_dates else now.strftime("%Y-%m-%d"),
                            "summary": f"30 günlük toplam yağış normalin %{int(ratio_30d * 100)}'i düzeyinde ({total_30d_precip:.1f} mm / normal {expected_30d:.0f} mm); 14 günlük su dengesi {water_balance:.1f} mm.",
                        }
                    )

                max_sev = max((s["severity_score"] for s in signals), default=15)
                yield_impact_band = (
                    "Yüksek Verim Baskısı (%10+ potansiyel risk)"
                    if max_sev >= 75
                    else (
                        "Orta Verim Baskısı (%5–10 izleme)"
                        if max_sev >= 50
                        else "Normal Seyir (<%5)"
                    )
                )
                status = "live_forecast_14d"
            except Exception as exc:
                max_sev = 0
                yield_impact_band = "Tahmin verisi alınamadı"
                status = f"error: {exc}"

            zone_warnings.append(
                {
                    "region_id": reg_id,
                    "region_name": reg_data["name"],
                    "zone_id": sz["zone_id"],
                    "zone_name": sz["name"],
                    "provinces": sz.get("provinces", []),
                    "active_crops": active_stage_by_region.get(reg_id, []),
                    "status": status,
                    "max_severity_score": max_sev,
                    "overall_level": severity_from_score(max_sev),
                    "yield_pressure_signal": yield_impact_band,
                    "signals": signals,
                }
            )

    payload = {
        "api_version": "v1",
        "schema": "agriknow.early_warning.v1",
        "period_label": period_label,
        "generated_at_utc": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "critical_zone_count": sum(1 for z in zone_warnings if z["max_severity_score"] >= 50),
        "zones": sorted(zone_warnings, key=lambda x: x["max_severity_score"], reverse=True),
    }

    WARNINGS_DIR.mkdir(parents=True, exist_ok=True)
    for out_path in (WARNINGS_DIR / "latest.json", WARNINGS_DIR / f"{period_label}.json"):
        out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    build_early_warnings()
