/* ═══════════════════════════════════════
   PREZENTATSIYA: SAVDO SONLARI — faqat BMT savdo bazasidan (UN Comtrade).
   Taxminiy son yo'q: davlat hisobot bermagan bo'lsa, u ro'yxatga kirmaydi.
═══════════════════════════════════════ */
var TEASER_REGION = { 860: 'Uzbekistan', 398: 'Kazakhstan', 417: 'Kyrgyzstan', 762: 'Tajikistan', 795: 'Turkmenistan', 31: 'Azerbaijan', 51: 'Armenia', 268: 'Georgia', 643: 'Russia', 496: 'Mongolia', 364: 'Iran', 4: 'Afghanistan', 586: 'Pakistan' };
/* Eng katta importchilar: jahon importining asosiy qismi shu davlatlarga to'g'ri keladi */
var TEASER_WORLD = [
  { 842: 'United States', 276: 'Germany', 156: 'China', 826: 'United Kingdom', 251: 'France', 528: 'Netherlands', 392: 'Japan', 699: 'India', 380: 'Italy', 124: 'Canada' },
  { 484: 'Mexico', 410: 'South Korea', 56: 'Belgium', 724: 'Spain', 616: 'Poland', 757: 'Switzerland', 792: 'Turkey', 36: 'Australia', 40: 'Austria', 752: 'Sweden' },
  { 784: 'UAE', 682: 'Saudi Arabia', 702: 'Singapore', 704: 'Vietnam', 203: 'Czechia', 76: 'Brazil', 579: 'Norway', 208: 'Denmark', 376: 'Israel', 642: 'Romania' }
];
var TEASER_UZ = 860, TEASER_BAR_LIMIT = 7;
var TEASER_JUMP = 4, TEASER_JUMP_SHARE = .25, TEASER_JUMP_MIN = 1e6;
var TEASER_CACHE_KEY = '_teaserTrade:', TEASER_CACHE_DAYS = 14;
var TEASER_REQUEST_MS = 40000, TEASER_RETRY_PAUSE_MS = 6000;

function teaserHs(value){ return String(value || '').replace(/\D/g, '').slice(0, 6); }
function formatTeaserHs(hs){ return hs.length === 6 ? hs.slice(0, 4) + ' ' + hs.slice(4) : hs; }

function formatUsd(value){
  if(value >= 1e9) return '$' + (value / 1e9).toFixed(2) + 'bn';
  if(value >= 1e6) return '$' + (value / 1e6).toFixed(1) + 'M';
  if(value >= 1e3) return '$' + Math.round(value / 1e3) + 'K';
  return '$' + Math.round(value);
}
function groupDigits(value){ return Math.round(value).toLocaleString('en-US'); }

/* Baza bitta davlat uchun bir necha qator beradi (transport va bojxona turi bo'yicha). Jami qator eng kattasi. */
function pickTradeTotals(rows){
  return rows.reduce(function(all, r){
    var old = all[r.code];
    return !(r.value > 0) || (old && old.value >= r.value) ? all : Object.assign({}, all, { [r.code]: { value: r.value, weight: r.weight || 0 } });
  }, {});
}

/* { kod: { yil: { value, weight } } } */
function mergeTradeYears(history, recent, recentYear){
  var table = {};
  Object.keys(TEASER_REGION).forEach(function(code){ table[code] = {}; });
  history.forEach(function(country){
    var code = Number(country.reporterCode);
    if(!table[code]) return;
    var byYear = {};
    (country.products || []).filter(function(p){ return Number(p.partnerCode) === 0 && p.tradeFlow === 'Import'; })
      .forEach(function(p){ byYear[p.period] = (byYear[p.period] || []).concat({ code: code, value: Number(p.value), weight: Number(p.weight) }); });
    Object.keys(byYear).forEach(function(year){ var total = pickTradeTotals(byYear[year])[code]; if(total) table[code][year] = total; });
  });
  var totals = pickTradeTotals(recent);
  Object.keys(totals).forEach(function(code){ if(table[code]) table[code][recentYear] = totals[code]; });
  return table;
}

