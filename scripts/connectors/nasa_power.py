import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
import requests

BASE_DIR = Path(__file__).resolve().parent.parent.parent
ZONES_PATH = BASE_DIR / "data" / "zones" / "agro_zones.json"
OUT_PATH = BASE_DIR / "data" / "external" / "nasa_power" / "latest.json"

NASA_URL = "https://power.larc.nasa.gov/api/temporal/daily/point"
PARAMS = "T2M,T2M_MIN,T2M_MAX,PRECTOTCORR,RH2M,ALLSKY_SFC_SW_DWN,GWETTOP"


def _clean_series(values: dict) -> list[float]:
    return [float(v) for v in values.values() if v is not None and float(v) > -900.0]


def fetch_point_nasa_power(lat: float, lon: float, start_yyyymmdd: str, end_yyyymmdd: str) -> dict:
    resp = requests.get(
        NASA_URL,
        params={
            "parameters": PARAMS,
            "community": "AG",
            "longitude": lon,
            "latitude": lat,
            "start": start_yyyymmdd,
            "end": end_yyyymmdd,
            "format": "JSON",
        },
        timeout=30,
    )
    resp.raise_for_status()
    return resp.json()


def run() -> dict:
    now = datetime.now(timezone.utc)
    end_dt = now - timedelta(days=3)
    start_dt = end_dt - timedelta(days=13)
    start_str = start_dt.strftime("%Y%m%d")
    end_str = end_dt.strftime("%Y%m%d")

    zones_data = json.loads(ZONES_PATH.read_text(encoding="utf-8")).get("regions", {})
    results = []
    errors = []

    for reg_id, reg_info in zones_data.items():
        for sz in reg_info.get("sub_zones", []):
            try:
                raw = fetch_point_nasa_power(sz["lat"], sz["lon"], start_str, end_str)
                param_map = raw.get("properties", {}).get("parameter", {})

                t2m = _clean_series(param_map.get("T2M", {}))
                tmin = _clean_series(param_map.get("T2M_MIN", {}))
                tmax = _clean_series(param_map.get("T2M_MAX", {}))
                precip = _clean_series(param_map.get("PRECTOTCORR", {}))
                rh = _clean_series(param_map.get("RH2M", {}))
                solar = _clean_series(param_map.get("ALLSKY_SFC_SW_DWN", {}))
                soil = _clean_series(param_map.get("GWETTOP", {}))

                results.append(
                    {
                        "region_id": reg_id,
                        "region_name": reg_info["name"],
                        "zone_id": sz["zone_id"],
                        "zone_name": sz["name"],
                        "avg_temp_c": round(sum(t2m) / len(t2m), 2) if t2m else None,
                        "min_temp_c": round(min(tmin), 2) if tmin else None,
                        "max_temp_c": round(max(tmax), 2) if tmax else None,
                        "total_precip_mm": round(sum(precip), 2) if precip else None,
                        "avg_rh_pct": round(sum(rh) / len(rh), 1) if rh else None,
                        "avg_solar_mj_m2_day": round(sum(solar) / len(solar), 2) if solar else None,
                        "surface_soil_wetness": round(sum(soil) / len(soil), 3) if soil else None,
                    }
                )
            except Exception as exc:
                errors.append({"zone_id": sz["zone_id"], "error": str(exc)})

    payload = {
        "source": "NASA POWER Agroclimatology API",
        "source_url": "https://power.larc.nasa.gov/",
        "auth_required": False,
        "window_utc": {"start": start_str, "end": end_str},
        "updated_at_utc": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "count": len(results),
        "zones": results,
        "errors": errors,
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return payload


if __name__ == "__main__":
    run()
