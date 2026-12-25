/* AI Invest Lens — savdo raqamlari. Raqam faqat UN Comtrade'dan olinadi:
   davlat hisobot bermagan bo'lsa bo'sh, server javob bermagan bo'lsa "javob olinmadi" bo'lib qoladi, taxmin yozilmaydi. */
var LENS_YEARS = ['2021','2022','2023','2024'];
var LENS_MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;
var LENS_REQUEST_MS = 60000;
var LENS_PARALLEL = 5;
var LENS_MIN_REPORTER_SHARE = 0.6;
var LENS_AMOUNT_TOLERANCE = 0.01;

function lensHsCode(product){
  var digits = String((product && product.hs_code) || '').replace(/\D/g, '');
  return digits.length >= 6 ? digits.slice(0, 6) : (digits.length >= 4 ? digits.slice(0, 4) : (digits.length >= 2 ? digits.slice(0, 2) : ''));
}
function lensYearsOf(country){
  var source = country.y || country.year_imports || {};
  return LENS_YEARS.reduce(function(years, year){ years[year] = Number(source[year]) || 0; return years; }, {});
}
function isLensFailed(country){ return /error|rate_limited/.test(String(country.st || country.status || '')); }
function lensCode(country){ return String(country.c || country.code || '').toUpperCase(); }
function lensCountryName(code){
  var target = TARGET_COUNTRIES.find(function(item){ return item.code === code; });
  return target ? target.name : code;
}

