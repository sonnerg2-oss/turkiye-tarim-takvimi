from typing import Dict, Any


def _clamp(value: float, low: float = 0.0, high: float = 100.0) -> int:
    return int(round(max(low, min(high, value))))


def _risk_level(score: int) -> str:
    if score >= 75:
        return "Kritik"
    if score >= 55:
        return "Yüksek"
    if score >= 30:
        return "Orta"
    return "Düşük"


def compute_risk_index(
    weather_summary: Dict[str, float],
    norm_99: Dict[str, Any],
    risk_weights: Dict[str, float],
    period_days: int = 7,
) -> Dict[str, Any]:
    """
    Gözlenen hava özeti, 99 yıllık normal ve fenolojik evre ağırlıklarına göre
    0-100 ölçeğinde 5 alt risk ve ağırlıklı toplam risk skoru üretir.
    """
    avg_temp = weather_summary["avg_temp_c"]
    min_temp = weather_summary["min_temp_c"]
    max_temp = weather_summary["max_temp_c"]
    total_precip = weather_summary["total_precip_mm"]
    max_daily_precip = weather_summary.get("max_daily_precip_mm", 0.0)
    avg_rh = weather_summary.get("avg_rh_pct", 60.0)
    soil_wetness = weather_summary.get("surface_soil_wetness")

    delta_99_temp = avg_temp - norm_99["temp_c"]
    expected_precip = max(norm_99["precip_mm"] * (period_days / 30.0), 1.0)
    precip_ratio = total_precip / expected_precip

    # 1. Don Riski (Frost)
    if min_temp <= -5.0:
        frost_base = 92.0
    elif min_temp <= -2.0:
        frost_base = 78.0
    elif min_temp <= 0.0:
        frost_base = 62.0
    elif min_temp <= 2.5:
        frost_base = 42.0
    elif min_temp <= 5.0:
        frost_base = 22.0
    else:
        frost_base = 5.0
    if delta_99_temp <= -2.0:
        frost_base += min(abs(delta_99_temp) * 3.5, 15.0)
    frost_score = _clamp(frost_base)

    # 2. Isı Stresi (Heat)
    if max_temp >= 40.0:
        heat_base = 95.0
    elif max_temp >= 36.0:
        heat_base = 78.0
    elif max_temp >= 32.0:
        heat_base = 58.0
    elif max_temp >= 28.0:
        heat_base = 34.0
    elif max_temp >= 24.0:
        heat_base = 15.0
    else:
        heat_base = 5.0
    if delta_99_temp >= 2.0:
        heat_base += min(delta_99_temp * 4.0, 15.0)
    heat_score = _clamp(heat_base)

    # 3. Kuraklık / Su Stresi Riski (Drought)
    if precip_ratio < 0.20:
        drought_base = 84.0
    elif precip_ratio < 0.45:
        drought_base = 66.0
    elif precip_ratio < 0.75:
        drought_base = 44.0
    elif precip_ratio < 1.00:
        drought_base = 24.0
    else:
        drought_base = 10.0
    if delta_99_temp > 1.5:
        drought_base += min(delta_99_temp * 4.0, 14.0)
    if soil_wetness is not None:
        if soil_wetness < 0.35:
            drought_base += 10.0
        elif soil_wetness > 0.70:
            drought_base -= 10.0
    drought_score = _clamp(drought_base)

    # 4. Aşırı Yağış / Göllenme Riski (Precipitation)
    if precip_ratio >= 2.2:
        precip_base = 88.0
    elif precip_ratio >= 1.6:
        precip_base = 68.0
    elif precip_ratio >= 1.25:
        precip_base = 45.0
    else:
        precip_base = 14.0
    if max_daily_precip >= 35.0:
        precip_base += 20.0
    elif max_daily_precip >= 20.0:
        precip_base += 10.0
    precip_score = _clamp(precip_base)

    # 5. Hastalık / Fungal Baskı Riski (Disease)
    temp_disease_factor = 30.0 if 13.0 <= avg_temp <= 27.0 else (15.0 if 8.0 <= avg_temp < 13.0 else 5.0)
    rh_factor = 45.0 if avg_rh >= 80.0 else (30.0 if avg_rh >= 68.0 else (15.0 if avg_rh >= 55.0 else 5.0))
    wet_factor = 20.0 if total_precip >= 15.0 else (10.0 if total_precip >= 5.0 else 0.0)
    disease_score = _clamp(temp_disease_factor + rh_factor + wet_factor)

    scores = {
        "frost": frost_score,
        "drought": drought_score,
        "heat": heat_score,
        "precipitation": precip_score,
        "disease": disease_score,
    }

    weight_sum = sum(risk_weights.values()) or 1.0
    weighted_total = sum(scores[k] * risk_weights.get(k, 0.2) for k in scores) / weight_sum
    total_score = _clamp(weighted_total)

    dominant_key = max(scores, key=lambda k: scores[k] * max(risk_weights.get(k, 0.1), 0.1))
    labels = {
        "frost": "Don Riski",
        "drought": "Kuraklık / Su Stresi",
        "heat": "Isı Stresi",
        "precipitation": "Aşırı Yağış / Drenaj",
        "disease": "Hastalık / Fungal Baskı",
    }

    return {
        "scores": scores,
        "total_risk": total_score,
        "level": _risk_level(total_score),
        "dominant_risk": dominant_key,
        "dominant_risk_label": labels[dominant_key],
    }
