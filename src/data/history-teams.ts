/**
 * Geçmiş takımların oyundaki kimliği. Adlar f1db'den gelir. Merkez, renk ve takım patronu genel bilgiyle
 * yazıldı, tek tek kaynaktan doğrulanmadı; oyunda "tahmin" sayılır. Aynı fabrikanın devamı olan takımlar `line` ile bağlıdır.
 */
export interface TeamMeta {
  code: string;
  nat: string;
  hq: string;
  colors: [string, string, string];
  line: string;
  /** [ilk yıl, ad]; son uygun satır geçerlidir */
  bosses: [number, string][];
  /** Belirli bir yıldan sonra değişen renkler */
  later?: [number, [string, string, string]][];
}
type C = [string, string, string];
const m = (code: string, nat: string, hq: string, colors: C, line: string, bosses: [number, string][], later?: [number, C][]): TeamMeta => ({ code, nat, hq, colors, line, bosses, ...(later ? { later } : {}) });

export const TEAM_META: Record<string, TeamMeta> = {
  ferrari: m('FER', 'IT', 'Maranello', ['#c8102e', '#ffffff', '#ffe14a'], 'ferrari', [[2000, 'Jean Todt'], [2008, 'Stefano Domenicali'], [2015, 'Maurizio Arrivabene'], [2019, 'Mattia Binotto'], [2023, 'Frédéric Vasseur']]),
  mclaren: m('MCL', 'GB', 'Woking', ['#9aa3aa', '#101418', '#d81f33'], 'mclaren', [[2000, 'Ron Dennis'], [2009, 'Martin Whitmarsh'], [2014, 'Éric Boullier'], [2019, 'Andreas Seidl'], [2023, 'Andrea Stella']], [[2018, ['#f47600', '#1c2226', '#59c6e8']]]),
  williams: m('WIL', 'GB', 'Grove', ['#f2f4f7', '#12306b', '#d81f33'], 'williams', [[2000, 'Frank Williams'], [2013, 'Claire Williams'], [2021, 'Jost Capito'], [2023, 'James Vowles']], [[2020, ['#1868db', '#0a1a3a', '#ffffff']]]),
  benetton: m('BEN', 'IT', 'Enstone', ['#5bb5e8', '#0f3f8c', '#ffffff'], 'enstone', [[2000, 'Flavio Briatore']]),
  renault: m('REN', 'FR', 'Enstone', ['#ffd800', '#4aa3dc', '#101418'], 'enstone', [[2002, 'Flavio Briatore'], [2010, 'Éric Boullier'], [2016, 'Frédéric Vasseur'], [2017, 'Cyril Abiteboul']], [[2010, ['#ffd800', '#14181b', '#d81f33']]]),
  'lotus-f1': m('LOT', 'GB', 'Enstone', ['#14181b', '#c9a24a', '#d81f33'], 'enstone', [[2012, 'Éric Boullier'], [2014, 'Gérard Lopez']]),
  alpine: m('ALP', 'FR', 'Enstone', ['#0a5bd3', '#ff87bc', '#101820'], 'enstone', [[2021, 'Davide Brivio'], [2022, 'Otmar Szafnauer'], [2024, 'Bruno Famin'], [2025, 'Oliver Oakes']]),
  bar: m('BAR', 'GB', 'Brackley', ['#f2f4f7', '#c8102e', '#101418'], 'brackley', [[2000, 'Craig Pollock'], [2002, 'David Richards'], [2005, 'Nick Fry']]),
  honda: m('HON', 'JP', 'Brackley', ['#f5f6f7', '#c8102e', '#101418'], 'brackley', [[2006, 'Nick Fry'], [2008, 'Ross Brawn']], [[2007, ['#1f4f9e', '#3f9d5a', '#e9f2ef']]]),
  brawn: m('BRN', 'GB', 'Brackley', ['#f5f6f7', '#d7f22a', '#101418'], 'brackley', [[2009, 'Ross Brawn']]),
  mercedes: m('MER', 'DE', 'Brackley', ['#c3c9cd', '#00a19b', '#101418'], 'brackley', [[2010, 'Ross Brawn'], [2014, 'Toto Wolff']], [[2020, ['#14181b', '#00a19b', '#c8ccce']], [2022, ['#c3c9cd', '#00a19b', '#101418']]]),
  jordan: m('JOR', 'IE', 'Silverstone', ['#ffd800', '#101418', '#e9a400'], 'silverstone', [[2000, 'Eddie Jordan'], [2005, 'Colin Kolles']]),
  midland: m('MID', 'RU', 'Silverstone', ['#5b6167', '#d81f33', '#ffffff'], 'silverstone', [[2006, 'Colin Kolles']]),
  spyker: m('SPY', 'NL', 'Silverstone', ['#f26a1b', '#b9bec1', '#101418'], 'silverstone', [[2007, 'Colin Kolles']]),
  'force-india': m('FIN', 'IN', 'Silverstone', ['#f5f6f7', '#f08a24', '#138a4a'], 'silverstone', [[2008, 'Vijay Mallya']], [[2017, ['#f29ac0', '#1d4fa0', '#ffffff']]]),
  'racing-point': m('RPT', 'GB', 'Silverstone', ['#f29ac0', '#1d4fa0', '#ffffff'], 'silverstone', [[2019, 'Otmar Szafnauer']]),
  'aston-martin': m('AST', 'GB', 'Silverstone', ['#00594f', '#cedc00', '#e9f2ef'], 'silverstone', [[2021, 'Otmar Szafnauer'], [2022, 'Mike Krack'], [2025, 'Andy Cowell']]),
  arrows: m('ARR', 'GB', 'Leafield', ['#f26a1b', '#101418', '#ffffff'], 'arrows', [[2000, 'Tom Walkinshaw']]),
  sauber: m('SAU', 'CH', 'Hinwil', ['#1b3f86', '#3fb8b0', '#ffffff'], 'hinwil', [[2000, 'Peter Sauber'], [2013, 'Monisha Kaltenborn'], [2018, 'Frédéric Vasseur']], [[2010, ['#f2f4f7', '#30363b', '#d81f33']], [2015, ['#1557b0', '#ffd800', '#ffffff']], [2018, ['#f2f4f7', '#a5152a', '#1b3f86']]]),
  'bmw-sauber': m('BMW', 'DE', 'Hinwil', ['#f5f6f7', '#1b3f86', '#d81f33'], 'hinwil', [[2006, 'Mario Theissen']]),
  'alfa-romeo': m('ALF', 'CH', 'Hinwil', ['#a5152a', '#f5f6f7', '#101418'], 'hinwil', [[2019, 'Frédéric Vasseur'], [2023, 'Alessandro Alunni Bravi']]),
  'kick-sauber': m('KSA', 'CH', 'Hinwil', ['#28c840', '#101418', '#f5f6f7'], 'hinwil', [[2024, 'Alessandro Alunni Bravi'], [2025, 'Jonathan Wheatley']]),
  jaguar: m('JAG', 'GB', 'Milton Keynes', ['#0b5a3a', '#f5f6f7', '#c9a24a'], 'miltonkeynes', [[2000, 'Neil Ressler'], [2001, 'Bobby Rahal'], [2002, 'Niki Lauda'], [2003, 'Tony Purnell']]),
  'red-bull': m('RBR', 'AT', 'Milton Keynes', ['#1b2a5e', '#e8b923', '#d81f33'], 'miltonkeynes', [[2005, 'Christian Horner']]),
  minardi: m('MIN', 'IT', 'Faenza', ['#14181b', '#ffd800', '#ffffff'], 'faenza', [[2000, 'Gabriele Rumi'], [2001, 'Paul Stoddart']]),
  'toro-rosso': m('STR', 'IT', 'Faenza', ['#1d2c6b', '#d81f33', '#c9a24a'], 'faenza', [[2006, 'Franz Tost']], [[2017, ['#1f4fc4', '#d81f33', '#c3c9cd']]]),
  alphatauri: m('ATA', 'IT', 'Faenza', ['#22304a', '#f5f6f7', '#d81f33'], 'faenza', [[2020, 'Franz Tost']]),
  rb: m('RBF', 'IT', 'Faenza', ['#1634cb', '#f5f6f7', '#d81f33'], 'faenza', [[2024, 'Laurent Mekies']]),
  'racing-bulls': m('RBS', 'IT', 'Faenza', ['#e9ecf2', '#1634cb', '#d81f33'], 'faenza', [[2025, 'Laurent Mekies']]),
  prost: m('PRO', 'FR', 'Guyancourt', ['#1a3fa8', '#f5f6f7', '#101418'], 'prost', [[2000, 'Alain Prost']]),
  toyota: m('TOY', 'JP', 'Köln', ['#f5f6f7', '#d81f33', '#101418'], 'toyota', [[2002, 'Ove Andersson'], [2004, 'Tsutomu Tomita'], [2007, 'Tadashi Yamashina']]),
  'super-aguri': m('SAG', 'JP', 'Leafield', ['#f5f6f7', '#d81f33', '#30363b'], 'superaguri', [[2006, 'Aguri Suzuki']]),
  hrt: m('HRT', 'ES', 'Madrid', ['#30363b', '#d81f33', '#c9a24a'], 'hrt', [[2010, 'Colin Kolles'], [2012, 'Luis Pérez-Sala']], [[2012, ['#f5f6f7', '#c9a24a', '#a5152a']]]),
  'lotus-racing': m('LRA', 'MY', 'Hingham', ['#0f5b35', '#ffd800', '#ffffff'], 'hingham', [[2010, 'Tony Fernandes']]),
  caterham: m('CAT', 'MY', 'Leafield', ['#0f6b3a', '#ffd800', '#ffffff'], 'hingham', [[2012, 'Tony Fernandes'], [2013, 'Cyril Abiteboul']]),
  virgin: m('VIR', 'GB', 'Dinnington', ['#14181b', '#d81f33', '#f5f6f7'], 'banbury', [[2010, 'John Booth']]),
  marussia: m('MRS', 'GB', 'Banbury', ['#a5152a', '#14181b', '#f26a1b'], 'banbury', [[2012, 'John Booth']]),
  manor: m('MNR', 'GB', 'Banbury', ['#1d4fa0', '#d81f33', '#f26a1b'], 'banbury', [[2016, 'Dave Ryan']]),
  haas: m('HAA', 'US', 'Kannapolis', ['#5b6167', '#d4002a', '#f5f6f7'], 'haas', [[2016, 'Guenther Steiner'], [2024, 'Ayao Komatsu']], [[2020, ['#e6e9eb', '#d4002a', '#14181b']]]),
  stewart: m('STE', 'GB', 'Milton Keynes', ['#f5f6f7', '#1b3f86', '#d81f33'], 'miltonkeynes', []),
};

