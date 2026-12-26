# Mimari

## 1. Katmanlar

```
src/
  core/         Oyundan habersiz çekirdek: tarih, tohumlu rastgelelik, komut/olay motoru
  model/        Veri türleri ve kuralları (GameState, Team, SeasonPack...)
  data/         Kaynaklı sezon verisi
  simulation/   Oyun sistemleri, dünya kurulumu, hafta sonu, piyasa, finans, kurul, sezon geçişi
  race/         Yarış ve sıralama motoru, hava, lastik, strateji, pist geometrisi, telsiz yorumu
  database/     IndexedDB, doğrulama, sürüm taşıma, yedek
  i18n/         Türkçe (ana sözlük) ve İngilizce, para/tarih biçimleri
  app/          Oturum, yönlendirme, tercihler, çevrimdışı kurulum
  ui/           DOM yardımcısı, ortak parçalar, ekranlar
  ui/race/      Canlı yarış oynatıcısı, 2B harita, 3B sahne, araç modeli, ses
tests/          Otomatik testler
```

Bağımlılık yönü aşağıdan yukarıdır: `ui` ve `app` her şeyi kullanabilir; `core`, `model`, `simulation` arayüzü bilmez. Bu yüzden simülasyon tarayıcı olmadan test edilir ve ileride Web Worker'a taşınabilir.

`race/` motoru ekranı hiç bilmez. Aynı motor hem ekibe bırakılan hem canlı oynanan yarışı koşar.

## 2. Sistemler nasıl haberleşir

Sistemler birbirini çağırmaz. İki kanal vardır:

- **Komut** (`CommandMap`): Arayüzün, ileride yapay zekâ takımlarının oyunu değiştirebildiği tek yol. Reddedilebilir.
- **Olay** (`EventMap`): "Şu oldu" duyurusu. İsteyen her sistem dinler.

```
Oyuncu "Sonraki yarışa" der
  → time/advance komutu
    → her gün: calendar → contracts → finance → team → inbox (onDay)
      → calendar "month:started" yayar
        → finance gideri işler, "finance:posted" yayar
          → bakiye eksiye düştüyse "finance:overdrawn"
            → inbox iletiyi yazar ve ilerlemeyi durdurur
```

Üç güvence:

1. Komut, durumun kopyasında çalışır. Bir sistem hata verirse asıl durum değişmez.
2. Rastgelelik kayıttaki tohumdan gelir. Aynı kayıt ve aynı kararlar aynı sonucu verir.
3. Gün gün ilerlemekle toplu ilerlemek aynı durumu üretir (testle doğrulanır).

### Canlı yarış nasıl kaydedilir

Ekran `RaceSim` motorunu adım adım çalıştırır ve verilen emirleri adım numarasıyla günlüğe yazar. Sonuç onaylanınca `weekend/finish` komutu yalnızca bu günlüğü alır, motor yarışı baştan aynı tohumla koşar. Ekran sonucu değiştiremez, tekrar izleme de aynı yolu kullanır. Yarım kalan canlı yarış kaydedilmez; sayfa yenilenirse yarış ızgaradan başlar.

Yeni sistem eklemek: olay/komut türlerini `core/engine.ts`'e yaz, sistemi `simulation/`'da oluştur, `SYSTEMS` listesine ekle.

## 3. Temel veri yapıları

`GameState` yalnızca düz JSON içerir.

