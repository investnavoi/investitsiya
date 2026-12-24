/* ═══════════════════════════════════════
   PREZENTATSIYA: qaysi ma'lumot qaysi yozuvga tushadi.
   Raqamlar — assets/templates/deck-en.pptx dagi elementlarning o'z tartib raqami (shape id).
   Ma'lumoti yo'q element slayddan olib tashlanadi, o'rniga son o'ylab topilmaydi.
═══════════════════════════════════════ */
var TEASER_SLOTS = {
  kpi: [[13, 14, 12], [16, 17, 15], [19, 20, 18], [22, 23, 21]],
  params: [[29, 30], [31, 32], [33, 34], [35, 36], [37, 38], [39, 40]],
  process: [[17, 16], [19, 18], [21, 20], [23, 22], [25, 24], [27, 26]],
  uses: [[29, 31, 32], [35, 36, 37], [39, 40, 41], [43, 44, 45], [47, 48, 49], [50, 51, 52]],
  demand: [[55, 56], [57, 58], [59, 60]],
  importers: [[19, 20], [22, 23], [25, 26], [28, 29]],
  rows: [[46, 47], [49, 50], [52, 53], [55, 56]],
  why: [[59, 58], [61, 60], [63, 62]],
  raw: [[15, 14], [17, 16], [19, 18], [21, 20]]
};
/* Bo'lim tasdiqlagan namunadagi gaplar (G'ozg'on koni) — faqat marmar va granit uchun */
var TEASER_STONE = {
  reserves: 'G\u2018ozg\u2018on deposit (Nurota district): ~36M m\u00b3 of marble and 108.3M m\u00b3 of granite reserves',
  grade: 'white marble; chemical grade (CaCO\u2083, whiteness, iron) to be confirmed by laboratory tests',
  offcuts: 'quarry off-cuts and sawing slurry from G\u2018ozg\u2018on processors can serve as low-cost feedstock',
  firms: '621 enterprises make non-metallic mineral products: 23% of the region\u2019s industrial firms'
};
var TEASER_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function trimNumber(value, digits){ return String(Number(value.toFixed(digits))); }
function percentChange(from, to){ var p = Math.round((to / from - 1) * 100); return (p > 0 ? '+' : '') + p + '%'; }
function splitUsd(value){ var parts = formatUsd(value).match(/^(\$[\d.]+)(.*)$/); return [parts[1], parts[2] ? ' ' + parts[2] : '']; }

function newSlide(){ return { texts: {}, remove: [], recolor: {}, source: '' }; }
/* slots: har qatorda birinchi raqamlar matn, qolganlari bezak; items: matnlar ro'yxati yoki null */
function fillSlots(slide, slots, items, textCount){
  slots.forEach(function(ids, i){
    if(!items[i]){ slide.remove = slide.remove.concat(ids); return; }
    for(var t = 0; t < textCount; t++){ if(items[i][t]) slide.texts[ids[t]] = items[i][t]; else slide.remove.push(ids[t]); }
  });
}

function stoneKind(raw){ return /marble|marmar|мрамор/i.test(raw) ? 'marble' : /granit|гранит/i.test(raw) ? 'granite' : ''; }

