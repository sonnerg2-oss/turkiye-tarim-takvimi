import argparse
import json
import time
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List
import requests

BASE_DIR = Path(__file__).resolve().parent.parent.parent
NORMS_99_PATH = BASE_DIR / "data" / "norms" / "normals_99y.json"
VALIDATION_OUT = BASE_DIR / "data" / "metadata" / "normals_validation.json"
CACHE_DIR = BASE_DIR / "data" / "external" / "era5_86y_cache"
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

# 2 blok halinde çekim (daha az HTTP isteği)
ERA5_CHUNKS = [
    ("1940-01-01", "1982-12-31"),
    ("1983-01-01", "2025-12-31"),
]


def percentile(values: List[float], p: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    idx = (len(ordered) - 1) * (p / 100.0)
    low = int(idx)
    high = min(low + 1, len(ordered) - 1)
    frac = idx - low
    return ordered[low] + (ordered[high] - ordered[low]) * frac


def fetch_chunk_with_retry(
    lat: float, lon: float, start_date: str, end_date: str, max_retries: int = 5
) -> Dict[str, Any]:
    params = {
        "latitude": lat,
        "longitude": lon,
        "start_date": start_date,
        "end_date": end_date,
        "daily": "temperature_2m_mean,temperature_2m_min,temperature_2m_max,precipitation_sum",
        "models": "era5_seamless",
        "timezone": "Europe/Istanbul",
    }

    for attempt in range(1, max_retries + 1):
        resp = requests.get(ARCHIVE_URL, params=params, timeout=90)
        if resp.status_code == 200:
            return resp.json().get("daily", {})

        if resp.status_code == 429:
            retry_after = resp.headers.get("Retry-After")
            wait_sec = int(retry_after) if (retry_after and retry_after.isdigit()) else 65
            print(
                f"    [429 Hız Sınırı] {start_date}..{end_date} — {wait_sec} sn bekleniyor "
                f"(deneme {attempt}/{max_retries})...",
                flush=True,
            )
            time.sleep(wait_sec)
            continue

        if resp.status_code >= 500:
            wait_sec = 15 * attempt
            print(
                f"    [Sunucu {resp.status_code}] {wait_sec} sn bekleniyor "
                f"(deneme {attempt}/{max_retries})...",
                flush=True,
            )
            time.sleep(wait_sec)
            continue

        resp.raise_for_status()

    raise RuntimeError(f"ERA5 verisi {max_retries} denemede alınamadı ({start_date}..{end_date})")


def compute_region_longterm_stats(reg_id: str, lat: float, lon: float, use_cache: bool = True) -> Dict[str, Dict[str, Any]]:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_file = CACHE_DIR / f"{reg_id}.json"
    if use_cache and cache_file.exists():
        print(f"    (Önbellekten okundu: {cache_file.name})", flush=True)
        return json.loads(cache_file.read_text(encoding="utf-8"))

    tmean_m: Dict[str, List[float]] = defaultdict(list)
    frost_days_m: Dict[str, int] = defaultdict(int)
    heat_days_m: Dict[str, int] = defaultdict(int)
    valid_days_m: Dict[str, int] = defaultdict(int)
    monthly_precip_by_ym: Dict[str, float] = defaultdict(float)

    for idx, (start_date, end_date) in enumerate(ERA5_CHUNKS):
        daily = fetch_chunk_with_retry(lat, lon, start_date, end_date)
        dates = daily.get("time", [])
        tmeans = daily.get("temperature_2m_mean", [])
        tmins = daily.get("temperature_2m_min", [])
        tmaxs = daily.get("temperature_2m_max", [])
        precips = daily.get("precipitation_sum", [])

        for d_str, tm, tn, tx, pr in zip(dates, tmeans, tmins, tmaxs, precips):
            year_s, month_s, _ = d_str.split("-")
            mk = str(int(month_s))
            ym_key = f"{year_s}-{mk}"

            if tm is not None:
                tmean_m[mk].append(float(tm))
            if tn is not None and tx is not None:
                valid_days_m[mk] += 1
                if float(tn) <= 0.0:
                    frost_days_m[mk] += 1
                if float(tx) >= 35.0:
                    heat_days_m[mk] += 1
            if pr is not None:
                monthly_precip_by_ym[ym_key] += float(pr)

        if idx < len(ERA5_CHUNKS) - 1:
            time.sleep(8)

    precip_by_month: Dict[str, List[float]] = defaultdict(list)
    for ym_key, total_p in monthly_precip_by_ym.items():
        _, mk = ym_key.split("-")
        precip_by_month[mk].append(total_p)

    stats: Dict[str, Dict[str, Any]] = {}
    for m in range(1, 13):
        mk = str(m)
        t_list = tmean_m[mk]
        p_list = precip_by_month[mk]
        days = max(valid_days_m[mk], 1)

        stats[mk] = {
            "era5_temp_c": round(sum(t_list) / len(t_list), 1) if t_list else None,
            "era5_precip_mm": round(sum(p_list) / len(p_list), 1) if p_list else None,
            "precip_p20_mm": round(percentile(p_list, 20), 1),
            "precip_p50_mm": round(percentile(p_list, 50), 1),
            "precip_p80_mm": round(percentile(p_list, 80), 1),
            "frost_day_prob_pct": round((frost_days_m[mk] / days) * 100.0, 1),
            "heat_35c_prob_pct": round((heat_days_m[mk] / days) * 100.0, 1),
            "sample_years": len(p_list),
        }

    cache_file.write_text(json.dumps(stats, ensure_ascii=False, indent=2), encoding="utf-8")
    time.sleep(10)
    return stats


def run(apply_calibration: bool = False, refresh_cache: bool = False) -> None:
    if not NORMS_99_PATH.exists():
        raise FileNotFoundError(f"Dosya bulunamadı: {NORMS_99_PATH}")

    existing = json.loads(NORMS_99_PATH.read_text(encoding="utf-8"))
    now_utc = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    audit_regions: Dict[str, Any] = {}
    flagged_cells: List[Dict[str, Any]] = []
    total_checked = 0

    for reg_id, info in REGIONS.items():
        print(f">>> ERA5 1940-2025 doğrulaması çalışıyor: {info['name']}...", flush=True)
        era5_stats = compute_region_longterm_stats(
            reg_id, info["lat"], info["lon"], use_cache=not refresh_cache
        )
        existing_months = existing.get("regions", {}).get(reg_id, {}).get("months", {})

        month_audit = {}
        for m in range(1, 13):
            mk = str(m)
            cur = existing_months.get(mk, {})
            ref = era5_stats[mk]
            total_checked += 1

            cur_t = cur.get("temp_c")
            cur_p = cur.get("precip_mm")
            diff_t = (
                round(cur_t - ref["era5_temp_c"], 1)
                if (cur_t is not None and ref["era5_temp_c"] is not None)
                else None
            )
            diff_p_pct = (
                round(((cur_p - ref["era5_precip_mm"]) / ref["era5_precip_mm"]) * 100.0, 1)
                if (cur_p is not None and ref["era5_precip_mm"] and ref["era5_precip_mm"] > 2.0)
                else None
            )

            temp_warn = diff_t is not None and abs(diff_t) > 1.5
            precip_warn = diff_p_pct is not None and abs(diff_p_pct) > 25.0
            status = "needs_calibration" if (temp_warn or precip_warn) else "ok"

            if status == "needs_calibration":
                flagged_cells.append(
                    {
                        "region_id": reg_id,
                        "region_name": info["name"],
                        "month": m,
                        "current_temp_c": cur_t,
                        "era5_86y_temp_c": ref["era5_temp_c"],
                        "temp_bias_c": diff_t,
                        "current_precip_mm": cur_p,
                        "era5_86y_precip_mm": ref["era5_precip_mm"],
                        "precip_bias_pct": diff_p_pct,
                    }
                )

            month_audit[mk] = {
                "current_temp_c": cur_t,
                "era5_86y_temp_c": ref["era5_temp_c"],
                "temp_bias_c": diff_t,
                "current_precip_mm": cur_p,
                "era5_86y_precip_mm": ref["era5_precip_mm"],
                "precip_bias_pct": diff_p_pct,
                "precip_p20_mm": ref["precip_p20_mm"],
                "precip_p50_mm": ref["precip_p50_mm"],
                "precip_p80_mm": ref["precip_p80_mm"],
                "frost_day_prob_pct": ref["frost_day_prob_pct"],
                "heat_35c_prob_pct": ref["heat_35c_prob_pct"],
                "status": status,
            }

            if apply_calibration and mk in existing_months and ref["era5_temp_c"] is not None:
                existing_months[mk]["temp_c"] = ref["era5_temp_c"]
                existing_months[mk]["precip_mm"] = round(ref["era5_precip_mm"])
                existing_months[mk]["precip_p20_mm"] = ref["precip_p20_mm"]
                existing_months[mk]["precip_p50_mm"] = ref["precip_p50_mm"]
                existing_months[mk]["precip_p80_mm"] = ref["precip_p80_mm"]
                existing_months[mk]["frost_day_prob_pct"] = ref["frost_day_prob_pct"]
                existing_months[mk]["heat_35c_prob_pct"] = ref["heat_35c_prob_pct"]

        audit_regions[reg_id] = {"name": info["name"], "months": month_audit}

    report = {
        "schema": "agriknow.normals_validation.v1",
        "generated_at_utc": now_utc,
        "verification_source": "Open-Meteo Archive (Copernicus ERA5 Seamless, 1940-2025, 86 yıl)",
        "calibration_applied": apply_calibration,
        "summary": {
            "total_cells_checked": total_checked,
            "flagged_cells_count": len(flagged_cells),
            "thresholds": {"temp_bias_c": 1.5, "precip_bias_pct": 25.0},
            "note": "ERA5 1940-2025 aralığını (86 yıl) kapsar; 1927-1939 dönemi için MGM resmi il istasyon serileriyle çapraz doğrulama önerilir.",
        },
        "flagged_cells": flagged_cells,
        "regions": audit_regions,
    }

    VALIDATION_OUT.parent.mkdir(parents=True, exist_ok=True)
    VALIDATION_OUT.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    if apply_calibration:
        existing.setdefault("metadata", {}).update(
            {
                "reference_period": "long_term_era5_1940_2025_86y",
                "verification_status": "verified_with_era5_1940_2025",
                "verified_at_utc": now_utc,
                "verification_source": "Copernicus ERA5 Seamless (Open-Meteo Archive, 1940-2025)",
                "description": "7 bölge temsil koordinatları için 1940-2025 (86 yıllık) ERA5 reanaliz normalleri, yağış yüzdelikleri (P20/P50/P80) ve don/sıcak günü olasılıkları",
            }
        )
        NORMS_99_PATH.write_text(json.dumps(existing, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"=== Kalibrasyon uygulandı: {NORMS_99_PATH} ===")

    print(
        f"=== Denetim raporu oluşturuldu: {VALIDATION_OUT} "
        f"(İşaretlenen hücre: {len(flagged_cells)}/{total_checked}) ==="
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Uzun dönem (86y ERA5) iklim normalleri doğrulama ve kalibrasyon aracı")
    parser.add_argument("--apply", action="store_true", help="Doğrulanan ERA5 1940-2025 değerlerini normals_99y.json dosyasına uygula")
    parser.add_argument("--refresh-cache", action="store_true", help="Yerel önbelleği yoksayıp API'den yeniden çek")
    args = parser.parse_args()
    run(apply_calibration=args.apply, refresh_cache=args.refresh_cache)