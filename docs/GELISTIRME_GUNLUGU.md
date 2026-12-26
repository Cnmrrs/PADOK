# Geliştirme günlüğü

## Tek dosyalık sürüm

`npm run build:tek` oyunun tamamını (betik, stil, yazı tipi, 3B) `PADOK.html` içine gömer. Dosya sunucu ve internet olmadan çift tıklamayla açılır.

- Denendi (Edge ve Chrome, dosyadan açılarak): yeni kariyer, canlı yarış, 3B görünüm, araç tasarımı, kaydın yeniden açılışta geri gelmesi.
- Sınır: kayıtlar `localhost` sürümüyle ortak değildir. Geçiş için oyundaki yedek kullanılır.

## Sürüm 1.0.0 (26 Aralık 2026)

### Yarıda kalan yarış

- Canlı yarış artık kariyerle birlikte kaydediliyor: oynarken 10 saniyede bir, duraklatınca, sayfadan çıkınca ve elle kayıtta
- Oyun kapanıp açıldığında yarış aynı saniyeden, aynı emirler ve telsiz konuşmalarıyla sürüyor. Bitmiş ama onaylanmamış yarış da geri geliyor
- Kayda aracın durumu değil, kalkıştaki girdi ile verilen emirler yazılıyor; motor aynı anı bunlardan yeniden üretiyor
- Kalkıştan sonra plan ya da kadro değişse de süren yarış bozulmuyor
- Onaylanmamış yarış varken zaman ilerletmek artık uyarı veriyor

### Kontrol

264 test geçti, 5'i yeni. Edge ve Chrome'da yarış ortasında sayfa yenilendi: tur, süre ve sıralama aynı kaldı, yarış sürdü, sonuç onaylandı. Bütün sayfalar yeniden tarandı.

### Bilinen sınırlar

- Firefox'ta denenemedi: bu bilgisayardaki kurulum bozuk (xul.dll eksik). Safari ve gerçek telefon da denenmedi
- Tarayıcı aniden kapanırsa yarışın son 10 saniyesi kaybolabilir
- Otomatik kayıt kapalıysa ya da aylıksa yarış yalnızca elle kaydedilince diske yazılır
- Yarışı yöneten kurallar ileride değişirse, eski sürümde yarıda kalan yarış farklı sürebilir
- Oyunu şimdiye kadar yalnızca deneme betikleri baştan sona oynadı

## Faz 11, üçüncü parça: Yeni takım desteği (sürüm 0.16.0, 25 Aralık 2026)

Orta bütçeyle kurulan takım ilk yıldan sonra geliştirmeye para bulamıyor ve 11-12. sırada kalıyordu. Kariyerle kurulan takım ile 2026'da katılan Cadillac artık altı yıl boyunca azalan bir destek alıyor: 40, 40, 35, 30, 20, 10 milyon dolar. Tutarlar oyun kurgusudur. Finans sayfasında ayrı kalem olarak görünür.

İyi yöneten deneme oyuncusunun beşinci sezondaki ortalama sırası (4-8 kariyer):

| Takım | Önce | Sonra |
| --- | --- | --- |
| Kendi takımın, küçük bütçe | ölçülmedi | 10,8 |
| Kendi takımın, orta bütçe | 11,4 | 8,9 |
| Kendi takımın, büyük bütçe | 7,3 | 6,3 |
| Cadillac | 11,0 | 9,0 |

- Orta bütçeli takım destek bittikten sonra da yerini korudu: 8. sezonda ortalama 7,8 (4 kariyer)
- Hiç harcamayan oyuncu destekle bile 12. kaldı
- Cadillac'ın kasası artık beşinci yılda eksiye düşmüyor
- Sıfırdan takım senaryosunu deneme oyuncusu 6'da 5 kazandı; etiketi zordan ortaya indi
- Süren kariyerler de kalan yılların desteğini alır

