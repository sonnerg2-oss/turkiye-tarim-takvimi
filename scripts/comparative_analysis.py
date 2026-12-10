import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

BASE_DIR = Path(__file__).resolve().parent.parent
REPORTS_DIR = BASE_DIR / "data" / "reports"
COMPARATIVE_OUT = REPORTS_DIR / "comparative" / "latest.json"


def load_json(path: Path) -> Optional[dict]:
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def find_previous_year_report(period: str, current_label: str) -> Optional[dict]:
    try:
        year_str, rest = current_label.split("-", 1)
        prev_label = f"{int(year_str) - 1}-{rest}"
    except ValueError:
        return None
    return load_json(REPORTS_DIR / period / f"{prev_label}.json")


def build_comparative_report(period: str = "weekly") -> None:
    current = load_json(REPORTS_DIR / period / "latest.json")
    if not current:
        return

    prev_year = find_previous_year_report(period, current["period_label"])
    prev_map = {r["region_id"]: r for r in (prev_year or {}).get("regions", [])}

    regions = current.get("regions", [])
    if not regions:
        return

    nat_avg_temp = round(sum(r["observed_avg_temp_c"] for r in regions) / len(regions), 1)
    nat_avg_risk = round(
        sum((r.get("regional_risk_summary") or {}).get("max_total_risk", 0) for r in regions)
        / len(regions),
        1,
    )

    comparative_rows = []
    for reg in regions:
        reg_id = reg["region_id"]
        risk_sum = reg.get("regional_risk_summary") or {}
        max_risk = risk_sum.get("max_total_risk", 0)

        norm_20_precip = max(reg["reference_20y"]["precip_mm"] * (7 / 30 if period == "weekly" else 1), 0.5)
        precip_pct_vs_20y = round(((reg["observed_precip_mm"] - norm_20_precip) / norm_20_precip) * 100, 1)

        prev_reg = prev_map.get(reg_id)
        if prev_reg:
            yoy_temp_diff = round(reg["observed_avg_temp_c"] - prev_reg["observed_avg_temp_c"], 1)
            prev_risk = (prev_reg.get("regional_risk_summary") or {}).get("max_total_risk")
            yoy_risk_diff = (max_risk - prev_risk) if prev_risk is not None else None
            yoy_status = "available"
        else:
            yoy_temp_diff = None
            yoy_risk_diff = None
            yoy_status = "insufficient_yoy_history"

        comparative_rows.append(
            {
                "region_id": reg_id,
                "region_name": reg["region_name"],
                "observed_temp_c": reg["observed_avg_temp_c"],
                "delta_vs_national_temp_c": round(reg["observed_avg_temp_c"] - nat_avg_temp, 1),
                "delta_vs_99y_temp_c": reg["reference_99y"]["delta_temp_c"],
                "delta_vs_20y_temp_c": reg["reference_20y"]["delta_temp_c"],
                "precip_anomaly_pct_vs_20y": precip_pct_vs_20y,
                "max_risk_score": max_risk,
                "delta_vs_national_risk": round(max_risk - nat_avg_risk, 1),
                "dominant_risk_label": risk_sum.get("dominant_risk_label", "-"),
                "yoy_comparison": {
                    "status": yoy_status,
                    "temp_diff_c": yoy_temp_diff,
                    "risk_diff": yoy_risk_diff,
                },
            }
        )

    ranked_by_risk = sorted(comparative_rows, key=lambda x: x["max_risk_score"], reverse=True)
    driest_region = min(comparative_rows, key=lambda x: x["precip_anomaly_pct_vs_20y"])
    warmest_anomaly = max(comparative_rows, key=lambda x: x["delta_vs_99y_temp_c"])

    payload = {
        "schema_version": "1.0.0",
        "generated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "base_period": period,
        "period_label": current["period_label"],
        "national_benchmarks": {
            "avg_temp_c": nat_avg_temp,
            "avg_max_risk_score": nat_avg_risk,
            "highest_risk_region": ranked_by_risk[0]["region_name"],
            "driest_anomaly_region": driest_region["region_name"],
            "warmest_anomaly_region": warmest_anomaly["region_name"],
        },
        "regions": ranked_by_risk,
    }

    COMPARATIVE_OUT.parent.mkdir(parents=True, exist_ok=True)
    COMPARATIVE_OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    build_comparative_report("weekly")
