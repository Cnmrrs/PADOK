/** Kurgu personel ve genç pilotlar için ad havuzu. Gerçek kişileri temsil etmez. */
const POOL: [nat: string, first: string, last: string][] = [
  ['TR', 'Kerem,Defne,Ozan,Selin,Barış,Ece,Tolga,Derya,Arda,Nehir', 'Aksoy,Taşkın,Erdem,Soylu,Karaca,Uçar,Bilgin,Sezer,Altay,Güney'],
  ['GB', 'Oliver,Harriet,Simon,Claire,Jamie,Eleanor,Martin,Beth', 'Whitlock,Pembrook,Ashdown,Kirby,Lowell,Marsden,Haywood,Tilney'],
  ['IT', 'Marco,Giulia,Stefano,Elisa,Davide,Chiara,Paolo,Marta', 'Bellandi,Ferrante,Montesi,Raviglia,Cantoni,Serrani,Tosetti,Volpato'],
  ['FR', 'Julien,Camille,Mathieu,Lucie,Rémi,Sophie,Antoine,Élise', 'Delorme,Vasselin,Marchais,Roussel,Lambertin,Colvert,Bessac,Tournier'],
  ['DE', 'Jonas,Katrin,Felix,Anja,Tobias,Lena,Markus,Silke', 'Brandau,Hofstetter,Kessling,Reinhold,Vogtmann,Lindner,Sauerbach,Weidner'],
  ['ES', 'Pablo,Lucía,Álvaro,Marta,Iván,Nuria,Diego,Elena', 'Santacruz,Velarde,Montero,Iriarte,Cabrales,Olmedo,Quintana,Rivas'],
  ['BR', 'Rafael,Beatriz,Thiago,Larissa,Caio,Marina', 'Monteiro,Siqueira,Barcelos,Tavares,Furtado,Peixoto'],
  ['JP', 'Haruto,Aiko,Kenta,Yumi,Sota,Mei', 'Morikawa,Tachibana,Kurosaki,Hayami,Shirogane,Okabe'],
  ['US', 'Tyler,Megan,Austin,Rachel,Cole,Dana', 'Hargrove,Whitfield,Calloway,Brennan,Stratton,Maddox'],
  ['NL', 'Sander,Femke,Joris,Anouk,Bram,Lotte', 'Verhoeven,Dijkman,Terpstra,Kuipers,Brouwer,Hoekman'],
  ['SE', 'Elin,Oskar,Nils,Freja', 'Lindqvist,Åkerberg,Sundholm,Bergvall'],
  ['AU', 'Lachlan,Isla,Mitchell,Zoe', 'Harcourt,Redfern,Dunmore,Callister'],
];

export const NAME_POOL = POOL.map(([nat, first, last]) => ({ nat, first: first.split(','), last: last.split(',') }));

/** Kurgu sponsorlar. */
export const SPONSOR_NAMES = [
  'Anadolu Volt', 'Mavera Bulut', 'Pusula Sigorta', 'Kuzey Yıldızı Hava', 'Lodos Enerji', 'Çınar Bank', 'Tekne Lojistik', 'Bozkır Kahve',
  'Halden Systems', 'Orbivo', 'Nordlys Shipping', 'Quantara', 'Vellum Pay', 'Brightwell Foods', 'Kestrel Watches', 'Solenne Hotels',
  'Ironbark Tools', 'Lumio Mobile', 'Aerovista', 'Petrafin', 'Saffron Air', 'Cobalt Cyber', 'Mirador Motors Oil', 'Tessera Games',
  'Greyline Credit', 'Polaris Freight', 'Zephyr Drinks', 'Atlas Tarım', 'Marmara Çelik', 'Fora Denizcilik', 'Hexalon', 'Novaris Pharma',
];
