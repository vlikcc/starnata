# Starnata

Doğum tarihi, saati ve yerinden o anın gökyüzünü gerçek yıldız ve gezegen konumlarıyla 3B çizen site. Derleme adımı yoktur; `site/` klasörü olduğu gibi yayınlanır.

## Çalıştırma

```bash
python3 -m http.server 8641 --directory site
```

Sonra http://localhost:8641 adresini aç. (Dosyaya çift tıklamak yetmez; tarayıcı modülleri `file://` üzerinden yüklemez.)

## Yayın

`Dockerfile` siteyi nginx ile 80 portundan sunar. Dokploy'da derleme türü `dockerfile`, port `80`. Dokploy siteyi bu deponun `main` dalından alır, ama yayın kendiliğinden başlamaz: değişikliği gönderdikten sonra Dokploy'da **Deploy** düğmesine bas. Site https://starnata.velikececi.com adresindedir.

nginx ziyaret kaydı tutmaz; sitedeki Gizlilik metni bunu söyler. Kayıt, ölçüm ya da dış kaynak eklersen o metni de güncelle.

## Yapı

- `site/js/astro.js` konum hesabı (ekrandan bağımsız)
- `site/js/sky.js`, `site/js/shaders.js` 3B gökyüzü, atmosfer, su, gezegen diskleri
- `site/js/app.js`, `site/js/places.js` form, paneller, şehir arama
- `site/data`, `site/img` yıldız, takımyıldız, şehir verisi; Samanyolu ve Ay görüntüsü
- `site/fonts` yazı tipi; ziyaretçinin IP adresi Google’a gitmesin diye sitenin içinden sunulur
- `araclar/veri.mjs` `site/data` dosyalarını kaynaklardan yeniden üretir: `node araclar/veri.mjs hygdata_v41.csv constellations.lines.json cities15000.txt site/data cities500.txt araclar/elle-eklenen-ilceler.csv araclar/ilceler.txt`
- `test/dogruluk.mjs` konumları NASA JPL Horizons ve USNO ile karşılaştırır: `node test/dogruluk.mjs`

## Lisanslar

- HYG 4.1 yıldız kataloğu: CC BY-SA 4.0 (`stars.csv` de bu lisansla paylaşılmalı)
- GeoNames: CC BY 4.0 (adlar Türkçeleştirildi, listede olmayan ya da yeri yanlış olan 53 ilçe elle eklendi)
- NASA Goddard SVS: Deep Star Maps 2020, CGI Moon Kit (kaynak belirtilerek serbest)
- d3-celestial takımyıldız çizgileri: BSD 3-Clause; Astronomy Engine ve three.js: MIT
- Ysabeau Office yazı tipi: SIL OFL 1.1 (`site/fonts/OFL.txt`)
