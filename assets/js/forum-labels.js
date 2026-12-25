/* Forumlar taqvimi: davlat va soha nomlari, sana yozuvi */
var FORUM_COUNTRIES = {
  UZ:'O\'zbekiston', KZ:'Qozog\'iston', KG:'Qirg\'iziston', TJ:'Tojikiston', TM:'Turkmaniston', AZ:'Ozarbayjon', GE:'Gruziya', AM:'Armaniston', MN:'Mo\'g\'uliston', RU:'Rossiya', BY:'Belarus',
  TR:'Turkiya', AE:'BAA', SA:'Saudiya Arabistoni', QA:'Qatar', OM:'Ummon', BH:'Bahrayn', KW:'Quvayt', JO:'Iordaniya', IQ:'Iroq', LB:'Livan', IL:'Isroil', EG:'Misr', MA:'Marokash', DZ:'Jazoir', TN:'Tunis',
  ZA:'Janubiy Afrika', NG:'Nigeriya', KE:'Keniya', RW:'Ruanda', TZ:'Tanzaniya', GH:'Gana', SN:'Senegal', AO:'Angola', CD:'Kongo DR', ZM:'Zambiya', NA:'Namibiya', MZ:'Mozambik', UG:'Uganda', ET:'Efiopiya', CI:'Kot-d\'Ivuar',
  IN:'Hindiston', PK:'Pokiston', BD:'Bangladesh', LK:'Shri-Lanka', NP:'Nepal', CN:'Xitoy', HK:'Gonkong', TW:'Tayvan', JP:'Yaponiya', KR:'Janubiy Koreya', SG:'Singapur', MY:'Malayziya', TH:'Tailand', VN:'Vyetnam', KH:'Kambodja', ID:'Indoneziya', PH:'Filippin', AU:'Avstraliya', NZ:'Yangi Zelandiya', PG:'Papua-Yangi Gvineya',
  DE:'Germaniya', FR:'Fransiya', IT:'Italiya', ES:'Ispaniya', PT:'Portugaliya', GB:'Buyuk Britaniya', IE:'Irlandiya', CH:'Shveytsariya', AT:'Avstriya', NL:'Niderlandiya', BE:'Belgiya', LU:'Lyuksemburg', MC:'Monako', PL:'Polsha', CZ:'Chexiya', SK:'Slovakiya', HU:'Vengriya', RO:'Ruminiya', BG:'Bolgariya', GR:'Gretsiya', RS:'Serbiya', HR:'Xorvatiya', SI:'Sloveniya', MT:'Malta', UA:'Ukraina',
  FI:'Finlandiya', SE:'Shvetsiya', NO:'Norvegiya', DK:'Daniya', IS:'Islandiya', EE:'Estoniya', LV:'Latviya', LT:'Litva',
  US:'AQSh', CA:'Kanada', MX:'Meksika', BR:'Braziliya', AR:'Argentina', CL:'Chili', PE:'Peru', CO:'Kolumbiya', EC:'Ekvador', BO:'Boliviya', PY:'Paragvay', UY:'Urugvay', PA:'Panama', CR:'Kosta-Rika', KN:'Sent-Kits va Nevis'
};
var FORUM_SECTORS = {
  invest:'Investitsiya', economy:'Iqtisodiyot', mining:'Konchilik va tosh', build:'Qurilish', energy:'Energetika', chem:'Kimyo va plastmassa', industry:'Sanoat', agro:'Qishloq xo\'jaligi',
  textile:'To\'qimachilik', tech:'Texnologiya', trade:'Savdo', transport:'Transport', food:'Oziq-ovqat', health:'Tibbiyot', tourism:'Turizm'
};
var FORUM_MONTHS = {
  uz:['yanvar','fevral','mart','aprel','may','iyun','iyul','avgust','sentyabr','oktyabr','noyabr','dekabr'],
  ru:['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'],
  en:['January','February','March','April','May','June','July','August','September','October','November','December']
};
function getForumMonths(){ return FORUM_MONTHS[typeof currentLang === 'string' && FORUM_MONTHS[currentLang] ? currentLang : 'uz']; }
function forumCountryName(code){
  if(!code || typeof currentLang !== 'string' || currentLang === 'uz') return FORUM_COUNTRIES[code] || code;
  return new Intl.DisplayNames([currentLang], { type: 'region' }).of(code) || code;
}
/* "KZ" → 🇰🇿 */
function forumFlag(code){ return String.fromCodePoint.apply(null, code.split('').map(function(letter){ return 127397 + letter.charCodeAt(0); })); }
/* "16–19 iyun 2027", "31 avgust – 3 sentyabr 2027" */
function formatForumDates(start, end){
  var months = getForumMonths(), a = start.split('-').map(Number), b = end.split('-').map(Number);
  if(start === end) return a[2] + ' ' + months[a[1] - 1] + ' ' + a[0];
  if(a[1] === b[1] && a[0] === b[0]) return a[2] + '–' + b[2] + ' ' + months[a[1] - 1] + ' ' + a[0];
  return a[2] + ' ' + months[a[1] - 1] + (a[0] === b[0] ? '' : ' ' + a[0]) + ' – ' + b[2] + ' ' + months[b[1] - 1] + ' ' + b[0];
}
