# AGRIKNOW — Türkiye Tarımsal Süreç, İklim ve Risk Referans Platformu

[![GitHub Pages](https://img.shields.io/badge/Canl%C4%B1%20Portal-GitHub%20Pages-2ea44f?logo=github)](https://sonnerg2-oss.github.io/turkiye-tarim-takvimi/)
[![Veri Hattı](https://img.shields.io/badge/AGRIKNOW-v2%20Otomasyon-0969da)](scripts/run_pipeline.py)
[![Python](https://img.shields.io/badge/Python-3.9%2B-3776ab?logo=python&logoColor=white)](scripts/)

**AGRIKNOW**, Türkiye'nin **7 coğrafi bölgesi** ve **14 agro-ekolojik tarım havzası** için 99 yıllık iklim normallerini, son 20 yıllık Copernicus ERA5 reanaliz eğilimlerini, NASA POWER toprak/radyasyon gözlemlerini, FAOSTAT üretim/verim istatistiklerini, 12 aylık bölgesel ürün fenoloji takvimini ve tarımsal haber akışını birleştirerek haftalık/aylık risk raporları, 14 günlük erken uyarılar ve açık JSON API çıktıları üreten otomatik tarımsal karar destek platformudur.

🌐 **Canlı Web Arayüzü:** https://sonnerg2-oss.github.io/turkiye-tarim-takvimi/

---

## Uygulamanın Kapsamı

### 1. Coğrafi ve Agro-Ekolojik Kapsam (`7 Bölge × 14 Havza`)
| Bölge | Agro-Ekolojik Tarım Havzaları | Öne Çıkan Fenoloji Profilleri |
| :--- | :--- | :--- |
| **İç Anadolu** | Konya Kapalı Havzası, Orta Kızılırmak & Yukarı Sakarya | Kışlık Buğday, Kışlık Arpa |
| **Akdeniz** | Çukurova Havzası, Batı Akdeniz Kıyı & Sera Kuşağı | Mısır, Narenciye (Portakal/Limon/Mandalin) |
| **Karadeniz** | Doğu Karadeniz Kıyı Kuşağı, Orta Karadeniz Ovaları (Bafra–Çarşamba) | Fındık, Çeltik |
| **Ege** | Gediz & Büyük Menderes Havzaları, İç Ege Geçiş Kuşağı | Zeytin, Patates |
| **Marmara** | Trakya & Ergene Havzası, Güney Marmara Meyve & Zeytin Kuşağı | Yağlık Ayçiçeği, Şeftali & Meyve Kuşağı |
| **Doğu Anadolu** | Yukarı Fırat & Malatya Havzası, Erzurum–Kars Yüksek Platosu | Kayısı, Yazlık Buğday / Arpa |
| **Güneydoğu Anadolu** | GAP — Harran & Fırat Havzası, Dicle Havzası | Antep Fıstığı, Kırmızı Mercimek |

### 2. Temel Yetenekler
- **5 Boyutlu Tarımsal Risk Motoru (`scripts/risk_engine.py`):** Her havza ve ürünün aktif fenolojik evresine göre ağırlıklandırılmış **Don (`frost`)**, **Kuraklık (`drought`)**, **Sıcaklık Stresi (`heat`)**, **Aşırı Yağış / Drenaj (`precipitation`)** ve **Hastalık / Nem (`disease`)** skorları (`0–100`).
- **AGRIKNOW 0–100 Ulusal ve Bölgesel İndeks (`scripts/scoring.py`):** Ulusal tarımsal risk notu (`A–F`), bölge ve ürün bazlı karşılaştırmalı puanlama.
- **14 Günlük Erken Uyarı Motoru (`scripts/early_warning.py`):** 14 tarım havzası için sıfır altı don günleri, aşırı yağış, sıcaklık dalgası ve tahmini verim baskısı sinyalleri.
- **12 Aylık Bölgesel Ürün Takvimi (`data/crops/regional_calendar.json`):** 7 bölgenin tamamında `1–12` tüm aylar için toprak hazırlığı, ekim/dikim, budama/bakım, gübreleme/sulama ve koruma/hasat işlemleri (`84` ay hücresi).
- **Bilgi Grafiği ve RAG Çıktıları (`scripts/build_knowledge_graph.py`):** `Region`, `AgroZone`, `Crop`, `PhenologicalStage`, `RiskFactor` ve `FieldOperation` düğümleri arasında kopuksuz bilgi grafiği (`data/graph/agriknow_kg.json`) ve LLM/RAG uygulamalarına hazır bağlam parçaları (`data/api/v1/rag_chunks.json`).
- **Tarımsal Haber ve Duyuru Akışı (`scripts/fetch_news.py`):** Tarım ve Orman Bakanlığı duyuruları, ulusal/bölgesel tarım haberleri, FAO ve NASA Earth Observatory akışlarının bölge ve kategori etiketli özeti.

---

## Veri Kaynakları ve Senkronizasyon

| Kaynak | Kapsam | Sıklık | Çıktı |
| :--- | :--- | :---: | :--- |
| **Open-Meteo Forecast API** | 7 bölge gerçekleşen hava + 14 havza 14 günlük tahmin | Haftalık / Aylık | `data/reports/weekly/latest.json` |
| **NASA POWER Agroclimatology API** | Güneş radyasyonu, yüzey toprak ıslaklığı, bağıl nem, yağış | Haftalık | `data/external/nasa_power/latest.json` |
| **Copernicus ERA5 (Open-Meteo Archive)** | 2006–2025 (20 yıl) 7 bölge reanaliz normalleri ve aylık GDD | Aylık | `data/external/era5/latest.json` |
| **FAOSTAT QCL (Türkiye — Area 223)** | 8 temel ürün için hasat alanı (`ha`), üretim (`ton`), verim (`kg/da`) | Aylık | `data/external/faostat/latest.json` |
| **99 & 20 Yıllık İklim Normalleri** | Bölgesel uzun dönem sıcaklık/yağış referansları ve ERA5 doğrulaması | Referans | `data/norms/`, `data/metadata/normals_validation.json` |
| **RSS Haber Kaynakları (8 Akış)** | Bakanlık, ulusal tarım basını, FAO ve NASA Earth Observatory | Haftalık | `data/news/latest.json` |

---

## Sistem Mimarisi ve Veri Boru Hattı

```text
[Open-Meteo | NASA POWER | ERA5 | FAOSTAT | RSS]
                      │
          scripts/run_pipeline.py
                      │
   ├── 1. Açık Veri Bağlayıcıları  (scripts/connectors/run_connectors.py)
   ├── 2. Fenoloji & 5'li Risk     (scripts/analyze_agriculture.py)
   ├── 3. Markdown Bülten          (scripts/generate_markdown.py -> README.md)
   ├── 4. Haber & Arşiv İndeksi    (scripts/fetch_news.py, update_index.py)
   ├── 5. Knowledge Graph & RAG    (scripts/build_knowledge_graph.py)
   ├── 6. Karşılaştırmalı Analiz   (scripts/comparative_analysis.py)
   └── 7. Skorlama & Erken Uyarı   (scripts/scoring.py, early_warning.py)
                      │
        GitHub Pages (.github/workflows/deploy-pages.yml) -> web/
```

---

## Açık JSON API ve Veri Uçları

Statik JSON uçları hem depo içinden hem de GitHub Pages üzerinden doğrudan tüketilebilir:

| Uç Nokta | Açıklama |
| :--- | :--- |
| `data/reports/weekly/latest.json` | En güncel haftalık 7 bölge gözlem, fenoloji ve risk raporu |
| `data/reports/monthly/latest.json` | En güncel aylık bölgesel iklim sapması ve risk bülteni |
| `data/reports/comparative/latest.json` | Bölgeler arası karşılaştırmalı anomali ve benchmark özeti |
| `data/api/v1/scores/latest.json` | Ulusal (`0–100`), bölgesel ve ürün bazlı AGRIKNOW skorları |
| `data/api/v1/warnings/latest.json` | 14 tarım havzası için 14 günlük erken uyarı sinyalleri |
| `data/api/v1/rag_chunks.json` | Yapay zeka / RAG sistemleri için yapılandırılmış tarım bağlam parçaları |
| `data/graph/agriknow_kg.json` | Bölge–Havza–Ürün–Evre–Risk–Operasyon bilgi grafiği |
| `data/metadata/sources.json` | Aktif ve planlı veri kaynakları sağlık/senkronizasyon kaydı |

---

## Kurulum ve Yerel Çalıştırma

### Gereksinimler
- Python `3.9+` ve `requests` paketi (`pip install requests`)

### Veri Hattını Yerelde Çalıştırma
```bash
# Haftalık rapor + ERA5 20 yıllık senkronizasyon + tüm API/KG çıktıları
python scripts/run_pipeline.py --period weekly --sync-era5

# Aylık rapor ve README bülteni güncelleme
python scripts/run_pipeline.py --period monthly
```

### GitHub Actions & Pages Kurulumu
1. Depoda **Settings → Pages → Build and deployment → Source** ayarını **GitHub Actions** olarak seçin.
2. **Actions** sekmesinden `Haftalık Tarımsal Süreç ve İndeks Raporu` iş akışını manuel çalıştırabilir (`Run workflow`) veya zamanlanmış akışların `main` dalına push etmesiyle `GitHub Pages Dağıtımı` iş akışının siteyi otomatik yayınlamasını sağlayabilirsiniz.

---

## Canlı Otomatik Bülten

<!-- REPORT_START -->
### Aylık Tarımsal Süreç ve Risk Bülteni (`2026-12`)
- **Oluşturulma (UTC):** `2026-12-14T13:52:15Z`
- **Takvim Ayı:** `12`

| Bölge | Ort. Sıcaklık | 99 Yıl Farkı | 20 Yıl Farkı | Risk Skoru | Baskın Risk & Fenoloji |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **İç Anadolu** | 5.3°C | +2.8°C | +1.7°C | **56/100** (Yüksek) | **Kışlık Buğday** (Kışa Giriş ve Soğuklama) — Don Riski |
| **Akdeniz** | 14.7°C | +4.5°C | +3.9°C | **38/100** (Orta) | **Narenciye (Portakal/Limon/Mandalin)** (Kış Hasadı ve Don Koruması) — Don Riski |
| **Karadeniz** | 10.1°C | +3.2°C | +2.3°C | **52/100** (Orta) | **Fındık** (Kış Dinlenmesi Başlangıcı) — Don Riski |
| **Ege** | 12.3°C | +3.3°C | +2.9°C | **53/100** (Orta) | **Patates (İç Ege)** (Kış Depo Koruması) — Don Riski |
| **Marmara** | 9.8°C | +3.3°C | +2.4°C | **57/100** (Yüksek) | **Şeftali & Meyve Kuşağı** (Kış Dinlenmesine Giriş) — Don Riski |
| **Doğu Anadolu** | -0.5°C | +4.7°C | +3.7°C | **85/100** (Kritik) | **Yazlık Buğday / Arpa** (Kış Dinlenmesi) — Don Riski |
| **Güneydoğu Anadolu** | 8.1°C | +4.1°C | +3.1°C | **49/100** (Orta) | **Kırmızı Mercimek** (Köklenme ve Kışa Giriş) — Don Riski |

#### Bölgesel Notlar ve Uyarılar
- **İç Anadolu:** Kar yağışı zamanlamasında değişim
  - ⚠️ 99 yıllık ortalamaya göre +2.8°C sıcaklık sapması: Erken fenolojik uyanma ve nem kaybı riski.
  - ⚠️ 20 yıllık normal, 99 yıllık referansın +1.1°C üzerinde: Uzun vadeli ısınma eğilimi dikkate alınmalı.
  - ⚠️ AGRIKNOW Risk Uyarısı (56/100): Bölgede baskın risk 'Don Riski' seviyesinde.
- **Akdeniz:** Ani sağanak riski ve drenaj önemi
  - ⚠️ 99 yıllık ortalamaya göre +4.5°C sıcaklık sapması: Erken fenolojik uyanma ve nem kaybı riski.
  - ⚠️ Son 20 yıllık normallerin 3.9°C üzerinde: Yakın dönem iklim seyriyle belirgin fark.
- **Karadeniz:** Kış sıcaklık ortalamasında yükseliş
  - ⚠️ 99 yıllık ortalamaya göre +3.2°C sıcaklık sapması: Erken fenolojik uyanma ve nem kaybı riski.
  - ⚠️ Son 20 yıllık normallerin 2.3°C üzerinde: Yakın dönem iklim seyriyle belirgin fark.
  - ⚠️ 20 yıllık normal, 99 yıllık referansın +0.9°C üzerinde: Uzun vadeli ısınma eğilimi dikkate alınmalı.
- **Ege:** Kış yağışları ve koruma
  - ⚠️ 99 yıllık ortalamaya göre +3.3°C sıcaklık sapması: Erken fenolojik uyanma ve nem kaybı riski.
  - ⚠️ Son 20 yıllık normallerin 2.9°C üzerinde: Yakın dönem iklim seyriyle belirgin fark.
- **Marmara:** Kış yağışları ve drenaj kontrolü
  - ⚠️ 99 yıllık ortalamaya göre +3.3°C sıcaklık sapması: Erken fenolojik uyanma ve nem kaybı riski.
  - ⚠️ Son 20 yıllık normallerin 2.4°C üzerinde: Yakın dönem iklim seyriyle belirgin fark.
  - ⚠️ 20 yıllık normal, 99 yıllık referansın +0.9°C üzerinde: Uzun vadeli ısınma eğilimi dikkate alınmalı.
  - ⚠️ AGRIKNOW Risk Uyarısı (57/100): Bölgede baskın risk 'Don Riski' seviyesinde.
- **Doğu Anadolu:** Kış soğukları ve koruma
  - ⚠️ 99 yıllık ortalamaya göre +4.7°C sıcaklık sapması: Erken fenolojik uyanma ve nem kaybı riski.
  - ⚠️ Son 20 yıllık normallerin 3.7°C üzerinde: Yakın dönem iklim seyriyle belirgin fark.
  - ⚠️ 20 yıllık normal, 99 yıllık referansın +1.0°C üzerinde: Uzun vadeli ısınma eğilimi dikkate alınmalı.
  - ⚠️ AGRIKNOW Risk Uyarısı (85/100): Bölgede baskın risk 'Don Riski' seviyesinde.
- **Güneydoğu Anadolu:** Kış yağış birikimi
  - ⚠️ 99 yıllık ortalamaya göre +4.1°C sıcaklık sapması: Erken fenolojik uyanma ve nem kaybı riski.
  - ⚠️ Son 20 yıllık normallerin 3.1°C üzerinde: Yakın dönem iklim seyriyle belirgin fark.
  - ⚠️ 20 yıllık normal, 99 yıllık referansın +1.0°C üzerinde: Uzun vadeli ısınma eğilimi dikkate alınmalı.
<!-- REPORT_END -->
