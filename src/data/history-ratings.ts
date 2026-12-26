/**
 * Pilotların kariyerlerinin en iyi dönemindeki genel seviyesi. Sonuçlara ve takım arkadaşlarına
 * bakılarak verilmiş OYUN TAHMİNİDİR, ölçülmüş veri değildir. Listede olmayan test pilotu 73 sayılır.
 */
export const PEAK: Record<string, number> = {
  'michael-schumacher': 98, 'mika-hakkinen': 95, 'david-coulthard': 89, 'rubens-barrichello': 90, 'ralf-schumacher': 88, 'juan-pablo-montoya': 92, 'kimi-raikkonen': 95, 'fernando-alonso': 97,
  'jenson-button': 92, 'jacques-villeneuve': 90, 'giancarlo-fisichella': 88, 'jarno-trulli': 88, 'heinz-harald-frentzen': 88, 'eddie-irvine': 87, 'johnny-herbert': 84, 'jean-alesi': 87,
  'olivier-panis': 85, 'nick-heidfeld': 88, 'mark-webber': 90, 'felipe-massa': 90, 'robert-kubica': 93, 'lewis-hamilton': 98, 'nico-rosberg': 93, 'sebastian-vettel': 96, 'heikki-kovalainen': 85,
  'timo-glock': 86, 'nico-hulkenberg': 88, 'sergio-perez': 88, 'daniel-ricciardo': 92, 'max-verstappen': 98, 'valtteri-bottas': 89, 'charles-leclerc': 95, 'george-russell': 94, 'lando-norris': 95,
  'oscar-piastri': 94, 'carlos-sainz-jr': 90, 'pierre-gasly': 88, 'esteban-ocon': 87, 'alexander-albon': 88, 'romain-grosjean': 87, 'kevin-magnussen': 85, 'jules-bianchi': 88, 'kamui-kobayashi': 85,
  'pastor-maldonado': 83, 'adrian-sutil': 84, 'paul-di-resta': 84, 'jean-eric-vergne': 84, 'daniil-kvyat': 84, 'sebastien-buemi': 83, 'jaime-alguersuari': 82, 'bruno-senna': 81, 'vitaly-petrov': 81,
  'pedro-de-la-rosa': 83, 'alexander-wurz': 85, 'mika-salo': 84, 'jos-verstappen': 83, 'pedro-diniz': 78, 'ricardo-zonta': 80, 'marc-gene': 80, 'gaston-mazzacane': 72, 'luciano-burti': 77,
  'enrique-bernoldi': 78, 'tarso-marques': 73, 'alex-yoong': 69, 'allan-mcnish': 82, 'takuma-sato': 83, 'cristiano-da-matta': 82, 'antonio-pizzonia': 80, 'justin-wilson': 82, 'ralph-firman': 76,
  'nicolas-kiesa': 73, 'christian-klien': 81, 'giorgio-pantano': 78, 'gianmaria-bruni': 77, 'zsolt-baumgartner': 72, 'anthony-davidson': 82, 'narain-karthikeyan': 75, 'tiago-monteiro': 78, 'christijan-albers': 77,
  'patrick-friesacher': 74, 'robert-doornbos': 77, 'vitantonio-liuzzi': 81, 'scott-speed': 79, 'yuji-ide': 66, 'sakon-yamamoto': 71, 'franck-montagny': 76, 'kazuki-nakajima': 79,
  'nelson-piquet-jr': 80, 'sebastien-bourdais': 82, 'lucas-di-grassi': 80, 'karun-chandhok': 74, 'jerome-dambrosio': 76, 'charles-pic': 78, 'max-chilton': 75, 'esteban-gutierrez': 79, 'giedo-van-der-garde': 79,
  'marcus-ericsson': 79, 'will-stevens': 75, 'roberto-merhi': 77, 'felipe-nasr': 80, 'alexander-rossi': 80, 'pascal-wehrlein': 83, 'rio-haryanto': 75, 'jolyon-palmer': 78, 'stoffel-vandoorne': 84,
  'brendon-hartley': 80, 'sergey-sirotkin': 80, 'antonio-giovinazzi': 80, 'lance-stroll': 82, 'nicholas-latifi': 75, 'nikita-mazepin': 71, 'mick-schumacher': 79, 'yuki-tsunoda': 84, 'guanyu-zhou': 80,
  'nyck-de-vries': 79, 'logan-sargeant': 76, 'liam-lawson': 87, 'oliver-bearman': 92, 'kimi-antonelli': 95, 'isack-hadjar': 91, 'gabriel-bortoleto': 91, 'jack-doohan': 81, 'franco-colapinto': 86, 'arvid-lindblad': 91,
  'alex-palou': 84, 'patricio-oward': 82, 'alexander-dunne': 84, 'jak-crawford': 82, 'luke-browning': 82, 'felipe-drugovich': 80, 'theo-pourchaire': 81, 'victor-martins': 80, 'dino-beganovic': 80, 'paul-aron': 80,
  'robert-shwartzman': 79, 'callum-ilott': 78, 'frederik-vesti': 79, 'ayumu-iwasa': 79, 'raffaele-marciello': 78, 'robert-wickens': 79, 'jake-dennis': 78, 'juri-vips': 77, 'james-calado': 77,
  'ryan-briscoe': 77, 'neel-jani': 75, 'jack-aitken': 76, 'ryo-hirakawa': 77, 'susie-wolff': 67, 'adderly-fong': 66, 'rodolfo-gonzalez': 66, 'ma-qinghua': 67, 'chanoch-nissany': 58, 'sean-gelael': 67, 'roy-nissany': 67,
  'alfonso-celis-jr': 68, 'fairuz-fauzy': 71, 'jan-charouz': 70,
};
export const DEFAULT_PEAK = 73;

