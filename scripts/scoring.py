import json
from datetime import datetime, timezone
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
WEEKLY_LATEST = BASE_DIR / "data" / "reports" / "weekly" / "latest.json"
SCORES_DIR = BASE_DIR / "data" / "api" / "v1" / "scores"


def _clamp(val: float, low: float = 0.0, high: float = 100.0) -> int:
    return int(round(max(low, min(high, val))))


def _grade(score: int) -> tuple[str, str]:
    if score >= 80:
        return "A", "Çok İyi / Düşük Stres"
    if score >= 65:
        return "B", "İyi / Yönetilebilir"
    if score >= 50:
        return "C", "Orta / Yakın İzleme"
    if score >= 35:
        return "D", "Zayıf / Yüksek Risk"
    return "E", "Kritik / Acil Müdahale"


def compute_climate_alignment(delta_99_temp: float, delta_20_temp: float, precip_ratio: float) -> int:
    temp_penalty = min(abs(delta_99_temp) * 7.5 + abs(delta_20_temp) * 5.0, 55.0)
    precip_deviation = abs(1.0 - precip_ratio)
    precip_penalty = min(precip_deviation * 35.0, 45.0)
    return _clamp(100.0 - temp_penalty - precip_penalty)


def build_scores() -> None:
    if not WEEKLY_LATEST.exists():
        raise FileNotFoundError(f"Haftalık rapor bulunamadı: {WEEKLY_LATEST}")

    report = json.loads(WEEKLY_LATEST.read_text(encoding="utf-8"))
    period_label = report["period_label"]
    now_utc = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    region_scores = []
    crop_scores = []

    for reg in report.get("regions", []):
        norm_99 = reg["reference_99y"]
        norm_20 = reg["reference_20y"]
        expected_7d_precip = max(norm_99["precip_mm"] * (7.0 / 30.0), 1.0)
        precip_ratio = reg["observed_precip_mm"] / expected_7d_precip

        climate_score = compute_climate_alignment(
            norm_99["delta_temp_c"],
            norm_20["delta_temp_c"],
            precip_ratio,
        )
        data_reliability_bonus = 100 if reg.get("data_status") == "live_open_meteo" else 75

        profiles = reg.get("phenology_profiles") or []
        profile_totals = []

        for prof in profiles:
            risk_total = prof["risk_index"]["total_risk"]
            risk_resilience = 100 - risk_total
            agriknow_score = _clamp(
                risk_resilience * 0.55 + climate_score * 0.35 + data_reliability_bonus * 0.10
            )
            grade_code, grade_label = _grade(agriknow_score)
            profile_totals.append(agriknow_score)

            crop_scores.append(
                {
                    "profile_id": prof["profile_id"],
                    "region_id": reg["region_id"],
                    "region_name": reg["region_name"],
                    "sub_zone_id": prof["sub_zone_id"],
                    "crop_id": prof["crop_id"],
                    "crop_name": prof["crop_name"],
                    "stage_name": prof["stage_name"],
                    "agriknow_score": agriknow_score,
                    "grade": grade_code,
                    "grade_label": grade_label,
                    "components": {
                        "risk_resilience": risk_resilience,
                        "climate_alignment": climate_score,
                        "data_reliability": data_reliability_bonus,
                    },
                    "dominant_risk": prof["risk_index"]["dominant_risk_label"],
                }
            )

        if profile_totals:
            reg_score = _clamp(sum(profile_totals) / len(profile_totals))
        else:
            max_risk = (reg.get("regional_risk_summary") or {}).get("max_total_risk", 30)
            reg_score = _clamp((100 - max_risk) * 0.60 + climate_score * 0.40)

        reg_grade, reg_grade_label = _grade(reg_score)
        region_scores.append(
            {
                "region_id": reg["region_id"],
                "region_name": reg["region_name"],
                "agriknow_score": reg_score,
                "grade": reg_grade,
                "grade_label": reg_grade_label,
                "climate_alignment": climate_score,
                "max_risk_score": (reg.get("regional_risk_summary") or {}).get("max_total_risk", 0),
                "warning_count": len(reg.get("warnings", [])),
            }
        )

    national_score = (
        _clamp(sum(r["agriknow_score"] for r in region_scores) / len(region_scores))
        if region_scores
        else 0
    )
    nat_grade, nat_label = _grade(national_score)

    payload = {
        "api_version": "v1",
        "schema": "agriknow.score.v1",
        "period_label": period_label,
        "generated_at_utc": now_utc,
        "methodology": {
            "scale": "0-100 (100 = en ideal tarımsal koşul)",
            "weights": {
                "risk_resilience": 0.55,
                "climate_alignment": 0.35,
                "data_reliability": 0.10,
            },
        },
        "national_index": {
            "agriknow_score": national_score,
            "grade": nat_grade,
            "grade_label": nat_label,
        },
        "regions": sorted(region_scores, key=lambda x: x["agriknow_score"], reverse=True),
        "crops": sorted(crop_scores, key=lambda x: x["agriknow_score"]),
    }

    SCORES_DIR.mkdir(parents=True, exist_ok=True)
    for out_path in (SCORES_DIR / "latest.json", SCORES_DIR / f"{period_label}.json"):
        out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    build_scores()
