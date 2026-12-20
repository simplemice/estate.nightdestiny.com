// Lightweight i18n for the static build. Zero dependencies.
// Layout of /locales:
//   <lang>/ui.json              interface strings ("key": "text with {vars}" or plural arrays)
//   <lang>/terms/*.json         English -> translation dictionaries for repeated content phrases (facilities, captions, places...)
//   <lang>/projects/<slug>.json per-project text overlay (description, shortDescription, seoTitle, ...)
//   <lang>/properties/<rent|sale>/<slug>.json  per-listing text overlay
// English is the source language: /content/*.json stay English; other languages only add text.
import fs from 'node:fs';
import path from 'node:path';

export const LANGS = ['en', 'ru', 'zh'];
export const DEFAULT_LANG = 'en';
export const LANG_META = {
  en: { code: 'EN', name: 'English', htmlLang: 'en', hreflang: 'en', ogLocale: 'en_US', prefix: '', intl: 'en-US', flag: 'gb' },
  ru: { code: 'RU', name: 'Русский', htmlLang: 'ru', hreflang: 'ru', ogLocale: 'ru_RU', prefix: '/ru', intl: 'ru-RU', flag: 'ru' },
  zh: { code: '中文', name: '简体中文', htmlLang: 'zh-Hans', hreflang: 'zh-Hans', ogLocale: 'zh_CN', prefix: '/zh', intl: 'zh-CN', flag: 'cn' },
};

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const readDirJson = (dir) => {
  const out = {};
  if (!fs.existsSync(dir)) return out;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) out[f.replace(/\.json$/, '')] = readJson(path.join(dir, f));
  return out;
};

/* ---------- plural rules ---------- */
const pluralIdx = {
  en: (n) => (n === 1 ? 0 : 1),
  ru: (n) => { const a = Math.abs(n) % 100, b = a % 10; if (a > 10 && a < 20) return 2; if (b > 1 && b < 5) return 1; return b === 1 ? 0 : 2; },
  zh: () => 0,
};

/* ---------- Russian pattern translators (for repeated structured strings) ---------- */
const bedWord = (n) => { const a = n % 100, b = n % 10; return a > 10 && a < 20 ? 'спален' : b === 1 ? 'спальня' : b > 1 && b < 5 ? 'спальни' : 'спален'; };

const DIST_RULES = [
  [/\(sources differ\)/g, '(данные источников расходятся)'],
  [/\(description\) \/ \(FAQ\)/g, '(описание) / (FAQ)'],
  [/\(description\)/g, '(описание)'],
  [/\bper one portal\b/g, 'по данным одного из порталов'],
  [/\bper developer presentation\b/g, 'по презентации застройщика'],
  [/\(Aster of Asia listing\)/g, '(объявление Aster of Asia)'],
  [/\(Aster of Asia text\)/g, '(текст Aster of Asia)'],
  [/\bNearby \(no distance published\)/g, 'Рядом (расстояние не указано)'],
  [/\bNear, within Laguna Phuket\b/g, 'Рядом, в пределах Laguna Phuket'],
  [/\bBeachfront \(Laguna Phuket\)/g, 'На первой линии (Laguna Phuket)'],
  [/\bshort walk\b/g, 'недалеко, пешком'],
  [/\bwalking distance\b/g, 'в пешей доступности'],
  [/\bnext door\b/g, 'по соседству'],
  [/\bBeachfront\b/g, 'На первой линии'],
  [/\bNear\b/g, 'Рядом'],
  [/\bwithin\b/g, 'в пределах'],
  [/\bstraight-line\b/g, 'по прямой'],
  [/\bby car\b/g, 'на машине'],
  [/\b(\d+(?:[.,]\d+)?) ?(?:min|minutes?) walk\b/g, '$1 мин пешком'],
  [/\bwalk\b/g, 'пешком'],
  [/\bnorth\b/g, 'к северу'],
  [/\bsouth\b/g, 'к югу'],
  [/\babout\b/g, 'около'],
  [/\bvs\b/g, 'против'],
  [/\bhours?\b/g, 'ч'],
  [/\bminutes?\b/g, 'мин'],
  [/\bmin\b/g, 'мин'],
  [/(\d)\.(\d)/g, '$1,$2'],
  [/\bkm\b/g, 'км'],
  [/(\d) ?m\b/g, '$1 м'],
  [/(\d)-(\d)/g, '$1–$2'],
];
const ruDist = (s) => DIST_RULES.reduce((r, [re, to]) => r.replace(re, to), s);

