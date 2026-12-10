import argparse
import subprocess
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


def run_step(label: str, args: list[str], optional: bool = False) -> None:
    print(f"\n>>> [{label}] {' '.join(args)}")
    res = subprocess.run([sys.executable, *args], cwd=BASE_DIR)
    if res.returncode != 0:
        if optional:
            print(f"!!! Opsiyonel adım hata verdi (devam ediliyor): {label}")
        else:
            raise SystemExit(f"Hata: {label} başarısız oldu (kod={res.returncode})")


def main() -> None:
    parser = argparse.ArgumentParser(description="AGRIKNOW v2 uçtan uca veri ve analiz hattı")
    parser.add_argument("--period", choices=["weekly", "monthly"], default="weekly")
    parser.add_argument("--sync-era5", action="store_true")
    parser.add_argument("--skip-news", action="store_true")
    args = parser.parse_args()

    conn_cmd = ["scripts/connectors/run_connectors.py"]
    if args.sync_era5:
        conn_cmd.append("--sync-era5")
    run_step("Açık Veri Bağlayıcıları (NASA POWER, ERA5, FAOSTAT)", conn_cmd, optional=True)

    run_step("Faz 1-2: Fenoloji ve 5'li Risk Raporu", ["scripts/analyze_agriculture.py", "--period", args.period])
    run_step("README Markdown Bülteni", ["scripts/generate_markdown.py", "--period", args.period])

    if not args.skip_news and (BASE_DIR / "scripts" / "fetch_news.py").exists():
        run_step("Dış Kaynak Haber Akışı", ["scripts/fetch_news.py"], optional=True)

    if (BASE_DIR / "scripts" / "update_index.py").exists():
        run_step("Arşiv İndeksi Güncelleme", ["scripts/update_index.py"])

    run_step("Faz 3: Knowledge Graph & RAG Uçları", ["scripts/build_knowledge_graph.py"])
    run_step("Faz 3: Karşılaştırmalı Analiz", ["scripts/comparative_analysis.py"])
    run_step("Faz 4: AGRIKNOW 0-100 Skorlama (v1 API)", ["scripts/scoring.py"])
    run_step("Faz 4: 14-30 Günlük Erken Uyarı Motoru (v1 API)", ["scripts/early_warning.py"])

    print("\n=== AGRIKNOW v2 hattı başarıyla tamamlandı. ===")


if __name__ == "__main__":
    main()
