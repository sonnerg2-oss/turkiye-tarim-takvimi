import json
from datetime import datetime, timezone
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
ZONES_PATH = BASE_DIR / "data" / "zones" / "agro_zones.json"
PHENOLOGY_PATH = BASE_DIR / "data" / "crops" / "phenology_matrix.json"
WEEKLY_LATEST_PATH = BASE_DIR / "data" / "reports" / "weekly" / "latest.json"
GRAPH_OUT = BASE_DIR / "data" / "graph" / "agriknow_kg.json"
RAG_OUT = BASE_DIR / "data" / "api" / "v1" / "rag_chunks.json"

DISEASE_PEST_RULES = [
    {
        "crop_id": "bugday",
        "stages": ["TILLERING", "STEM_ELONGATION", "HEADING_FLOWERING"],
        "trigger": "Yüksek Nem & Ilıman Sıcaklık",
        "risk_type": "disease",
        "pathogen": "Septoria & Sarı Pas",
        "mitigation": "Tarla gözlemi ve eşik aşımında fungisit uygulaması",
    },
    {
        "crop_id": "misir",
        "stages": ["VT_R1", "R2_R4"],
        "trigger": "35°C Üzeri Sıcaklık & Düşük Nem",
        "risk_type": "heat",
        "pathogen": "Döllenme Kaybı & Kırmızı Örümcek",
        "mitigation": "Kesintisiz kritik sulama ve zararlı takibi",
    },
    {
        "crop_id": "findik",
        "stages": ["FERTILIZATION_NUT_SET", "NUT_EXPANSION"],
        "trigger": "Yüksek Bağıl Nem",
        "risk_type": "disease",
        "pathogen": "Fındık Küllemesi & Kahverengi Kokarca",
        "mitigation": "Biyolojik/kimyasal entegre zararlı yönetimi ve bahçe altı temizliği",
    },
    {
        "crop_id": "zeytin",
        "stages": ["OIL_ACCUMULATION", "VERAISON"],
        "trigger": "Ilıman Nemli Sonbahar",
        "risk_type": "disease",
        "pathogen": "Zeytin Sineği & Halkalı Leke",
        "mitigation": "Tuzak sayımı, eşik bazlı mücadele ve hasat sonrası bakırlı uygulama",
    },
    {
        "crop_id": "kayisi",
        "stages": ["BUD_SWELL_PINK", "FLOWERING_FRUIT_SET"],
        "trigger": "Gece Sıcaklığı -2°C Altı & Yağış",
        "risk_type": "frost",
        "pathogen": "Zirai Don & Monilya (Çiçek Yanıklığı)",
        "mitigation": "Don koruma (sisleme/rüzgar) ve çiçeklenme öncesi monilya koruması",
    },
    {
        "crop_id": "antep_fistigi",
        "stages": ["FRUIT_SET_GROWTH", "EMBRYO_DEVELOPMENT"],
        "trigger": "Sıcak & Kurak Bahar",
        "risk_type": "disease",
        "pathogen": "Fıstık Psillası & Karagöz Kurdu",
        "mitigation": "Popülasyon izleme ve eşik aşımında ruhsatlı mücadele",
    },
]


def load_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}


