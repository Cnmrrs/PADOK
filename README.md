# PADOK

Tarayıcıda çalışan takım patronluğu ve yarış simülasyonu. 2000–2026 arası herhangi bir sezonla başlayan tam bir kariyer oynanabiliyor: takım yönetimi, transfer, araç geliştirme, canlı yarış (2B ve 3B) ve telsiz. Eksikler [geliştirme günlüğünde](docs/GELISTIRME_GUNLUGU.md) yazıyor.

## Çalıştırma

Kurulum istemeyen yol: `PADOK.html` dosyasını indirip çift tıkla. Oyunun tamamı bu tek dosyanın içinde, internet gerekmez. Edge ve Chrome'da denendi. Kayıtlar tarayıcıda durur; dosyayı taşımadan ya da `localhost` sürümünden geçmeden önce oyundan yedek al, yeni yerde geri yükle.

Kaynaktan çalıştırmanın en kolayı `Baslat.bat` dosyasına çift tıklamak. Node.js 22 veya üstü gerekir.

Elle çalıştırmak için:

```
npm install
npm run build
npm run preview
```

Oyun `http://localhost:5273` adresinde açılır. İlk açılıştan sonra internet, hatta sunucu olmadan da aynı adresten açılır.

| Komut | Ne yapar |
|---|---|
| `npm run dev` | Geliştirme sunucusu, değişiklikler anında görünür |
| `npm test` | Otomatik testler |
| `npm run build` | Tür denetimi ve derleme |
| `npm run build:tek` | Tek dosyalık `PADOK.html` üretir |
| `node scripts/build-history.mjs` | Geçmiş sezon verisini kaynağından yeniden üretir (internet ister, oyun için gerekmez) |
| `node scripts/build-circuits.mjs` | Pist çizgilerini kaynağından yeniden üretir (internet ister, oyun için gerekmez) |

Geliştirme ve yayın sunucusu aynı portu kullanır, ikisi birlikte açılamaz. Kayıtlar tarayıcıda adres ve port bazında tutulduğu için port sabittir.

## Belgeler

- [Mimari](docs/MIMARI.md): sistemler, veri yapıları, kayıt düzeni, teknik sınırlar
- [Geliştirme günlüğü](docs/GELISTIRME_GUNLUGU.md): her fazda ne yapıldı, neler eksik

## Oyunun adını değiştirmek

Görünen ad dört yerde geçer: `src/app/brand.ts`, `index.html`, `public/manifest.webmanifest` ve `src/i18n/` sözlükleri. Kayıt veritabanının adı (`padok-saves`) ve yedek biçimi (`padok-backup`) aynı kalmalı, yoksa eski kayıtlar görünmez.

## Kaynaklar

- Pist çizgileri: [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits), MIT lisansı, Copyright (c) 2019-2025 Tomislav Bacinger. Lisans metni `src/data/licences.ts` dosyasında ve oyunun "Yol haritası ve veriler" sayfasında.
- 2000–2025 takvimleri, kadroları, motorları, puanları ve bazı eski pist yerleşimleri: [f1db](https://github.com/f1db/f1db), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Veri seçilip oyunun biçimine çevrildi, pist çizgileri sadeleştirildi.
- 3B görünüm: [three.js](https://threejs.org), MIT lisansı.
- Yazı tipi: Archivo, SIL Open Font License.

PADOK bağımsız bir projedir. Formula 1, FIA ya da herhangi bir takımla bağlantısı yoktur.