function composeCover(d){
  var s = newSlide(), t = d.trade, f = d.finance, kpi, params;
  s.texts[4] = ['HS ' + formatTeaserHs(d.product.hs), d.text.hsNote];
  s.texts[5] = [d.text.category, 'Navoi region, Uzbekistan  \u00b7  ' + TEASER_MONTHS[d.now.getMonth()] + ' ' + d.now.getFullYear()];
  s.texts[10] = [d.product.name, d.text.subtitle];
  if(d.text.about) s.texts[11] = [d.text.about]; else s.remove.push(11);
  if(f){
    kpi = [[['$' + trimNumber(f.inputs.capex, 2), ' M'], ['indicative investment']], [[groupDigits(f.inputs.capacity), ' ' + f.inputs.unit], ['annual output at full capacity']],
      f.irr ? [['~' + Math.round(f.irr * 100), '%'], ['project IRR, pre-tax']] : null, f.payback ? [['~' + trimNumber(f.payback, 1), ' yrs'], ['payback period']] : null].filter(Boolean);
    var holiday = taxHolidayYears(f.inputs.capex);
    params = [['$' + trimNumber(f.revenue, 1) + 'M', 'annual revenue at 100% capacity'], ['$' + trimNumber(f.ebitda, 1) + 'M', 'EBITDA at 100% capacity'], ['$' + groupPrice(f.inputs.price) + '/' + f.inputs.unit, 'average selling price'],
      [f.inputs.ramp1 + ' \u2192 100%', 'ramp-up over 3 years'], [formatUsd(t.total), 'regional imports, ' + t.year], holiday ? [holiday + ' years', 'FEZ tax holiday'] : null];
    s.texts[46] = ['Indicative estimate: ' + groupDigits(f.inputs.capacity) + ' ' + f.inputs.unit + '/yr, $' + groupPrice(f.inputs.price) + '/' + f.inputs.unit + ', variable costs ' + f.inputs.variable + '% of revenue, fixed costs $' + f.inputs.fixed +
      'M/yr, utilisation ' + f.inputs.ramp1 + '% \u2192 ' + f.inputs.ramp2 + '% \u2192 100%, 10 years, pre-tax. To be refined in a feasibility study.'];
  } else {
    var first = t.trend[0], last = t.trend[t.trend.length - 1], grew = t.trend.length > 1 && last.region > first.region;
    kpi = [[splitUsd(t.total), ['regional imports, ' + t.year]], [splitUsd(t.uz.value), ['Uzbekistan imports, ' + t.year]],
      t.uz.price ? [['$' + groupDigits(t.uz.price), ' /t'], ['average import price, Uzbekistan']] : null,
      grew ? [[percentChange(first.region, last.region).slice(0, -1), '%'], ['regional import growth, ' + first.year + '\u2013' + last.year]] : null].filter(Boolean);
    s.texts[28] = ['MARKET AND LOCATION'];
    params = [[t.region[0].name, 'largest regional importer'], t.uz.weight ? [groupDigits(t.uz.weight / 1000) + ' t', 'Uzbekistan import volume, ' + t.year] : null, t.supplier ? [t.supplier.name, 'main supplier to Uzbekistan, ' + t.supplier.year] : null,
      ['Navoi FEZ', 'proposed site'], ['until 2030', 'Free Economic Zone status'], ['1.11M', 'population of Navoi region']].filter(Boolean);
    s.texts[46] = ['Trade data: UN Comtrade, HS ' + d.product.hs + ', ' + t.year + '. Investment, capacity and returns are to be defined with the investor in a feasibility study.'];
  }
  fillSlots(s, TEASER_SLOTS.kpi, kpi, 2);
  fillSlots(s, TEASER_SLOTS.params, params.filter(Boolean).map(function(p){ return [[p[0]], [p[1]]]; }), 2);
  return s;
}

function groupPrice(value){ return value >= 1000 ? groupDigits(value) : trimNumber(value, 2); }

function composeProduct(d){
  var s = newSlide(), t = d.trade;
  s.texts[7] = [d.product.name + ', HS ' + formatTeaserHs(d.product.hs)];
  if(d.text.what) s.texts[12] = [d.text.what]; else s.remove.push(11, 10, 12);
  fillSlots(s, TEASER_SLOTS.process, d.text.process.map(function(p){ return [[p.step, p.detail ? '  ' + p.detail : '']]; }), 1);
  if(!d.text.process.length) s.remove.push(13, 14);
  if(d.text.process.length < 6) s.remove.push(15);
  fillSlots(s, TEASER_SLOTS.uses, d.text.uses.map(function(u, i){ return [['0' + (i + 1) + '  ', u.title], [u.text], u.buyers ? ['Buyers: ', u.buyers] : null]; }), 3);
  if(!d.text.uses.length) s.remove.push(30);
  var lead = t.region.filter(function(r){ return r.code !== TEASER_UZ; })[0];
  fillSlots(s, TEASER_SLOTS.demand, [
    [[formatUsd(t.uz.value)], ['Uzbekistan imports (HS ' + formatTeaserHs(d.product.hs) + '), ' + t.year]],
    lead ? [[formatUsd(lead.value)], [lead.name + ' imports, ' + t.year]] : null,
    [[formatUsd(t.total)], ['imports of ' + t.region.length + ' regional countries, ' + t.year]]
  ].filter(Boolean), 2);
  s.source = 'Source: UN Comtrade, HS ' + d.product.hs + ', imports, ' + t.year + ' (accessed ' + d.now.toLocaleDateString('en-GB') + ').';
  return s;
}

/* Manbadagi o'sish foizi boshqa davrniki bo'lishi mumkin: yillar faqat hisob mos kelsa yoziladi */
function isSameGrowth(m){
  if(!m.forecastYear) return false;
  var from = parseFloat(m.size.slice(1)), to = parseFloat(m.forecast.slice(1));
  return Math.abs((Math.pow(to / from, 1 / (m.forecastYear - m.year)) - 1) * 100 - parseFloat(m.cagr)) < .3;
}