const UNIT_WORDS = [
  [/\bExtra Large\b/g, 'очень большая'], [/\bSmall\b/g, 'малая'], [/\bMedium\b/g, 'средняя'], [/\bLarge\b/g, 'большая'], [/\bShop\b/g, 'торговое помещение'],
  [/\bPool Villa\b/gi, 'вилла с бассейном'], [/\bVilla\b/gi, 'вилла'], [/\bTownhouse\b/gi, 'таунхаус'], [/\bDuplex\b/gi, 'дуплекс'],
  [/\bPenthouse\b/gi, 'пентхаус'], [/\bStudio\b/gi, 'студия'], [/\bMulti-Flex House\b/gi, 'дом Multi-Flex'], [/\bpool access\b/gi, 'с доступом к бассейну'],
  [/\bgarden\/pool view\b/gi, 'вид на сад и бассейн'], [/\bmountain view\b/gi, 'вид на горы'], [/\bgarden view\b/gi, 'вид на сад'], [/\bpool view\b/gi, 'вид на бассейн'],
  [/\bprivate pool\b/gi, 'с частным бассейном'], [/\bcourtyard-facing\b/gi, 'окна во двор'], [/\bwith garden access\b/gi, 'с выходом в сад'],
  [/\bground floor\b/gi, 'первый этаж'], [/\bfloor (\d+)\b/gi, '$1 этаж'], [/\blarge plot\b/gi, 'большой участок'], [/\bWaterfront\b/gi, 'у воды'],
  [/\bLuxury\b/gi, 'люкс'], [/\bSuper Luxury\b/gi, 'супер-люкс'], [/\bStandard\b/gi, 'стандарт'], [/\bDeluxe\b/gi, 'делюкс'], [/\bTypical\b/gi, 'типовая'],
  [/\blisted as 4 beds\b/gi, 'указана как 4 спальни'], [/\blisting\b/gi, 'объявление'],
  [/\boffice space\b/gi, 'с рабочим кабинетом'], [/\bportal listing\b/gi, 'объявление на портале'], [/\bBuilding\b/gi, 'корпус'], [/\bZone\b/gi, 'зона'],
  [/\b2-storey townhouse\b/gi, '2-этажный таунхаус'], [/\blikely a larger\/penthouse unit\b/gi, 'вероятно, более крупный юнит или пентхаус'],
  [/\bunit (\d+)\b/gi, '№ $1'], [/\bType ([A-Z]\d?)\b/g, 'тип $1'], [/\bPlus\b/g, 'Plus'], [/\bUnit (\d+)\b/g, 'Юнит № $1'], [/\bChapter\b/g, 'Chapter'],
];
function ruUnit(s) {
  let r = s, beds = '';
  r = r.replace(/\b(\d)\s?(?:BR|bedrooms?)\b/i, (_, n) => { beds = `${n} ${bedWord(+n)}`; return ''; });
  if (!beds && /^(\d)B$/.test(s)) return s; // unit codes such as 2B stay as they are
  UNIT_WORDS.forEach(([re, to]) => { r = r.replace(re, to); });
  r = r.replace(/\s+/g, ' ').replace(/\s+,/g, ',').trim().replace(/^[,/ ]+|[,/ ]+$/g, '');
  const type = (r.match(/(?:^|\s)(тип [A-Z]\d?)/) || [])[1];
  if (type && beds) r = r.replace(type, '').replace(/\s+/g, ' ').trim();
  const rest = r.replace(/\(\s*\)/g, '').trim();
  let out = beds ? (rest ? (rest.startsWith('(') ? `${beds} ${rest}` : `${beds}, ${rest}`) : beds) : rest;
  if (type && beds) out += ` (${type})`;
  out = out || s;
  return out.charAt(0).toUpperCase() + out.slice(1);
}