def build_graph() -> None:
    zones_data = load_json(ZONES_PATH).get("regions", {})
    phenology_profiles = load_json(PHENOLOGY_PATH).get("profiles", [])
    latest_weekly = load_json(WEEKLY_LATEST_PATH)
    active_month = str(latest_weekly.get("month", datetime.now(timezone.utc).month))

    nodes: dict[str, dict] = {}
    edges: list[dict] = []
    rag_chunks: list[dict] = []

    def add_node(node_id: str, node_type: str, label: str, **attrs):
        if node_id not in nodes:
            nodes[node_id] = {"id": node_id, "type": node_type, "label": label, **attrs}

    def add_edge(source: str, target: str, relation: str, **attrs):
        edges.append({"source": source, "target": target, "relation": relation, **attrs})

    for reg_id, reg_info in zones_data.items():
        reg_node = f"region:{reg_id}"
        add_node(reg_node, "Region", reg_info["name"], climate_class=reg_info.get("climate_class"))
        for sz in reg_info.get("sub_zones", []):
            sz_node = f"zone:{sz['zone_id']}"
            add_node(
                sz_node,
                "AgroZone",
                sz["name"],
                provinces=sz.get("provinces", []),
                lat=sz.get("lat"),
                lon=sz.get("lon"),
            )
            add_edge(reg_node, sz_node, "HAS_AGRO_ZONE")

    live_risk_map = {}
    for reg in latest_weekly.get("regions", []):
        for prof in reg.get("phenology_profiles", []):
            live_risk_map[prof["profile_id"]] = prof["risk_index"]

    for prof in phenology_profiles:
        crop_id = prof["crop_id"]
        crop_node = f"crop:{crop_id}"
        sz_node = f"zone:{prof['sub_zone_id']}"

        add_node(crop_node, "Crop", prof["crop_name"])
        add_edge(sz_node, crop_node, "CULTIVATES")

        month_data = prof.get("months", {}).get(active_month)
        if not month_data:
            continue

        stage_code = month_data["stage_code"]
        stage_node = f"stage:{crop_id}:{stage_code}"
        add_node(
            stage_node,
            "PhenologicalStage",
            month_data["stage_name"],
            crop_id=crop_id,
            month=int(active_month),
            sensitivity=month_data["sensitivity"],
        )
        add_edge(crop_node, stage_node, "IN_STAGE", month=int(active_month), region_id=prof["region_id"])

        live_risk = live_risk_map.get(prof["profile_id"])
        if live_risk:
            risk_key = live_risk["dominant_risk"]
            risk_node = f"risk:{risk_key}"
            add_node(risk_node, "RiskFactor", live_risk["dominant_risk_label"])
            add_edge(
                stage_node,
                risk_node,
                "EXPOSED_TO_RISK",
                score=live_risk["total_risk"],
                level=live_risk["level"],
            )

        for idx, op in enumerate(month_data.get("operations", []), start=1):
            op_node = f"op:{prof['profile_id']}:m{active_month}:{idx}"
            add_node(op_node, "FieldOperation", op, category=month_data["category"])
            add_edge(stage_node, op_node, "REQUIRES_OPERATION")

        matched_pathogens = []
        for rule in DISEASE_PEST_RULES:
            if rule["crop_id"] == crop_id and stage_code in rule["stages"]:
                trig_node = f"condition:{rule['risk_type']}:{crop_id}"
                path_node = f"pathogen:{crop_id}:{rule['risk_type']}"
                mit_node = f"action:{crop_id}:{rule['risk_type']}"

                add_node(trig_node, "ClimateTrigger", rule["trigger"])
                add_node(path_node, "DiseaseOrPest", rule["pathogen"])
                add_node(mit_node, "MitigationAction", rule["mitigation"])

                add_edge(stage_node, trig_node, "SENSITIVE_TO")
                add_edge(trig_node, path_node, "TRIGGERS")
                add_edge(path_node, mit_node, "MITIGATED_BY")
                matched_pathogens.append(f"{rule['pathogen']} ({rule['mitigation']})")

        risk_text = (
            f"Güncel Toplam Risk: {live_risk['total_risk']}/100 ({live_risk['level']}), "
            f"Baskın Risk: {live_risk['dominant_risk_label']}."
            if live_risk
            else "Güncel risk verisi bekleniyor."
        )
        chunk_text = (
            f"Bölge: {zones_data.get(prof['region_id'], {}).get('name', prof['region_id'])} | "
            f"Ürün: {prof['crop_name']} | Ay: {active_month} | "
            f"Fenolojik Evre: {month_data['stage_name']} | "
            f"Hassasiyet: {month_data['sensitivity']} | "
            f"Operasyonlar: {'; '.join(month_data.get('operations', []))} | "
            f"{risk_text}"
        )
        if matched_pathogens:
            chunk_text += f" | İlişkili Hastalık/Zararlı: {'; '.join(matched_pathogens)}"

        rag_chunks.append(
            {
                "chunk_id": f"{prof['profile_id']}-m{active_month}",
                "region_id": prof["region_id"],
                "sub_zone_id": prof["sub_zone_id"],
                "crop_id": crop_id,
                "month": int(active_month),
                "stage_code": stage_code,
                "total_risk": live_risk["total_risk"] if live_risk else None,
                "text": chunk_text,
            }
        )

    now_utc = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    GRAPH_OUT.parent.mkdir(parents=True, exist_ok=True)
    GRAPH_OUT.write_text(
        json.dumps(
            {
                "schema_version": "1.0.0",
                "generated_at_utc": now_utc,
                "active_month": int(active_month),
                "stats": {"node_count": len(nodes), "edge_count": len(edges)},
                "nodes": list(nodes.values()),
                "edges": edges,
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )

    RAG_OUT.parent.mkdir(parents=True, exist_ok=True)
    RAG_OUT.write_text(
        json.dumps(
            {
                "api_version": "v1",
                "generated_at_utc": now_utc,
                "active_month": int(active_month),
                "count": len(rag_chunks),
                "chunks": rag_chunks,
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )


if __name__ == "__main__":
    build_graph()