## Faz 11, ikinci parça: Hız ve son kontroller (sürüm 0.15.0, 25 Aralık 2026)

### Ölçüm

- Benzetim: bir sezon 2,2 saniye, tek yarış hafta sonu en çok 0,2 saniye. Beş sezonda yavaşlama yok
- Kayıt boyutu ikinci sezondan sonra yaklaşık 600 KB'ta sabit kalıyor
- Tarayıcıda her sayfa yaklaşık 0,1 saniyede açılıyor, yarışa ilerletmek yaklaşık 0,2 saniye
- 3B ve bölünmüş ekran 12 kez açılıp kapandığında bellek 8-11 MB arasında kaldı
- Hız için değişiklik gerekmedi

### Düzeltilenler

- Açık temada bağlantı rengi sayfa zemininde yeterince okunmuyordu; vurgu rengi artık her temada en zor zemine göre ayarlanıyor
- Araç ayarı kaydırıcılarının ve gelecek yıl yatırım alanının ekran okuyucu adı eksikti
- Tasarım sayfasındaki yükleme yazısı açık temada okunmuyordu
- Kayıt yazılamadığında çıkan uyarı artık bilgisayarın diskinin dolu olabileceğini de söylüyor

### Kontrol

Bütün sayfalar Türkçe ve İngilizce, koyu ve açık temada, 1440, 1024 ve 375 pikselde (bütün birleşimler değil) tarandı: taşma, çevrilmemiş anahtar, bozuk metin, adsız düğme, yinelenen kimlik, renk karşıtlığı. Sunucu kapalıyken yeniden açılış ve kaydın yazılamaması ayrıca denendi. 258 test geçti.

### Bilinen sınırlar

- Yalnızca Edge ile ve bu bilgisayarda denendi; Firefox, Safari ve gerçek telefon denenmedi
- Gerçek bir ekran okuyucuyla denenmedi, yalnızca otomatik kontrol yapıldı

## Faz 11, birinci parça: Arka sıra dengesi (sürüm 0.14.0, 25 Aralık 2026)

### Sorun

Arka sıradaki takımda geliştirmeye para harcamak uzun vadede sonuç vermiyordu. Geliştirme formülü çalışıyordu, asıl neden paraydı: Haas'ın geliştirmeye ayırabildiği para dört yılda 70 milyondan sıfıra iniyor, harcayan deneme oyuncuları 3-4 yılda iflas ediyordu.

### Değişenler

- Ödül parası yükseldi, alt sıraların payı arttı (12. sıra 45 yerine 80, 1. sıra 150 yerine 175 milyon)
- Tanınmayan takımların sponsor tabanı yükseldi, en ünlü takımlarda değişmedi
- Zayıf parçayı geliştirmek daha çok, zaten iyi olanı geliştirmek daha az kazandırır
- Küçük fabrika kadrosunun verim kaybı azaldı
- Gelecek yılın aracına ayrılan para, sahanın gerisindeki takımda farkla orantılı olarak daha etkilidir (en çok 2,8 kat). Para ayırmayan yararlanamaz. Araç sayfası bugünkü katsayıyı yazar
- Aynı kurallar rakipler için de geçerlidir. Felaket sezon senaryosunun etiketi zordan ortaya indi

### Ölçüm

Beşinci sezonda ortalama sıra (deneme oyuncusu, satır başına 3-5 kariyer). "İyi yöneten" mühendis alır, tesis kurar, parça geliştirir ve gelecek yıla para ayırır:

| Takım | Hiç harcamayan | İyi yöneten |
| --- | --- | --- |
| Haas 2026 | 11,0 | 6,0 |
| Cadillac 2026 | 11,0 | 11,0 (3. sezonda 9,0) |
| Kendi takımın, büyük bütçe | 12,0 | 7,3 |
| Kendi takımın, orta bütçe | 12,0 (ara ayarla) | 11,4 |

