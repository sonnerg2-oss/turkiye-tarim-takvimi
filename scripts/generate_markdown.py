import argparse
import json
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
REPORTS_DIR = BASE_DIR / "data" / "reports"
README_PATH = BASE_DIR / "README.md"


def render_markdown(report: dict) -> str:
    period_title = "Haftalık" if report["period"] == "weekly" else "Aylık"
    lines = [
        f"### {period_title} Tarımsal Süreç ve Risk Bülteni (`{report['period_label']}`)",
        f"- **Oluşturulma (UTC):** `{report['generated_at_utc']}`",
        f"- **Takvim Ayı:** `{report['month']}`",
        "",
        "| Bölge | Ort. Sıcaklık | 99 Yıl Farkı | 20 Yıl Farkı | Risk Skoru | Baskın Risk & Fenoloji |",
        "| :--- | :---: | :---: | :---: | :---: | :--- |",
    ]

    for reg in report["regions"]:
        d99 = reg["reference_99y"]["delta_temp_c"]
        d20 = reg["reference_20y"]["delta_temp_c"]
        sign_99 = f"+{d99:.1f}°C" if d99 > 0 else f"{d99:.1f}°C"
        sign_20 = f"+{d20:.1f}°C" if d20 > 0 else f"{d20:.1f}°C"

        risk_summary = reg.get("regional_risk_summary") or {}
        max_risk = risk_summary.get("max_total_risk")
        risk_level = risk_summary.get("level", "-")
        risk_cell = f"**{max_risk}/100** ({risk_level})" if max_risk is not None else "-"

        pheno_list = reg.get("phenology_profiles") or []
        if pheno_list:
            top = max(pheno_list, key=lambda p: p["risk_index"]["total_risk"])
            task_text = (
                f"**{top['crop_name']}** ({top['stage_name']}) — "
                f"{top['risk_index']['dominant_risk_label']}"
            )
        elif reg.get("scheduled_activities"):
            act = reg["scheduled_activities"][0]
            task_text = f"**{act['crop']}:** {act['stage']}"
        else:
            task_text = reg["reference_99y"]["note"]

        lines.append(
            f"| **{reg['region_name']}** | {reg['observed_avg_temp_c']:.1f}°C | "
            f"{sign_99} | {sign_20} | {risk_cell} | {task_text} |"
        )

    lines.append("")
    lines.append("#### Bölgesel Notlar ve Uyarılar")
    for reg in report["regions"]:
        lines.append(f"- **{reg['region_name']}:** {reg['reference_20y']['trend_note']}")
        for warn in reg.get("warnings", []):
            lines.append(f"  - ⚠️ {warn}")

    return "\n".join(lines)


def update_readme(md_block: str) -> None:
    start_marker = "<!-- REPORT_START -->"
    end_marker = "<!-- REPORT_END -->"
    wrapped = f"{start_marker}\n{md_block}\n{end_marker}"

    if README_PATH.exists():
        content = README_PATH.read_text(encoding="utf-8")
        if start_marker in content and end_marker in content:
            before = content.split(start_marker)[0]
            after = content.split(end_marker)[1]
            README_PATH.write_text(f"{before}{wrapped}{after}", encoding="utf-8")
            return

    existing = (
        README_PATH.read_text(encoding="utf-8")
        if README_PATH.exists()
        else "# AGRIKNOW — Türkiye Tarımsal Süreç Takvimi\n\n"
    )
    README_PATH.write_text(f"{existing.rstrip()}\n\n{wrapped}\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description="JSON rapordan Markdown bülten üretir")
    parser.add_argument("--period", choices=["weekly", "monthly"], default="weekly")
    args = parser.parse_args()

    latest_path = REPORTS_DIR / args.period / "latest.json"
    report = json.loads(latest_path.read_text(encoding="utf-8"))
    md_block = render_markdown(report)
    update_readme(md_block)


if __name__ == "__main__":
    main()