| Alan | İçerik |
|---|---|
| `teams` | Kimlik: ad, kod, uyruk, merkez, renkler. Araç, tesis, proje, sponsor ve tasarım. Rakipler aynı türü ve aynı kuralları kullanır |
| `people` | Dünyadaki herkes. Pilotlar, personel, serbestler, gençler ve oyuncu |
| `contracts` | Kişi + takım + maaş + tarih. Maaş ödemesi rolden bağımsız, tüm geçerli sözleşmelerden hesaplanır |
| `finances` | Takım başına kasa, sabit gider, ödenek, hareket defteri. Bakiye her zaman defter toplamına eşittir |
| `seasons` | Sezonun takvimi ve kuralları. Kayda kopyalanır; oyun güncellenince süren kariyerin kuralı değişmez |
| `weekend` | Süren hafta sonu: kadro, ayar, plan, sıralama |
| `results`, `awards` | Yarış sonuçları ve sezon ödülleri |
| `negotiations`, `bids`, `relations` | Görüşmeler, takım teklifleri, kişiler arası ilişkiler |
| `board`, `jobOffers` | Kurul güveni ve kovulunca gelen teklifler |
| `press`, `pressPromise` | Açık basın toplantısı ve sonraki yarışta sınanacak söz. İsteğe bağlıdır, eski kayıtlarda yoktur |
| `testing`, `car.knowledge` | Bu yılın test günleri ve araç hakkında öğrenilenler. İsteğe bağlıdır; yoksa etkiler nötrdür |
| `customRules` | Oyuncunun değiştirdiği kurallar. Her yeni sezonun paketine uygulanır |
| `inbox` | İletiler. Cümle değil anahtar + değer tutar, dil değişince eskiler de çevrilir |
| `rng`, `nextId` | Tekrarlanabilirlik |

Her sezon kuralı `Sourced<T>` türündedir: değer, veri türü (doğrulanmış, güncel, tahmin, kurgu) ve kaynak bağlantısı.

### Geçmiş sezonlar

- `data/generated/history.json`: takvim, kadro, motor, puan, doğum tarihi. `scripts/build-history.mjs` f1db'den üretir, elle değiştirilmez.
- `data/history.ts`: bu veriyi sezon paketine (`historicPack`) ve başlangıç dünyasına (`historicWorld`) çevirir. Pilot seviyeleri `history-ratings.ts`, takım kimlikleri ve motor güçleri `history-teams.ts` içindeki tahminlerden gelir.
- `rules.era` (`EraRules`): yakıt ikmali, lastik kuralı, sıralama biçimi, sanal güvenlik aracı, batarya, sprint ızgarası, son yarış çarpanı, arıza ve lastik ömrü. Alan yoksa bugünkü kurallar geçerlidir; 2026 paketinde ve eski kayıtlarda bu yüzden yoktur.
- `RaceWeekend.layout`: pistin o yılki yerleşimi `code` ile aynı değilse yerleşimin kodu. Pist her zaman `layoutOf(hafta sonu)` ile bulunur.
- Oyundaki paralar 2026 ölçeğindedir. 2021–2025'in resmî bütçe sınırı `era.capScale` ile bu ölçeğe çevrilip uygulanır.

### Senaryolar

`data/scenarios.ts` tanımları, `simulation/scenarios.ts` başlangıç durumunu, `simulation/scenario-system.ts` hedef takibini içerir. Hedefler `GameState.scenario` alanına kopyalanır; alan yoksa kariyer senaryosuzdur, eski kayıtlar etkilenmez. Sistem listenin sonundadır, çünkü kovulma ve iflas o gün için kesinleşmiş olmalıdır.

### Tasarım

`model/design.ts` tulum, kask, garaj, merkez ve katmanların türlerini ve tek denetim noktasını (`cleanDesign`) içerir. Komut, kayıt denetimi ve dosya alma aynı işlevden geçer; bilinmeyen alan atılır, resim olarak yalnızca küçük PNG, WebP ve JPEG kabul edilir. `design.kit` yoksa takım renklerinden türetilir. Çizimler `ui/design-art.ts` içinde SVG'dir, 3B araca `ui/race/decals.ts` yandan yansıtır. Yarış motoru bu alanları hiç okumaz.

Kitaplık ve sürüm geçmişi ayrı bir veritabanındadır (`padok-designs`), kayıt dosyalarını büyütmez.

## 4. Kayıt sistemi