function median(values){
  var sorted = values.slice().sort(function(a, b){ return a - b; }), mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/* Boshqa yillariga qaraganda birdan sakragan son: ko'pincha hisobot xatosi yoki bir martalik yuk */
function isTradeJump(years, year){
  var own = years[year], others = Object.keys(years).filter(function(y){ return y !== String(year); }).map(function(y){ return years[y].value; });
  return !!own && others.length >= 2 && own.value > TEASER_JUMP_MIN && own.value > TEASER_JUMP * median(others);
}

function describeTradeYear(table, year){
  var codes = Object.keys(table).filter(function(code){ return table[code][year]; });
  var total = codes.reduce(function(sum, code){ return sum + table[code][year].value; }, 0);
  var jumps = codes.filter(function(code){ return isTradeJump(table[code], year); });
  return { year: year, codes: codes, total: total, jumps: jumps,
    isSkewed: jumps.some(function(code){ return table[code][year].value > total * TEASER_JUMP_SHARE; }) };
}

/* Eng so'nggi ishonchli yil: O'zbekiston hisobot bergan, davlatlar yetarli va son sakramagan */
function pickTradeYear(table, lastYear){
  var years = [];
  for(var y = lastYear; y > lastYear - 5; y--) years.push(describeTradeYear(table, y));
  var most = Math.max.apply(null, years.map(function(d){ return d.codes.length; }));
  return years.filter(function(d){ return table[TEASER_UZ][d.year] && d.codes.length >= Math.ceil(most * .6) && !d.isSkewed; })[0] || null;
}

function findUzSuppliers(history, year){
  var uz = history.filter(function(c){ return Number(c.reporterCode) === TEASER_UZ; })[0];
  for(var y = year; uz && y > year - 3; y--){
    var rows = (uz.products || []).filter(function(p){ return p.tradeFlow === 'Import' && Number(p.period) === y && p.value > 0; });
    var world = rows.filter(function(p){ return Number(p.partnerCode) === 0; }).reduce(function(max, p){ return Math.max(max, p.value); }, 0);
    var top = rows.filter(function(p){ return Number(p.partnerCode) !== 0; }).sort(function(a, b){ return b.value - a.value; })[0];
    if(world && top) return { year: y, name: top.partner, share: Math.round(top.value / world * 100) };
  }
  return null;
}

function buildTradeFacts(input){
  var table = mergeTradeYears(input.history, input.recent, input.lastYear), best = pickTradeYear(table, input.lastYear);
  if(!best) return null;
  var year = best.year, uz = table[TEASER_UZ][year];
  var region = best.codes.map(function(code){ return { code: Number(code), name: TEASER_REGION[code], value: table[code][year].value }; }).sort(function(a, b){ return b.value - a.value; });
  // Yillarni solishtirish uchun faqat hamma yilda hisobot bergan davlatlar olinadi
  var spans = [];
  for(var y = year - 4; y <= year; y++) if(table[TEASER_UZ][y] && !describeTradeYear(table, y).isSkewed) spans.push(y);
  var steady = Object.keys(table).filter(function(code){ return spans.every(function(y){ return table[code][y]; }); });
  var trend = spans.map(function(y){ return { year: y, uz: table[TEASER_UZ][y].value, region: steady.reduce(function(sum, code){ return sum + table[code][y].value; }, 0) }; });
  var skipped = [];
  for(var s = input.lastYear; s > year - 5; s--){
    describeTradeYear(table, s).jumps.forEach(function(code){ skipped.push({ year: s, name: TEASER_REGION[code], value: table[code][s].value, isUsed: s === year }); });
  }
  return { year: year, region: region, total: best.total, uz: Object.assign({ price: uz.weight > 0 ? uz.value / uz.weight * 1000 : 0 }, uz),
    trend: trend, steadyCount: steady.length, supplier: findUzSuppliers(input.history, year), jumps: skipped, description: input.description || '' };
}

/* ── So'rovlar ── */
async function requestTeaserJson(url){
  for(var attempt = 0; attempt < 3; attempt++){
    if(attempt) await new Promise(function(done){ setTimeout(done, TEASER_RETRY_PAUSE_MS); });
    try {
      var response = await fetch(url, { signal: AbortSignal.timeout(TEASER_REQUEST_MS) });
      var json = await response.json();
      if(response.ok && !json.error && !json.quotaExceeded) return json;
    } catch(e){ console.warn('[teaser] savdo bazasi:', e.message); }
  }
  throw new Error('BMT savdo bazasi javob bermadi. Birozdan keyin qayta urining.');
}

async function requestTradeYear(hs, year, codes){
  var params = new URLSearchParams({ reporter: codes.join(','), year: year, flow: 'M', level: '6', hs: hs });
  if(window._apiKeys && window._apiKeys.comtrade) params.set('key', window._apiKeys.comtrade);
  var json = await requestTeaserJson(TRADE_API_URL + '?' + params);
  return (json.data || []).filter(function(r){ return Number(r.partnerCode) === 0; })
    .map(function(r){ return { code: Number(r.reporterCode), value: Number(r.primaryValue), weight: Number(r.netWgt) || 0 }; });
}

/* Baza sekin va so'rovlarni cheklaydi: to'liq olingan javob shu kompyuterda eslab qolinadi */
function readTradeCache(key, now){
  try {
    var saved = JSON.parse(localStorage.getItem(TEASER_CACHE_KEY + key) || 'null');
    return saved && now - saved.at < TEASER_CACHE_DAYS * 86400000 ? saved.value : null;
  } catch(e){ return null; }
}
function keepTradeCache(key, value, now){
  try { localStorage.setItem(TEASER_CACHE_KEY + key, JSON.stringify({ at: now, value: value })); } catch(e){ console.warn('[teaser] eslab qolinmadi:', e.message); }
  return value;
}

async function loadTradeFacts(hs, now){
  var saved = readTradeCache(hs, now.getTime());
  if(saved) return saved;
  var lastYear = now.getFullYear() - 1;
  var history = (await requestTeaserJson(COMTRADE_PROXY + '?hs=' + hs)).countries || [];
  // Eng yangi yil kelmasa ham oldingi yillar rasmiy: taxmin qilinmaydi, eskiroq yil olinadi
  var recent = await requestTradeYear(hs, lastYear, Object.keys(TEASER_REGION)).catch(function(){ return null; });
  var first = history.map(function(c){ return (c.products || [])[0]; }).filter(Boolean)[0];
  var facts = buildTradeFacts({ history: history, recent: recent || [], lastYear: lastYear, description: first ? first.desc : '' });
  if(!facts) return null;
  return recent ? keepTradeCache(hs, facts, now.getTime()) : Object.assign(facts, { missingYear: lastYear });
}

/* Mintaqa bilan bir xil yil olinadi. Qaytadi: { year, checked, total, top: [{ name, value }] } */
async function loadWorldImporters(hs, year){
  var key = hs + ':' + year, saved = readTradeCache(key, Date.now()), rows = [];
  if(saved) return saved;
  for(var i = 0; i < TEASER_WORLD.length; i++) rows = rows.concat(await requestTradeYear(hs, year, Object.keys(TEASER_WORLD[i])));
  var names = Object.assign.apply(null, [{}].concat(TEASER_WORLD)), totals = pickTradeTotals(rows);
  var top = Object.keys(totals).map(function(code){ return { name: names[code], value: totals[code].value }; }).filter(function(r){ return r.name; })
    .sort(function(a, b){ return b.value - a.value; });
  return !top.length ? null : keepTradeCache(key, { year: year, checked: top.length, total: top.reduce(function(sum, r){ return sum + r.value; }, 0), top: top.slice(0, 4) }, Date.now());
}