/** Motorların göreli gücü ve dayanıklılığı: oyun tahmini. [ilk yıl, güç, dayanıklılık]; sonra `works` takımın fabrikası. */
export const ENGINE_META: Record<string, { name: string; form: [number, number, number][]; works?: string[] }> = {
  ferrari: { name: 'Ferrari', works: ['ferrari'], form: [[2000, 90, 88], [2005, 84, 86], [2006, 88, 85], [2009, 82, 84], [2014, 74, 80], [2015, 84, 82], [2018, 90, 84], [2020, 74, 82], [2022, 88, 74], [2023, 84, 84]] },
  mercedes: { name: 'Mercedes', works: ['mclaren', 'mercedes'], form: [[2000, 90, 80], [2002, 82, 76], [2005, 90, 78], [2007, 86, 86], [2009, 88, 90], [2014, 94, 88], [2018, 91, 90], [2022, 84, 90], [2024, 87, 90]] },
  bmw: { name: 'BMW', works: ['williams', 'bmw-sauber'], form: [[2000, 82, 76], [2001, 92, 74], [2004, 88, 80], [2006, 83, 82], [2009, 80, 82]] },
  honda: { name: 'Honda', works: ['bar', 'honda'], form: [[2000, 80, 72], [2004, 86, 76], [2006, 82, 76], [2008, 74, 78], [2015, 62, 56], [2017, 66, 58], [2018, 74, 72], [2019, 84, 84], [2021, 91, 88]] },
  renault: { name: 'Renault', works: ['benetton', 'renault', 'alpine'], form: [[2001, 72, 66], [2003, 78, 78], [2005, 88, 84], [2007, 82, 84], [2010, 84, 84], [2014, 72, 68], [2016, 78, 76], [2019, 80, 78], [2022, 78, 74]] },
  toyota: { name: 'Toyota', works: ['toyota'], form: [[2002, 80, 74], [2005, 82, 82], [2009, 80, 84]] },
  cosworth: { name: 'Cosworth', works: ['jaguar'], form: [[2000, 78, 72], [2004, 74, 74], [2006, 84, 72], [2010, 72, 80]] },
  'mugen-honda': { name: 'Mugen-Honda', works: ['jordan'], form: [[2000, 80, 72]] },
  supertec: { name: 'Supertec', works: ['arrows'], form: [[2000, 76, 74]] },
  playlife: { name: 'Playlife', works: ['benetton'], form: [[2000, 75, 76]] },
  petronas: { name: 'Petronas', works: ['sauber'], form: [[2000, 83, 80], [2005, 80, 82]] },
  peugeot: { name: 'Peugeot', works: ['prost'], form: [[2000, 74, 60]] },
  fondmetal: { name: 'Fondmetal', works: ['minardi'], form: [[2000, 64, 70]] },
  acer: { name: 'Acer', works: ['prost'], form: [[2001, 82, 78]] },
  asiatech: { name: 'Asiatech', works: ['arrows', 'minardi'], form: [[2001, 74, 68]] },
  european: { name: 'European', works: ['minardi'], form: [[2001, 63, 68]] },
  ford: { name: 'Ford', works: ['jordan'], form: [[2003, 72, 70]] },
  'tag-heuer': { name: 'TAG Heuer', works: ['red-bull'], form: [[2016, 80, 76]] },
  'toro-rosso': { name: 'Toro Rosso (Renault)', works: ['toro-rosso'], form: [[2017, 78, 72]] },
  'bwt-mercedes': { name: 'BWT Mercedes', works: ['racing-point'], form: [[2019, 90, 90]] },
  rbpt: { name: 'RBPT', works: ['red-bull'], form: [[2022, 90, 80]] },
  'honda-rbpt': { name: 'Honda RBPT', works: ['red-bull'], form: [[2023, 89, 90]] },
};