Son ayarla kariyerlerde iflas görülmedi; Eski şampiyon senaryosunda bir deneme (4'te 1) kasası eksiye düştüğü için kaybetti. Senaryolarda deneme oyuncusunun kazandıkları: Felaket sezon 4/4, Yıldız pilot 2/4, Batan takım 2/4, Eski şampiyon 2/4, Sıfırdan takım 2/4, Kısıtlı bütçe 1/4.

### Bilinen sınırlar

- Örnek sayısı küçüktür, sıralar birkaç basamak oynayabilir
- Orta bütçeyle kurulan takım iyi yönetilse de altı yılda 11-12. sırada kalıyor; aracı sahaya yaklaşıyor ama pilot ve gelir farkı sürüyor
- Cadillac'ta iyi yöneten deneme oyuncusunun kasası beşinci yılda eksiye indi
- Saha yıllar içinde sıkışır: en iyi ve en kötü araç arasındaki fark dört yılda yaklaşık yarıya iner. Bu eskiden de böyleydi
- Harcamayan sahibin kasası büyür; para sonuç getirmez
- Süren kariyerler yeni kurallarla devam eder, geçmiş sezonlar değişmez

### Testler

4 yeni test (toplam 258): bütün gerçek takımların geliştirmeye pay bırakan geliri, zayıf parçada artan kazanç, geriden gelme katsayısı ve dipteki takımda iki yıllık harcayan-harcamayan karşılaştırması.

## Faz 10, dördüncü parça: Bölünmüş ekran (sürüm 0.13.0, 25 Aralık 2026)

### Çalışan özellikler

- Canlı yarışta Ekran seçimi: Tek, Yan yana, Üst üste. Dar ekranda ikisi de üst üste dizilir
- Her pencerenin görünümü (2B harita ya da 3B), kamerası ve izlediği pilot ayrı seçilir. Penceredeki araca tıklamak yalnızca o pencerenin pilotunu değiştirir
- Birinci pencere sağdaki pilot panelini ve zamanlama kulesini izler, emirler hep o pilota gider. İkinci pencere takım arkadaşıyla başlar
- Pencere etiketinde pilot, sıra ve öndekiyle fark yazar. Pilot yarış dışı kalırsa 3B pencere lideri gösterir ve bunu yazar
- Tekrarlar da iki pencerede izlenir. WebGL yoksa iki pencere de haritaya döner

### Bilinen sınırlar

- En çok iki pencere var; ikinci pencerenin ayrı bir veri paneli yok
- Pencere seçimleri sayfalar arasında korunur, oyun kapanınca sıfırlanır
- İki 3B pencere sahneyi iki kez çizer, kare hızı düşer. Zayıf ekran kartında ölçülmedi; kalite kendiliğinden azalır

### Testler

Yeni birim testi yok, var olan 254 test geçti. Tarayıcıda denenenler: 2B+2B, 2B+3B, 3B+3B, pencere içinde tıklama, serbest kamera, art arda hızlı görünüm değişimi, sayfadan çıkıp dönme, yarış dışı pilot, tekrar, sonuç onayı, WebGL kapalıyken açma, 1024 ve 375 piksel. GTX 1050 Ti ile tek 3B saniyede yaklaşık 198 kare, bölünmüş 112-161 kare (üç tarayıcı aynı anda açıkken).

## Faz 10, üçüncü parça: Sezon öncesi testler ve kural düzenleyici (sürüm 0.12.0, 25 Aralık 2026)

### Çalışan özellikler

- **Sezon öncesi testler:** İlk yarıştan iki hafta önce üç gün. Zaman ilerlerken oyun test başında durur
- Her gün sabah ve öğleden sonra için pilot, program (dayanıklılık, aero ölçümü, ayar çalışması, yarış denemesi) ve tempo seçilir. Seçilmezse mühendisler kendi planını koşar
- Sonuç sezona yansır: parçaların dayanıklılığı, geliştirme kazancı ve belirsizliği, hafta sonuna gelen ayar, yarış hazırlığı, pilot güveni ve yorgunluğu
- Arıza turu keser ve tamir ister ama kusuru ortaya çıkarır. Rakipler de aynı kurallarla test yapar. Testlere katılmamak para kazandırır, sezonu biraz zorlaştırır
- **Kural ve takvim düzenleyici:** Yeni kariyer sayfasında her modda. Serbest modda Sezon kuralları sayfasından gelecek sezon için de değişir
- Değiştirilebilenler: şampiyona adı, yarış ve sprint puanları, en hızlı tur, son yarış çarpanı, sıralama biçimi, sprint ızgarası, lastik kuralı, yakıt ikmali, geçiş desteği, batarya, sanal güvenlik aracı, lastik ömrü, arıza sıklığı, bütçe sınırı, rüzgâr tüneli hakkı, test günü, takvim ve sprintler
- 2000-2026 arası bir sezonun kuralları ya da takvimi kopyalanabilir. Setler kitaplıkta durur, dosyaya aktarılır ve dosyadan alınır
- Değiştirilen her kural "Oyun için kurgu" diye işaretlenir, dokunulmayanlar gerçek kaynağıyla kalır

### Bilinen sınırlar

- Test yeri (2021 öncesi Barselona, sonrası Bahreyn) ve gün sayısı oyunun düzenidir; gerçek test takvimleri işlenmedi
- Test başlangıcı geçmiş eski kayıtlarda testler sonraki sezonda başlar; o sezon etkiler nötrdür
- Yarış mesafesi, takım sayısı, araç ağırlığı ve tarihler elle değiştirilemez. Pistler değişirse yarışlar marttan kasıma eşit dağıtılır
- Bir takvimde 3-30 yarış olabilir. Yeni pist çizilemez, oyundaki yerleşimler kullanılır
- Kural kitaplığı tarayıcıda durur, kariyer yedeğine girmez. Oynanan kariyerin kuralları yedeğe girer
- Testlerin uzun kariyere ve senaryo zorluklarına etkisi ayrıca ölçülmedi. Uç kural karışımları çalışır ama dengeli olmayabilir

### Testler

18 yeni test (toplam 254): testin durması ve kendi kendine tamamlanması, geçersiz plan, programların ayrı etkisi, atlamanın bedeli, tekrarlanabilirlik, bozuk kural setleri, takvim çakışması, bütün pistlerde bütün lastik ve yakıt kuralı karışımları için geçerli strateji, kısa ve uç şampiyonaların sonuna kadar oynanması. 40 kariyerlik ölçümde mühendis planı araca ortalama 2,9 dayanıklılık kattı, rakipler de 2,9 kazandı.

## Faz 10, ikinci parça: Basın toplantısı ve tasarım stüdyosu (sürüm 0.11.0, 25 Aralık 2026)

### Çalışan özellikler

- **Basın toplantısı:** Yarışlardan sonra davet gelir, bir-üç soru sorulur. Sorular yarış sonucundan, puan durumundan, kasadan, kurul güveninden, sözleşmelerden ve sıradaki yarıştan çıkar
- Dört ton (sakin, iddialı, sert, geçiştir) ya da kendi cümlen. Her cevabın etkisi hemen yazılır: kurul, itibar, sponsor, ekip ve pilot morali, rakip takımla ilişki
- İddialı cevap bazı sorularda söz sayılır ("gelecek yarışta ilk 4"). Söz sonraki yarışta sınanır, tutulup tutulmadığı sorulur
- Basın sorumlusunun seviyesi etkileri büyütür ya da yumuşatır; istersen onu gönderirsin
- **Tasarım stüdyosu:** Araç, serbest katmanlar, logo, tulum, kask, garaj ve takım merkezi
- Katmanlar: yazı, yarış numarası, logo, resim, şerit, daire, yıldız. Yan görünüşte sürüklenir ya da kaydırıcıyla ayarlanır, aracın iki yanına konur
- Pilotlara özel kask, geri al ve yinele, kaydedilmemiş çalışmanın sayfa değişince korunması
- Bütün kariyerlerin ortak kitaplığı, dosyaya aktarma ve alma, son 12 sürümün geçmişi, tam ekran sunum
- Tasarım oyunda görünür: katmanlar, kasklar ve garaj duvarı 3B yarışta, kask ve tulum pilot sayfasında, merkez binası Tesisler sayfasında

### Bilinen sınırlar

- Serbest cümle anahtar sözcüklerle anlaşılır; anlaşılmazsa gazeteciler tekrar ister
- Basın toplantısını yalnızca oyuncu yapar, rakip patronların açıklaması yoktur
- Katmanlar yalnızca aracın yan yüzlerine konur. Birden çok panele taşan parça çaprazdan bakınca bölünür. Üst yüzey ve kanat için yalnızca renk ve desen vardır
- En çok 12 katman ve 3 resim; resimler küçültülür. SVG resim alınmaz
- Kitaplık ve sürüm geçmişi tarayıcıda durur, kariyer yedeğine girmez. Kaydedilmiş görünüm yedeğe girer
- Tulum ve merkez binası 2B çizimdir

### Testler

19 yeni test (toplam 236): soruların sonuca uyması, tonların farkı, sözün tutulması ve tutulmaması, cevapsız davet, serbest metin, geçersiz tasarım ve resim, dosya gidiş dönüşü, kitaplık, tasarımın yarış sonucunu değiştirmemesi. Tarayıcıda toplantı baştan sona, stüdyonun bütün sekmeleri, sürükleme, resim yükleme, dosyadan alma, sunum, 3B yarışta görünüm ve 375 piksel genişlik denendi.

## Faz 10, birinci parça: Senaryo modu (sürüm 0.10.0, 25 Aralık 2026)

### Çalışan özellikler

- Ana menüde altı senaryo: Batan takımı kurtar (Lotus 2015), Eski şampiyonu ayağa kaldır (Williams 2019), Yıldız pilot gitti (Renault 2007), Felaket sezon (Ferrari 2020), Kısıtlı bütçe (Minardi 2001), Sıfırdan takım (2026, kendi takımın)
- Hedefler gerçek oyun sonuçlarından izlenir: sezon sırası, yarış derecesi, yıl sonu kasası, kasanın eksiye düşmemesi. İlerleme Karargâh sayfasında görünür
- Kovulmak, iflas ya da kaçan hedef senaryoyu kaybettirir. Kazanınca ya da hedef kaçınca kariyer sürer
- Felaket sezon 15 Eylül 2020'de başlar; o güne kadarki yarışlar kayıt kurulurken gerçekten koşulur

### Bilinen sınırlar

- Kadro, motor ve takvim gerçektir; kasa, borç, araç gücü ve moral senaryonun kurgusudur
- Zorluk etiketleri az sayıda denemeye dayanır (senaryo başına 2-6 kariyer). Kısıtlı bütçeyi tutumlu deneme oyuncusu 6'da 2 kazandı. Sıfırdan takımı yöneten deneme oyuncusu 4 denemede hiç kazanamadı, hiç karışmayan ise 4'te 1 kazandı
- Denemede görülen denge sorunu: gridin dibindeki takımda gelişime çok para harcamak, hiç harcamamaktan belirgin biçimde iyi sonuç vermiyor. 0.14.0'da düzeltildi

### Testler

13 yeni test (toplam 217): altı senaryonun kurulumu ve tekrarlanabilirliği, kazanma, hedef kaçırma, kovulma, iflas, sezon ortası devralma, bozuk kayıt. Tarayıcıda seçim, boş ad uyarısı, başlatma, ilerletme, yenileyince devam ve 375 piksel genişlik denendi.

## Faz 9: 2000–2025 sezonları (sürüm 0.9.0, 25 Aralık 2026)

### Çalışan özellikler

- Kariyer 2000–2026 arası herhangi bir sezonla başlar. O yılın takımları, yarış pilotları, motorları, numaraları ve takvimi gerçektir: 26 sezon, 503 yarış, 174 pilot, 40 takım
- Kendi takımın da geçmiş bir sezona eklenebilir
- 29 yeni pist yerleşimi: Hockenheim'ın eski ve yeni hâli, Imola, İstanbul, Magny-Cours, 2010 Bahreyn, Fuji, Valencia, Kore, Hindistan ve diğerleri
- Yarışta gerçekten uygulanan dönem kuralları:
  - Yakıt ikmali (2009'a kadar). Depo durak zamanını belirler, dolan yakıt pit süresini uzatır, ağır depo yavaşlatır
  - 2005'te kuru lastik değişmez, durakta yalnızca yakıt alınır
  - İki hamur zorunluluğu 2007'de başlar
  - Bir saatlik (2000–2002), tek turluk (2003–2005) ve elemeli (2006'dan beri) sıralama
  - DRS 2011'den, batarya 2011'den, sanal güvenlik aracı 2015'ten beri vardır
  - 10-6-4, 10-8-6 ve 25-18-15 puan tabloları, 2014 finalinde çift puan, 2019–2024 en hızlı tur puanı
  - 2021–2022'de sprint sonucu yarışın ızgarasını belirler
  - Bütçe sınırı ve sıraya göre rüzgâr tüneli hakkı 2021'de başlar
- Geçmişte başlayan kariyerde takvim ve kurallar 2026'ya kadar gerçek yılına göre değişir; gerçek çaylaklar kendi yıllarında serbest pilot olarak gelir

### Bilinen sınırlar

- Pilot seviyeleri, araç ve motor güçleri, takım patronları, renkler, maaş ve bütçeler tahmindir. Arıza sıklığı, lastik ömrü ve pit süreleri de döneme göre tahmin edildi
- Takımlar başladığın yıldaki hâliyle devam eder: ad değiştirme, kapanma, yeni takım ve gerçek motor değişikliği yaşanmaz
- Kadro sezonun ilk yarışına göredir; sezon içi gerçek pilot değişiklikleri kopyalanmaz
- Para 2026 ölçeğindedir. 2021–2025'in resmî bütçe sınırı kurallar sayfasında yazar, oyunda bu ölçeğe çevrilerek uygulanır
- Tur süreleri döneme göre ayarlanmaz; aynı pistte her yıl aynı referans kullanılır
- 2003–2009'da yarış yakıtıyla sıralama, 2006–2009'da ızgaraya göre yakıt ve yarım puanlı yarışlar yoktur
- 3B araç modeli her dönemde aynıdır; yalnızca halo 2018 öncesinde kalkar
- Indianapolis çizimi resmî uzunluktan %3 kısadır

### Testler

204 otomatik test. Yeni konular: 26 sezonun her birinde dünyanın kurulması, bütün yerleşimlerin çizimi ve dönemindeki stratejileri, ikmal, 2005 lastik kuralı, iki hamur kuralı, puanlar, sıralama biçimleri, sprint ızgarası, bütçe sınırı, 2003, 2008 ve 2020'den başlayan çok yıllı kariyerler. 2026 yarışlarının sonuçları değişiklikten önceki sonuçlarla karşılaştırıldı ve bire bir aynı kaldı.

26 sezonun her birinde altı hafta sonu, dörder yarış denemesiyle koşuldu; kazananlar ve arıza oranları dönemine benzedi. Tarayıcıda 2005 (baştan sona yarış), 2010 (3B) ve 2021 (sprint) denendi.

Denemede bulunup düzeltilenler:

- Singapur'da araçlar ters yönde gidiyordu; Monako ve Silverstone'da başlangıç çizgisi yanlış yerdeydi
- 2021–2025'te resmî bütçe sınırı oyundaki giderlerin altında kaldığı için ceza kaçınılmazdı
- Soyadı aynı başlayan pilotlar kulede aynı kısaltmayla görünüyordu (iki SCH, iki MON)

## Faz 2-8: Kariyer, yarış, yayın ve 3B (sürüm 0.8.0, 25 Aralık 2026)

### Çalışan özellikler

- **Takımlar ve pilotlar:** 2026'nın 11 takımı, yarış ve yedek pilotları. Var olan takımı yönetme ya da 12. takımı kurma. Üç zorluk
- **Kadro:** Roller, serbest metinli ve düğmeli görüşme, karşı teklif, prim, fesih, serbest kalma maddesi, 11 personel görevi
- **Piyasa:** Rakipler pilot ve personel alır, senin kadrona teklif verir; emeklilik, gençler, kişisel olaylar, sakatlık
- **Araç:** Parça projeleri, güvenilirlik, gelecek yıl aracı, motor seçimi, bütçe sınırına göre test hakkı, kural değişikliği yılları
- **Yönetim:** Tesisler, sponsorlar, kredi, bütçe sınırı denetimi ve cezası, kurul güveni, kovulma ve iş teklifleri, iflas
- **Hafta sonu:** Antrenman, ayar aralığı, strateji, Q1-Q3, sprint, yarış
- **Canlı yarış:** Hız ayarı, tempo, batarya, yakıt, savunma, takım emri, pit; hava, güvenlik aracı, kırmızı bayrak, ceza, arıza
- **Yayın ve telsiz:** Zamanlama kulesi, sektörler, yarış kontrol, öne çıkan anları yeniden izleme, yazılı telsiz, kurulu sesle okuma
- **3B:** 11 kamera, takım renkli araçlar, garajlar, tribünler, yağmur; zayıf bilgisayarda kendiliğinden düşen kalite
- **Tasarım stüdyosu:** Araç renkleri, 3B önizleme, desen, yüzey, logo, SVG ve PNG çıktısı

### Yapılmayanlar

- Tasarım stüdyosunda tulum, kask, garaj tasarımı, serbest katman, resim yükleme, tasarım kütüphanesi ve sürüm geçmişi
- Sesli komut, bölünmüş ekran, özel şampiyona ve kural düzenleyici, sezon öncesi test
- Yarış sonrası canlı basın toplantısı. Medya, gelen kutusundaki kararlarla işler

### Bilinen sınırlar

- Pilot puanları, araç gücü, maaş, bütçe ve kişilikler oyunun tahminidir. Kadro sezon başı kadrosudur
- 3B sahne basit geometridir; pistlerin yükseltisi yoktur, çevre yapılar gerçek yerleşim değildir
- Hiçbir şey yapmayan özel takım son sırada kalır ama kasası büyümeye devam eder
- Yarım kalan canlı yarış kaydedilmez (1.0.0'da eklendi)
- Yarış içi pilot sıralaması yıllar geçtikçe üst takımlarda yoğunlaşabilir; daha uzun denge denemesi gerekir

### Testler

111 otomatik test. Yeni konular: yarışın tekrarlanabilirliği ve emir günlüğü, sınıflandırma, ıslak yarış, 23 pistin geometrisi ve stratejileri, telsiz yorumu, hafta sonu komut sırası, v1 kaydının üç modda taşınması, proje, kredi, tesis, görüşme, iki ayrı üç yıllık kariyer.

Ayrıca beş yıllık üç benzetim koşuldu (özel takım, Haas, Mercedes). Veri tutarlı kaldı, şampiyon takım yıldan yıla değişti.

Tarayıcıda: bütün sayfalar 1440 ve 375 piksel genişlikte, Türkçe ve İngilizce, koyu ve açık tema, canlı yarış baştan sona, sprint hafta sonu, görüşme ve imza. 3B sahne gerçek ekran kartında denenmedi, yalnızca işlemciyle çizen Edge’de 9 kamera açısından görüldü (arka ve yan kamera denenmedi).

Denemede bulunup düzeltilenler:

- Güvenlik aracı ve ilk viraj kazası yarış başlamadan görünüyordu
- Canlı yarış sürerken yarış planı değiştirilebiliyordu
- Kurul üyeleri aynı adı alabiliyordu
- 3B'de asfalt bazı açılarda zeminin altında kalıyordu
- Telefonda pilot adları harf harf bölünüyordu, açık sayfanın sekmesi görünmüyordu

## Faz 1: Temel (sürüm 0.1.0, 24 Aralık 2026)

### Çalışan özellikler

- Ana menü, 14 sayfa arası gezinme, sayfa yenilenince kariyerden devam
- Üç mod: Takım Sahibi, Takım Patronu, Serbest Mod. Para akışları gerçekten farklı
- Yeni kariyer: oyuncu adı, takım adı, kod, uyruk, merkez, renkler, bütçe
- Zaman: 1 gün, 1 hafta, sonraki yarış, yeni sezon
- 2026 takvimi (23 yarış, 6 sprint) ve kaynaklı kurallar
- Kasa defteri, aylık gider, maaş, çeyreklik ödenek, kasa ömrü
- Gelen kutusu, karargâh, takvim, kurallar, takım kimliği, serbest düzenleme
- Otomatik, hızlı ve elle kayıt; yedek alma ve yükleme; bozuk kayıttan kurtarma
- Türkçe ve İngilizce, koyu ve açık tema, mobil yerleşim, çevrimdışı açılış

### Bilinen sınırlar

- Yarış hafta sonları takvimde geçer ama sonuç üretmez (Faz 6)
- Pilot, personel, rakip takım, sponsor yok. Var olan bir takımı seçmek Faz 2'de
- Takım Sahibi modunda gelir kaynağı yok, kasa yalnızca azalır (sponsor Faz 3)
- Kasa eksiye düşünce yalnızca uyarı gelir; borç ve iflas kuralı yok (Faz 3)
- Takım Patronu sözleşmesi bitince otomatik uzar; kovulma ve pazarlık Faz 3'te
- 2027 ve sonrası takvimler 2026'dan türetilir ve "tahmin" diye işaretlenir
- 2026 yarış puanı tablosu ayrıca teyit edilemedi, oyunda "tahmin" etiketli
- Bütçe rakamları kurgudur
- Senaryo ve Tarihî Sezon modları menüde yok; çalıştıklarında eklenecek

### Testler

58 otomatik test: simülasyon, finans, motor güvenceleri, sezon verisi, sözlük eşliği, renk okunurluğu, kayıt, bozulma, yedek, sürüm taşıma, otomatik kayıt.

Tarayıcıda elle: kariyer başlatma, zaman ilerletme, ileti okuma, kayıt, yedek, bozuk kaydı kurtarma, çıkış uyarısı, dil ve tema, 375 piksel genişlikte taşma, sunucu kapalıyken açılış, sürüm güncelleme bildirimi. Yalnızca Chromium tabanlı tarayıcıda denendi.

Denemede bulunup düzeltilenler:

- Otomatik kayıt sürerken yeni hamle yapılınca durum yanlış görünüyordu
- `Vary: Origin` başlığı yüzünden çevrimdışı açılışta ekran boş kalıyordu
- Onay penceresinden sonra ekran 1 saniyeye kadar geç yenileniyordu

### Sıradaki: Faz 2, takımlar ve pilotlar

2026'nın gerçek takımları ve pilotları (kaynaklı kadro, oyun için tahmin edilmiş yetenek puanları), var olan takımı seçme, pilot profilleri, roller, temel sözleşmeler.