function composeMarketColumn(s, d){
  var m = d.market, w = d.world;
  if(m){
    s.texts[12] = [m.size]; s.texts[13] = [(m.segment || 'global market') + ', ' + m.year];
    if(m.forecast){ s.texts[14] = [m.forecast]; s.texts[15] = ['forecast, ' + m.forecastYear]; } else s.remove.push(14, 15);
    if(m.cagr) s.texts[16] = [m.cagr, '  annual growth' + (isSameGrowth(m) ? ' (CAGR ' + m.year + '\u2013' + m.forecastYear + ')' : ' (CAGR)')]; else s.remove.push(16);
  } else {
    if(w && w.total){ s.texts[12] = [formatUsd(w.total)]; s.texts[13] = ['imports of ' + w.checked + ' major economies, ' + w.year]; } else s.remove.push(12, 13);
    s.texts[14] = [formatUsd(d.trade.total)]; s.texts[15] = ['regional imports, ' + d.trade.year];
    s.remove.push(16);
  }
  if(d.text.drivers) s.texts[17] = ['Growth drivers: ' + d.text.drivers.charAt(0).toLowerCase() + d.text.drivers.slice(1)]; else s.remove.push(17);
  var top = w ? w.top : [];
  if(top.length) s.texts[18] = ['Largest importers, ' + w.year]; else s.remove.push(18, 21, 24, 27);
  fillSlots(s, TEASER_SLOTS.importers, top.map(function(r){ return [[r.name], [formatUsd(r.value)]]; }), 2);
}

function composeRightColumn(s, d){
  var f = d.finance, t = d.trade;
  if(f){
    s.texts[44] = ['FINANCIAL PROJECTION (INDICATIVE), US$ MLN'];
    fillSlots(s, TEASER_SLOTS.rows, [['CAPEX', '$' + trimNumber(f.inputs.capex, 2) + 'M'], ['NPV (12%)', (f.npv < 0 ? '\u2212' : '') + '$' + trimNumber(Math.abs(f.npv), 1) + 'M'],
      ['IRR, pre-tax', f.irr ? '~' + Math.round(f.irr * 100) + '%' : 'n/a'], ['Payback', f.payback ? '~' + trimNumber(f.payback, 1) + ' yrs' : 'over 10 yrs']].map(wrapPair), 2);
    return { categories: ['Y1', 'Y2', 'Y3', 'Y4', 'Y5'], series: [{ name: 'Revenue', values: f.years.slice(0, 5).map(function(y){ return round2(y.revenue); }) }, { name: 'EBITDA', values: f.years.slice(0, 5).map(function(y){ return round2(y.ebitda); }) }] };
  }
  var first = t.trend[0], last = t.trend[t.trend.length - 1], hasTrend = t.trend.length > 1;
  s.texts[44] = ['IMPORTS BY YEAR, US$ MLN'];
  fillSlots(s, TEASER_SLOTS.rows, [
    hasTrend ? ['Region, ' + first.year + '\u2013' + last.year, percentChange(first.region, last.region)] : null,
    hasTrend ? ['Uzbekistan, ' + first.year + '\u2013' + last.year, percentChange(first.uz, last.uz)] : null,
    ['Uzbekistan share of region', Math.round(t.uz.value / t.total * 100) + '%'],
    t.supplier ? ['Main supplier to Uzbekistan', t.supplier.name + ', ' + t.supplier.share + '%'] : null
  ].filter(Boolean).map(wrapPair), 2);
  return { categories: t.trend.map(function(y){ return String(y.year); }), series: [{ name: t.steadyCount + ' countries reporting every year', values: t.trend.map(function(y){ return round2(y.region / 1e6); }) }, { name: 'Uzbekistan', values: t.trend.map(function(y){ return round2(y.uz / 1e6); }) }] };
}
/* Chetlab o'tilgan yil diagrammada jimgina yo'qolib qolmasin */
function gapNote(trend){
  var years = trend.map(function(y){ return y.year; }), missing = [];
  for(var y = years[0]; y < years[years.length - 1]; y++) if(years.indexOf(y) === -1) missing.push(y);
  return missing.length ? ' ' + missing.join(', ') + ' not shown: irregular or missing reports.' : '';
}
function wrapPair(p){ return [[p[0]], [p[1]]]; }
function round2(value){ return Math.round(value * 100) / 100; }

