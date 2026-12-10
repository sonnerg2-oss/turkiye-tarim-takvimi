# AGRIKNOW — Türkiye Tarımsal Süreç ve İklim Referans Takvimi

7 coğrafi bölge için **99 yıllık iklim normalleri**, **son 20 yıllık iklim eğilimleri**, **güncel hava verileri**, **12 aylık bölgesel ürün hazırlık takvimi** ve **dış kaynak tarımsal haber akışını** birleştirerek haftalık/aylık raporlar üreten açık kaynaklı GitHub otomasyon platformu.

## Kurulum Özeti
1. Bu depoyu GitHub üzerinde `main` dalıyla oluşturun.
2. **Settings → Pages → Build and deployment → Source** ayarını **GitHub Actions** olarak seçin.
3. **Actions** sekmesinden `Haftalık Tarımsal Süreç ve İndeks Raporu` iş akışını manuel çalıştırın (`Run workflow`).

<!-- REPORT_START -->
### Aylık Tarımsal Süreç ve Risk Bülteni (`2026-12`)
- **Oluşturulma (UTC):** `2026-12-10T19:15:46Z`
- **Takvim Ayı:** `12`

| Bölge | Ort. Sıcaklık | 99 Yıl Farkı | 20 Yıl Farkı | Risk Skoru | Baskın Risk & Fenoloji |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **İç Anadolu** | 6.0°C | +3.5°C | +2.4°C | **49/100** (Orta) | **Kışlık Buğday** (Kışa Giriş ve Soğuklama) — Don Riski |
| **Akdeniz** | 15.1°C | +4.9°C | +4.3°C | **38/100** (Orta) | **Narenciye (Portakal/Limon/Mandalin)** (Kış Hasadı ve Don Koruması) — Don Riski |
| **Karadeniz** | 10.9°C | +4.0°C | +3.1°C | **38/100** (Orta) | **Fındık** (Kış Dinlenmesi Başlangıcı) — Don Riski |
| **Ege** | 13.1°C | +4.1°C | +3.7°C | **40/100** (Orta) | **Zeytin** (Hasat Tamamlama ve Kış Koruması) — Don Riski |
| **Marmara** | 11.0°C | +4.5°C | +3.6°C | **40/100** (Orta) | **Yağlık Ayçiçeği (Trakya Münavebe)** (Kış Toprak Koruması) — Don Riski |
| **Doğu Anadolu** | 0.5°C | +5.7°C | +4.7°C | **79/100** (Kritik) | **Kayısı** (Kış Dinlenmesi) — Don Riski |
| **Güneydoğu Anadolu** | 8.8°C | +4.8°C | +1.7°C | **46/100** (Orta) | **Antep Fıstığı** (Kış Dinlenmesine Giriş) — Don Riski |

#### Bölgesel Notlar ve Uyarılar
- **İç Anadolu:** Kar yağışı zamanlamasında değişim
  - ⚠️ 99 yıllık ortalamaya göre +3.5°C sıcaklık sapması: Erken fenolojik uyanma ve nem kaybı riski.
  - ⚠️ Son 20 yıllık normallerin 2.4°C üzerinde: Yakın dönem iklim seyriyle belirgin fark.
  - ⚠️ 20 yıllık normal, 99 yıllık referansın +1.1°C üzerinde: Uzun vadeli ısınma eğilimi dikkate alınmalı.
- **Akdeniz:** Ani sağanak riski ve drenaj önemi
  - ⚠️ 99 yıllık ortalamaya göre +4.9°C sıcaklık sapması: Erken fenolojik uyanma ve nem kaybı riski.
  - ⚠️ Son 20 yıllık normallerin 4.3°C üzerinde: Yakın dönem iklim seyriyle belirgin fark.
  - ⚠️ Dönemsel yağış düşük seyrediyor: Toprak nemi ve sulama/ekim penceresi yakından izlenmeli.
- **Karadeniz:** Kış sıcaklık ortalamasında yükseliş
  - ⚠️ 99 yıllık ortalamaya göre +4.0°C sıcaklık sapması: Erken fenolojik uyanma ve nem kaybı riski.
  - ⚠️ Son 20 yıllık normallerin 3.1°C üzerinde: Yakın dönem iklim seyriyle belirgin fark.
  - ⚠️ 20 yıllık normal, 99 yıllık referansın +0.9°C üzerinde: Uzun vadeli ısınma eğilimi dikkate alınmalı.
- **Ege:** Kış yağışları ve koruma
  - ⚠️ 99 yıllık ortalamaya göre +4.1°C sıcaklık sapması: Erken fenolojik uyanma ve nem kaybı riski.
  - ⚠️ Son 20 yıllık normallerin 3.7°C üzerinde: Yakın dönem iklim seyriyle belirgin fark.
  - ⚠️ Dönemsel yağış düşük seyrediyor: Toprak nemi ve sulama/ekim penceresi yakından izlenmeli.
- **Marmara:** Kış yağışları ve drenaj kontrolü
  - ⚠️ 99 yıllık ortalamaya göre +4.5°C sıcaklık sapması: Erken fenolojik uyanma ve nem kaybı riski.
  - ⚠️ Son 20 yıllık normallerin 3.6°C üzerinde: Yakın dönem iklim seyriyle belirgin fark.
  - ⚠️ 20 yıllık normal, 99 yıllık referansın +0.9°C üzerinde: Uzun vadeli ısınma eğilimi dikkate alınmalı.
- **Doğu Anadolu:** Kış soğukları ve koruma
  - ⚠️ 99 yıllık ortalamaya göre +5.7°C sıcaklık sapması: Erken fenolojik uyanma ve nem kaybı riski.
  - ⚠️ Son 20 yıllık normallerin 4.7°C üzerinde: Yakın dönem iklim seyriyle belirgin fark.
  - ⚠️ 20 yıllık normal, 99 yıllık referansın +1.0°C üzerinde: Uzun vadeli ısınma eğilimi dikkate alınmalı.
  - ⚠️ AGRIKNOW Risk Uyarısı (79/100): Bölgede baskın risk 'Don Riski' seviyesinde.
- **Güneydoğu Anadolu:** Kış yağış birikimi
  - ⚠️ 99 yıllık ortalamaya göre +4.8°C sıcaklık sapması: Erken fenolojik uyanma ve nem kaybı riski.
  - ⚠️ 20 yıllık normal, 99 yıllık referansın +3.1°C üzerinde: Uzun vadeli ısınma eğilimi dikkate alınmalı.
<!-- REPORT_END -->