/** Genel seviyeden ayrılan yönler: [hız, sıralama, yarış, ıslak, lastik, istikrar]. Yine tahmin. */
export const LEAN: Record<string, [number, number, number, number, number, number]> = {
  'jarno-trulli': [0, 6, -4, -1, -3, -2], 'jenson-button': [-1, -3, 1, 5, 5, 2], 'sergio-perez': [-1, -5, 3, -2, 6, 0], 'michael-schumacher': [0, 0, 1, 2, 0, 0], 'lewis-hamilton': [0, 1, 1, 2, 0, 0],
  'max-verstappen': [1, 0, 1, 1, -1, 0], 'fernando-alonso': [-1, -2, 2, 0, 1, 1], 'kimi-raikkonen': [1, -1, 1, -1, 1, 0], 'sebastian-vettel': [0, 2, -1, 1, 0, 0], 'juan-pablo-montoya': [2, 3, 1, -2, -3, -5],
  'charles-leclerc': [1, 4, -1, -3, -2, -1], 'nico-hulkenberg': [0, 3, -2, 3, 0, 1], 'nick-heidfeld': [-2, -2, 0, 3, 3, 5], 'mark-webber': [1, 3, -2, 0, -2, -1], 'takuma-sato': [2, 1, 0, 0, -2, -8],
  'pastor-maldonado': [3, 3, -3, -2, -2, -10], 'romain-grosjean': [2, 3, -2, -1, 0, -6], 'robert-kubica': [1, 1, 1, 1, 0, 0], 'daniel-ricciardo': [0, -1, 4, 0, 0, 0], 'valtteri-bottas': [0, 3, -4, -2, 0, 1],
  'giancarlo-fisichella': [0, 1, 0, 2, 0, -2], 'rubens-barrichello': [0, 0, 0, 3, 0, 0], 'ralf-schumacher': [1, 1, -2, -1, -1, -2], 'jean-alesi': [0, -1, 2, 5, -1, -2],
};