function composeMarket(d){
  var s = newSlide(), t = d.trade, hs = formatTeaserHs(d.product.hs);
  s.texts[7] = ['Global and regional market, ' + (d.finance ? 'indicative financial model' : 'import trends')];
  composeMarketColumn(s, d);
  s.texts[31] = ['REGIONAL IMPORTS (HS ' + hs + '), ' + t.year + ', US$ K'];
  s.texts[33] = ['Regional market summary, ' + t.year];
  s.texts[35] = [formatUsd(t.total)];
  if(t.uz.weight){ s.texts[38] = [groupDigits(t.uz.weight / 1000) + ' t']; s.texts[41] = ['$' + groupDigits(t.uz.price) + '/t']; } else s.remove.push(36, 37, 38, 39, 40, 41);
  if(t.description) s.texts[42] = ['HS ' + hs + ' covers: ' + clampWords(t.description, 125)]; else s.remove.push(42);
  var right = composeRightColumn(s, d), holiday = d.finance ? taxHolidayYears(d.finance.inputs.capex) : 0;
  fillSlots(s, TEASER_SLOTS.why, d.text.why.concat(holiday ? 'FEZ: ' + holiday + '-year tax holiday' : 'Free Economic Zone status until 2030').slice(0, 3).map(function(w){ return [[w]]; }), 1);
  s.source = 'Sources: UN Comtrade, HS ' + d.product.hs + ' (accessed ' + d.now.toLocaleDateString('en-GB') + ')' + (d.market ? '; global market: ' + d.market.publisher + ', ' + teaserHost(d.market.url) : '') + (d.finance && d.financeSource ? '; model inputs: ' + d.financeSource : '') + '.' + (d.finance ? '' : gapNote(t.trend));
  var bars = t.region.slice(0, TEASER_BAR_LIMIT).reverse();
  return { slide: s, charts: { 1: { categories: bars.map(function(r){ return r.name; }), series: [{ name: 'US$ K', values: bars.map(function(r){ return Math.round(r.value / 1e3); }) }] }, 2: right } };
}

function clampWords(text, limit){ return text.length <= limit ? text : text.slice(0, text.lastIndexOf(' ', limit)).replace(/[,;:(\s]+$/, '') + '\u2026'; }

function composeRegion(d){
  var s = newSlide(), kind = stoneKind(d.product.raw), S = TEASER_STONE;
  var own = kind === 'marble' ? [S.reserves, S.grade, S.offcuts, S.firms] : kind === 'granite' ? [S.reserves, S.firms] : [];
  var found = d.rawFacts.map(function(f){ return f.text; });
  var raw = own.concat(found).concat(!own.length && d.product.section === 'build' ? [S.firms] : []).slice(0, 4);
  if(!raw.length && d.product.raw) raw = [clampWords(d.product.raw, 60) + ': local supply, volumes and quality to be confirmed with laboratory tests'];
  fillSlots(s, TEASER_SLOTS.raw, raw.map(function(text){ return [[text]]; }), 1);
  if(!raw.length) s.remove.push(12, 13);
  if(kind) s.texts[55] = ['Navoi FEZ or G\u2018ozg\u2018on'];
  else { s.texts[30] = ['Navoi mining university trains engineers']; s.texts[55] = ['Navoi FEZ']; s.texts[57] = ['Cargo airport']; s.texts[58] = ['Navoi International']; }
  var years = d.finance ? taxHolidayYears(d.finance.inputs.capex) : 0;
  [[3, 40, 41, '$3\u20135M'], [5, 42, 43, '$5\u201315M'], [10, 44, 45, '$15M+']].forEach(function(b){
    var isOurs = b[0] === years;
    s.texts[b[2]] = [b[3] + (isOurs ? ' \u00b7 this project' : '')];
    s.recolor[b[1]] = isOurs ? ['A9834F', 'FFFFFF'] : ['B7C3D9', '13294B'];
    s.recolor[b[2]] = [null, isOurs ? 'A9834F' : '5B6577'];
  });
  s.texts[73] = ['Next step: ', d.text.next || 'visit to Navoi to see the site and agree cooperation.'];
  var c = d.contact;
  if(c.name) s.texts[74] = [c.name, c.role ? '  \u00b7  ' + c.role : '', [c.phone, c.email].filter(Boolean).join('  \u00b7  ')]; else s.remove.push(74);
  if(found.length && raw.some(function(r){ return found.indexOf(r) !== -1; })) s.source = 'Raw material data: ' + d.rawFacts.map(function(f){ return f.publisher + ' (' + teaserHost(f.url) + ')'; }).filter(function(x, i, all){ return all.indexOf(x) === i; }).join('; ') + '.';
  return s;
}

function composeTeaser(d){
  var market = composeMarket(d);
  return { slides: { 1: composeCover(d), 2: composeProduct(d), 3: market.slide, 4: composeRegion(d) }, charts: market.charts };
}