const MONTHS = { Jan: 'январь', Feb: 'февраль', Mar: 'март', Apr: 'апрель', May: 'май', Jun: 'июнь', Jul: 'июль', Aug: 'август', Sep: 'сентябрь', Oct: 'октябрь', Nov: 'ноябрь', Dec: 'декабрь' };
const FURN = { 'fully furnished': 'полностью с мебелью', 'partly furnished': 'частично с мебелью', unfurnished: 'без мебели' };
const ruPl = (n, f) => { const a = n % 100, b = n % 10; return a > 10 && a < 20 ? f[2] : b === 1 ? f[0] : b > 1 && b < 5 ? f[1] : f[2]; };
// Generic caption patterns ("<Project> photo 3", "Brochure page 14").
const PATTERNS = [
  [/^Floor plan(?: (\d+))?$/, (m) => `Поэтажный план${m[1] ? ` ${m[1]}` : ''}`],
  // Floor and site plan captions.
  [/^Site plan$/, () => 'Генеральный план'],
  [/^Site plan, rooftop$/, () => 'Генеральный план, крыша'],
  [/^Site plan, floor (\d+)$/, (m) => `Генеральный план, ${m[1]} этаж`],
  [/^Site plan, floors (\d+)-(\d+)$/, (m) => `Генеральный план, этажи ${m[1]}–${m[2]}`],
  [/^Building (.+), floor (\d+)$/, (m) => `Корпус ${m[1]}, ${m[2]} этаж`],
  [/^Layout: (.+)$/, (m) => `Планировка: ${ruUnit(m[1])}`],
  // Nearby places taken from OpenStreetMap: generic place words are translated, the proper name is kept.
  [/^(.+?) (?:International )?Hospital(?: (.+))?$/, (m) => `Больница ${m[1]}${m[2] ? ' ' + m[2] : ''}`],
  [/^Hospital (.+)$/, (m) => `Больница ${m[1]}`],
  [/^(.+?) Kindergarten(?: (.+))?$/, (m) => `Детский сад ${m[1]}${m[2] ? ' ' + m[2] : ''}`],
  [/^Kindergarten (.+)$/, (m) => `Детский сад ${m[1]}`],
  [/^(.+?) Nursery(?: (.+))?$/, (m) => `Детский сад ${m[1]}${m[2] ? ' ' + m[2] : ''}`],
  [/^(.+?) International School(?:,? (.+))?$/, (m) => `Международная школа ${m[1]}${m[2] ? ' ' + m[2] : ''}`],
  [/^International School (.+)$/, (m) => `Международная школа ${m[1]}`],
  [/^(.+?) School(?: (.+))?$/, (m) => `Школа ${m[1]}${m[2] ? ' ' + m[2] : ''}`],
  [/^School (.+)$/, (m) => `Школа ${m[1]}`],
  [/^(.+?) (?:College|Academy)$/, (m) => `${m[1]} ${/College/.test(m.input) ? 'колледж' : 'академия'}`],
  [/^(.+?) Beach$/, (m) => `Пляж ${m[1]}`],
  [/^Beach (.+)$/, (m) => `Пляж ${m[1]}`],
  [/^(.+?) Market(?: (.+))?$/, (m) => `Рынок ${m[1]}${m[2] ? ' ' + m[2] : ''}`],
  [/^(Tesco Lotus|Lotus'?s|Big C|Makro|Central|Robinson|Tops|Villa Market|Home Pro|Boat Avenue|Porto de Phuket|Jungceylon|7-Eleven|Super Cheap|Familymart)\b.*$/i, (m) => m[0]],
  [/^(.+?) (?:photo|gallery(?: image)?) (\d+)$/, (m) => `${m[1]}, фото ${m[2]}`],
  [/^(.+?) gallery (\d+)$/, (m) => `${m[1]}, фото ${m[2]}`],
  [/^Brochure page (\d+)(?: \(unverified content; may include text\))?$/, (m) => `Страница брошюры ${m[1]}${/unverified/.test(m.input) ? ' (содержание не проверено, возможен текст)' : ''}`],
  [/^Exterior (\d+)$/, (m) => `Фасад ${m[1]}`],
  [/^([A-Z][a-z]{2}) (\d{4})$/, (m) => `${MONTHS[m[1]] || m[1]} ${m[2]}`],
  [/^(\d+) units advertised$/, (m) => `в объявлениях: ${m[1]}`],
  [/^(\d+) units$/, (m) => `${m[1]} ${ruPl(+m[1], ['юнит', 'юнита', 'юнитов'])}`],
  [/^Parking ratio (\d+)% of units$/, (m) => `Парковка: ${m[1]}% от числа юнитов`],
  [/^Varies by unit: (.+)$/, (m) => `Зависит от юнита: ${m[1].split(', ').map((x) => FURN[x] || x).join(', ')}`],
  [/^(\d+) buildings, (\d+) storeys each$/, (m) => `${m[1]} ${ruPl(+m[1], ['корпус', 'корпуса', 'корпусов'])} по ${m[2]} ${ruPl(+m[2], ['этаж', 'этажа', 'этажей'])}`],
  [/^Bedroom (\d+)$/, (m) => `Спальня ${m[1]}`],
  [/^Living (\d+)$/, (m) => `Гостиная ${m[1]}`],
  [/^Aerial view (\d+)$/, (m) => `Вид с высоты птичьего полёта ${m[1]}`],
];
const QUARTER = /^Q([1-4]) (\d{4})(.*)$/;
function ruQuarter(s) {
  const m = s.match(QUARTER);
  if (!m) return null;
  return `${m[1]} кв. ${m[2]}${m[3].replace('(advertised, not confirmed by developer)', '(по рекламным данным, застройщиком не подтверждено)')}`;
}

/* ---------- Chinese (Simplified) pattern translators ---------- */
const ZH_DIST_RULES = [
  [/\(sources differ\)/g, '（各来源数据不一）'],
  [/\s*\(agent figure\)/g, '（中介数据）'],
  [/\(description\) \/ \(FAQ\)/g, '（描述）/（常见问题）'],
  [/\(description\)/g, '（描述）'],
  [/\bper one portal\b/g, '（据某房产门户网站）'],
  [/\bper developer presentation\b/g, '（据开发商介绍资料）'],
  [/\(Aster of Asia listing\)/g, '（Aster of Asia 房源信息）'],
  [/\(Aster of Asia text\)/g, '（Aster of Asia 介绍）'],
  [/\bNearby \(no distance published\)/g, '附近（未公布距离）'],
  [/\bNear, within Laguna Phuket\b/g, '附近，位于 Laguna Phuket 区内'],
  [/\bBeachfront \(Laguna Phuket\)/g, '海滨第一排（Laguna Phuket）'],
  [/\bshort walk\b/g, '步行即达'],
  [/\bwalking distance\b/g, '步行可达'],
  [/\bnext door\b/g, '紧邻'],
  [/\bBeachfront\b/g, '海滨第一排'],
  [/\bNear\b/g, '附近'],
  [/\bwithin\b/g, '以内'],
  [/\bstraight-line\b/g, '直线距离'],
  [/\bby car\b/g, '车程'],
  [/\b(\d+(?:\.\d+)?) ?(?:min|minutes?) walk\b/g, '步行 $1 分钟'],
  [/\bwalk\b/g, '步行'],
  [/\bnorth\b/g, '以北'],
  [/\bsouth\b/g, '以南'],
  [/\babout\b/g, '约'],
  [/\bvs\b/g, '对比'],
  [/\bhours?\b/g, '小时'],
  [/\bminutes?\b/g, '分钟'],
  [/\bmin\b/g, '分钟'],
  [/\bkm\b/g, '公里'],
  [/(\d) ?m\b/g, '$1 米'],
  [/(\d)-(\d)/g, '$1–$2'],
];
const zhDist = (s) => ZH_DIST_RULES.reduce((r, [re, to]) => r.replace(re, to), s);
const ZH_UNIT_WORDS = [
  [/\bExtra Large\b/g, '超大户型'], [/\bSmall\b/g, '小户型'], [/\bMedium\b/g, '中户型'], [/\bLarge\b/g, '大户型'], [/\bShop\b/g, '商铺'],
  [/\bPool Villa\b/gi, '泳池别墅'], [/\bVilla\b/gi, '别墅'], [/\bTownhouse\b/gi, '联排别墅'], [/\bDuplex\b/gi, '复式'],
  [/\bPenthouse\b/gi, '顶层公寓'], [/\bStudio\b/gi, '开间'], [/\bMulti-Flex House\b/gi, 'Multi-Flex 住宅'], [/\bpool access\b/gi, '直通泳池'],
  [/\bgarden\/pool view\b/gi, '花园/泳池景观'], [/\bmountain view\b/gi, '山景'], [/\bgarden view\b/gi, '花园景观'], [/\bpool view\b/gi, '泳池景观'], [/\bsea view\b/gi, '海景'],
  [/\bprivate pool\b/gi, '私人泳池'], [/\bcourtyard-facing\b/gi, '朝向庭院'], [/\bwith garden access\b/gi, '可直通花园'],
  [/\bground floor\b/gi, '首层'], [/\bfloor (\d+)\b/gi, '$1 层'], [/\blarge plot\b/gi, '大地块'], [/\bWaterfront\b/gi, '临水'],
  [/\bSuper Luxury\b/gi, '超豪华'], [/\bLuxury\b/gi, '豪华'], [/\bStandard\b/gi, '标准'], [/\bDeluxe\b/gi, '豪华'], [/\bTypical\b/gi, '标准户型'],
  [/\blisted as 4 beds\b/gi, '房源标注为 4 卧'], [/\bportal listing\b/gi, '门户网站房源'], [/\blisting\b/gi, '房源'],
  [/\boffice space\b/gi, '含办公空间'], [/\bBuilding\b/gi, '楼栋'], [/\bZone\b/gi, '区'],
  [/\b2-storey townhouse\b/gi, '两层联排别墅'], [/\blikely a larger\/penthouse unit\b/gi, '可能为较大户型或顶层公寓'],
  [/\bunit (\d+)\b/gi, '$1 号单位'], [/\bType ([A-Z]\d?)\b/g, '$1 户型'], [/\bUnit (\d+)\b/g, '$1 号单位'],
];
function zhUnit(s) {
  let r = s, beds = '';
  r = r.replace(/\b(\d)\s?(?:BR|bedrooms?|bed)\b/i, (_, n) => { beds = `${n} 卧室`; return ''; });
  if (!beds && /^(\d)B$/.test(s)) return s; // unit codes such as 2B stay as they are
  ZH_UNIT_WORDS.forEach(([re, to]) => { r = r.replace(re, to); });
  r = r.replace(/\s+/g, ' ').replace(/\s+,/g, ',').trim().replace(/^[,/ ]+|[,/ ]+$/g, '').replace(/,\s*/g, '，');
  const rest = r.replace(/\(\s*\)/g, '').trim();
  const out = beds ? (rest ? (rest.startsWith('(') ? `${beds} ${rest}` : `${beds}，${rest}`) : beds) : rest;
  return out || s;
}
const ZH_MONTH = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
const ZH_FURN = { 'fully furnished': '全装修带家具', 'partly furnished': '部分家具', unfurnished: '不带家具' };
// Nearby places from OpenStreetMap: the proper name stays in English, the generic word is translated.
const ZH_PATTERNS = [
  [/^Floor plan(?: (\d+))?$/, (m) => `楼层平面图${m[1] ? ` ${m[1]}` : ''}`],
  // Floor and site plan captions.
  [/^Site plan$/, () => '总平面图'],
  [/^Site plan, rooftop$/, () => '总平面图，屋顶'],
  [/^Site plan, floor (\d+)$/, (m) => `总平面图，${m[1]} 层`],
  [/^Site plan, floors (\d+)-(\d+)$/, (m) => `总平面图，${m[1]}-${m[2]} 层`],
  [/^Building (.+), floor (\d+)$/, (m) => `${m[1]} 栋，${m[2]} 层`],
  [/^Layout: (.+)$/, (m) => `户型图：${zhUnit(m[1])}`],
  // Fallback only (explicit names live in locales/zh/terms/places.json): keep the full proper name, add the place type in Chinese.
  [/^.*\b(?:International )?Hospital\b.*$/, (m) => `${m[0]}（医院）`],
  [/^.*\b(?:Kindergarten|Nursery)\b.*$/, (m) => `${m[0]}（幼儿园）`],
  [/^.*\bInternational School\b.*$/, (m) => `${m[0]}（国际学校）`],
  [/^.*\bSchool\b.*$/, (m) => `${m[0]}（学校）`],
  [/^.*\b(?:College|Academy)$/, (m) => `${m[0]}（学院）`],
  [/^(.+?) Beach$/, (m) => `${m[1]} 海滩`],
  [/^.*\bMarket\b.*$/, (m) => `${m[0]}（市场）`],
  [/^(Tesco Lotus|Lotus'?s|Big C|Makro|Central|Robinson|Tops|Villa Market|Home Pro|Boat Avenue|Porto de Phuket|Jungceylon|7-Eleven|Super Cheap|Familymart)\b.*$/i, (m) => m[0]],
  [/^(.+?) (?:photo|gallery(?: image)?) (\d+)$/, (m) => `${m[1]} 图片 ${m[2]}`],
  [/^(.+?) gallery (\d+)$/, (m) => `${m[1]} 图片 ${m[2]}`],
  [/^Brochure page (\d+)(?: \(unverified content; may include text\))?$/, (m) => `宣传册第 ${m[1]} 页${/unverified/.test(m.input) ? '（内容未经核实，可能含文字）' : ''}`],
  [/^Exterior (\d+)$/, (m) => `外观 ${m[1]}`],
  [/^([A-Z][a-z]{2}) (\d{4})$/, (m) => (ZH_MONTH[m[1]] ? `${m[2]}年${ZH_MONTH[m[1]]}月` : m[0])],
  [/^(\d{4})$/, (m) => `${m[1]}年`],
  [/^(\d+) units advertised$/, (m) => `广告在售 ${m[1]} 套`],
  [/^(\d+) units$/, (m) => `${m[1]} 套`],
  [/^Parking ratio (\d+)% of units$/, (m) => `车位配比：单位数的 ${m[1]}%`],
  [/^Varies by unit: (.+)$/, (m) => `因单位而异：${m[1].split(', ').map((x) => ZH_FURN[x] || x).join('、')}`],
  [/^(\d+) buildings, (\d+) storeys each$/, (m) => `${m[1]} 栋楼，每栋 ${m[2]} 层`],
  [/^Bedroom (\d+)$/, (m) => `卧室 ${m[1]}`],
  [/^Living (\d+)$/, (m) => `客厅 ${m[1]}`],
  [/^Aerial view (\d+)$/, (m) => `航拍图 ${m[1]}`],
];
function zhQuarter(s) {
  const m = s.match(QUARTER);
  if (!m) return null;
  return `${m[2]}年第${m[1]}季度${m[3].replace('(advertised, not confirmed by developer)', '（广告信息，开发商未确认）').replace(/\s*\(agent figure\)/, '（中介数据）').replace(/\s*\(portal\)/, '（门户网站数据）').replace(/\s*\(sources differ\)/, '（各来源不一）')}`;
}
const LANG_FN = {
  ru: { dist: (s) => ruDist(s), unit: (s) => ruUnit(s), quarter: (s) => ruQuarter(s), patterns: PATTERNS, sqm: 'м²' },
  zh: { dist: zhDist, unit: zhUnit, quarter: zhQuarter, patterns: ZH_PATTERNS, sqm: '平方米' },
};

/* ---------- loader ---------- */
export function loadLanguage(ROOT, lang) {
  const base = path.join(ROOT, 'locales', lang);
  const ui = fs.existsSync(path.join(base, 'ui.json')) ? readJson(path.join(base, 'ui.json')) : {};
  const terms = {};
  Object.values(readDirJson(path.join(base, 'terms'))).forEach((d) => Object.assign(terms, d));
  const termsLc = new Map(Object.entries(terms).map(([k, v]) => [k.toLowerCase(), v]));
  const over = { projects: readDirJson(path.join(base, 'projects')), rent: readDirJson(path.join(base, 'properties/rent')), sale: readDirJson(path.join(base, 'properties/sale')), locations: readDirJson(path.join(base, 'locations')), guides: readDirJson(path.join(base, 'guides')) };
  const missing = new Map(); // English string -> where it was needed
  const meta = LANG_META[lang];
  const isEn = lang === 'en';
  const F = LANG_FN[lang] || LANG_FN.ru;

  const fmtNum = (n) => new Intl.NumberFormat(meta.intl).format(n);
  const L = {
    lang, meta, ui, terms, over, missing,
    t(key, vars = {}) {
      let v = ui[key];
      if (v === undefined) throw new Error(`i18n: missing UI key "${key}" for ${lang}`);
      if (Array.isArray(v)) v = v[Math.min(pluralIdx[lang](vars.n ?? 0), v.length - 1)];
      return String(v).replace(/\{(\w+)\}/g, (_, k) => (vars[k] === undefined ? `{${k}}` : vars[k]));
    },
    has: (key) => ui[key] !== undefined,
    fmtNum,
    // Translate a content phrase (English source) via dictionary, then patterns; falls back to the English text and records it.
    tx(s, where = '') {
      if (isEn || s === undefined || s === null || s === '') return s;
      const str = String(s);
      if (terms[str] !== undefined) return /^[A-Z]/.test(str) ? terms[str].charAt(0).toUpperCase() + terms[str].slice(1) : terms[str];
      const lc = termsLc.get(str.toLowerCase());
      if (lc !== undefined) return /^[A-ZА-Я]/.test(str) ? lc.charAt(0).toUpperCase() + lc.slice(1) : lc;
      const q = F.quarter(str);
      if (q) return q;
      for (const [re, fn] of F.patterns) { const m = str.match(re); if (m) return fn(m); }
      if (!/[A-Za-z]{2,}/.test(str)) return str; // numbers only
      missing.set(str, where);
      return str;
    },
    dist(s) { if (isEn || !s) return s; return terms[s] !== undefined ? terms[s] : F.dist(String(s)); },
    unit(s) { if (isEn || !s) return s; return terms[s] !== undefined ? terms[s] : F.unit(String(s)); },
    sqm: (v) => `${v} ${isEn ? 'sqm' : F.sqm}`,
    money(v, cur = 'THB') {
      const n = Number(v);
      if (isEn || lang === 'zh') return cur === 'THB' ? `฿${fmtNum(n)}` : cur === 'USD' ? `$${fmtNum(n)}` : `${fmtNum(n)} ${cur}`;
      return `${fmtNum(n)} ${cur === 'THB' ? '฿' : cur === 'USD' ? '$' : cur}`;
    },
    date(d) {
      if (!d || isNaN(Date.parse(d))) return '';
      if (isEn) return new Date(d).toISOString().slice(0, 10);
      return new Intl.DateTimeFormat(meta.intl, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(d));
    },
    plural: (n, forms) => forms[Math.min(pluralIdx[lang](n), forms.length - 1)],
  };
  return L;
}
