/** Sezon öncesi testler ve kural düzenleyici */
export const rulesStrings = {
  'nav.testing': ['Sezon öncesi test', 'Pre-season testing'], 'ledger.testing': ['Sezon öncesi test', 'Pre-season testing'],
  'testing.bhr': ['Bahreyn', 'Bahrain'], 'testing.bcn': ['Barselona', 'Barcelona'],
  'programme.mileage': ['Dayanıklılık', 'Reliability'], 'programme.aero': ['Aero ölçümü', 'Aero mapping'], 'programme.setup': ['Ayar çalışması', 'Setup work'], 'programme.race': ['Yarış denemesi', 'Race simulation'],
  'effort.careful': ['Temkinli', 'Careful'], 'effort.normal': ['Normal', 'Normal'], 'effort.push': ['Zorla', 'Push'],
  'msg.testStart.subject': ['{circuit} testleri başlıyor', 'Testing begins: {circuit}'],
  'msg.testStart.body': ['Yeni araç {days} gün boyunca piste çıkacak. Her gün için sabah ve öğleden sonra programını sen seçebilirsin, seçmezsen mühendisler kendi planını uygular. Günlük gider {cost}. Kendi planın için Yarış bölümündeki Sezon öncesi test sayfasını aç.', 'The new car runs for {days} days. You can pick the morning and afternoon programme for each day; otherwise the engineers follow their own plan. Each day costs {cost}. To plan it yourself, open Pre-season testing in the Racing section.'],
  'msg.testDone.subject': ['{circuit} testleri bitti', 'Testing complete: {circuit}'],
  'msg.testDone.body': ['Toplam {laps} tur atıldı, {faults} arıza çıktı. Öğrenilenler sezon boyunca geliştirmeyi ve hafta sonu ayarlarını etkiler.', 'The car completed {laps} laps with {faults} breakdowns. What you learned affects development and weekend setups all season.'],
  'msg.rulesNext.subject': ['Kural değişikliği kaydedildi', 'Rule change registered'],
  'msg.rulesNext.body': ['Yeni kurallar {year} sezonuyla yürürlüğe girer. Bu sezon mevcut kurallarla tamamlanır.', 'The new rules take effect from the {year} season. This season finishes under the current rules.'],
  'error.testing': ['Bugün koşulacak test günü yok.', 'There is no test day to run today.'], 'error.testPlan': ['Her iki seans için de takımından uygun bir pilot seç.', 'Pick an available driver of yours for both sessions.'],
  'error.rules': ['Kural seti geçersiz.', 'The rule set is not valid.'],
} as const;