/* Bazadagi saqlangan javob: faqat jami import, barcha davlat bor va hech biri xato bilan tugamagan */
function pickLensSnapshot(snapshots, hs){
  return (snapshots || []).filter(function(item){
    var countries = item.countries || [];
    var isWorldImport = /^importv7_exporters_/.test(String(item.id)) && /_world_/.test(String(item.id)) && /UN Comtrade/i.test(String(item.source || ''));
    return isWorldImport && String(item.hsCode) === hs && !countries.some(isLensFailed) &&
      TARGET_COUNTRIES.every(function(target){ return countries.some(function(country){ return lensCode(country) === target.code; }); });
  }).sort(function(a, b){ return String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')); })[0] || null;
}

async function requestLensCountries(hs, targets){
  var names = targets.map(function(target){ return encodeURIComponent(target.name_en); }).join('|');
  var keys = window._apiKeys || {}, key = keys.comtrade2 || keys.comtrade || '';
  var url = COMTRADE_PROXY + '?hs=' + hs + '&year=multi&source=comtrade&flow=M&countries=' + names + (key ? '&key=' + encodeURIComponent(key) : '');
  var resp = await fetch(url, { signal: AbortSignal.timeout(LENS_REQUEST_MS) });
  if(!resp.ok) throw new Error('UN Comtrade: ' + resp.status);
  return ((await resp.json()).countries || []).map(function(country){
    return { c: lensCode(country), n: country.name || '', y: lensYearsOf(country), st: country.status || 'ok', v: Number(country.volume_tons) || 0 };
  });
}
/* Javob bermagan davlatlar yana bir marta so'raladi */
async function fetchLensCountries(hs){
  var first = await requestLensCountries(hs, TARGET_COUNTRIES);
  var missing = TARGET_COUNTRIES.filter(function(target){
    var found = first.find(function(country){ return country.c === target.code; });
    return !found || isLensFailed(found);
  });
  if(!missing.length) return first;
  var again = await requestLensCountries(hs, missing).catch(function(){ return []; });
  return TARGET_COUNTRIES.map(function(target){
    var isTarget = function(country){ return country.c === target.code; };
    return again.find(isTarget) || first.find(isTarget) || { c: target.code, n: target.name_en, y: lensYearsOf({}), st: 'error', v: 0 };
  });
}

function saveLensSnapshot(product, hs, countries){
  var isPlainScope = getImportAnalysisFinderMode() === 'exporters' && getImportAnalysisSourceScopeState('comtrade').cacheKey === 'world';
  if(!isPlainScope || countries.some(isLensFailed)) return;
  saveImportSnapshot(product, hs, countries.map(function(country){
    var latest = LENS_YEARS.slice().reverse().find(function(year){ return country.y[year] > 0; });
    return { code: country.c, name: country.n, import_usd: latest ? country.y[latest] : 0, volume_tons: country.v, year_imports: country.y, status: country.st };
  }), 'UN Comtrade (real, multi-year)');
}

/* Har mahsulot kodi bo'yicha 13 davlat, 4 yil. onProgress(tayyor, jami) */
async function collectLensTrade(products, onProgress){
  if(typeof ensureCollectionLoaded === 'function') await ensureCollectionLoaded('importSnapshots');
  var byHs = {}, owners = {}, done = 0;
  products.forEach(function(product){ var hs = lensHsCode(product); if(hs && !owners[hs]) owners[hs] = product; });
  var codes = Object.keys(owners), queue = codes.slice();
  async function worker(){
    while(queue.length){
      var hs = queue.shift(), saved = pickLensSnapshot(DB.importSnapshots, hs);
      var isFresh = saved && Date.now() - new Date(saved.updatedAt || 0).getTime() < LENS_MAX_AGE_MS;
      if(isFresh) byHs[hs] = saved.countries;
      else {
        try { byHs[hs] = await fetchLensCountries(hs); saveLensSnapshot(owners[hs], hs, byHs[hs]); }
        catch(e){ console.warn('[lens] ' + hs + ':', e.message); if(saved) byHs[hs] = saved.countries; }
      }
      done++;
      if(onProgress) onProgress(done, codes.length);
    }
  }
  if(onProgress) onProgress(0, codes.length);
  await Promise.all(Array.from({ length: Math.min(LENS_PARALLEL, codes.length) }, worker));
  return { byHs: byHs, codes: codes, failed: codes.filter(function(hs){ return !byHs[hs] || byHs[hs].every(isLensFailed); }) };
}

/* 2523 va 252310 birga bo'lsa, ikkinchisi birinchisining ichida — jamiga ikki marta qo'shilmaydi */
function lensTotalCodes(codes){
  return codes.filter(function(hs){ return !codes.some(function(other){ return other !== hs && hs.indexOf(other) === 0; }); });
}
function lensCell(trade, hs, code, year){
  var country = (trade.byHs[hs] || []).find(function(item){ return lensCode(item) === code; });
  if(!country || isLensFailed(country)) return { value: 0, state: 'failed' };
  var value = lensYearsOf(country)[year];
  return { value: value, state: value > 0 ? 'ok' : 'none' };
}
function lensReporters(trade, year){
  return TARGET_COUNTRIES.filter(function(target){ return trade.codes.some(function(hs){ return lensCell(trade, hs, target.code, year).value > 0; }); });
}
/* Davlatlarning ko'pi hisobot bergan eng so'nggi yil: chala yil jami raqamni sun'iy tushirib yubormasin */
function pickLensYear(trade){
  var counts = LENS_YEARS.map(function(year){ return lensReporters(trade, year).length; }), most = Math.max.apply(null, counts);
  if(!most) return LENS_YEARS[LENS_YEARS.length - 1];
  for(var i = LENS_YEARS.length - 1; i >= 0; i--) if(counts[i] >= most * LENS_MIN_REPORTER_SHARE) return LENS_YEARS[i];
  return LENS_YEARS[LENS_YEARS.length - 1];
}
function lensCountryTotals(trade, year){
  var codes = lensTotalCodes(trade.codes);
  return TARGET_COUNTRIES.map(function(target){
    return { code: target.code, name: target.name, usd: codes.reduce(function(sum, hs){ return sum + lensCell(trade, hs, target.code, year).value; }, 0) };
  }).sort(function(a, b){ return b.usd - a.usd; });
}

/* AI'ga beriladigan qisqa ma'lumot: har raqam yonida yili va davlati bor */
function buildLensAiContext(tradeContext){
  var trade = tradeContext.trade, year = pickLensYear(trade);
  var totals = lensCountryTotals(trade, year).filter(function(item){ return item.usd > 0; });
  return {
    rawMaterial: tradeContext.rawMaterial,
    source: 'UN Comtrade',
    mainYear: year,
    thirteenCountriesTotalUsd: totals.reduce(function(sum, item){ return sum + item.usd; }, 0),
    countriesUsd: totals,
    uzbekistanTotalUsdByYear: LENS_YEARS.reduce(function(years, item){
      years[item] = lensCountryTotals(trade, item).find(function(country){ return country.code === 'UZ'; }).usd;
      return years;
    }, {}),
    countriesWithoutReport: TARGET_COUNTRIES.filter(function(target){ return !lensReporters(trade, year).includes(target); }).map(function(target){ return target.name; }),
    products: tradeContext.analyzedProducts.map(function(item){
      var years = lensYearsOf((trade.byHs[item.hsCode] || []).find(function(country){ return lensCode(country) === 'UZ'; }) || {});
      var top = TARGET_COUNTRIES.map(function(target){ return { name: target.name, usd: lensCell(trade, item.hsCode, target.code, year).value }; })
        .filter(function(country){ return country.usd > 0; }).sort(function(a, b){ return b.usd - a.usd; });
      return { name: item.productName, hs: item.hsCode, totalUsd: top.reduce(function(sum, country){ return sum + country.usd; }, 0), topCountries: top.slice(0, 4), uzbekistanUsdByYear: years };
    }).sort(function(a, b){ return b.totalUsd - a.totalUsd; })
  };
}

/* Summalar AI'ga tayyor yozuvda beriladi: o'zi yaxlitlasa, adashadi */
function lensMoney(value){
  var unit = value >= 1e9 ? [1e9, ' mlrd'] : (value >= 1e6 ? [1e6, ' mln'] : (value >= 1e3 ? [1e3, ' ming'] : [1, '']));
  return value > 0 ? '$' + (value / unit[0]).toFixed(unit[1] ? 1 : 0).replace('.', ',') + unit[1] : 'raqam yo\'q';
}
function lensPromptData(context){
  return JSON.stringify(context, function(key, value){ return typeof value === 'number' ? lensMoney(value) : value; });
}

/* Hisobotdagi dollar summalarini manba bilan solishtiradi, manbada yo'qlarini qaytaradi */
function findUnsupportedAmounts(text, context){
  var known = [];
  (function walk(value){
    if(typeof value === 'number') known.push(value);
    else if(value && typeof value === 'object') Object.keys(value).forEach(function(key){ walk(value[key]); });
  })(context);
  var units = { mlrd: 1e9, milliard: 1e9, billion: 1e9, mln: 1e6, million: 1e6, ming: 1e3 };
  var pattern = /(\$\s?)?(\d[\d\s\u00a0.,]*\d|\d)\s*(mlrd|milliard|billion|mln|million|ming)?\.?\s*(AQSh\s+dollari|dollar|USD|\$)?/gi, found = [], match;
  while((match = pattern.exec(String(text || '')))){
    if(!match[1] && !match[4]) continue;
    var unit = units[String(match[3] || '').toLowerCase()] || 1, digits = match[2].replace(/[\s\u00a0]/g, '');
    var isGrouped = /^\d{1,3}([.,]\d{3})+$/.test(digits) && unit === 1;
    var amount = (isGrouped ? Number(digits.replace(/[.,]/g, '')) : parseFloat(digits.replace(',', '.'))) * unit;
    var decimals = isGrouped ? 0 : (digits.split(/[.,]/)[1] || '').length, rounding = unit * Math.pow(10, -decimals) / 2;
    var isKnown = known.some(function(value){ return Math.abs(value - amount) <= Math.max(rounding, amount * LENS_AMOUNT_TOLERANCE); });
    if(amount && !isKnown && !found.includes(match[0].trim())) found.push(match[0].trim());
  }
  return found;
}

/* Excel varaqlari: [{ name, rows, widths }] */
function buildLensSheets(raw, products, trade, meta){
  var year = pickLensYear(trade), totalCodes = lensTotalCodes(trade.codes), totals = lensCountryTotals(trade, year);
  var grand = totals.reduce(function(sum, item){ return sum + item.usd; }, 0);
  var silent = totals.filter(function(item){ return !item.usd; }).map(function(item){ return item.name; });
  var show = function(cell){ return cell.state === 'ok' ? Math.round(cell.value) : (cell.state === 'failed' ? 'javob olinmadi' : '—'); };
  var nameOf = function(product){ return product.name_uz || product.name_en || '—'; };
  var counted = {};
  var matrix = products.map(function(product, index){
    var hs = lensHsCode(product), cells = TARGET_COUNTRIES.map(function(target){ return hs ? lensCell(trade, hs, target.code, year) : { value: 0, state: 'none' }; });
    return [index + 1, nameOf(product), hs || 'kod yo\'q'].concat(cells.map(show), [Math.round(cells.reduce(function(sum, cell){ return sum + cell.value; }, 0)) || '—']);
  });
  var history = [];
  products.forEach(function(product){
    var hs = lensHsCode(product);
    if(!hs || counted[hs]) return;
    counted[hs] = true;
    TARGET_COUNTRIES.forEach(function(target){
      history.push([hs, nameOf(product), target.name].concat(LENS_YEARS.map(function(item){ return show(lensCell(trade, hs, target.code, item)); })));
    });
  });
  var column = function(code){ return Math.round((totals.find(function(item){ return item.code === code; }) || {}).usd || 0) || '—'; };
  return [
    { name: 'Xulosa', widths: [30, 42, 42, 12, 28], rows: [
      ['Xomashyo bo\'yicha import hisoboti'], [],
      ['Xomashyo', raw.name_uz || raw.name_en || '—'], ['Bo\'lim', meta.section], ['Mahsulotlar soni', products.length], ['Davlatlar soni', TARGET_COUNTRIES.length],
      ['Asosiy yil', Number(year)], ['Jami import, $ (' + year + ')', Math.round(grand) || '—'], ['Manba', 'UN Comtrade, dunyodan jami import'], ['Hisobot sanasi', meta.date],
      [year + '-yil raqami yo\'q davlatlar', silent.join(', ') || 'yo\'q'],
      ['Belgilar', '— : davlat hisobotida raqam yo\'q; javob olinmadi: server javob bermagan'], [],
      ['#', 'Mahsulot (UZ)', 'Mahsulot (EN)', 'HS kod', 'Soha']
    ].concat(products.map(function(product, index){ return [index + 1, product.name_uz || '—', product.name_en || '—', product.hs_code || '—', product.main_sector || product.usage || '—']; })) },
    { name: 'Davlat x Mahsulot', widths: [5, 38, 10].concat(TARGET_COUNTRIES.map(function(){ return 15; }), [17]), rows: [
      ['#', 'Mahsulot', 'HS kod'].concat(TARGET_COUNTRIES.map(function(target){ return target.name; }), ['Jami, $ (' + year + ')'])
    ].concat(matrix, [['', 'JAMI (' + totalCodes.length + ' ta kod)', ''].concat(TARGET_COUNTRIES.map(function(target){ return column(target.code); }), [Math.round(grand) || '—'])]) },
    { name: 'Davlatlar reytingi', widths: [5, 25, 22, 12], rows: [['#', 'Davlat', 'Import, $ (' + year + ')', 'Ulush, %']]
      .concat(totals.map(function(item, index){ return [index + 1, item.name, Math.round(item.usd) || '—', item.usd ? Number((item.usd / grand * 100).toFixed(2)) : '—']; })) },
    { name: 'Yillar bo\'yicha', widths: [10, 38, 18, 16, 16, 16, 16], rows: [['HS kod', 'Mahsulot', 'Davlat'].concat(LENS_YEARS.map(function(item){ return item + ', $'; }))].concat(history) }
  ];
}