- **Yer:** IndexedDB, `meta` (liste için özet) ve `data` (oyun durumu) depoları. İkisi tek işlemde yazılır. localStorage'da yalnızca dil, tema ve otomatik kayıt tercihi durur.
- **Türler:** Sınırsız adlandırılmış elle kayıt, kariyer başına bir hızlı kayıt (Ctrl+S), kariyer başına üç otomatik kayıt. Otomatik kayıtların her biri farklı bir oyun ayını tutar.
- **Bozulmaya karşı:** Her kayıtta özet değeri vardır. Üzerine yazılan sağlam sürüm saklanır. Yükleme sırası: asıl veri → önceki sürüm → aynı kariyerin başka sağlam kaydını önerme.
- **Yedek:** JSON dosyası. İçe aktarırken özet, sürüm ve yapı denetlenir; var olan kaydın üzerine yazılmaz.
- **v1 → v2:** Faz 1 kaydındaki takım, kasa, defter, tarih ve sözleşme korunur; rakipler, pilotlar ve personel o günkü tarihle kurulur (testle doğrulanır).
- **Sürüm uyumu:** `SCHEMA_VERSION` artınca `migrations.ts`'e bir adım eklenir ve eski kayıtlar açılırken sırayla taşınır. Daha yeni sürümün kaydı açılmaz, sebebi söylenir.

## 5. Teknik sınırlar ve dış bağımlılıklar

| Konu | Durum |
|---|---|
| Çalışma zamanı kütüphanesi | three.js, yalnızca 3B görünüm açılınca yüklenir. Archivo yazı tipi pakete gömülü |
| 3B görünüm | WebGL 2 ister. Yoksa 2B harita sürer. Kare süresi uzarsa gölge, çözünürlük ve süsler sırayla azaltılır |
| Bölünmüş ekran | Tek sahne ve tek WebGL bağlamı vardır. Her pencere bir `SceneEye` verir (alan, kamera, pilot), `createScene` her kareyi pencerelere ayrı ayrı çizer |
| Tarayıcı depolaması | Kullanıcı tarayıcı verisini silerse kayıtlar gider. Yedek bu yüzden var |
| Aynı kariyer iki sekmede | Kilitleme yok, son kaydeden kazanır |
| Çevrimdışı açılış | Service worker gerektirir: `localhost` ya da HTTPS. `index.html`'e çift tıklamak çalışmaz |
| Sesli telsiz | Yalnızca bilgisayarda kurulu seslerle okur, internete metin göndermez. Türkçe ses yoksa telsiz yazıyla sürer |
| Sesli komut | Yok. Tarayıcıların konuşma tanıması sesi buluta gönderebiliyor, oyun bulutsuz olsun istendi. Hazır düğmeler ve yazı var |
| Serbest metinle pazarlık ve telsiz | Anahtar sözcüklerle anlaşılır, dil modeli kadar esnek değildir. Anlaşılmayan cümlede pilot tekrar ister |
| Gerçek takım logoları, yayın görüntüsü, canlı zamanlama | Lisans ister, kullanılmayacak |
| Pist çizimleri | bacinger/f1-circuits (MIT), bazı eski yerleşimler f1db (CC BY 4.0). Yükselti, pist genişliği ve pit yolu yaklaşıktır |
| Çevrim içi tasarım paylaşımı | Sunucu gerektirir, kapsam dışı |

## 6. Tamamen çevrimdışı çalışabilecekler

Yönetim, pazarlık, transfer, rakip takımlar, araç geliştirme, yarış motoru, 2B/3B görünüm, tasarım stüdyosu, tarihî sezonlar, kayıt ve yedek. İnternet yalnızca isteğe bağlı veri güncellemesi, tasarım paylaşımı ve bazı tarayıcılarda sesli komut için gerekir.

## Özel kurallar

`model/rules.ts` kural setinin türünü ve tek denetim noktasını (`cleanRules`) içerir. `data/custom-rules.ts` içindeki `applyRules`, sezon paketinin kopyasına yalnızca değişen alanları yazar ve onları kurgu diye işaretler. Yarış motoru ve yönetim yalnızca paketi okur, özel kuraldan haberi olmaz. Düzenleyiciye yeni bir kural eklemenin koşulu, motorda gerçek bir karşılığının olmasıdır.
