# AGRIKNOW v2 (Faz 1–4 + Açık Veri Bağlayıcıları) Canlıya Alma Rehberi

## 1. Paketi Yerel Deponuza Çıkarın
Bu ZIP içeriğini mevcut yerel deponuzun kök dizinine (ör. `e:\Users\one\git\turkiye-tarim-takvimi`) kopyalayın.
Mevcut `web/index.html`, `web/app.js`, `web/style.css` ve `web/CNAME` dosyalarınızın üzerine yazılmaz.

## 2. `web/index.html` İçine 3 Satır Ekleyin
1. `<head>` içine (mevcut `style.css` satırının altına):
```html
<link rel="stylesheet" href="agriknow-v2.css" />
```
2. `<main>` içinde istediğiniz yere (örneğin kartların üstüne):
```html
<div id="agriknow-v2-root"></div>
```
3. `</body>` kapanışından hemen önce (mevcut `app.js` satırının altına):
```html
<script src="agriknow-v2.js"></script>
```

## 3. Yerel Veri Hattını Çalıştırın ve Test Edin
```powershell
git pull --rebase origin main
python scripts/run_pipeline.py --period weekly --sync-era5
python scripts/run_pipeline.py --period monthly
```

## 4. Canlıya Gönderin (GitHub Pages)
```powershell
git status
git add .
git commit -m "feat(v2): fenoloji, 5'li risk, KG, skorlama, erken uyari ve acik veri baglayicilari"
git push origin main
```
