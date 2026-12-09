# AGRIKNOW — Türkiye Tarımsal Süreç ve İklim Referans Takvimi

7 coğrafi bölge için **99 yıllık iklim normalleri**, **son 20 yıllık iklim eğilimleri**, **güncel hava verileri**, **12 aylık bölgesel ürün hazırlık takvimi** ve **dış kaynak tarımsal haber akışını** birleştirerek haftalık/aylık raporlar üreten açık kaynaklı GitHub otomasyon platformu.

## Kurulum Özeti
1. Bu depoyu GitHub üzerinde `main` dalıyla oluşturun.
2. **Settings → Pages → Build and deployment → Source** ayarını **GitHub Actions** olarak seçin.
3. **Actions** sekmesinden `Haftalık Tarımsal Süreç ve İndeks Raporu` iş akışını manuel çalıştırın (`Run workflow`).

<!-- REPORT_START -->
### Haftalık Tarımsal Süreç Bülteni (`2026-W50`)
- **Oluşturulma (UTC):** `2026-12-09T16:09:08Z`
- **Takvim Ayı:** `12`

| Bölge | Ort. Sıcaklık | 99 Yıl Farkı | 20 Yıl Farkı | Öne Çıkan Hazırlık / İşlem |
| :--- | :---: | :---: | :---: | :--- |
| **İç Anadolu** | 1.2°C | -0.3°C | -1.0°C | **Kışlık Tahıllar & Çok Yıllık Bahçeler:** Kışa Giriş Kontrolü & Drenaj/Koruma |
| **Akdeniz** | 11.0°C | +0.2°C | -0.5°C | **Narenciye & Kışlık Sebzeler:** Hasat, Drenaj Kontrolü & Don Önlemleri |
| **Karadeniz** | 5.7°C | -2.1°C | -2.8°C | **Fındık & Çay:** Kış Bakım Planı & Toprak Koruma |
| **Ege** | 7.0°C | -2.6°C | -3.3°C | **Zeytin & Kışlık Sebzeler:** Hasat/Bakım & Toprak Koruma |
| **Marmara** | 3.5°C | -3.3°C | -4.0°C | **Kışlık Tahıllar & Meyve Bahçeleri:** Kışa Giriş & Drenaj Kontrolü |
| **Doğu Anadolu** | -3.4°C | +1.4°C | +0.5°C | **Kışlık Hayvancılık & Yem/Barınak:** Kış Koruma & Stok/Barınak Hazırlığı |
| **Güneydoğu Anadolu** | 7.2°C | +0.8°C | +0.1°C | **Kışlık Hububat & Antep Fıstığı:** Nem Birikimi Takibi & Kış Bakımı |

#### Bölgesel Notlar ve Uyarılar
- **İç Anadolu:** Kar yağışı zamanlamasında değişim
- **Akdeniz:** Ani sağanak riski ve drenaj önemi
  - ⚠️ Dönemsel yağış düşük seyrediyor: Toprak nemi ve sulama/ekim penceresi yakından izlenmeli.
- **Karadeniz:** Kış sıcaklık ortalamasında yükseliş
  - ⚠️ Son 20 yıllık normallerin 2.8°C altında: Yakın dönem iklim seyriyle belirgin fark.
- **Ege:** Kış yağışları ve koruma
  - ⚠️ 99 yıllık ortalamaya göre -2.6°C soğuk sapma: Don riski ve ekim/saha işlemlerinde gecikme ihtimali.
  - ⚠️ Son 20 yıllık normallerin 3.3°C altında: Yakın dönem iklim seyriyle belirgin fark.
  - ⚠️ Dönemsel yağış düşük seyrediyor: Toprak nemi ve sulama/ekim penceresi yakından izlenmeli.
- **Marmara:** Kış yağışları ve drenaj kontrolü
  - ⚠️ 99 yıllık ortalamaya göre -3.3°C soğuk sapma: Don riski ve ekim/saha işlemlerinde gecikme ihtimali.
  - ⚠️ Son 20 yıllık normallerin 4.0°C altında: Yakın dönem iklim seyriyle belirgin fark.
- **Doğu Anadolu:** Kış soğukları ve koruma
  - ⚠️ 20 yıllık normal, 99 yıllık referansın +0.9°C üzerinde: Uzun vadeli ısınma eğilimi dikkate alınmalı.
- **Güneydoğu Anadolu:** Kış yağış birikimi
<!-- REPORT_END -->
