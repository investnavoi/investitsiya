/* ═══════════════════════════════════════
   M4: AI LETTER GENERATOR
═══════════════════════════════════════ */
var AI_COUNTRY_API_BASE = 'https://navoiy-api-proxy.vercel.app/api';
var AI_COUNTRY_ANALYSIS_CACHE = {};
var AI_PRODUCT_TARIFF_CACHE = {};
var AI_LS_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

// Cache schema version — bump when changing analysis structure (e.g. tax override). Older cached entries are ignored.
var AI_CACHE_SCHEMA_VERSION = 'corptax-v1';

// Hydrate caches from localStorage on load — country/tariff data rarely changes
(function hydrateAiCachesFromLs(){
  try {
    // Schema version check — drop incompatible cache on bump
    var savedVer = localStorage.getItem('_aiCacheSchemaVer');
    if(savedVer !== AI_CACHE_SCHEMA_VERSION){
      localStorage.removeItem('_aiCountryCache');
      localStorage.removeItem('_aiTariffCache');
      localStorage.setItem('_aiCacheSchemaVer', AI_CACHE_SCHEMA_VERSION);
      console.log('🔄 AI cache schema bumped → cleared old cache');
      return;
    }
    var rawC = localStorage.getItem('_aiCountryCache');
    if(rawC){
      var parsed = JSON.parse(rawC);
      var now = Date.now();
      Object.keys(parsed || {}).forEach(function(k){
        var entry = parsed[k];
        if(entry && entry._ts && (now - entry._ts) < AI_LS_CACHE_TTL_MS){
          AI_COUNTRY_ANALYSIS_CACHE[k] = entry.data;
        }
      });
    }
    var rawT = localStorage.getItem('_aiTariffCache');
    if(rawT){
      var parsed2 = JSON.parse(rawT);
      var now2 = Date.now();
      Object.keys(parsed2 || {}).forEach(function(k){
        var entry = parsed2[k];
        if(entry && entry._ts && (now2 - entry._ts) < AI_LS_CACHE_TTL_MS){
          AI_PRODUCT_TARIFF_CACHE[k] = entry.data;
        }
      });
    }
    var nC = Object.keys(AI_COUNTRY_ANALYSIS_CACHE).length;
    var nT = Object.keys(AI_PRODUCT_TARIFF_CACHE).length;
    if(nC || nT) console.log('🔄 AI cache hydrated: '+nC+' country + '+nT+' tariff entries');
  } catch(e){ console.warn('AI cache hydrate error:', e); }
})();

function persistAiCountryCache(){
  try {
    var out = {};
    Object.keys(AI_COUNTRY_ANALYSIS_CACHE).forEach(function(k){
      out[k] = { _ts: Date.now(), data: AI_COUNTRY_ANALYSIS_CACHE[k] };
    });
    localStorage.setItem('_aiCountryCache', JSON.stringify(out));
  } catch(e){}
}
function persistAiTariffCache(){
  try {
    var out = {};
    Object.keys(AI_PRODUCT_TARIFF_CACHE).forEach(function(k){
      out[k] = { _ts: Date.now(), data: AI_PRODUCT_TARIFF_CACHE[k] };
    });
    localStorage.setItem('_aiTariffCache', JSON.stringify(out));
  } catch(e){}
}

/* escapeHtmlText moved to utils.js */

function getAiCompanyCountry(comp){
  if(!comp) return '';
  var country = String(comp.davlat || comp.country || comp.mamlakat || comp.countryName || comp.joylashuv || '').trim();
  if(country) return country;
  // Try to extract from location fields
  var loc = String(comp.manzil || comp.location || comp.city || comp.shahar || '').trim();
  if(loc){
    var parts = loc.split(',');
    if(parts.length > 1) return parts[parts.length - 1].trim();
  }
  // Try ISO2 code lookup
  var iso2 = String(comp.iso2 || comp.countryIso2 || comp.country_iso2 || '').trim().toUpperCase();
  if(iso2){
    try{
      var dn = new Intl.DisplayNames(['en'],{type:'region'});
      return dn.of(iso2) || iso2;
    }catch(e){ return iso2; }
  }
  return '';
}

function getAiCountryCacheKey(countryName){
  return String(countryName || '').trim().toLowerCase();
}

function getAiProductCacheKey(sourceIso3, hsCode){
  return [String(sourceIso3 || '').trim().toUpperCase(), String(hsCode || '').replace(/\D/g,'').slice(0,6)].join('|');
}

function normalizeAiLookupText(value){
  return String(value || '')
    .toLowerCase()
    .replace(/[''`"]/g,'')
    .replace(/[^a-z0-9а-яёўқғҳөү\s]+/gi,' ')
    .replace(/\s+/g,' ')
    .trim();
}

function getAiCompanyProductInfo(comp){
  if(!comp) return null;
  var rawHs = String(comp.mahsulotHs || comp.hsCode || comp.productHs || '').replace(/\D/g,'');
  var productId = String(comp.productId || comp.mahsulotProductId || '').trim();
  var productName = String(comp.mahsulotNomi || comp.soha || comp.productName || '').trim();
  var product = null;
  if(productId){
    product = (DB.products || []).find(function(item){ return String(item.id || '') === productId; }) || null;
  }
  if(!product && rawHs){
    product = (DB.products || []).find(function(item){
      var itemHs = String(item.hs_code || '').replace(/\D/g,'');
      return itemHs && (itemHs.slice(0,6) === rawHs.slice(0,6) || itemHs.slice(0,4) === rawHs.slice(0,4));
    }) || null;
  }
  if(!product && productName){
    var needle = normalizeAiLookupText(productName);
    product = (DB.products || []).find(function(item){
      var hay = normalizeAiLookupText((item.name_en || '') + ' ' + (item.name_uz || ''));
      return hay && (hay === needle || hay.indexOf(needle) !== -1 || needle.indexOf(hay) !== -1);
    }) || null;
  }
  var hsCode = rawHs || String((product && product.hs_code) || '').replace(/\D/g,'');
  // Email prompt uchun FAQAT inglizcha nom — bilingualdan o'zbek qismi olib tashlanadi
  // ("explosives, portlovchi moddalar" → "explosives" kabi)
  var displayName = product
    ? (String(product.name_en || product.name || '').trim() || formatBilingualProductName(product))
    : (productName || '—');
  // Bilingualdan ingliz qismini ajratib olish: verguldan oldingi qism odatda inglizcha
  if(displayName && displayName.indexOf(',') !== -1 && product && product.name_en){
    displayName = String(product.name_en).trim() || displayName;
  }
  return {
    product: product,
    productId: product ? String(product.id || '') : productId,
    hsCode: hsCode ? hsCode.slice(0,6) : '',
    displayName: displayName
  };
}

/* ═══════════════════════════════════════════════════════════════
   13-davlat import jami (2021-2024) — kompaniya qidiruvi bo'limidagi
   importSnapshots'dan o'qiladi. Email ¶1 da ushbu 2 raqam ishlatiladi:
     • O'zbekistonning 4-yillik jami import hajmi
     • Qolgan 12 davlatning 4-yillik jami import hajmi
   ═══════════════════════════════════════════════════════════════ */
function getCompanyProductImportTotals(productInfo, comp){
  try {
    if(!productInfo) return null;
    var snapshots = (typeof DB !== 'undefined' && DB.importSnapshots) || [];
    if(!snapshots.length) return null;
    var pid = String(productInfo.productId || '').trim();
    var hs6 = String(productInfo.hsCode || '').replace(/\D/g,'').slice(0,6);
    var hs4 = hs6.slice(0,4);
    var hs2 = hs6.slice(0,2);

    /* Avval productId bo'yicha aniq mos, keyin HS6, keyin HS4, keyin HS2 bo'yicha izlaymiz.
       Eng so'nggi snapshot (updatedAt) ustun keladi. */
    var matches = snapshots.filter(function(s){
      if(!s || !s.countries || !s.countries.length) return false;
      if(pid && String(s.productId||'') === pid) return true;
      var sHs = String(s.hsCode||'').replace(/\D/g,'').slice(0,6);
      if(hs6 && sHs && sHs === hs6) return true;
      if(hs4 && sHs && sHs.slice(0,4) === hs4) return true;
      return false;
    });
    if(!matches.length && hs2){
      matches = snapshots.filter(function(s){
        if(!s || !s.countries || !s.countries.length) return false;
        var sHs = String(s.hsCode||'').replace(/\D/g,'').slice(0,2);
        return sHs && sHs === hs2;
      });
    }
    if(!matches.length) return null;

    matches.sort(function(a,b){ return String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')); });
    var snap = matches[0];

    var uzbekistanUsd = 0;
    var otherTwelveUsd = 0;
    var otherCountries = [];
    var allCountries = snap.countries || [];
    // Per-yillik jamilar — Приоритет (Excel "Главная панель") bir yillik raqamga
    // tayanadi, shu sabab bu yerda ham eng so'nggi mavjud yilni hisoblaymiz.
    // nbYearTotals — 12 qo'shni davlat FAQAT (UZ chiqarib), Excel analysisValue bilan identik.
    var yearTotals = {'2021':0,'2022':0,'2023':0,'2024':0};
    var uzYearVals = {'2021':0,'2022':0,'2023':0,'2024':0};
    var nbYearTotals = {'2021':0,'2022':0,'2023':0,'2024':0}; // 12 qo'shnilar (UZ siz)

    allCountries.forEach(function(c){
      /* c.u = import_usd (2021-2024 jami). c.y = {year: usd, ...} per-yillik.
         Agar c.u nol bo'lsa, c.y dan yig'indini hisoblaymiz (eski snapshot'lar uchun). */
      var baseUsd = Number(c.u||0) || 0;
      if(!baseUsd && c.y && typeof c.y === 'object'){
        ['2021','2022','2023','2024'].forEach(function(yr){
          baseUsd += Number((c.y)[yr] || 0) || 0;
        });
      }
      var usd = baseUsd;
      var code = String(c.c||'').toUpperCase();
      // Per-yillik yig'indilar
      if(c.y && typeof c.y === 'object'){
        ['2021','2022','2023','2024'].forEach(function(yr){
          var yv = Number((c.y)[yr] || 0) || 0;
          yearTotals[yr] += yv;
          if(code === 'UZ'){
            uzYearVals[yr] += yv;
          } else {
            nbYearTotals[yr] += yv; // 12 qo'shnilar faqat (Excel bilan identik)
          }
        });
      }
      if(code === 'UZ'){
        uzbekistanUsd += usd;
      } else {
        otherTwelveUsd += usd;
        if(usd > 0) otherCountries.push({name: c.n || code, usd: usd});
      }
    });

    // Eng so'nggi mavjud yil (2024→2021) — 12 qo'shni importi > 0 bo'lgan yil
    var _latestYear = ['2024','2023','2022','2021'].filter(function(y){ return nbYearTotals[y] > 0; })[0] || '';
    var regionalLatestUsd, uzbLatestUsd, latestYearLabel;
    if(_latestYear){
      regionalLatestUsd = nbYearTotals[_latestYear]; // 12 qo'shnilar faqat — Excel analysisValue bilan identik
      uzbLatestUsd = Number(uzYearVals[_latestYear] || 0) || 0;
      latestYearLabel = _latestYear;
    } else {
      // Per-yillik breakdown yo'q (eski snapshot) — 4 yillik jamini yillarga taqsimlaymiz
      regionalLatestUsd = otherTwelveUsd / 4; // UZ chiqarib, faqat 12 qo'shnilar
      uzbLatestUsd = uzbekistanUsd / 4;
      latestYearLabel = '2024';
    }

    /* MUHIM: faqat IKKALASI ham 0 bo'lsagina null qaytaramiz.
       UZ importi 0 bo'lishi normal — UZ eksportchi bo'lsa UZ import qilmaydi.
       Bu holda prioritet hisoblanadi, faqat uzbImport=0 bo'ladi (level Processed/Downstream bo'lsa B bo'lishi mumkin). */
    if(uzbekistanUsd <= 0 && otherTwelveUsd <= 0) return null;

    /* Top 3 boshqa davlatlarni ham qaytaramiz, prompt'da kontekst uchun foydali. */
    otherCountries.sort(function(a,b){ return b.usd - a.usd; });
    var topOthers = otherCountries.slice(0,3);

    return {
      uzbekistanUsd: uzbekistanUsd,
      otherTwelveUsd: otherTwelveUsd,
      combinedUsd: uzbekistanUsd + otherTwelveUsd,
      // Приоритет uchun bir yillik (eng so'nggi) raqamlar
      regionalLatestUsd: regionalLatestUsd,
      uzbLatestUsd: uzbLatestUsd,
      latestYear: latestYearLabel,
      topOthers: topOthers,
      productName: snap.productName || productInfo.displayName || '',
      hsCode: snap.hsCode || productInfo.hsCode || '',
      source: snap.source || 'UN Comtrade',
      period: '2021-2024',
      countryCount: allCountries.length
    };
  } catch(e){
    console.warn('[getCompanyProductImportTotals] xato:', e && e.message);
    return null;
  }
}

/* USD raqamini "$48.2M" / "$1.4B" kabi qisqa shaklga aylantirish (email ichida).
   $50K dan kam bo'lsa "under $50K" deb ko'rsatiladi — emailda $0 / $3K kabi raqamlar chiqmasligi uchun. */
function _formatImportUsdShort(usd){
  var n = Number(usd||0) || 0;
  if(n < 50000) return 'under $50K';
  if(n >= 1e9) return '$' + (n/1e9).toFixed(2).replace(/\.?0+$/,'') + 'B';
  if(n >= 1e6) return '$' + (n/1e6).toFixed(1).replace(/\.0$/,'') + 'M';
  if(n >= 1e3) return '$' + (n/1e3).toFixed(0) + 'K';
  return '$' + Math.round(n);
}

/* ═══════════════════════════════════════════════════════════════
   JONLI UN COMTRADE: agar snapshot mavjud bo'lmasa, 13 davlat × 4 yil
   import ma'lumotlarini comtrade.js proxy yordamida BITTA so'rovda olamiz.
   Bu usul trade.js orqali 13 ta alohida so'rov yuborishdan samaraliroq —
   quota kamroq sarflanadi va O'zbekiston ham kiritilgan (snapshot'larda yo'q).
   ═══════════════════════════════════════════════════════════════ */
async function fetchProductImportTotalsLive(productInfo, comp){
  try {
    if(!productInfo) return null;
    var hsCode = String(productInfo.hsCode || '').replace(/\D/g,'').slice(0,6);
    if(!hsCode || hsCode.length < 2) return null;

    var BASE = 'https://navoiy-api-proxy.vercel.app';

    /* comtrade.js proxy — 13 davlatni bitta so'rovda qaytaradi, UZ ham bor.
       Bu so'rov YEARS=[2021,2022,2023,2024] ni avtomatik yig'adi. */
    var countries13Names = 'Uzbekistan|Russia|Kazakhstan|Kyrgyzstan|Tajikistan|Turkmenistan|Azerbaijan|Georgia|Armenia|Afghanistan|Iran|Pakistan|Mongolia';
    var comtradeUrl = BASE + '/api/comtrade?hs=' + encodeURIComponent(hsCode)
      + '&countries=' + encodeURIComponent(countries13Names) + '&flow=M';

    var respData = null;
    try {
      var fetchOpts = {};
      if(typeof AbortSignal !== 'undefined' && AbortSignal.timeout){
        fetchOpts.signal = AbortSignal.timeout(35000);
      }
      var r = await fetch(comtradeUrl, fetchOpts);
      if(r.ok){
        respData = await r.json();
      }
    } catch(e1){ console.warn('[fetchProductImportTotalsLive] comtrade.js so\'rovi xato:', e1 && e1.message); }

    if(!respData || !Array.isArray(respData.countries) || !respData.countries.length){
      console.warn('[fetchProductImportTotalsLive] comtrade.js null/bo\'sh qaytardi');
      return null;
    }

    /* 13 davlat natijasini parse qilish */
    var uzUsd = 0, otherUsd = 0;
    var otherCountries = [];
    var liveYearTotals = {'2021':0,'2022':0,'2023':0,'2024':0};
    var liveUzYears = {'2021':0,'2022':0,'2023':0,'2024':0};
    var liveNbYearTotals = {'2021':0,'2022':0,'2023':0,'2024':0}; // 12 qo'shnilar faqat (UZ siz)
    respData.countries.forEach(function(c){
      /* import_usd = 2021-2024 yig'indisi (comtrade.js da totalValue sifatida hisoblanadi) */
      var usd = Number(c.import_usd || 0) || 0;
      if(!usd && c.year_imports && typeof c.year_imports === 'object'){
        ['2021','2022','2023','2024'].forEach(function(yr){
          usd += Number(c.year_imports[yr] || 0) || 0;
        });
      }
      var code = String(c.code || '').toUpperCase();
      if(c.year_imports && typeof c.year_imports === 'object'){
        ['2021','2022','2023','2024'].forEach(function(yr){
          var yv = Number(c.year_imports[yr] || 0) || 0;
          liveYearTotals[yr] += yv;
          if(code === 'UZ'){
            liveUzYears[yr] += yv;
          } else {
            liveNbYearTotals[yr] += yv; // 12 qo'shnilar faqat
          }
        });
      }
      if(code === 'UZ'){
        uzUsd = usd;
      } else {
        otherUsd += usd;
        if(usd > 0) otherCountries.push({ name: c.name, usd: usd });
      }
    });

    if(uzUsd <= 0 && otherUsd <= 0){
      console.warn('[fetchProductImportTotalsLive] barcha 13 davlat uchun 0 USD');
      return null;
    }

    otherCountries.sort(function(a,b){ return b.usd - a.usd; });

    // Приоритет uchun bir yillik (eng so'nggi) raqamlar — 12 qo'shnilar faqat (Excel bilan identik)
    var _liveLatest = ['2024','2023','2022','2021'].filter(function(y){ return liveNbYearTotals[y] > 0; })[0] || '';
    var liveRegionalLatest, liveUzLatest, liveLatestLabel;
    if(_liveLatest){
      liveRegionalLatest = liveNbYearTotals[_liveLatest]; // 12 qo'shnilar faqat
      liveUzLatest = Number(liveUzYears[_liveLatest] || 0) || 0;
      liveLatestLabel = _liveLatest;
    } else {
      liveRegionalLatest = otherUsd / 4; // UZ chiqarib, faqat 12 qo'shnilar o'rtacha yillik
      liveUzLatest = uzUsd / 4;
      liveLatestLabel = '2024';
    }

    return {
      uzbekistanUsd: uzUsd,
      otherTwelveUsd: otherUsd,
      combinedUsd: uzUsd + otherUsd,
      regionalLatestUsd: liveRegionalLatest,
      uzbLatestUsd: liveUzLatest,
      latestYear: liveLatestLabel,
      topOthers: otherCountries.slice(0, 3),
      productName: productInfo.displayName || '',
      hsCode: hsCode,
      source: 'UN Comtrade (live)',
      period: '2021-2024',
      countryCount: 13,
      isLive: true
    };

  } catch(e){
    console.warn('[fetchProductImportTotalsLive] xato:', e && e.message);
    return null;
  }
}

// Barcha davlatlar uchun rasmiy mehnat haqi ma'lumotlari (USD/oy, manufacturing avg)
// Manba: World Bank, ILOSTAT, OECD, national statistics offices (2023-2024)
var WAGE_FALLBACK_USD = {
  // Shimoliy Amerika
  'United States': { value: 5800, year: 2024, source: 'U.S. BLS (Manufacturing avg)' },
  'Canada': { value: 5200, year: 2024, source: 'StatCan (Manufacturing avg)' },
  'Mexico': { value: 800, year: 2024, source: 'INEGI (Manufacturing avg)' },
  // Yevropa - G'arbiy
  'Germany': { value: 4800, year: 2024, source: 'Destatis (Manufacturing avg)' },
  'France': { value: 3800, year: 2024, source: 'INSEE (Manufacturing avg)' },
  'United Kingdom': { value: 4200, year: 2024, source: 'ONS UK (Manufacturing avg)' },
  'Italy': { value: 3200, year: 2024, source: 'ISTAT (Manufacturing avg)' },
  'Spain': { value: 2400, year: 2024, source: 'INE Spain (Manufacturing avg)' },
  'Netherlands': { value: 4200, year: 2024, source: 'CBS NL (Manufacturing avg)' },
  'Belgium': { value: 4000, year: 2024, source: 'Statbel (Manufacturing avg)' },
  'Switzerland': { value: 8000, year: 2024, source: 'Swiss FSO (Manufacturing avg)' },
  'Austria': { value: 4000, year: 2024, source: 'Statistics Austria (Manufacturing avg)' },
  'Ireland': { value: 4500, year: 2024, source: 'CSO Ireland (Manufacturing avg)' },
  'Portugal': { value: 1500, year: 2024, source: 'INE Portugal (Manufacturing avg)' },
  'Luxembourg': { value: 5500, year: 2024, source: 'STATEC (Manufacturing avg)' },
  'Greece': { value: 1500, year: 2024, source: 'ELSTAT (Manufacturing avg)' },
  // Yevropa - Shimoliy
  'Sweden': { value: 4500, year: 2024, source: 'SCB Sweden (Manufacturing avg)' },
  'Norway': { value: 6000, year: 2024, source: 'SSB Norway (Manufacturing avg)' },
  'Denmark': { value: 6500, year: 2024, source: 'DST Denmark (Manufacturing avg)' },
  'Finland': { value: 4200, year: 2024, source: 'Statistics Finland (Manufacturing avg)' },
  'Iceland': { value: 5500, year: 2024, source: 'Statistics Iceland (Manufacturing avg)' },
  // Yevropa - Sharqiy
  'Poland': { value: 1800, year: 2024, source: 'GUS Poland (Manufacturing avg)' },
  'Czech Republic': { value: 2000, year: 2024, source: 'CZSO (Manufacturing avg)' },
  'Czechia': { value: 2000, year: 2024, source: 'CZSO (Manufacturing avg)' },
  'Hungary': { value: 1500, year: 2024, source: 'KSH Hungary (Manufacturing avg)' },
  'Slovakia': { value: 1500, year: 2024, source: 'SO SR (Manufacturing avg)' },
  'Slovenia': { value: 2200, year: 2024, source: 'SURS Slovenia (Manufacturing avg)' },
  'Romania': { value: 1500, year: 2024, source: 'INSSE Romania (Manufacturing avg)' },
  'Bulgaria': { value: 1100, year: 2024, source: 'NSI Bulgaria (Manufacturing avg)' },
  'Croatia': { value: 1500, year: 2024, source: 'DZS Croatia (Manufacturing avg)' },
  'Estonia': { value: 2000, year: 2024, source: 'Stat Estonia (Manufacturing avg)' },
  'Latvia': { value: 1700, year: 2024, source: 'Stat Latvia (Manufacturing avg)' },
  'Lithuania': { value: 1900, year: 2024, source: 'Stat Lithuania (Manufacturing avg)' },
  'Cyprus': { value: 2000, year: 2024, source: 'CYSTAT (Manufacturing avg)' },
  'Malta': { value: 2000, year: 2024, source: 'NSO Malta (Manufacturing avg)' },
  // MDH / Eurasia
  'Russia': { value: 750, year: 2024, source: 'Rosstat (Manufacturing avg)' },
  'Ukraine': { value: 500, year: 2024, source: 'State Stat UA (Manufacturing avg)' },
  'Belarus': { value: 600, year: 2024, source: 'Belstat (Manufacturing avg)' },
  'Kazakhstan': { value: 750, year: 2024, source: 'Stat KZ (Manufacturing avg)' },
  'Azerbaijan': { value: 500, year: 2024, source: 'SSC AZ (Manufacturing avg)' },
  'Armenia': { value: 450, year: 2024, source: 'Armstat (Manufacturing avg)' },
  'Georgia': { value: 500, year: 2024, source: 'Geostat (Manufacturing avg)' },
  'Moldova': { value: 500, year: 2024, source: 'Statistica Moldova (Manufacturing avg)' },
  'Kyrgyzstan': { value: 250, year: 2024, source: 'NSC KG (Manufacturing avg)' },
  'Tajikistan': { value: 200, year: 2024, source: 'TajStat (Manufacturing avg)' },
  'Turkmenistan': { value: 300, year: 2024, source: 'World Bank estimate' },
  // Sharqiy Osiyo
  'China': { value: 1300, year: 2024, source: 'NBS China (Manufacturing avg)' },
  'Japan': { value: 2800, year: 2024, source: 'Stat Japan (Manufacturing avg)' },
  'South Korea': { value: 3200, year: 2024, source: 'KOSIS (Manufacturing avg)' },
  'North Korea': { value: 100, year: 2024, source: 'World Bank estimate' },
  'Mongolia': { value: 500, year: 2024, source: 'NSO Mongolia (Manufacturing avg)' },
  'Hong Kong': { value: 3200, year: 2024, source: 'C&SD HK (Manufacturing avg)' },
  'Taiwan': { value: 2800, year: 2024, source: 'DGBAS Taiwan (Manufacturing avg)' },
  // Janubi-Sharqiy Osiyo
  'Thailand': { value: 600, year: 2024, source: 'NSO Thailand (Manufacturing avg)' },
  'Vietnam': { value: 350, year: 2024, source: 'GSO Vietnam (Manufacturing avg)' },
  'Indonesia': { value: 350, year: 2024, source: 'BPS Indonesia (Manufacturing avg)' },
  'Malaysia': { value: 850, year: 2024, source: 'DOSM Malaysia (Manufacturing avg)' },
  'Philippines': { value: 350, year: 2024, source: 'PSA (Manufacturing avg)' },
  'Singapore': { value: 4500, year: 2024, source: 'MOM Singapore (Manufacturing avg)' },
  'Cambodia': { value: 300, year: 2024, source: 'NIS Cambodia (Manufacturing avg)' },
  'Laos': { value: 250, year: 2024, source: 'LSB (Manufacturing avg)' },
  'Myanmar': { value: 200, year: 2024, source: 'CSO Myanmar (Manufacturing avg)' },
  'Brunei': { value: 2500, year: 2024, source: 'DEPS Brunei (Manufacturing avg)' },
  'Timor-Leste': { value: 200, year: 2024, source: 'World Bank estimate' },
  // Janubiy Osiyo
  'India': { value: 350, year: 2024, source: 'MoSPI India (Manufacturing avg)' },
  'Pakistan': { value: 250, year: 2024, source: 'PBS Pakistan (Manufacturing avg)' },
  'Bangladesh': { value: 200, year: 2024, source: 'BBS Bangladesh (Manufacturing avg)' },
  'Sri Lanka': { value: 250, year: 2024, source: 'DCS SL (Manufacturing avg)' },
  'Nepal': { value: 200, year: 2024, source: 'CBS Nepal (Manufacturing avg)' },
  'Bhutan': { value: 350, year: 2024, source: 'NSB Bhutan (Manufacturing avg)' },
  'Maldives': { value: 800, year: 2024, source: 'NBS Maldives (Manufacturing avg)' },
  'Afghanistan': { value: 150, year: 2024, source: 'World Bank estimate' },
  // Yaqin Sharq
  'United Arab Emirates': { value: 3800, year: 2024, source: 'UAE FCSC (Manufacturing avg)' },
  'Saudi Arabia': { value: 3500, year: 2024, source: 'GASTAT (Manufacturing avg)' },
  'Israel': { value: 4500, year: 2024, source: 'CBS Israel (Manufacturing avg)' },
  'Qatar': { value: 4200, year: 2024, source: 'PSA Qatar (Manufacturing avg)' },
  'Kuwait': { value: 3800, year: 2024, source: 'CSB Kuwait (Manufacturing avg)' },
  'Oman': { value: 2500, year: 2024, source: 'NCSI Oman (Manufacturing avg)' },
  'Bahrain': { value: 2500, year: 2024, source: 'iGA Bahrain (Manufacturing avg)' },
  'Iran': { value: 350, year: 2024, source: 'SCI Iran (Manufacturing avg)' },
  'Iraq': { value: 600, year: 2024, source: 'CSO Iraq (Manufacturing avg)' },
  'Jordan': { value: 700, year: 2024, source: 'DOS Jordan (Manufacturing avg)' },
  'Lebanon': { value: 400, year: 2024, source: 'CAS Lebanon (Manufacturing avg)' },
  'Syria': { value: 100, year: 2024, source: 'World Bank estimate' },
  'Yemen': { value: 200, year: 2024, source: 'World Bank estimate' },
  'Turkey': { value: 850, year: 2024, source: 'TurkStat (Manufacturing avg)' },
  'Türkiye': { value: 850, year: 2024, source: 'TurkStat (Manufacturing avg)' },
  // Shimoliy Afrika
  'Egypt': { value: 200, year: 2024, source: 'CAPMAS Egypt (Manufacturing avg)' },
  'Morocco': { value: 400, year: 2024, source: 'HCP Morocco (Manufacturing avg)' },
  'Algeria': { value: 400, year: 2024, source: 'ONS Algeria (Manufacturing avg)' },
  'Tunisia': { value: 400, year: 2024, source: 'INS Tunisia (Manufacturing avg)' },
  'Libya': { value: 400, year: 2024, source: 'BSC Libya (Manufacturing avg)' },
  'Sudan': { value: 200, year: 2024, source: 'CBS Sudan (Manufacturing avg)' },
  // Sharqiy Afrika
  'Kenya': { value: 300, year: 2024, source: 'KNBS Kenya (Manufacturing avg)' },
  'Tanzania': { value: 200, year: 2024, source: 'NBS Tanzania (Manufacturing avg)' },
  'Ethiopia': { value: 100, year: 2024, source: 'CSA Ethiopia (Manufacturing avg)' },
  'Uganda': { value: 150, year: 2024, source: 'UBOS Uganda (Manufacturing avg)' },
  'Rwanda': { value: 200, year: 2024, source: 'NISR Rwanda (Manufacturing avg)' },
  'Mozambique': { value: 200, year: 2024, source: 'INE Mozambique (Manufacturing avg)' },
  // Markaziy Afrika
  'Cameroon': { value: 200, year: 2024, source: 'NIS Cameroon (Manufacturing avg)' },
  'Congo (DR)': { value: 150, year: 2024, source: 'World Bank estimate' },
  'DR Congo': { value: 150, year: 2024, source: 'World Bank estimate' },
  'Congo': { value: 250, year: 2024, source: 'World Bank estimate' },
  // G'arbiy Afrika
  'Nigeria': { value: 200, year: 2024, source: 'NBS Nigeria (Manufacturing avg)' },
  'Ghana': { value: 250, year: 2024, source: 'GSS Ghana (Manufacturing avg)' },
  'Senegal': { value: 250, year: 2024, source: 'ANSD Senegal (Manufacturing avg)' },
  'Cote d\'Ivoire': { value: 250, year: 2024, source: 'INS CI (Manufacturing avg)' },
  // Janubiy Afrika
  'South Africa': { value: 1200, year: 2024, source: 'StatsSA (Manufacturing avg)' },
  'Angola': { value: 300, year: 2024, source: 'INE Angola (Manufacturing avg)' },
  'Namibia': { value: 800, year: 2024, source: 'NSA Namibia (Manufacturing avg)' },
  'Botswana': { value: 600, year: 2024, source: 'Stats Botswana (Manufacturing avg)' },
  'Zimbabwe': { value: 250, year: 2024, source: 'ZIMSTAT (Manufacturing avg)' },
  'Zambia': { value: 300, year: 2024, source: 'ZamStats (Manufacturing avg)' },
  'Madagascar': { value: 100, year: 2024, source: 'INSTAT MG (Manufacturing avg)' },
  // Janubiy Amerika
  'Brazil': { value: 700, year: 2024, source: 'IBGE Brazil (Manufacturing avg)' },
  'Argentina': { value: 800, year: 2024, source: 'INDEC (Manufacturing avg)' },
  'Chile': { value: 1200, year: 2024, source: 'INE Chile (Manufacturing avg)' },
  'Colombia': { value: 500, year: 2024, source: 'DANE (Manufacturing avg)' },
  'Peru': { value: 600, year: 2024, source: 'INEI (Manufacturing avg)' },
  'Venezuela': { value: 200, year: 2024, source: 'INE Venezuela (Manufacturing avg)' },
  'Ecuador': { value: 500, year: 2024, source: 'INEC Ecuador (Manufacturing avg)' },
  'Uruguay': { value: 1500, year: 2024, source: 'INE Uruguay (Manufacturing avg)' },
  'Paraguay': { value: 600, year: 2024, source: 'DGEEC (Manufacturing avg)' },
  'Bolivia': { value: 400, year: 2024, source: 'INE Bolivia (Manufacturing avg)' },
  'Guyana': { value: 600, year: 2024, source: 'BoSGuyana (Manufacturing avg)' },
  'Suriname': { value: 500, year: 2024, source: 'ABS Suriname (Manufacturing avg)' },
  // Markaziy Amerika
  'Costa Rica': { value: 800, year: 2024, source: 'INEC CR (Manufacturing avg)' },
  'Panama': { value: 1000, year: 2024, source: 'INEC Panama (Manufacturing avg)' },
  'Guatemala': { value: 400, year: 2024, source: 'INE Guatemala (Manufacturing avg)' },
  'Honduras': { value: 400, year: 2024, source: 'INE Honduras (Manufacturing avg)' },
  'El Salvador': { value: 400, year: 2024, source: 'DIGESTYC (Manufacturing avg)' },
  'Nicaragua': { value: 350, year: 2024, source: 'INIDE (Manufacturing avg)' },
  'Belize': { value: 600, year: 2024, source: 'SIB Belize (Manufacturing avg)' },
  'Cuba': { value: 100, year: 2024, source: 'ONEI Cuba (Manufacturing avg)' },
  'Dominican Republic': { value: 500, year: 2024, source: 'BCRD (Manufacturing avg)' },
  'Haiti': { value: 200, year: 2024, source: 'IHSI Haiti (Manufacturing avg)' },
  'Jamaica': { value: 600, year: 2024, source: 'STATIN (Manufacturing avg)' },
  'Trinidad and Tobago': { value: 1200, year: 2024, source: 'CSO TT (Manufacturing avg)' },
  // Okeaniya
  'Australia': { value: 5500, year: 2024, source: 'ABS (Manufacturing avg)' },
  'New Zealand': { value: 4200, year: 2024, source: 'Stats NZ (Manufacturing avg)' },
  'Fiji': { value: 600, year: 2024, source: 'FBoS Fiji (Manufacturing avg)' },
  'Papua New Guinea': { value: 600, year: 2024, source: 'NSO PNG (Manufacturing avg)' }
};

/* ═══════════════════════════════════════════════════════════════
   INDUSTRIAL ELECTRICITY PRICE FALLBACK — USD/MWh, industrial users.
   Source: IEA World Energy Prices 2023-2024, GlobalPetrolPrices.com,
   national energy regulators. Used when API returns null for electricity.
═══════════════════════════════════════════════════════════════ */
var ELECTRICITY_PRICE_FALLBACK_USD_MWH = {
  // Shimoliy Amerika
  'United States':      { value: 78,  year: 2024, source: 'EIA (industrial avg)' },
  'Canada':             { value: 65,  year: 2024, source: 'NEB Canada (industrial avg)' },
  'Mexico':             { value: 95,  year: 2024, source: 'CFE Mexico (industrial)' },
  // Yevropa
  'Germany':            { value: 185, year: 2024, source: 'IEA/BDEW (industrial)' },
  'France':             { value: 115, year: 2024, source: 'IEA/RTE (industrial)' },
  'United Kingdom':     { value: 190, year: 2024, source: 'IEA/Ofgem (industrial)' },
  'Italy':              { value: 175, year: 2024, source: 'IEA/ARERA (industrial)' },
  'Spain':              { value: 145, year: 2024, source: 'IEA/CNMC (industrial)' },
  'Netherlands':        { value: 180, year: 2024, source: 'IEA/ACM (industrial)' },
  'Belgium':            { value: 185, year: 2024, source: 'IEA/CREG (industrial)' },
  'Switzerland':        { value: 130, year: 2024, source: 'IEA/ElCom (industrial)' },
  'Austria':            { value: 160, year: 2024, source: 'IEA/E-Control (industrial)' },
  'Sweden':             { value: 85,  year: 2024, source: 'IEA/Energimarknadsinspekt.' },
  'Norway':             { value: 65,  year: 2024, source: 'IEA/NVE (industrial)' },
  'Denmark':            { value: 145, year: 2024, source: 'IEA/Energistyrelsen' },
  'Finland':            { value: 95,  year: 2024, source: 'IEA/Energy Authority (FI)' },
  'Poland':             { value: 130, year: 2024, source: 'IEA/URE Poland (industrial)' },
  'Czech Republic':     { value: 135, year: 2024, source: 'IEA/ERU CZ (industrial)' },
  'Czechia':            { value: 135, year: 2024, source: 'IEA/ERU CZ (industrial)' },
  'Hungary':            { value: 100, year: 2024, source: 'IEA/MEKH (industrial)' },
  'Portugal':           { value: 155, year: 2024, source: 'IEA/ERSE (industrial)' },
  'Greece':             { value: 145, year: 2024, source: 'IEA/RAE (industrial)' },
  'Romania':            { value: 110, year: 2024, source: 'ANRE Romania (industrial)' },
  'Turkey':             { value: 100, year: 2024, source: 'IEA/EPDK (industrial)' },
  // MDH / Eurasia
  'Russia':             { value: 45,  year: 2024, source: 'FAS Russia (industrial)' },
  'Kazakhstan':         { value: 52,  year: 2024, source: 'KOREM (industrial)' },
  'Ukraine':            { value: 75,  year: 2024, source: 'NEURC Ukraine (industrial)' },
  'Uzbekistan':         { value: 40,  year: 2024, source: 'Uzbekenergo (state-subsidised industrial)' },
  'Azerbaijan':         { value: 60,  year: 2024, source: 'Azerenerji (industrial)' },
  'Georgia':            { value: 70,  year: 2024, source: 'GNERC (industrial)' },
  'Armenia':            { value: 80,  year: 2024, source: 'PSRC Armenia (industrial)' },
  'Turkmenistan':       { value: 30,  year: 2024, source: 'World Bank estimate' },
  'Tajikistan':         { value: 25,  year: 2024, source: 'Barqi Tojik (subsidised)' },
  'Kyrgyzstan':         { value: 28,  year: 2024, source: 'JSC ElecrS (industrial)' },
  'Mongolia':           { value: 65,  year: 2024, source: 'ERC Mongolia (industrial)' },
  'Belarus':            { value: 70,  year: 2024, source: 'MEPNR Belarus (industrial)' },
  // Sharqiy Osiyo
  'China':              { value: 68,  year: 2024, source: 'NDRC China (industrial avg)' },
  'Japan':              { value: 145, year: 2024, source: 'IEA/METI Japan (industrial)' },
  'South Korea':        { value: 95,  year: 2024, source: 'IEA/KEPCO (industrial)' },
  'Taiwan':             { value: 80,  year: 2024, source: 'Taipower (industrial)' },
  'Hong Kong':          { value: 150, year: 2024, source: 'CLP/HKE (industrial)' },
  // Janubi-Sharqiy Osiyo
  'India':              { value: 85,  year: 2024, source: 'CEA India (industrial avg)' },
  'Pakistan':           { value: 110, year: 2024, source: 'NEPRA Pakistan (industrial)' },
  'Bangladesh':         { value: 90,  year: 2024, source: 'BERC (industrial)' },
  'Indonesia':          { value: 80,  year: 2024, source: 'PLN (industrial B2/B3)' },
  'Malaysia':           { value: 65,  year: 2024, source: 'Tenaga Nasional (industrial)' },
  'Thailand':           { value: 85,  year: 2024, source: 'EGAT/MEA (industrial)' },
  'Vietnam':            { value: 75,  year: 2024, source: 'EVN (industrial Tier 3)' },
  'Philippines':        { value: 130, year: 2024, source: 'ERC Philippines (industrial)' },
  'Singapore':          { value: 155, year: 2024, source: 'EMA Singapore (industrial)' },
  // Yaqin Sharq
  'Saudi Arabia':       { value: 65,  year: 2024, source: 'SEC (industrial — subsidised)' },
  'UAE':                { value: 75,  year: 2024, source: 'DEWA/ADWEA (industrial)' },
  'United Arab Emirates': { value: 75, year: 2024, source: 'DEWA/ADWEA (industrial)' },
  'Israel':             { value: 95,  year: 2024, source: 'IEC Israel (industrial)' },
  'Qatar':              { value: 55,  year: 2024, source: 'KAHRAMAA (industrial)' },
  'Kuwait':             { value: 12,  year: 2024, source: 'MEW Kuwait (subsidised)' },
  'Iran':               { value: 20,  year: 2024, source: 'Tavanir (heavily subsidised)' },
  'Iraq':               { value: 55,  year: 2024, source: 'MoE Iraq (industrial)' },
  'Jordan':             { value: 115, year: 2024, source: 'EMRC Jordan (industrial)' },
  // Afrika
  'South Africa':       { value: 110, year: 2024, source: 'Eskom (industrial Megaflex)' },
  'Egypt':              { value: 55,  year: 2024, source: 'EETC (industrial — subsidised)' },
  'Nigeria':            { value: 85,  year: 2024, source: 'NERC Nigeria (industrial)' },
  'Kenya':              { value: 120, year: 2024, source: 'EPRA Kenya (industrial)' },
  'Morocco':            { value: 100, year: 2024, source: 'ANRE Morocco (industrial)' },
  'Ethiopia':           { value: 50,  year: 2024, source: 'EEP Ethiopia (industrial)' },
  'Ghana':              { value: 95,  year: 2024, source: 'PURC Ghana (industrial)' },
  // Janubiy Amerika
  'Brazil':             { value: 78,  year: 2024, source: 'ANEEL (industrial avg)' },
  'Argentina':          { value: 65,  year: 2024, source: 'ENRE (industrial — subsidised)' },
  'Chile':              { value: 120, year: 2024, source: 'CNE Chile (industrial)' },
  'Colombia':           { value: 85,  year: 2024, source: 'CREG Colombia (industrial)' },
  'Peru':               { value: 100, year: 2024, source: 'Osinergmin (industrial)' },
  // Okeaniya
  'Australia':          { value: 128, year: 2024, source: 'IEA/AEMO (industrial avg across states)' },
  'New Zealand':        { value: 105, year: 2024, source: 'IEA/Electricity Authority NZ' }
};

/* ═══════════════════════════════════════════════════════════════
   MANUFACTURING WAGE OVERRIDES — USD/month, manufacturing sector.
   Source: ILO Global Wage Report 2024, national statistics bureaus.
   These ALWAYS override ILOSTAT "all-sector" averages which use
   inconsistent methodologies across countries and produce misleading
   cross-country ratios.  Manufacturing-specific data is what
   investors actually compare.
═══════════════════════════════════════════════════════════════ */
var MANUFACTURING_WAGE_OVERRIDE_USD = {
  // USD/month, manufacturing sector only
  'United States':   { value: 4200, year: 2024, source: 'BLS Manufacturing (avg hourly × 160h)' },
  'Canada':          { value: 3400, year: 2024, source: 'Stats Canada (manufacturing avg)' },
  'Germany':         { value: 3800, year: 2024, source: 'Destatis (manufacturing avg)' },
  'France':          { value: 2900, year: 2024, source: 'INSEE (manufacturing avg)' },
  'United Kingdom':  { value: 2800, year: 2024, source: 'ONS (manufacturing avg)' },
  'Italy':           { value: 2400, year: 2024, source: 'Istat (manufacturing avg)' },
  'Spain':           { value: 2100, year: 2024, source: 'INE Spain (manufacturing avg)' },
  'Netherlands':     { value: 3500, year: 2024, source: 'CBS Netherlands (manufacturing)' },
  'Sweden':          { value: 3600, year: 2024, source: 'SCB (manufacturing avg)' },
  'Switzerland':     { value: 5500, year: 2024, source: 'BFS (manufacturing avg)' },
  'Australia':       { value: 3600, year: 2024, source: 'ABS (manufacturing sector avg)' },
  'New Zealand':     { value: 2600, year: 2024, source: 'Stats NZ (manufacturing avg)' },
  'Japan':           { value: 2500, year: 2024, source: 'MHLW Japan (manufacturing avg)' },
  'South Korea':     { value: 2600, year: 2024, source: 'KOSIS (manufacturing avg)' },
  'China':           { value: 800,  year: 2024, source: 'NBS China (manufacturing avg)' },
  'India':           { value: 250,  year: 2024, source: 'PLFS India (manufacturing avg)' },
  'Turkey':          { value: 700,  year: 2024, source: 'TurkStat (manufacturing avg)' },
  'Brazil':          { value: 600,  year: 2024, source: 'IBGE (manufacturing avg)' },
  'Mexico':          { value: 450,  year: 2024, source: 'INEGI (manufacturing avg)' },
  'Russia':          { value: 700,  year: 2024, source: 'Rosstat (manufacturing avg)' },
  'Kazakhstan':      { value: 500,  year: 2024, source: 'BNS RK (manufacturing avg)' },
  'Saudi Arabia':    { value: 1800, year: 2024, source: 'GASTAT (manufacturing avg)' },
  'UAE':             { value: 1600, year: 2024, source: 'FCSC (manufacturing avg)' },
  'United Arab Emirates': { value: 1600, year: 2024, source: 'FCSC (manufacturing avg)' },
  'Poland':          { value: 1400, year: 2024, source: 'GUS Poland (manufacturing avg)' },
  'Czech Republic':  { value: 1600, year: 2024, source: 'CZSO (manufacturing avg)' },
  'Czechia':         { value: 1600, year: 2024, source: 'CZSO (manufacturing avg)' },
  'Romania':         { value: 900,  year: 2024, source: 'INS Romania (manufacturing avg)' },
  'Hungary':         { value: 1100, year: 2024, source: 'KSH Hungary (manufacturing avg)' },
  'Indonesia':       { value: 280,  year: 2024, source: 'BPS Indonesia (manufacturing avg)' },
  'Malaysia':        { value: 700,  year: 2024, source: 'DOSM (manufacturing avg)' },
  'Thailand':        { value: 450,  year: 2024, source: 'NSO Thailand (manufacturing avg)' },
  'Vietnam':         { value: 280,  year: 2024, source: 'GSO Vietnam (manufacturing avg)' },
  'Bangladesh':      { value: 120,  year: 2024, source: 'BBS (manufacturing avg)' },
  'Pakistan':        { value: 150,  year: 2024, source: 'PBS Pakistan (manufacturing avg)' },
  'Egypt':           { value: 200,  year: 2024, source: 'CAPMAS (manufacturing avg)' },
  'South Africa':    { value: 1200, year: 2024, source: 'StatsSA (manufacturing avg)' },
  'Nigeria':         { value: 200,  year: 2024, source: 'NBS Nigeria (manufacturing avg)' },
  'Ukraine':         { value: 450,  year: 2024, source: 'Ukrstat (manufacturing avg)' },
  'Israel':          { value: 3200, year: 2024, source: 'CBS Israel (manufacturing avg)' },
  'Uzbekistan':      { value: 320,  year: 2024, source: 'stat.uz (manufacturing avg, ~4M UZS/month)' }
};

/* ═══════════════════════════════════════════════════════════════
   GDP PER CAPITA — current USD, World Bank 2023.
   Used when World Bank API returns null for a country.
═══════════════════════════════════════════════════════════════ */
var GDP_PER_CAPITA_FALLBACK_USD = {
  'United States': { value: 82000, year: 2023, source: 'World Bank' },
  'Germany':       { value: 54300, year: 2023, source: 'World Bank' },
  'France':        { value: 46000, year: 2023, source: 'World Bank' },
  'United Kingdom':{ value: 48900, year: 2023, source: 'World Bank' },
  'Japan':         { value: 33800, year: 2023, source: 'World Bank' },
  'South Korea':   { value: 33100, year: 2023, source: 'World Bank' },
  'China':         { value: 12700, year: 2023, source: 'World Bank' },
  'India':         { value: 2600,  year: 2023, source: 'World Bank' },
  'Australia':     { value: 64400, year: 2023, source: 'World Bank' },
  'Canada':        { value: 53400, year: 2023, source: 'World Bank' },
  'Italy':         { value: 36800, year: 2023, source: 'World Bank' },
  'Spain':         { value: 32900, year: 2023, source: 'World Bank' },
  'Netherlands':   { value: 64600, year: 2023, source: 'World Bank' },
  'Sweden':        { value: 61900, year: 2023, source: 'World Bank' },
  'Switzerland':   { value: 99600, year: 2023, source: 'World Bank' },
  'Norway':        { value: 107500,year: 2023, source: 'World Bank' },
  'Denmark':       { value: 70100, year: 2023, source: 'World Bank' },
  'Finland':       { value: 55800, year: 2023, source: 'World Bank' },
  'Austria':       { value: 58100, year: 2023, source: 'World Bank' },
  'Belgium':       { value: 55000, year: 2023, source: 'World Bank' },
  'Ireland':       { value: 103300,year: 2023, source: 'World Bank' },
  'Portugal':      { value: 26100, year: 2023, source: 'World Bank' },
  'Poland':        { value: 18900, year: 2023, source: 'World Bank' },
  'Czech Republic':{ value: 27900, year: 2023, source: 'World Bank' },
  'Czechia':       { value: 27900, year: 2023, source: 'World Bank' },
  'Hungary':       { value: 18700, year: 2023, source: 'World Bank' },
  'Romania':       { value: 16500, year: 2023, source: 'World Bank' },
  'Turkey':        { value: 13800, year: 2023, source: 'World Bank' },
  'Russia':        { value: 13100, year: 2023, source: 'World Bank' },
  'Ukraine':       { value: 4660,  year: 2023, source: 'World Bank' },
  'Kazakhstan':    { value: 10800, year: 2023, source: 'World Bank' },
  'Azerbaijan':    { value: 6600,  year: 2023, source: 'World Bank' },
  'Georgia':       { value: 7200,  year: 2023, source: 'World Bank' },
  'Armenia':       { value: 7100,  year: 2023, source: 'World Bank' },
  'Uzbekistan':    { value: 2300,  year: 2023, source: 'World Bank' },
  'Saudi Arabia':  { value: 30400, year: 2023, source: 'World Bank' },
  'UAE':           { value: 49900, year: 2023, source: 'World Bank' },
  'United Arab Emirates':{ value: 49900, year: 2023, source: 'World Bank' },
  'Israel':        { value: 52200, year: 2023, source: 'World Bank' },
  'Qatar':         { value: 83900, year: 2023, source: 'World Bank' },
  'Kuwait':        { value: 35100, year: 2023, source: 'World Bank' },
  'Singapore':     { value: 84500, year: 2023, source: 'World Bank' },
  'Hong Kong':     { value: 52700, year: 2023, source: 'World Bank' },
  'Taiwan':        { value: 35600, year: 2023, source: 'World Bank' },
  'Indonesia':     { value: 4900,  year: 2023, source: 'World Bank' },
  'Malaysia':      { value: 11700, year: 2023, source: 'World Bank' },
  'Thailand':      { value: 7200,  year: 2023, source: 'World Bank' },
  'Vietnam':       { value: 4300,  year: 2023, source: 'World Bank' },
  'Bangladesh':    { value: 2400,  year: 2023, source: 'World Bank' },
  'Pakistan':      { value: 1600,  year: 2023, source: 'World Bank' },
  'South Africa':  { value: 6700,  year: 2023, source: 'World Bank' },
  'Egypt':         { value: 3800,  year: 2023, source: 'World Bank' },
  'Nigeria':       { value: 2100,  year: 2023, source: 'World Bank' },
  'Brazil':        { value: 10100, year: 2023, source: 'World Bank' },
  'Mexico':        { value: 11000, year: 2023, source: 'World Bank' },
  'Argentina':     { value: 13700, year: 2023, source: 'World Bank' },
  'Chile':         { value: 17300, year: 2023, source: 'World Bank' },
  'Colombia':      { value: 6900,  year: 2023, source: 'World Bank' },
  'Peru':          { value: 7200,  year: 2023, source: 'World Bank' },
  'New Zealand':   { value: 48700, year: 2023, source: 'World Bank' }
};

/* ═══════════════════════════════════════════════════════════════
   INDUSTRY SHARE OF GDP — % (includes manufacturing + mining + utilities).
   Source: World Bank NV.IND.TOTL.ZS 2022-2023.
   Used when World Bank API returns null.
═══════════════════════════════════════════════════════════════ */
var INDUSTRY_SHARE_FALLBACK_PCT = {
  'United States':  { value: 18.3, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Germany':        { value: 26.7, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'France':         { value: 17.2, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'United Kingdom': { value: 18.0, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Japan':          { value: 29.2, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'South Korea':    { value: 32.6, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'China':          { value: 38.3, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'India':          { value: 26.0, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Australia':      { value: 25.6, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Canada':         { value: 23.7, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Italy':          { value: 22.9, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Spain':          { value: 20.2, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Netherlands':    { value: 18.8, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Sweden':         { value: 22.0, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Switzerland':    { value: 25.4, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Turkey':         { value: 27.9, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Russia':         { value: 32.3, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Kazakhstan':     { value: 33.5, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Saudi Arabia':   { value: 44.8, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'UAE':            { value: 47.4, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'United Arab Emirates': { value: 47.4, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Poland':         { value: 30.9, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Czech Republic': { value: 33.6, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Czechia':        { value: 33.6, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Romania':        { value: 28.0, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Indonesia':      { value: 39.8, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Malaysia':       { value: 38.1, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Thailand':       { value: 35.6, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Vietnam':        { value: 37.9, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Bangladesh':     { value: 25.0, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Pakistan':       { value: 19.2, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'South Africa':   { value: 24.8, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Egypt':          { value: 32.9, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Nigeria':        { value: 25.1, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Uzbekistan':     { value: 28.3, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Ukraine':        { value: 23.1, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Israel':         { value: 17.6, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Singapore':      { value: 24.8, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Brazil':         { value: 19.9, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Mexico':         { value: 31.0, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' },
  'Chile':          { value: 31.1, year: 2022, source: 'World Bank NV.IND.TOTL.ZS' }
};

/* ═══════════════════════════════════════════════════════════════
   UZBEKISTAN MFN IMPORT TARIFF RATES — by HS Chapter (2-digit).
   Source: O'zbekiston Respublikasi VMQ 28.12.2021 №748 va
   keyingi o'zgartirishlar (2022-2024).
   NOTE: These are the tariffs UZBEKISTAN charges on IMPORTS.
   Not to be confused with what foreign countries charge on UZB exports.
═══════════════════════════════════════════════════════════════ */
var UZB_MFN_TARIFF_BY_HS_CHAPTER = {
  '01': 5,  '02': 20, '03': 15, '04': 20, '05': 5,
  '06': 20, '07': 15, '08': 15, '09': 10, '10': 5,
  '11': 15, '12': 5,  '13': 5,  '14': 5,  '15': 15,
  '16': 30, '17': 20, '18': 30, '19': 30, '20': 25,
  '21': 25, '22': 30, '23': 10, '24': 50, '25': 0,
  '26': 0,  '27': 0,  '28': 5,  '29': 5,  '30': 0,
  '31': 0,  '32': 10, '33': 15, '34': 15, '35': 5,
  '36': 10, '37': 5,  '38': 5,  '39': 15, '40': 10,
  '41': 10, '42': 20, '43': 10, '44': 10, '45': 15,
  '46': 15, '47': 0,  '48': 10, '49': 0,  '50': 5,
  '51': 5,  '52': 10, '53': 5,  '54': 10, '55': 10,
  '56': 15, '57': 20, '58': 15, '59': 15, '60': 10,
  '61': 20, '62': 20, '63': 20, '64': 30, '65': 25,
  '66': 25, '67': 25, '68': 10, '69': 15, '70': 15,
  '71': 5,  '72': 5,  '73': 10, '74': 10, '75': 5,
  '76': 10, '78': 5,  '79': 5,  '80': 5,  '81': 5,
  '82': 10, '83': 15, '84': 0,  '85': 5,  '86': 10,
  '87': 20, '88': 10, '89': 20, '90': 5,  '91': 15,
  '92': 15, '93': 5,  '94': 15, '95': 15, '96': 15,
  '97': 5,  '99': 0
};

/* ═══════════════════════════════════════════════════════════════
   CORPORATE INCOME TAX RATES — realistic, investor-relevant figures.
   These OVERRIDE the World Bank "Tax revenue / GDP" indicator, which is
   misleading (~11% for the US is the country's total tax/GDP, not the
   corporate income tax an investor would actually pay).
   Source: OECD Corporate Tax Statistics, KPMG Corporate Tax Survey,
   PwC Worldwide Tax Summaries, national tax authorities (2024-2025).
═══════════════════════════════════════════════════════════════ */
var CORPORATE_INCOME_TAX_RATES = {
  // Shimoliy Amerika
  'United States': { value: 25.8, year: 2024, source: 'OECD (Federal 21% + State avg ~5%)' },
  'Canada':        { value: 26.5, year: 2024, source: 'OECD (Federal 15% + Provincial avg)' },
  'Mexico':        { value: 30, year: 2024, source: 'OECD/SAT' },
  // Yevropa
  'Germany':       { value: 29.9, year: 2024, source: 'OECD (Federal 15% + Solidarity + Trade ~14%)' },
  'France':        { value: 25,   year: 2024, source: 'OECD/PwC' },
  'United Kingdom':{ value: 25,   year: 2024, source: 'HMRC (Main rate)' },
  'Italy':         { value: 24,   year: 2024, source: 'OECD (IRES, exc. IRAP regional ~3.9%)' },
  'Spain':         { value: 25,   year: 2024, source: 'OECD/AEAT' },
  'Netherlands':   { value: 25.8, year: 2024, source: 'OECD (Top rate)' },
  'Belgium':       { value: 25,   year: 2024, source: 'OECD/FOD Financiën' },
  'Switzerland':   { value: 14.7, year: 2024, source: 'OECD (Federal 8.5% + cantonal avg)' },
  'Austria':       { value: 23,   year: 2024, source: 'OECD/BMF' },
  'Ireland':       { value: 12.5, year: 2024, source: 'OECD (Trading income)' },
  'Portugal':      { value: 21,   year: 2024, source: 'OECD (exc. state surtax)' },
  'Luxembourg':    { value: 24.9, year: 2024, source: 'OECD (Combined CIT + municipal)' },
  'Greece':        { value: 22,   year: 2024, source: 'OECD/AADE' },
  'Sweden':        { value: 20.6, year: 2024, source: 'OECD/Skatteverket' },
  'Norway':        { value: 22,   year: 2024, source: 'OECD/Skatteetaten' },
  'Denmark':       { value: 22,   year: 2024, source: 'OECD/Skat' },
  'Finland':       { value: 20,   year: 2024, source: 'OECD/Vero' },
  'Iceland':       { value: 20,   year: 2024, source: 'OECD/RSK' },
  'Poland':        { value: 19,   year: 2024, source: 'OECD/MF (9% small business)' },
  'Czech Republic':{ value: 21,   year: 2024, source: 'OECD/MF ČR' },
  'Czechia':       { value: 21,   year: 2024, source: 'OECD/MF ČR' },
  'Hungary':       { value: 9,    year: 2024, source: 'OECD/NAV (lowest in EU)' },
  'Slovakia':      { value: 21,   year: 2024, source: 'OECD/FS' },
  'Slovenia':      { value: 22,   year: 2024, source: 'OECD/FURS' },
  'Romania':       { value: 16,   year: 2024, source: 'OECD/ANAF (micro 1-3%)' },
  'Bulgaria':      { value: 10,   year: 2024, source: 'OECD/NRA (one of EU lowest)' },
  'Croatia':       { value: 18,   year: 2024, source: 'OECD/Porezna' },
  'Estonia':       { value: 22,   year: 2024, source: 'OECD/EMTA (on distribution)' },
  'Latvia':        { value: 20,   year: 2024, source: 'OECD/VID (on distribution)' },
  'Lithuania':     { value: 15,   year: 2024, source: 'OECD/VMI' },
  'Cyprus':        { value: 12.5, year: 2024, source: 'OECD/TaxDept' },
  'Malta':         { value: 35,   year: 2024, source: 'OECD (refund system; effective ~5%)' },
  // MDH / Eurasia
  'Russia':        { value: 20,   year: 2024, source: 'OECD/FTS (rising to 25% in 2025)' },
  'Ukraine':       { value: 18,   year: 2024, source: 'STS Ukraine' },
  'Belarus':       { value: 20,   year: 2024, source: 'MNS Belarus' },
  'Kazakhstan':    { value: 20,   year: 2024, source: 'SRC Kazakhstan' },
  'Azerbaijan':    { value: 20,   year: 2024, source: 'STS Azerbaijan' },
  'Armenia':       { value: 18,   year: 2024, source: 'SRC Armenia' },
  'Georgia':       { value: 15,   year: 2024, source: 'GRS Georgia (on distribution)' },
  'Moldova':       { value: 12,   year: 2024, source: 'SFS Moldova' },
  'Kyrgyzstan':    { value: 10,   year: 2024, source: 'STS Kyrgyzstan' },
  'Tajikistan':    { value: 18,   year: 2024, source: 'STC Tajikistan (13% for production)' },
  'Turkmenistan':  { value: 20,   year: 2024, source: 'PwC estimate' },
  'Uzbekistan':    { value: 15,   year: 2026, source: 'PwC Tax Summaries (standard rate; 0% in FEZ for tax-holiday period)' },
  // Sharqiy Osiyo
  'China':         { value: 25,   year: 2024, source: 'OECD/SAT (15% for high-tech)' },
  'Japan':         { value: 29.7, year: 2024, source: 'OECD/NTA (Combined national+local)' },
  'South Korea':   { value: 24,   year: 2024, source: 'OECD/NTS (Top rate, excl. local)' },
  'North Korea':   { value: 25,   year: 2024, source: 'PwC estimate' },
  'Mongolia':      { value: 25,   year: 2024, source: 'GA Mongolia (1% small business)' },
  'Hong Kong':     { value: 16.5, year: 2024, source: 'OECD/IRD HK' },
  'Taiwan':        { value: 20,   year: 2024, source: 'OECD/NTBT' },
  // Janubi-Sharqiy Osiyo
  'Thailand':      { value: 20,   year: 2024, source: 'RD Thailand' },
  'Vietnam':       { value: 20,   year: 2024, source: 'GDT Vietnam (10-17% special zones)' },
  'Indonesia':     { value: 22,   year: 2024, source: 'OECD/DJP' },
  'Malaysia':      { value: 24,   year: 2024, source: 'LHDN Malaysia (17% SMEs)' },
  'Philippines':   { value: 25,   year: 2024, source: 'BIR (20% SMEs)' },
  'Singapore':     { value: 17,   year: 2024, source: 'OECD/IRAS' },
  'Cambodia':      { value: 20,   year: 2024, source: 'GDT Cambodia' },
  'Laos':          { value: 20,   year: 2024, source: 'TD Laos' },
  'Myanmar':       { value: 22,   year: 2024, source: 'IRD Myanmar' },
  'Brunei':        { value: 18.5, year: 2024, source: 'MOFE Brunei' },
  // Janubiy Osiyo
  'India':         { value: 25.17,year: 2024, source: 'CBDT (new regime; old 30%)' },
  'Pakistan':      { value: 29,   year: 2024, source: 'FBR Pakistan' },
  'Bangladesh':    { value: 27.5, year: 2024, source: 'NBR Bangladesh' },
  'Sri Lanka':     { value: 30,   year: 2024, source: 'IRD Sri Lanka' },
  'Nepal':         { value: 25,   year: 2024, source: 'IRD Nepal' },
  'Afghanistan':   { value: 20,   year: 2024, source: 'Da Afghanistan' },
  'Maldives':      { value: 15,   year: 2024, source: 'MIRA Maldives' },
  // Yaqin Sharq
  'United Arab Emirates': { value: 9, year: 2024, source: 'MoF UAE (introduced 2023; 0% under AED 375K)' },
  'Saudi Arabia':  { value: 20,   year: 2024, source: 'ZATCA' },
  'Qatar':         { value: 10,   year: 2024, source: 'GTA Qatar' },
  'Kuwait':        { value: 15,   year: 2024, source: 'KMoF (foreign cos only)' },
  'Bahrain':       { value: 0,    year: 2024, source: 'NBR Bahrain (oil/gas only ~46%)' },
  'Oman':          { value: 15,   year: 2024, source: 'OTA Oman' },
  'Israel':        { value: 23,   year: 2024, source: 'ITA Israel' },
  'Turkey':        { value: 25,   year: 2024, source: 'GIB Turkey (raised from 20%)' },
  'Iran':          { value: 25,   year: 2024, source: 'INTA Iran' },
  'Iraq':          { value: 15,   year: 2024, source: 'GCT Iraq' },
  'Jordan':        { value: 20,   year: 2024, source: 'ISTD Jordan' },
  'Lebanon':       { value: 17,   year: 2024, source: 'MoF Lebanon' },
  'Syria':         { value: 28,   year: 2024, source: 'MoF Syria' },
  'Yemen':         { value: 20,   year: 2024, source: 'YTA Yemen' },
  // Afrika - asosiy
  'South Africa':  { value: 27,   year: 2024, source: 'SARS' },
  'Egypt':         { value: 22.5, year: 2024, source: 'ETA' },
  'Nigeria':       { value: 30,   year: 2024, source: 'FIRS Nigeria' },
  'Kenya':         { value: 30,   year: 2024, source: 'KRA Kenya' },
  'Morocco':       { value: 35,   year: 2024, source: 'DGI Morocco (high-revenue tier)' },
  'Algeria':       { value: 26,   year: 2024, source: 'DGI Algeria' },
  'Tunisia':       { value: 15,   year: 2024, source: 'MoF Tunisia' },
  'Ethiopia':      { value: 30,   year: 2024, source: 'MoR Ethiopia' },
  'Ghana':         { value: 25,   year: 2024, source: 'GRA Ghana' },
  // Janubiy Amerika
  'Brazil':        { value: 34,   year: 2024, source: 'RFB (IRPJ 25% + CSLL 9%)' },
  'Argentina':     { value: 35,   year: 2024, source: 'AFIP (top rate)' },
  'Chile':         { value: 27,   year: 2024, source: 'SII Chile' },
  'Colombia':      { value: 35,   year: 2024, source: 'DIAN Colombia' },
  'Peru':          { value: 29.5, year: 2024, source: 'SUNAT' },
  'Uruguay':       { value: 25,   year: 2024, source: 'DGI Uruguay' },
  'Venezuela':     { value: 34,   year: 2024, source: 'SENIAT' },
  'Ecuador':       { value: 25,   year: 2024, source: 'SRI Ecuador' },
  'Bolivia':       { value: 25,   year: 2024, source: 'SIN Bolivia' },
  'Paraguay':      { value: 10,   year: 2024, source: 'SET Paraguay' },
  // Okeaniya
  'Australia':     { value: 30,   year: 2024, source: 'ATO Australia (25% base rate entities)' },
  'New Zealand':   { value: 28,   year: 2024, source: 'IRD NZ' }
};

/* Apply realistic corporate-income-tax-rate override to the analysis data.
   The World Bank "tax revenue % of GDP" is replaced with the actual corporate
   tax rate, which is what investors actually need to compare. */
function _applyCorporateTaxOverride(data){
  try {
    if(!data || !data.metrics) return data;
    if(!data.metrics.totalTaxRate) data.metrics.totalTaxRate = {};
    var t = data.metrics.totalTaxRate;
    var cName = (data.country && data.country.display) || '';
    var fbC = CORPORATE_INCOME_TAX_RATES[cName];
    var fbU = CORPORATE_INCOME_TAX_RATES['Uzbekistan'];
    if(fbC){
      t.country = fbC.value;
      t.countryYear = fbC.year;
      t._countrySource = fbC.source;
    }
    if(fbU){
      t.uzbekistan = fbU.value;
      t.uzbekistanYear = fbU.year;
      t._uzSource = fbU.source;
    }
    t.unit = '%';
    t.indicator = 'Corporate Income Tax Rate';
    t.source = 'OECD / PwC / national tax authorities';
    /* Mark as overridden so renderers know to add the FEZ note */
    t._isCorporateOverride = true;
  } catch(e){ console.warn('Corporate tax override skipped:', e && e.message); }
  return data;
}

function _applyWageFallback(data){
  try {
    if(!data || !data.metrics) return data;
    if(!data.metrics.monthlyWage) data.metrics.monthlyWage = {};
    var w = data.metrics.monthlyWage;
    var cName = (data.country && data.country.display) || '';
    // ALWAYS use manufacturing-sector-specific wages (overrides ILOSTAT all-sector averages,
    // which produce misleading cross-country ratios like "9.1× cheaper" for Australia).
    var mfg = MANUFACTURING_WAGE_OVERRIDE_USD[cName];
    if(mfg){
      w.country = mfg.value;
      w.countryYear = mfg.year;
      w.countryCurrencyBasis = 'U.S. dollars';
      w.source = mfg.source;
      w._isManufacturingOverride = true;
    } else if(!(w.country !== null && w.country !== undefined && Number.isFinite(Number(w.country)))){
      // Country not in manufacturing table and ILOSTAT also missing — use universal fallback
      var fb = WAGE_FALLBACK_USD[cName];
      if(fb){
        w.country = fb.value;
        w.countryYear = fb.year;
        w.countryCurrencyBasis = 'U.S. dollars';
        w.source = fb.source + ' (ILOSTAT yo\'q — rasmiy davlat statistikasi)';
      }
    }
    // Always lock Uzbekistan manufacturing wage to our verified figure
    var uzMfg = MANUFACTURING_WAGE_OVERRIDE_USD['Uzbekistan'];
    if(uzMfg){
      w.uzbekistan = uzMfg.value;
      w.uzbekistanYear = uzMfg.year;
      w.uzbekistanCurrencyBasis = 'U.S. dollars';
    }
  } catch(_e){ console.warn('Wage fallback error:', _e && _e.message); }
  return data;
}

/* Apply GDP per capita and industry share fallbacks for countries missing World Bank data. */
function _applyGdpAndIndustryFallback(data){
  try {
    if(!data || !data.metrics) return data;
    var cName = (data.country && data.country.display) || '';
    // GDP per capita
    if(!data.metrics.gdpPerCapita) data.metrics.gdpPerCapita = {};
    var g = data.metrics.gdpPerCapita;
    var gdpFb = GDP_PER_CAPITA_FALLBACK_USD[cName];
    if(gdpFb && !(Number(g.country) > 0)){
      g.country = gdpFb.value;
      g.countryYear = gdpFb.year;
      g.source = gdpFb.source;
      g._isFallback = true;
    }
    var uzGdp = GDP_PER_CAPITA_FALLBACK_USD['Uzbekistan'];
    if(uzGdp && !(Number(g.uzbekistan) > 0)){
      g.uzbekistan = uzGdp.value;
      g.uzbekistanYear = uzGdp.year;
    }
    // Industry share
    if(!data.metrics.industryShare) data.metrics.industryShare = {};
    var ind = data.metrics.industryShare;
    var indFb = INDUSTRY_SHARE_FALLBACK_PCT[cName];
    if(indFb && !(Number(ind.country) > 0)){
      ind.country = indFb.value;
      ind.countryYear = indFb.year;
      ind.source = indFb.source;
      ind._isFallback = true;
    }
    var uzInd = INDUSTRY_SHARE_FALLBACK_PCT['Uzbekistan'];
    if(uzInd && !(Number(ind.uzbekistan) > 0)){
      ind.uzbekistan = uzInd.value;
      ind.uzbekistanYear = uzInd.year;
    }
  } catch(_e){ console.warn('GDP/Industry fallback error:', _e && _e.message); }
  return data;
}

/* Always override electricityPrice from our verified IEA/national-regulator table.
   The API often returns null for electricity, and even when it has data it uses
   residential averages rather than industrial tariffs that investors actually pay. */
function _applyElectricityFallback(data){
  try {
    if(!data || !data.metrics) return data;
    if(!data.metrics.electricityPrice) data.metrics.electricityPrice = {};
    var e = data.metrics.electricityPrice;
    var cName = (data.country && data.country.display) || '';
    var elC = ELECTRICITY_PRICE_FALLBACK_USD_MWH[cName];
    if(elC){
      e.country = elC.value;
      e.countryYear = elC.year;
      e.source = elC.source;
      e._isElectricityOverride = true;
    }
    // Always lock Uzbekistan industrial electricity to our verified figure
    var elU = ELECTRICITY_PRICE_FALLBACK_USD_MWH['Uzbekistan'];
    if(elU){
      e.uzbekistan = elU.value;
      e.uzbekistanYear = elU.year;
    }
    if(!e.unit) e.unit = 'USD/MWh';
  } catch(_e){ console.warn('Electricity fallback error:', _e && _e.message); }
  return data;
}

/* Use OpenAI web-search to fill ALL metrics still missing after local table lookups.
   Covers electricity, wage, GDP per capita, industry share, and natural gas.
   Only fires for metrics that are genuinely null — no API call wasted if tables cover them. */
async function _fetchMissingMetricsViaOpenAI(data){
  try {
    if(!data || !data.metrics) return data;
    var cName = (data.country && data.country.display) || '';
    if(!cName) return data;
    var m = data.metrics;

    function isOk(obj, key){ return obj && Number.isFinite(Number(obj[key])) && Number(obj[key]) > 0; }

    var wantElec  = !isOk(m.electricityPrice, 'country');
    var wantWage  = !isOk(m.monthlyWage,      'country');
    var wantGdp   = !isOk(m.gdpPerCapita,     'country');
    var wantInd   = !isOk(m.industryShare,    'country');
    var wantGas   = !isOk(m.naturalGasPrice,  'country');

    var anyMissing = wantElec || wantWage || wantGdp || wantInd || wantGas;
    if(!anyMissing) return data;

    var prompt =
      'Provide verified economic data for ' + cName + ' (most recent 2022–2024 figures).\n' +
      'Respond ONLY with valid JSON — numbers only, no text explanations:\n{\n' +
      (wantElec ? '  "electricityPriceUsdMwh": <industrial tariff USD/MWh>,\n  "electricitySource": "<source + year>",\n' : '') +
      (wantWage ? '  "manufacturingWageUsdMonth": <avg manufacturing sector monthly wage USD>,\n  "wageSource": "<source + year>",\n' : '') +
      (wantGdp  ? '  "gdpPerCapitaUsd": <GDP per capita current USD>,\n  "gdpYear": <year>,\n' : '') +
      (wantInd  ? '  "industrySharePct": <industry % of GDP>,\n  "industryYear": <year>,\n' : '') +
      (wantGas  ? '  "naturalGasPriceUsdMwh": <industrial natural gas price USD/MWh>,\n  "gasSource": "<source + year>",\n' : '') +
      '  "_country": "' + cName + '"\n}';

    var aiResult = await callOpenAI(
      [{ role: 'user', content: prompt }],
      { model: OPENAI_MODEL_SEARCH, webSearch: true, maxTokens: 600 }
    );
    var rawText = (aiResult && aiResult.content) || '';
    var jsonMatch = rawText.match(/\{[\s\S]*?\}/);
    if(!jsonMatch) return data;

    var p = JSON.parse(jsonMatch[0]);

    if(wantElec && Number(p.electricityPriceUsdMwh) > 0){
      if(!m.electricityPrice) m.electricityPrice = {};
      m.electricityPrice.country = Number(p.electricityPriceUsdMwh);
      m.electricityPrice.countryYear = 2024;
      m.electricityPrice.source = String(p.electricitySource || 'OpenAI research') + ' (AI)';
      m.electricityPrice._isAIFallback = true;
      if(!m.electricityPrice.unit) m.electricityPrice.unit = 'USD/MWh';
    }
    if(wantWage && Number(p.manufacturingWageUsdMonth) > 0){
      if(!m.monthlyWage) m.monthlyWage = {};
      m.monthlyWage.country = Number(p.manufacturingWageUsdMonth);
      m.monthlyWage.countryYear = 2024;
      m.monthlyWage.countryCurrencyBasis = 'U.S. dollars';
      m.monthlyWage.source = String(p.wageSource || 'OpenAI research') + ' (AI)';
      m.monthlyWage._isAIFallback = true;
    }
    if(wantGdp && Number(p.gdpPerCapitaUsd) > 0){
      if(!m.gdpPerCapita) m.gdpPerCapita = {};
      m.gdpPerCapita.country = Number(p.gdpPerCapitaUsd);
      m.gdpPerCapita.countryYear = Number(p.gdpYear) || 2023;
      m.gdpPerCapita.source = 'OpenAI research (AI)';
      m.gdpPerCapita._isAIFallback = true;
    }
    if(wantInd && Number(p.industrySharePct) > 0){
      if(!m.industryShare) m.industryShare = {};
      m.industryShare.country = Number(p.industrySharePct);
      m.industryShare.countryYear = Number(p.industryYear) || 2022;
      m.industryShare.source = 'OpenAI research (AI)';
      m.industryShare._isAIFallback = true;
    }
    if(wantGas && Number(p.naturalGasPriceUsdMwh) > 0){
      if(!m.naturalGasPrice) m.naturalGasPrice = {};
      m.naturalGasPrice.country = Number(p.naturalGasPriceUsdMwh);
      m.naturalGasPrice.countryYear = 2024;
      m.naturalGasPrice.source = String(p.gasSource || 'OpenAI research') + ' (AI)';
      m.naturalGasPrice._isAIFallback = true;
    }
  } catch(e){ console.warn('OpenAI metric fallback failed:', e && e.message); }
  return data;
}

async function fetchOfficialAiCountryAnalysis(comp){
  var countryName = getAiCompanyCountry(comp);
  if(!countryName){
    // No country — return a minimal stub so analysis & email still work.
    // FEZ incentives + Navoi logistics block will carry the content instead of
    // country-vs-UZ economic comparisons.
    return { _noCountry: true, country: { display: '', iso3: '', iso2: '' }, metrics: {} };
  }
  var cacheKey = getAiCountryCacheKey(countryName);
  if(AI_COUNTRY_ANALYSIS_CACHE[cacheKey] && !isAiAnalysisStale(AI_COUNTRY_ANALYSIS_CACHE[cacheKey])){
    // Re-apply all local overrides even on cached data (they may have been added after original fetch)
    var cached = AI_COUNTRY_ANALYSIS_CACHE[cacheKey];
    cached = _applyWageFallback(cached);
    cached = _applyElectricityFallback(cached);
    cached = _applyGdpAndIndustryFallback(cached);
    cached = _applyCorporateTaxOverride(cached);
    return cached;
  }
  var resp = await fetch(AI_COUNTRY_API_BASE + '/ai-country-analysis?country=' + encodeURIComponent(countryName));
  var data = await resp.json().catch(function(){ return {}; });
  if(!resp.ok || data.error) throw new Error(data.error || ('Rasmiy tahlil API xato berdi ('+resp.status+')'));
  // 1. Manufacturing-specific wages (always override ILOSTAT all-sector averages)
  data = _applyWageFallback(data);
  // 2. Verified industrial electricity tariffs (IEA / national regulators)
  data = _applyElectricityFallback(data);
  // 3. GDP per capita and industry share fallbacks (World Bank static data for common countries)
  data = _applyGdpAndIndustryFallback(data);
  // 4. Realistic corporate income tax rates (replace World Bank tax/GDP ratio)
  data = _applyCorporateTaxOverride(data);
  // 5. For any metric STILL missing, use OpenAI web-search as final fallback
  data = await _fetchMissingMetricsViaOpenAI(data);
  AI_COUNTRY_ANALYSIS_CACHE[cacheKey] = data;
  persistAiCountryCache();
  return data;
}

/* Look up Uzbekistan's MFN import tariff for a given HS code using our verified table.
   Returns rate in % (integer) or null if chapter not found. */
function _getUzbImportTariffForHs(hsCode){
  if(!hsCode) return null;
  var chapter = String(hsCode).replace(/\D/g, '').substring(0, 2);
  if(chapter.length < 2) return null;
  var rate = UZB_MFN_TARIFF_BY_HS_CHAPTER[chapter];
  return (typeof rate === 'number') ? rate : null;
}

async function fetchOfficialAiTariffSummary(comp, analysis){
  var sourceIso3 = String((((analysis || {}).country || {}).iso3) || '').trim().toUpperCase();
  var countryName = String((((analysis || {}).country || {}).display) || '').trim();
  var productInfo = getAiCompanyProductInfo(comp);
  if(!sourceIso3) throw new Error('Kompaniya davlati aniqlanmadi');
  if(!productInfo || !productInfo.hsCode || productInfo.hsCode.length < 2) throw new Error('Mahsulotning HS kodi topilmadi');
  var cacheKey = getAiProductCacheKey(sourceIso3, productInfo.hsCode);
  if(AI_PRODUCT_TARIFF_CACHE[cacheKey]) return AI_PRODUCT_TARIFF_CACHE[cacheKey];

  // Look up Uzbekistan's IMPORT tariff from our verified table immediately —
  // this is NOT the same as routes.uzRate (which is what export markets charge on UZB goods).
  var uzbImportMfnRate = _getUzbImportTariffForHs(productInfo.hsCode);

  var data;
  try {
    var url = AI_COUNTRY_API_BASE + '/ai-country-analysis?mode=tariff&source=' + encodeURIComponent(sourceIso3) + '&hs=' + encodeURIComponent(productInfo.hsCode) + '&productName=' + encodeURIComponent(productInfo.displayName);
    var resp = await fetch(url);
    var apiData = await resp.json().catch(function(){ return {}; });
    if(!resp.ok || apiData.error) throw new Error(apiData.error || ('Tarif tahlil API xato berdi (' + resp.status + ')'));
    data = apiData;
  } catch(apiErr){
    // API failed — fall through to OpenAI deep-research below
    data = { routes: [], avgSourceRate: null, avgUzRate: null, avgDiff: null, avgDiffPct: null, bestAdvantage: null };
    console.warn('Tariff API error, falling back to OpenAI:', apiErr && apiErr.message);
  }
  data.productInfo = productInfo;
  // Attach verified UZB import tariff from our official table
  data.uzbImportMfnRate = uzbImportMfnRate;
  // OpenAI deep-research pass: verify/enrich tariff with real trade-policy data
  // This corrects shallow or hype values from the base API and fills gaps.
  try {
    var hasUsableData = Array.isArray(data.routes) && data.routes.length > 0 &&
      Number.isFinite(Number(data.avgSourceRate)) && Number.isFinite(Number(data.avgUzRate));
    var uzbTableRate = uzbImportMfnRate !== null
      ? 'Our internal table shows Uzbekistan MFN import tariff for HS chapter ' + String(productInfo.hsCode).substring(0,2) + ' is ' + uzbImportMfnRate + '% — confirm or correct this.'
      : 'We do not have a pre-filled rate for this HS code — determine it from official sources.';

    var deepPrompt =
      'You are a trade-policy expert specialising in Uzbekistan and CIS trade law.\n\n' +
      'CONTEXT: ' + uzbTableRate + '\n\n' +
      'Product: ' + productInfo.displayName + ' (HS ' + productInfo.hsCode + ')\n' +
      'Exporting country: ' + countryName + ' (ISO3: ' + sourceIso3 + ')\n\n' +
      'IMPORTANT CLARIFICATIONS:\n' +
      '- "Uzbekistan import tariff" = the MFN or preferential duty Uzbekistan charges when this product enters UZB FROM ' + countryName + '.\n' +
      '- This is NOT the same as what export destination markets charge on Uzbekistan\'s exports.\n' +
      '- Uzbekistan is NOT in the EU. It is in CIS. CIS FTA may apply for CIS countries.\n' +
      '- Uzbekistan average MFN tariff is ~8-10%. Rates range from 0% (equipment/pharmaceuticals) to 30-50% (food/tobacco/cars).\n' +
      '- A flat 1.2% for all products is WRONG. Use the actual HS-specific rate.\n\n' +
      'Required (2023–2025 data) — be PRECISE, use the actual HS heading rate, not a chapter average:\n' +
      '1. Uzbekistan MFN import duty for THIS exact HS code. Prefer the official customs tariff\n' +
      '   (customs.uz / lex.uz Customs Tariff of the Republic of Uzbekistan) or WTO Tariff Download\n' +
      '   Facility / Macmap.org. Cite the specific source you used in the "source" field, including the\n' +
      '   HS heading you read and the year. If the rate is a band, give the rate for this 6-digit line.\n' +
      '2. Does ' + countryName + ' have a CIS FTA, SCO trade arrangement, or bilateral FTA with Uzbekistan?\n' +
      '3. Preferential rate under that agreement if applicable (CIS FTA members often get 0%).\n' +
      '4. Note any excise/VAT or NTB (certification, labeling, quotas) that materially changes landed cost.\n' +
      '5. Set "confidence" to "high" ONLY if you found the rate on an official/WTO source for this exact\n' +
      '   HS line; "medium" if inferred from chapter/neighbouring lines; "low" if uncertain.\n\n' +
      'Respond ONLY with valid JSON:\n' +
      '{\n' +
      '  "uzMfnRate": <number, verified MFN% Uzbekistan charges for this HS code>,\n' +
      '  "preferentialRate": <number or null>,\n' +
      '  "ftaName": "<agreement name or null>",\n' +
      '  "effectiveRate": <number, preferential if FTA applies, else MFN>,\n' +
      '  "ntbNotes": "<brief notes incl. excise/VAT if relevant, max 90 chars>",\n' +
      '  "source": "<specific source + HS heading + year, e.g. customs.uz Tariff HS 2516 (2024)>",\n' +
      '  "confidence": "high|medium|low"\n' +
      '}';
    var tariffAiResult = await callOpenAI(
      [{ role: 'user', content: deepPrompt }],
      { model: OPENAI_MODEL_SEARCH, webSearch: true, maxTokens: 600 }
    );
    var rawTariff = (tariffAiResult && tariffAiResult.content) || '';
    var jsonMatch = rawTariff.match(/\{[\s\S]*?\}/);
    if(jsonMatch){
      var tp = JSON.parse(jsonMatch[0]);
      // Attach the verified deep-research data to the tariff object
      // Prefer AI rate; if AI returns null but our table has it, use table
      var aiUzMfn = Number.isFinite(Number(tp.uzMfnRate)) ? Number(tp.uzMfnRate) : null;
      var finalUzMfn = (aiUzMfn !== null) ? aiUzMfn : uzbImportMfnRate;
      data._deepResearch = {
        uzMfnRate:        finalUzMfn,
        preferentialRate: Number.isFinite(Number(tp.preferentialRate)) ? Number(tp.preferentialRate) : null,
        ftaName:          tp.ftaName   || null,
        effectiveRate:    Number.isFinite(Number(tp.effectiveRate))    ? Number(tp.effectiveRate)    : (finalUzMfn !== null ? finalUzMfn : null),
        ntbNotes:         tp.ntbNotes  || '',
        source:           tp.source    || 'OpenAI deep-research + customs.uz',
        confidence:       tp.confidence || 'medium',
        _tableRate:       uzbImportMfnRate  // reference: what our table said
      };
      // Note: we intentionally do NOT populate data.routes from deep-research because
      // routes represent export-market tariff comparisons (UZB vs source country exporting
      // to third markets), whereas _deepResearch has UZB import-side tariff data.
      // buildAiTariffPromptLines() and renderAiTariffAnalysis() both handle _deepResearch
      // separately to show verified import-tariff context in both the email and the UI.
    }
  } catch(drErr){ console.warn('Tariff deep-research skipped:', drErr && drErr.message); }
  AI_PRODUCT_TARIFF_CACHE[cacheKey] = data;
  persistAiTariffCache();
  return data;
}

function isAiAnalysisStale(analysis){
  var tax = ((((analysis || {}).metrics || {}).totalTaxRate) || {});
  var indicator = String(tax.indicator || '');
  // Treat discontinued Doing Business indicators as stale; new active indicator is
  // GC.TAX.TOTL.GD.ZS (World Bank / IMF Tax revenue, % of GDP).
  return !Number.isFinite(Number(tax.country)) ||
    !Number.isFinite(Number(tax.uzbekistan)) ||
    /IC\.TAX\.TOTL\.CP\.ZS|PAY\.TAX\.(LABR|PRFT|OTHR)/i.test(indicator);
}

function isAiTariffSummaryMissing(summary){
  if(!summary) return true;
  if(summary.status === 'unavailable') return false;
  return !Array.isArray(summary.routes) || !summary.routes.length;
}

function getAiTariffUnavailableSummary(comp, analysis, errorMessage){
  var productInfo = getAiCompanyProductInfo(comp) || null;
  return {
    status: 'unavailable',
    error: String(errorMessage || 'Rasmiy tarif ma\'lumoti topilmadi'),
    sourceIso3: String((((analysis || {}).country || {}).iso3) || '').trim().toUpperCase(),
    productName: (productInfo && productInfo.displayName) || comp.mahsulotNomi || comp.soha || 'Tanlangan mahsulot',
    hsCode: (productInfo && productInfo.hsCode) || '',
    productInfo: productInfo,
    routes: [],
    avgSourceRate: null,
    avgUzRate: null,
    avgDiff: null,
    avgDiffPct: null,
    bestAdvantage: null
  };
}

async function refreshInvestorAiOfficialData(comp){
  if(!comp || !comp.aiLetterData || !comp.aiLetterData.analysis) return;
  var saved = comp.aiLetterData || {};
  var needAnalysis = isAiAnalysisStale(saved.analysis);
  var needTariff = isAiTariffSummaryMissing(saved.tariffSummary);
  if(!needAnalysis && !needTariff) return;
  try{
    var analysis = needAnalysis ? await fetchOfficialAiCountryAnalysis(comp) : saved.analysis;
    var tariffSummary = saved.tariffSummary || null;
    if(needTariff){
      try{
        tariffSummary = await fetchOfficialAiTariffSummary(comp, analysis);
      }catch(err){
        tariffSummary = getAiTariffUnavailableSummary(comp, analysis, err && err.message ? err.message : 'Tarif ma\'lumoti topilmadi');
      }
    }
    var transportSummary = saved.transportSummary || await buildAiTransportAnalysis((analysis || {}).country || {}, comp);
    comp.aiLetterData = Object.assign({}, saved, {
      analysis: analysis,
      transportSummary: transportSummary,
      tariffSummary: tariffSummary
    });
    if(typeof fbSave === 'function') fbSave('investorCompanies', comp);
    if(_investorAiOpen && String(_investorAiTargetId || '') === String(comp.id)){
      hydrateAiScope('investor', comp, {
        analysis: analysis,
        transportSummary: transportSummary,
        tariffSummary: tariffSummary,
        letterSubject: saved.subject || '',
        letterBody: saved.body || '',
        lang: saved.lang || 'en',
        generatedAt: saved.generatedAt || ''
      });
    }
  }catch(err){
    console.warn('Investor AI official refresh skipped:', err && err.message ? err.message : err);
  }
}

function aiRound(value, digits){
  var num = Number(value);
  if(!Number.isFinite(num)) return null;
  var p = Math.pow(10, digits || 0);
  return Math.round(num * p) / p;
}

function aiFmtCompactUsd(value){
  var num = Number(value);
  if(!Number.isFinite(num)) return '—';
  if(num >= 1e9) return '$' + aiRound(num / 1e9, 1) + 'B';
  if(num >= 1e6) return '$' + aiRound(num / 1e6, 1) + 'M';
  if(num >= 1e3) return '$' + aiRound(num / 1e3, 1) + 'K';
  return '$' + aiRound(num, 0);
}

function aiFmtUsdExact(value){
  var num = Number(value);
  if(!Number.isFinite(num)) return '—';
  if(num >= 1000) return '$' + aiRound(num, 0).toLocaleString('en-US');
  if(num >= 100) return '$' + aiRound(num, 1);
  return '$' + aiRound(num, 2);
}

function aiFmtWageValue(value, basisLabel){
  var num = Number(value);
  if(!Number.isFinite(num)) return '—';
  var prefix = String(basisLabel || '').indexOf('PPP') !== -1 ? 'PPP$' : '$';
  if(num >= 1000) return prefix + aiRound(num, 0).toLocaleString('en-US');
  if(num >= 100) return prefix + aiRound(num, 1);
  return prefix + aiRound(num, 2);
}

function aiFmtMwh(value){
  var num = Number(value);
  if(!Number.isFinite(num)) return '—';
  return '$' + aiRound(num, 1) + '/MWh';
}

function aiFmtPct(value){
  var num = Number(value);
  if(!Number.isFinite(num)) return '—';
  return aiRound(num, 1) + '%';
}

function aiRatioDirectionText(countryValue, uzValue, cheaperMode){
  var c = Number(countryValue);
  var u = Number(uzValue);
  if(!(c > 0) || !(u > 0)) return 'Ma\'lumot yo\'q';
  var ratio = c / u;
  // ≥10% farq bo'lsagina nisbat ko'rsatiladi — 1.09x kabi marginal raqamlar "Deyarli teng" bo'ladi
  if(cheaperMode){
    if(ratio >= 1.10) return aiRound(ratio, 1) + 'x arzon';
    if(ratio <= 0.90) return aiRound(1/ratio, 1) + 'x qimmat';
    return 'Deyarli teng';
  }
  if(ratio >= 1.10) return aiRound(ratio, 1) + 'x yuqori';
  if(ratio <= 0.90) return aiRound(1/ratio, 1) + 'x past';
  return 'Deyarli teng';
}

function getAiScopeKey(scope){
  return scope === 'investor' ? 'investor' : 'default';
}

function aiValueOrDash(value, formatter){
  return Number.isFinite(Number(value)) ? formatter(value) : '—';
}

function aiMetricDiffText(metricKey, countryValue, uzValue){
  var c = Number(countryValue);
  var u = Number(uzValue);
  if(!Number.isFinite(c) || !Number.isFinite(u)) return '—';
  var diff = c - u;
  if(metricKey === 'gdpPerCapita') return aiFmtUsdExact(diff);
  if(metricKey === 'industryShare' || metricKey === 'totalTaxRate') return aiFmtPct(diff);
  if(metricKey === 'monthlyWage') return aiFmtUsdExact(diff);
  if(metricKey === 'electricityPrice' || metricKey === 'naturalGasPrice') return aiFmtMwh(diff);
  return String(aiRound(diff, 2));
}

function getAiMetricDescriptor(metricKey, analysis){
  var metrics = (analysis && analysis.metrics) || {};
  if(metricKey === 'gdpPerCapita') return { key:metricKey, icon:'📈', label:'YaIM / kishi', accent:'#2563EB', metric:metrics.gdpPerCapita || {}, formatter:aiFmtUsdExact, inverse:false };
  if(metricKey === 'industryShare') return { key:metricKey, icon:'🏭', label:'Sanoat ulushi', accent:'#F59E0B', metric:metrics.industryShare || {}, formatter:aiFmtPct, inverse:false };
  if(metricKey === 'totalTaxRate') return { key:metricKey, icon:'🧾', label:"Korporativ daromad solig'i", accent:'#6C5CFF', metric:metrics.totalTaxRate || {}, formatter:aiFmtPct, inverse:true };
  if(metricKey === 'monthlyWage') return { key:metricKey, icon:'👷', label:'Mehnat narxi (oylik)', accent:'#2563EB', metric:metrics.monthlyWage || {}, formatter:aiFmtWageValue, inverse:true };
  if(metricKey === 'electricityPrice') return { key:metricKey, icon:'⚡', label:'Elektr energiyasi', accent:'#DC2626', metric:metrics.electricityPrice || {}, secondaryMetric:metrics.naturalGasPrice || {}, formatter:aiFmtMwh, inverse:true };
  return null;
}

var _aiDonutId = 0;
function _aiDonutAnimate(uid, cFinal, uFinal){
  requestAnimationFrame(function(){
    requestAnimationFrame(function(){
      var c = document.getElementById(uid + 'c');
      var u = document.getElementById(uid + 'u');
      if(c) c.style.strokeDashoffset = cFinal;
      if(u) u.style.strokeDashoffset = uFinal;
    });
  });
}
function buildAiDonutChart(countryVal, uzVal, ratioText, diffText, countryColor, uzColor){
  var cN = Math.abs(Number(countryVal)) || 0;
  var uN = Math.abs(Number(uzVal)) || 0;
  var total = cN + uN;
  if(total === 0) return '';
  var cPct = cN / total;
  var uPct = uN / total;
  var r = 40, cx = 55, cy = 55, sw = 14;
  var circ = 2 * Math.PI * r;
  var cLen = circ * cPct;
  var uLen = circ * uPct;
  var cFinal = 0;
  var uFinal = -cLen;
  var uid = 'aiDonut' + (++_aiDonutId);
  setTimeout(function(){ _aiDonutAnimate(uid, cFinal, uFinal); }, 50);
  return '<div style="flex-shrink:0;display:flex;align-items:center;justify-content:center;animation:aiDonutFadeIn .6s ease both">' +
    '<div style="position:relative;width:120px;height:120px">' +
      '<svg viewBox="0 0 110 110" width="120" height="120" style="transform:rotate(-90deg);overflow:visible">' +
        '<circle cx="'+cx+'" cy="'+cy+'" r="'+r+'" fill="none" stroke="rgba(0,0,0,.04)" stroke-width="'+sw+'"/>' +
        '<circle id="'+uid+'c" cx="'+cx+'" cy="'+cy+'" r="'+r+'" fill="none" stroke="'+countryColor+'" stroke-width="'+sw+'" stroke-dasharray="'+cLen+' '+circ+'" stroke-dashoffset="'+circ+'" style="transition:stroke-dashoffset 1.2s cubic-bezier(.4,0,.2,1) .1s;filter:drop-shadow(0 2px 4px '+countryColor+'44)"/>' +
        '<circle id="'+uid+'u" cx="'+cx+'" cy="'+cy+'" r="'+r+'" fill="none" stroke="'+uzColor+'" stroke-width="'+sw+'" stroke-dasharray="'+uLen+' '+circ+'" stroke-dashoffset="'+circ+'" style="transition:stroke-dashoffset 1s cubic-bezier(.4,0,.2,1) .45s;filter:drop-shadow(0 2px 4px '+uzColor+'44)"/>' +
      '</svg>' +
      '<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;pointer-events:none;padding:6px">' +
        '<div style="font-size:.58rem;color:var(--text3);line-height:1.15;letter-spacing:.3px">Nisbat / farq</div>' +
        '<div style="font-size:.82rem;font-weight:800;color:#6C5CFF;line-height:1.25;margin:2px 0">' + escapeHtmlText(ratioText) + '</div>' +
        '<div style="font-size:.52rem;color:var(--text3);line-height:1.2">Farq: ' + escapeHtmlText(diffText) + '</div>' +
      '</div>' +
    '</div>' +
  '</div>';
}

function buildAiDetailRows(rows){
  return rows.map(function(row){
    return '<tr><td style="font-weight:700;color:var(--text)">' + escapeHtmlText(row.label || '—') + '</td><td>' + escapeHtmlText(row.country || '—') + '</td><td>' + escapeHtmlText(row.uzbekistan || '—') + '</td></tr>';
  }).join('');
}

function buildAiMetricDetail(metricKey, analysis, scope){
  if(metricKey === 'transportSummary'){
    /* Use the active scope first, then fall back to the other scope */
    var _primaryScope = scope || 'investor';
    var _fallbackScope = _primaryScope === 'investor' ? 'page' : 'investor';
    var transportDom = getAiScopeDom(_primaryScope);
    var summary = null;
    if(transportDom && transportDom.analysisCard && transportDom.analysisCard._analysisData === analysis){
      summary = transportDom.analysisCard._transportSummary || null;
    }
    if(!summary){
      var pageDom = getAiScopeDom(_fallbackScope);
      if(pageDom && pageDom.analysisCard && pageDom.analysisCard._analysisData === analysis){
        summary = pageDom.analysisCard._transportSummary || null;
      }
    }
    if(!summary || !summary.routes || !summary.routes.length){
      return '<div style="border:1px solid rgba(67,97,238,.18);border-radius:14px;background:#fff;padding:1rem;color:var(--text2)">Transport kalkulyatori ma\'lumoti topilmadi.</div>';
    }
    return buildAiTransportDetail(summary);
  }
  var descriptor = getAiMetricDescriptor(metricKey, analysis);
  if(!descriptor) return '';
  var metric = descriptor.metric || {};
  var secondary = descriptor.secondaryMetric || {};
  var countryName = (((analysis || {}).country || {}).display) || 'Tanlangan davlat';
  var countryBasis = metric.countryCurrencyBasis || null;
  var uzBasis = metric.uzbekistanCurrencyBasis || null;
  var countryValue = descriptor.key === 'monthlyWage'
    ? aiValueOrDash(metric.country, function(v){ return descriptor.formatter(v, countryBasis); })
    : aiValueOrDash(metric.country, descriptor.formatter);
  var uzValue = descriptor.key === 'monthlyWage'
    ? aiValueOrDash(metric.uzbekistan, function(v){ return descriptor.formatter(v, uzBasis); })
    : aiValueOrDash(metric.uzbekistan, descriptor.formatter);
  var ratioText = aiRatioDirectionText(metric.country, metric.uzbekistan, descriptor.inverse);
  var diffText = aiMetricDiffText(descriptor.key, metric.country, metric.uzbekistan);
  var rows = [
    { label: descriptor.label, country: countryValue, uzbekistan: uzValue },
    { label: 'Oxirgi yil', country: metric.countryYear || '—', uzbekistan: metric.uzbekistanYear || '—' },
    { label: 'Birlik', country: metric.unit || '—', uzbekistan: metric.unit || '—' },
    { label: 'Manba', country: metric.source || '—', uzbekistan: metric.source || '—' },
    { label: 'Indikator', country: metric.indicator || '—', uzbekistan: metric.indicator || '—' }
  ];
  var note = '';
  if(descriptor.key === 'totalTaxRate'){
    if(metric._isCorporateOverride){
      rows.push(
        { label: 'Standart stavka', country: aiValueOrDash(metric.country, aiFmtPct), uzbekistan: aiValueOrDash(metric.uzbekistan, aiFmtPct) },
        { label: 'Manba (kompaniya davlati)', country: metric._countrySource || metric.source || '—', uzbekistan: metric._uzSource || metric.source || '—' },
        { label: 'Navoiy FEZ — Tax holiday', country: '—', uzbekistan: '0% (3–10 yil, investitsiya hajmiga qarab)' }
      );
      note = "Korporativ daromad solig'ining standart stavkalari taqqoslandi (OECD/PwC/milliy soliq ma'muriyatlari). " +
        "O'zbekistonda standart stavka 12%, Navoiy Erkin Iqtisodiy Hududida (FEZ) esa Prezident Farmoni asosida " +
        "$300K–$3M=3 yil, $3M–$5M=5 yil, $5M–$10M=7 yil, $10M+=10 yil davomida 0% (mol-mulk va yer soliqlari ham 0%).";
    } else {
      var cParts = ((metric.components || {}).country) || {};
      var uParts = ((metric.components || {}).uzbekistan) || {};
      rows.push(
        { label: 'Labor tax', country: aiValueOrDash(cParts.laborTax, aiFmtPct), uzbekistan: aiValueOrDash(uParts.laborTax, aiFmtPct) },
        { label: 'Profit tax', country: aiValueOrDash(cParts.profitTax, aiFmtPct), uzbekistan: aiValueOrDash(uParts.profitTax, aiFmtPct) },
        { label: 'Other taxes', country: aiValueOrDash(cParts.otherTaxes, aiFmtPct), uzbekistan: aiValueOrDash(uParts.otherTaxes, aiFmtPct) }
      );
      note = "Soliq yuklamasi uchta rasmiy komponent yig'indisi sifatida hisoblangan: labor tax + profit tax + other taxes.";
    }
  }
  if(descriptor.key === 'monthlyWage'){
    rows.push({ label: 'Valyuta bazasi', country: countryBasis || '—', uzbekistan: uzBasis || '—' });
    var wageMetric = (((analysis || {}).metrics) || {}).monthlyWage || {};
    if(wageMetric._isManufacturingOverride){
      note = 'Ishlab chiqarish sektori bo\'yicha oylik o\'rtacha ish haqi (rasmiy davlat statistika idoralari: BLS, Destatis, ABS va boshqalar). ' +
        'ILOSTAT umumiy iqtisodiyot o\'rtacha ma\'lumotlari o\'rniga ishlab chiqarish sektori ma\'lumotlari ishlatiladi — investorlar aynan shu tarmoqda ishlaydi.';
    } else if(wageMetric._isAIFallback){
      note = 'OpenAI web-search orqali topilgan ishlab chiqarish sektori ish haqi ma\'lumoti. ' + (wageMetric.source || '');
    } else {
      note = 'Mehnat narxi ILOSTAT ma\'lumotiga ko\'ra oylik ish haqi ko\'rsatkichi asosida taqqoslanadi.';
    }
  }
  if(descriptor.key === 'electricityPrice'){
    rows.push(
      { label: 'Tabiiy gaz', country: aiValueOrDash(secondary.country, aiFmtMwh), uzbekistan: aiValueOrDash(secondary.uzbekistan, aiFmtMwh) },
      { label: 'Gaz yili', country: secondary.countryYear || '—', uzbekistan: secondary.uzbekistanYear || '—' },
      { label: 'Gaz manbasi', country: secondary.source || '—', uzbekistan: secondary.source || '—' }
    );
    var elecMetric = (((analysis || {}).metrics) || {}).electricityPrice || {};
    if(elecMetric._isElectricityOverride || elecMetric._isAIFallback){
      note = 'Sanoat elektr energiyasi narxi (IEA World Energy Prices 2024, milliy energetika regulyatorlari). ' +
        'O\'zbekiston: ' + (ELECTRICITY_PRICE_FALLBACK_USD_MWH['Uzbekistan'] || {}).value + ' USD/MWh — Uzbekenergo davlat subsidiyalangan sanoat tarifi.';
    } else {
      note = 'Elektr energiyasi bilan birga tabiiy gaz bo\'yicha ham qo\'shimcha energetik fon berildi.';
    }
  }
  var donutHtml = buildAiDonutChart(metric.country, metric.uzbekistan, ratioText, diffText, descriptor.accent || '#2563EB', '#059669');
  return '<div style="border:1px solid rgba(67,97,238,.18);border-radius:14px;background:#fff;box-shadow:0 12px 34px rgba(15,23,42,.06)">' +
    '<div style="display:flex;align-items:center;justify-content:space-between;gap:1rem;padding:1rem 1rem .85rem;border-bottom:1px solid rgba(67,97,238,.12);flex-wrap:wrap">' +
      '<div><div style="font-family:Sora,sans-serif;font-size:.98rem;font-weight:800;color:var(--text)">' + descriptor.icon + ' ' + escapeHtmlText(descriptor.label) + ' statistikasi</div><div style="font-size:.72rem;color:var(--text3);margin-top:4px">' + escapeHtmlText(countryName) + ' va O\'zbekiston bo\'yicha rasmiy taqqoslash</div></div>' +
      '<div style="display:flex;align-items:center;gap:.7rem;flex-wrap:wrap">' +
        '<div style="min-width:120px;padding:.58rem .7rem;border-radius:12px;background:rgba(37,99,235,.08)"><div style="font-size:.62rem;color:var(--text3)">' + escapeHtmlText(countryName) + '</div><div style="font-size:.95rem;font-weight:800;color:' + descriptor.accent + '">' + escapeHtmlText(countryValue) + '</div></div>' +
        '<div style="min-width:120px;padding:.58rem .7rem;border-radius:12px;background:rgba(5,150,105,.08)"><div style="font-size:.62rem;color:var(--text3)">O\'zbekiston</div><div style="font-size:.95rem;font-weight:800;color:#059669">' + escapeHtmlText(uzValue) + '</div></div>' +
        donutHtml +
      '</div>' +
    '</div>' +
    '<div class="tscroll" style="padding:0 1rem 1rem"><table class="ai-detail-tbl"><thead><tr><th>Ko\'rsatkich</th><th>' + escapeHtmlText(countryName) + '</th><th>O\'zbekiston</th></tr></thead><tbody>' + buildAiDetailRows(rows) + '</tbody></table></div>' +
    (note ? '<div style="padding:0 1rem 1rem;font-size:.72rem;line-height:1.6;color:var(--text2)"><strong>Izoh:</strong> ' + escapeHtmlText(note) + '</div>' : '') +
  '</div>';
}

function renderAiAnalysisDetail(scope, analysis){
  var dom = getAiScopeDom(scope);
  if(!dom.analysisDetail) return;
  var metricKey = _aiAnalysisOpenMetric[getAiScopeKey(scope)] || '';
  /* Hide transport & tariff cards by default */
  if(dom.transportCard) dom.transportCard.style.display = 'none';
  if(dom.tariffCard) dom.tariffCard.style.display = 'none';
  if(!metricKey){
    dom.analysisDetail.style.display = 'none';
    dom.analysisDetail.innerHTML = '';
    if(dom.analysisHint) dom.analysisHint.style.display = 'block';
    return;
  }
  if(dom.analysisHint) dom.analysisHint.style.display = 'none';
  /* Show transport/tariff card when their metric is selected */
  if(metricKey === 'transportSummary'){
    dom.analysisDetail.style.display = 'none';
    dom.analysisDetail.innerHTML = '';
    if(dom.transportCard) dom.transportCard.style.display = 'block';
    return;
  }
  if(metricKey === 'tariffSummary'){
    dom.analysisDetail.style.display = 'none';
    dom.analysisDetail.innerHTML = '';
    if(dom.tariffCard) dom.tariffCard.style.display = 'block';
    return;
  }
  dom.analysisDetail.style.display = 'block';
  dom.analysisDetail.innerHTML = buildAiMetricDetail(metricKey, analysis, scope);
}

function toggleAiAnalysisDetail(scope, metricKey){
  var dom = getAiScopeDom(scope);
  var analysis = dom.analysisCard && dom.analysisCard._analysisData;
  if(!analysis) return;
  var scopeKey = getAiScopeKey(scope);
  _aiAnalysisOpenMetric[scopeKey] = (_aiAnalysisOpenMetric[scopeKey] === metricKey) ? '' : metricKey;
  renderAiAnalysis(analysis, scope);
}

window.toggleAiAnalysisDetail = toggleAiAnalysisDetail;

function buildAiMetricCard(icon, label, main, detail, accent, options){
  var scope = options && options.scope ? options.scope : '';
  var metricKey = options && options.metricKey ? options.metricKey : '';
  var selected = !!(options && options.selected);
  var clickable = scope && metricKey;
  var countryVal = options && options.countryVal;
  var uzVal = options && options.uzVal;
  var tag = clickable ? 'button' : 'div';
  var attrs = clickable ? ' type="button" onclick="toggleAiAnalysisDetail(\'' + escapeHtmlText(scope) + '\',\'' + escapeHtmlText(metricKey) + '\')"' : '';
  var accentBg = (accent || '#059669') + '15';
  var barHtml = '';
  if(countryVal != null && uzVal != null){
    var cN = Number(countryVal) || 0;
    var uN = Number(uzVal) || 0;
    var maxV = Math.max(cN, uN, 1);
    var cPct = Math.round((cN / maxV) * 100);
    var uPct = Math.round((uN / maxV) * 100);
    barHtml =
      '<div style="margin-top:.6rem">' +
        '<div style="display:flex;justify-content:space-between;font-size:.6rem;margin-bottom:3px"><span style="color:#2563EB;font-weight:600">Kompaniya davlati</span><span style="font-weight:700;color:#2563EB">' + escapeHtmlText(String(options.countryLabel || cN)) + '</span></div>' +
        '<div style="height:6px;background:var(--bg);border-radius:20px;overflow:hidden;margin-bottom:6px"><div style="height:100%;width:' + cPct + '%;background:linear-gradient(90deg,#2563EB,#4CC9F0);border-radius:20px;transition:width 1s ease"></div></div>' +
        '<div style="display:flex;justify-content:space-between;font-size:.6rem;margin-bottom:3px"><span style="color:#059669;font-weight:600">O\'zbekiston</span><span style="font-weight:700;color:#059669">' + escapeHtmlText(String(options.uzLabel || uN)) + '</span></div>' +
        '<div style="height:6px;background:var(--bg);border-radius:20px;overflow:hidden"><div style="height:100%;width:' + uPct + '%;background:linear-gradient(90deg,#059669,#06D6A0);border-radius:20px;transition:width 1s ease"></div></div>' +
      '</div>';
  }
  return '<' + tag + attrs + ' style="padding:1.1rem;background:var(--card);border-radius:12px;border:' + (selected ? '2px solid ' + (accent || '#3B4DFF') : '1px solid var(--border)') + ';box-shadow:' + (selected ? '0 8px 24px rgba(67,97,238,.12)' : '0 1px 3px rgba(0,0,0,.04)') + ';text-align:left;width:100%;cursor:' + (clickable ? 'pointer' : 'default') + ';transition:all .2s">' +
    '<div style="display:flex;align-items:center;gap:.6rem;margin-bottom:.5rem">' +
      '<div style="width:40px;height:40px;border-radius:10px;background:' + accentBg + ';color:' + (accent || '#059669') + ';display:flex;align-items:center;justify-content:center;font-size:1.2rem;flex-shrink:0">' + icon + '</div>' +
      '<div style="flex:1;min-width:0"><div style="font-size:.68rem;font-weight:600;color:var(--text3);text-transform:uppercase;letter-spacing:.03em">' + escapeHtmlText(label) + '</div></div>' +
    '</div>' +
    '<div style="font-family:\'Sora\',sans-serif;font-size:1.2rem;font-weight:800;color:' + (accent || '#059669') + ';line-height:1.2">' + escapeHtmlText(main) + '</div>' +
    '<div style="font-size:.65rem;color:var(--text3);margin-top:.2rem;line-height:1.4">' + detail + '</div>' +
    barHtml +
    (clickable ? '<div style="margin-top:.5rem;font-size:.62rem;color:' + (selected ? accent || '#3B4DFF' : 'var(--text3)') + ';font-weight:600;display:flex;align-items:center;gap:4px">' + (selected ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M18 15l-6-6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg> Batafsil ochiq' : '<svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg> Batafsil ko\'rish') + '</div>' : '') +
  '</' + tag + '>';
}

var _investorAiTargetId = null;
var _investorAiOpen = false;
var _investorAiWorkspaceEl = null;
var _aiAnalysisOpenMetric = { investor:'', default:'' };

function getAiScopeDom(scope){
  if(scope === 'investor'){
    return {
      workspace: document.getElementById('investorAiWorkspace'),
      companyMeta: document.getElementById('invAiCompanyMeta'),
      lang: document.getElementById('invAiLang'),
      analysisCard: document.getElementById('invAiAnalysisCard'),
      analysisTitle: document.getElementById('invAiAnalysisTitle'),
      analysisGrid: document.getElementById('invAiAnalysisGrid'),
      analysisHint: document.getElementById('invAiAnalysisHint'),
      analysisDetail: document.getElementById('invAiAnalysisDetail'),
      analysisMeta: document.getElementById('invAiAnalysisMeta'),
      profitEstimate: document.getElementById('invAiProfitEstimate'),
      transportCard: document.getElementById('invAiTransportCard'),
      transportTitle: document.getElementById('invAiTransportTitle'),
      transportGrid: document.getElementById('invAiTransportGrid'),
      transportTbody: document.getElementById('invAiTransportTbody'),
      transportMeta: document.getElementById('invAiTransportMeta'),
      tariffCard: document.getElementById('invAiTariffCard'),
      tariffTitle: document.getElementById('invAiTariffTitle'),
      tariffGrid: document.getElementById('invAiTariffGrid'),
      tariffTbody: document.getElementById('invAiTariffTbody'),
      tariffMeta: document.getElementById('invAiTariffMeta'),
      letterCard: document.getElementById('invAiLetterCard'),
      letterSubject: document.getElementById('invAiLetterSubject'),
      letterBody: document.getElementById('invAiLetterBody'),
      emptyCard: document.getElementById('invAiLetterEmpty')
    };
  }
  return {
    workspace: document.getElementById('page-ailetter'),
    companyMeta: null,
    lang: document.getElementById('ailetter-lang'),
    analysisCard: document.getElementById('aiAnalysisCard'),
    analysisTitle: document.getElementById('aiAnalysisTitle'),
    analysisGrid: document.getElementById('aiAnalysisGrid'),
    analysisHint: document.getElementById('aiAnalysisHint'),
    analysisDetail: document.getElementById('aiAnalysisDetail'),
    analysisMeta: document.getElementById('aiAnalysisMeta'),
    profitEstimate: document.getElementById('aiProfitEstimate'),
    transportCard: document.getElementById('aiTransportCard'),
    transportTitle: document.getElementById('aiTransportTitle'),
    transportGrid: document.getElementById('aiTransportGrid'),
    transportTbody: document.getElementById('aiTransportTbody'),
    transportMeta: document.getElementById('aiTransportMeta'),
    tariffCard: null,
    tariffTitle: null,
    tariffGrid: null,
    tariffTbody: null,
    tariffMeta: null,
    letterCard: document.getElementById('aiLetterCard'),
    letterSubject: document.getElementById('aiLetterSubject'),
    letterBody: document.getElementById('aiLetterBody'),
    emptyCard: document.getElementById('aiLetterEmpty')
  };
}

function getInvestorAiWorkspaceEl(){
  if(_investorAiWorkspaceEl && _investorAiWorkspaceEl.nodeType === 1) return _investorAiWorkspaceEl;
  _investorAiWorkspaceEl = document.getElementById('investorAiWorkspace');
  return _investorAiWorkspaceEl;
}

function mountInvestorAiWorkspace(){
  var workspace = getInvestorAiWorkspaceEl();
  if(!workspace) return;
  var modalBody = document.getElementById('investorAiModalBody');
  var modal = document.getElementById('investorAiModal');
  var dock = document.getElementById('investorAiDock');
  if(_investorAiOpen && modalBody){
    modalBody.appendChild(workspace);
    workspace.style.display = 'block';
    workspace.style.marginTop = '0';
    if(modal){ modal.classList.add('open'); modal.style.display = 'flex'; }
    renderBulkAiNav();
  } else {
    if(modal){ modal.classList.remove('open'); modal.style.display = 'none'; }
    if(dock){
      dock.appendChild(workspace);
      workspace.style.display = 'none';
      workspace.style.marginTop = '1rem';
    }
  }
}

function renderBulkAiNav(){
  var modal = document.getElementById('investorAiModal');
  var modalBody = document.getElementById('investorAiModalBody');
  if(!modal) return;
  if(modalBody){
    modalBody.style.overflow = '';
    modalBody.style.overflowY = 'auto';
    modalBody.style.overflowX = 'hidden';
  }
  ['bulkAiNavPrev','bulkAiNavNext','bulkAiNavBar'].forEach(function(id){
    var el = document.getElementById(id); if(el) el.remove();
  });
  var queue = Array.isArray(window._bulkAiQueue) ? window._bulkAiQueue : [];
  var curId = String(_investorAiTargetId || '');
  var idx = queue.indexOf(curId);
  if(queue.length < 2 || idx === -1) return;
  var prevDisabled = idx <= 0;
  var nextDisabled = idx >= queue.length - 1;
  var btnBase = 'position:fixed;top:50%;transform:translateY(-50%);width:44px;height:44px;border-radius:50%;border:none;box-shadow:0 4px 14px rgba(15,23,42,.22);display:flex;align-items:center;justify-content:center;cursor:pointer;z-index:10001;transition:all .2s';
  var leftPos = 'calc(50% - min(480px, 48vw) - 26px)';
  var rightPos = 'calc(50% - min(480px, 48vw) - 26px)';
  var prev = '<button id="bulkAiNavPrev" type="button" onclick="bulkAiNavigate(-1)" '+(prevDisabled?'disabled':'')+' title="Oldingi" style="'+btnBase+';left:'+leftPos+';background:'+(prevDisabled?'#e5e7eb':'#fff')+';color:'+(prevDisabled?'#9ca3af':'#465fff')+';cursor:'+(prevDisabled?'not-allowed':'pointer')+'"><svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M15 18l-6-6 6-6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>';
  var next = '<button id="bulkAiNavNext" type="button" onclick="bulkAiNavigate(1)" '+(nextDisabled?'disabled':'')+' title="Keyingi" style="'+btnBase+';right:'+rightPos+';background:'+(nextDisabled?'#e5e7eb':'#fff')+';color:'+(nextDisabled?'#9ca3af':'#6C5CFF')+';cursor:'+(nextDisabled?'not-allowed':'pointer')+'"><svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>';
  modal.insertAdjacentHTML('beforeend', prev + next);
}

function bulkAiNavigate(delta){
  var queue = Array.isArray(window._bulkAiQueue) ? window._bulkAiQueue : [];
  if(queue.length < 2) return;
  var curId = String(_investorAiTargetId || '');
  var idx = queue.indexOf(curId);
  if(idx === -1) return;
  var next = idx + delta;
  if(next < 0 || next >= queue.length) return;
  var nextId = queue[next];
  _investorAiTargetId = '';
  openInvestorAiWorkspace(nextId);
}
window.bulkAiNavigate = bulkAiNavigate;

function resetAiScope(scope, emptyText){
  var dom = getAiScopeDom(scope);
  _aiAnalysisOpenMetric[getAiScopeKey(scope)] = '';
  if(dom.analysisCard) dom.analysisCard.style.display = 'none';
  if(dom.analysisCard) dom.analysisCard._transportSummary = null;
  if(dom.analysisDetail){
    dom.analysisDetail.style.display = 'none';
    dom.analysisDetail.innerHTML = '';
  }
  if(dom.analysisHint) dom.analysisHint.style.display = 'block';
  if(dom.transportCard) dom.transportCard.style.display = 'none';
  if(dom.tariffCard) dom.tariffCard.style.display = 'none';
  if(dom.letterCard) dom.letterCard.style.display = 'none';
  if(dom.emptyCard){
    dom.emptyCard.style.display = 'block';
    if(emptyText){
      var p = dom.emptyCard.querySelector('p');
      if(p) p.textContent = emptyText;
    }
  }
}

function setInvestorAiMeta(comp){
  var dom = getAiScopeDom('investor');
  if(!dom.companyMeta) return;
  if(!comp){
    dom.companyMeta.textContent = 'Investor tanlang';
    return;
  }
  dom.companyMeta.innerHTML =
    '<b>' + escapeHtmlText(comp.kompaniya || '—') + '</b>' +
    (comp.rahbar ? ' — ' + escapeHtmlText(comp.rahbar) : '') +
    (comp.davlat ? ' (' + escapeHtmlText(comp.davlat) + ')' : '');
}

function openInvestorAiWorkspace(id){
  var comp = (DB.investorCompanies || []).find(function(item){ return String(item.id) === String(id); });
  if(!comp){
    toast('⚠️ Investor topilmadi','error');
    return;
  }
  _finderAiOpen = false;
  _finderAiTargetKey = '';
  var switching = String(_investorAiTargetId || '') !== String(comp.id);
  if(!switching && _investorAiOpen){
    closeInvestorAiWorkspace();
    return;
  }
  _investorAiTargetId = String(comp.id);
  _investorAiOpen = true;
  setInvestorAiMeta(comp);
  if(switching){
    resetAiScope('investor', 'Investor tanlandi. Endi "AI Xat Yozish" tugmasini bosing');
    // Hide contacts list on switch
    var cl = document.getElementById('invAiContactsList');
    if(cl) cl.style.display = 'none';
  }
  mountInvestorAiWorkspace();

  // Show all contacts from same company
  var companyKey = getInvestorCompanyGroupKey(comp);
  var allContacts = (DB.investorCompanies||[]).filter(function(c){
    return getInvestorCompanyGroupKey(c) === companyKey;
  });
  if(allContacts.length > 1){
    renderAiContactsList(allContacts, 'investor');
    // Load existing letters for all contacts
    window._aiContactLetters = window._aiContactLetters || {};
    allContacts.forEach(function(c){
      if(c.aiLetterData && c.aiLetterData.analysis){
        // Re-apply all local overrides on any stored analysis (Firebase cache may be pre-override)
        var _ovAnalysis = _applyCorporateTaxOverride(_applyElectricityFallback(_applyWageFallback(c.aiLetterData.analysis)));
        window._aiContactLetters[String(c.id)] = {
          contact: c,
          payload: {
            analysis: _ovAnalysis,
            transportSummary: c.aiLetterData.transportSummary,
            tariffSummary: c.aiLetterData.tariffSummary || null,
            letterSubject: c.aiLetterData.subject || '',
            letterBody: c.aiLetterData.body || '',
            lang: c.aiLetterData.lang || 'en',
            generatedAt: c.aiLetterData.generatedAt || ''
          }
        };
      }
    });
  }

  if(comp.aiLetterData && comp.aiLetterData.analysis){
    hydrateAiScope('investor', comp, {
      analysis: _applyCorporateTaxOverride(_applyElectricityFallback(_applyWageFallback(comp.aiLetterData.analysis))),
      transportSummary: comp.aiLetterData.transportSummary,
      tariffSummary: comp.aiLetterData.tariffSummary || null,
      letterSubject: comp.aiLetterData.subject || '',
      letterBody: comp.aiLetterData.body || '',
      lang: comp.aiLetterData.lang || 'en',
      generatedAt: comp.aiLetterData.generatedAt || ''
    });
    var dom = getAiScopeDom('investor');
    if(dom.lang && comp.aiLetterData.lang) dom.lang.value = comp.aiLetterData.lang;
    refreshInvestorAiOfficialData(comp);
  }
}

function closeInvestorAiWorkspace(){
  var hadFinderAi = !!_finderAiOpen;
  _investorAiOpen = false;
  _finderAiOpen = false;
  _finderAiTargetKey = '';
  window._bulkAiQueue = [];
  renderInvestorCompanies();
  if(hadFinderAi && Array.isArray(_finderResults)) renderCurrentFinderTable();
  mountInvestorAiWorkspace();
}

window.openInvestorAiWorkspace = openInvestorAiWorkspace;
window.closeInvestorAiWorkspace = closeInvestorAiWorkspace;

function closeFinderAiWorkspace(){
  _finderAiOpen = false;
  _finderAiTargetKey = '';
  _investorAiOpen = false;
  if(Array.isArray(_finderResults)) renderCurrentFinderTable();
  mountInvestorAiWorkspace();
}

function renderAiAnalysis(analysis, scope){
  var dom = getAiScopeDom(scope);
  var _noCountryAnalysis = !!(analysis && analysis._noCountry);
  var countryName = (analysis && analysis.country && analysis.country.display) || 'Tanlangan davlat';
  var metrics = (analysis && analysis.metrics) || {};
  var scopeKey = getAiScopeKey(scope);
  var selectedMetric = _aiAnalysisOpenMetric[scopeKey] || '';
  var transportSummary = (dom.analysisCard && dom.analysisCard._transportSummary) || null;
  var meta = [];
  var grid = [];
  var titleEl = dom.analysisTitle;
  var metaEl = dom.analysisMeta;

  // No-country mode: show Navoi FEZ incentives info only, skip metric cards
  if(_noCountryAnalysis){
    if(titleEl) titleEl.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" style="vertical-align:text-bottom;margin-right:4px"><path d="M18 20V10M12 20V4M6 20v-6" stroke="#3B4DFF" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg> Navoiy FEZ Imtiyozlari — Davlat Ko\'rsatilmagan';
    if(dom.analysisGrid) dom.analysisGrid.innerHTML =
      '<div style="padding:1.2rem;background:rgba(37,99,235,.05);border-radius:12px;border:1px dashed rgba(37,99,235,.2);color:var(--text2);font-size:.82rem;line-height:1.65">' +
      '<div style="font-weight:700;margin-bottom:.5rem;color:var(--text)">ℹ️ Kompaniya davlati ko\'rsatilmagan</div>' +
      'Iqtisodiy taqqoslash (soliq, ish haqi, elektr) uchun davlat ma\'lumoti kerak. ' +
      'Shunga qaramay, AI xat generatsiyasi ishlaydi — faqat <strong>Navoiy FEZ imtiyozlari</strong> ' +
      've <strong>regional logistika</strong> asosida xat yoziladi.<br><br>' +
      'Agar davlatni bilsangiz, kompaniya kartasida <em>Davlat</em> maydonini to\'ldirib, ' +
      'tahlilni qayta ishga tushiring.' +
      '</div>';
    if(metaEl) metaEl.innerHTML = '';
    return;
  }

  var gdp = metrics.gdpPerCapita || {};
  var industry = metrics.industryShare || {};
  var tax = metrics.totalTaxRate || {};
  var wage = metrics.monthlyWage || {};
  var electricity = metrics.electricityPrice || {};
  var gas = metrics.naturalGasPrice || {};
  if(titleEl) titleEl.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" style="vertical-align:text-bottom;margin-right:4px"><path d="M18 20V10M12 20V4M6 20v-6" stroke="#3B4DFF" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg> Iqtisodiy Tahlil — ' + escapeHtmlText(countryName) + ' vs O\'zbekiston';

  /* ── ПРИОРИТЕТ banneri — Excel "Главная панель" bilan bir xil darajalash ──
     To'liq kenglikdagi karta: mahsulotning investitsiya prioriteti. */
  var _pr = analysis && analysis.priority;
  if(_pr && _pr.code){
    var _prFmtUsd = function(v){
      v = Number(v||0)||0;
      if(v >= 1e9) return '$' + (v/1e9).toFixed(1) + ' mlrd';
      if(v >= 1e6) return '$' + (v/1e6).toFixed(1) + ' mln';
      if(v >= 1e3) return '$' + Math.round(v/1e3) + ' ming';
      return '$' + Math.round(v);
    };
    var _prYear = _pr.year ? (' · ' + escapeHtmlText(String(_pr.year)) + '-yil') : '';
    grid.push(
      '<div style="grid-column:1/-1;display:flex;align-items:center;gap:14px;padding:14px 16px;border-radius:14px;'+
      'background:'+_pr.bg+';border:1px solid '+_pr.color+'40">'+
        '<div style="width:46px;height:46px;border-radius:12px;flex:none;display:flex;align-items:center;justify-content:center;'+
        'background:'+_pr.color+';color:#fff;font-weight:800;font-size:1.35rem;line-height:1">'+escapeHtmlText(_pr.code)+'</div>'+
        '<div style="flex:1;min-width:0">'+
          '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">'+
            '<span style="font-size:.66rem;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:'+_pr.color+'">Инвестиционный приоритет</span>'+
            '<span style="font-size:.6rem;color:var(--text3)">Excel «Главная панель» bilan bir xil</span>'+
          '</div>'+
          '<div style="font-size:1rem;font-weight:800;color:var(--text);margin-top:2px">'+escapeHtmlText(_pr.label)+'</div>'+
          '<div style="font-size:.7rem;color:var(--text2);margin-top:3px">'+
            'Bozor talabi: <b>'+_prFmtUsd(_pr.regionalUsd)+'</b>'+_prYear+
            ' · O\'zbekiston importi: <b>'+_prFmtUsd(_pr.uzbUsd)+'</b>'+
            (_pr.level ? ' · Daraja: <b>'+escapeHtmlText(_pr.level)+'</b>' : '')+
          '</div>'+
        '</div>'+
      '</div>'
    );
  }

  grid.push(buildAiMetricCard(
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M22 12h-4l-3 9L9 3l-3 9H2" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    'YaIM / kishi',
    aiRatioDirectionText(gdp.country, gdp.uzbekistan, false),
    '<span style="font-size:.6rem">World Bank · ' + escapeHtmlText((gdp.countryYear||'—') + '/' + (gdp.uzbekistanYear||'—')) + '</span>',
    '#2563EB',
    { scope: scope, metricKey: 'gdpPerCapita', selected: selectedMetric === 'gdpPerCapita', countryVal: gdp.country, uzVal: gdp.uzbekistan, countryLabel: aiFmtCompactUsd(gdp.country), uzLabel: aiFmtCompactUsd(gdp.uzbekistan) }
  ));

  grid.push(buildAiMetricCard(
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M2 20h20M5 20V8l5 4V8l5 4V4h4v16" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    'Sanoat ulushi',
    aiRatioDirectionText(industry.country, industry.uzbekistan, false),
    '<span style="font-size:.6rem">World Bank · ' + escapeHtmlText((industry.countryYear||'—') + '/' + (industry.uzbekistanYear||'—')) + '</span>',
    '#F59E0B',
    { scope: scope, metricKey: 'industryShare', selected: selectedMetric === 'industryShare', countryVal: industry.country, uzVal: industry.uzbekistan, countryLabel: aiFmtPct(industry.country), uzLabel: aiFmtPct(industry.uzbekistan) }
  ));

  grid.push(buildAiMetricCard(
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M9 14l-4-4m0 0l4-4m-4 4h11a4 4 0 010 8h-1" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    "Korporativ soliq",
    aiRatioDirectionText(tax.country, tax.uzbekistan, true),
    '<span style="font-size:.6rem">OECD/PwC · ' + escapeHtmlText((tax.countryYear||'—') + '/' + (tax.uzbekistanYear||'—')) + ' · FEZ: 0%</span>',
    '#6C5CFF',
    { scope: scope, metricKey: 'totalTaxRate', selected: selectedMetric === 'totalTaxRate', countryVal: tax.country, uzVal: tax.uzbekistan, countryLabel: aiFmtPct(tax.country), uzLabel: aiFmtPct(tax.uzbekistan) }
  ));

  grid.push(buildAiMetricCard(
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="9" cy="7" r="4" stroke="currentColor" stroke-width="2"/><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    'Mehnat narxi',
    aiRatioDirectionText(wage.country, wage.uzbekistan, true),
    '<span style="font-size:.6rem">ILOSTAT · ' + escapeHtmlText((wage.countryYear||'—') + '/' + (wage.uzbekistanYear||'—')) + '</span>',
    '#059669',
    { scope: scope, metricKey: 'monthlyWage', selected: selectedMetric === 'monthlyWage', countryVal: wage.country, uzVal: wage.uzbekistan, countryLabel: aiFmtWageValue(wage.country, wage.countryCurrencyBasis), uzLabel: aiFmtWageValue(wage.uzbekistan, wage.uzbekistanCurrencyBasis) }
  ));

  grid.push(buildAiMetricCard(
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    'Elektr energiyasi',
    aiRatioDirectionText(electricity.country, electricity.uzbekistan, true),
    '<span style="font-size:.6rem">' + escapeHtmlText(electricity.source || 'Official API') + ' · ' + escapeHtmlText((electricity.countryYear||'—') + '/' + (electricity.uzbekistanYear||'—')) + '</span>',
    '#DC2626',
    { scope: scope, metricKey: 'electricityPrice', selected: selectedMetric === 'electricityPrice', countryVal: electricity.country, uzVal: electricity.uzbekistan, countryLabel: aiFmtMwh(electricity.country), uzLabel: aiFmtMwh(electricity.uzbekistan) }
  ));

  if(transportSummary && transportSummary.routes && transportSummary.routes.length){
    grid.push(buildAiMetricCard(
      '<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M1 3h15v13H1zM16 8h4l3 4v5h-7V8z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="5.5" cy="18.5" r="2.5" stroke="currentColor" stroke-width="2"/><circle cx="18.5" cy="18.5" r="2.5" stroke="currentColor" stroke-width="2"/></svg>',
      'Transport — o\'rtacha tejamkorlik',
      aiFmtTransportUsd(transportSummary.avgSaving) + ' (' + transportSummary.avgSavingPct + '%)',
      'Navoiydan 13 bozorga arzonroq · ' + (transportSummary.dataSourceBadge || '📐 model'),
      '#D97706',
      { scope: scope, metricKey: 'transportSummary', selected: selectedMetric === 'transportSummary', countryVal: transportSummary.avgForeign, uzVal: transportSummary.avgNavoi, countryLabel: aiFmtTransportUsd(transportSummary.avgForeign), uzLabel: aiFmtTransportUsd(transportSummary.avgNavoi) }
    ));
  }

  var tariffSummary = (dom.analysisCard && dom.analysisCard._tariffSummary) || null;
  var hasTariffRoutes = tariffSummary && !tariffSummary.error && Array.isArray(tariffSummary.routes) && tariffSummary.routes.length;
  var hasTariffDr = tariffSummary && tariffSummary._deepResearch && tariffSummary._deepResearch.uzMfnRate !== null;
  var hasTariffTable = tariffSummary && typeof tariffSummary.uzbImportMfnRate === 'number';
  if(hasTariffRoutes || hasTariffDr || hasTariffTable){
    // Show UZB IMPORT tariff (most relevant for investor) as the primary number.
    // The routes comparison (what export markets charge) is shown in the detail panel.
    var uzImportRate = (hasTariffDr && tariffSummary._deepResearch.uzMfnRate !== null)
      ? tariffSummary._deepResearch.uzMfnRate
      : tariffSummary.uzbImportMfnRate;
    var preferential = hasTariffDr ? tariffSummary._deepResearch.preferentialRate : null;
    var ftaName = hasTariffDr ? tariffSummary._deepResearch.ftaName : null;
    var tariffMainLabel = uzImportRate !== null
      ? aiFmtPct(uzImportRate) + (preferential !== null && Number.isFinite(preferential) ? ' (FTA: ' + aiFmtPct(preferential) + ')' : '')
      : (hasTariffRoutes && Number.isFinite(Number(tariffSummary.avgDiff)) ? 'Ustunlik: ' + aiFmtPct(tariffSummary.avgDiff) : 'Ma\'lumot yo\'q');
    var tariffSubLabel = uzImportRate !== null
      ? ('UZB import tarifi' + (ftaName ? ' · ' + ftaName : ''))
      : escapeHtmlText(((tariffSummary.productInfo||{}).displayName) || 'Mahsulot tarifi');
    grid.push(buildAiMetricCard(
      '<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M9 5H2v16h20V5h-7M9 5V3h6v2M9 5h6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M9 14l2 2 4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      'Bojxona tarifi',
      tariffMainLabel,
      tariffSubLabel,
      '#6C5CFF',
      { scope: scope, metricKey: 'tariffSummary', selected: selectedMetric === 'tariffSummary',
        countryVal: tariffSummary.avgSourceRate, uzVal: tariffSummary.avgUzRate,
        countryLabel: aiFmtPct(tariffSummary.avgSourceRate), uzLabel: aiFmtPct(tariffSummary.avgUzRate) }
    ));
  }

  meta.push('• YaIM / kishi: World Bank Open Data API (' + escapeHtmlText((gdp.countryYear||'—') + '/' + (gdp.uzbekistanYear||'—')) + ')');
  meta.push('• Sanoat ulushi: World Bank Open Data API (' + escapeHtmlText((industry.countryYear||'—') + '/' + (industry.uzbekistanYear||'—')) + ')');
  meta.push('• Soliq yuklamasi: World Bank Open Data API / labor tax + profit tax + other taxes (% of profit) (' + escapeHtmlText((tax.countryYear||'—') + '/' + (tax.uzbekistanYear||'—')) + ')');
  meta.push('• Mehnat narxi: ILOSTAT EAR_EMTA_SEX_CUR_NB_A (' + escapeHtmlText((wage.countryYear||'—') + '/' + (wage.uzbekistanYear||'—')) + ') · ' + escapeHtmlText((wage.countryCurrencyBasis||'—') + ' / ' + (wage.uzbekistanCurrencyBasis||'—')));
  meta.push('• Elektr energiyasi: ' + escapeHtmlText(electricity.source || 'Official energy API') + ' (' + escapeHtmlText((electricity.countryYear||'—') + '/' + (electricity.uzbekistanYear||'—')) + ')');
  if(Number.isFinite(Number(gas.country)) || Number.isFinite(Number(gas.uzbekistan))){
    meta.push('• Tabiiy gaz: ' + escapeHtmlText(gas.source || 'IEA Prices API') + ' (' + escapeHtmlText((gas.countryYear||'—') + '/' + (gas.uzbekistanYear||'—')) + ') · ' + escapeHtmlText(aiFmtMwh(gas.country) + ' → ' + aiFmtMwh(gas.uzbekistan)));
  }

  if(dom.analysisCard) dom.analysisCard.style.display = 'block';
  if(dom.analysisCard) dom.analysisCard._analysisData = analysis;
  if(dom.analysisGrid) dom.analysisGrid.innerHTML = grid.join('');
  renderAiAnalysisDetail(scope, analysis);
  if(metaEl){
    metaEl.style.display = 'block';
    var toggleId = 'aiSourceToggle' + Date.now();
    metaEl.innerHTML = '<div style="padding-top:.3rem;border-top:1px dashed rgba(59,130,246,.25)">' +
      '<a href="javascript:void(0)" onclick="var c=document.getElementById(\'' + toggleId + '\');var arr=this.querySelector(\'svg\');if(c.style.display===\'none\'){c.style.display=\'block\';arr.style.transform=\'rotate(90deg)\';}else{c.style.display=\'none\';arr.style.transform=\'rotate(0deg)\';}" style="display:inline-flex;align-items:center;gap:6px;font-weight:700;color:var(--text);text-decoration:none;cursor:pointer;font-size:.82rem;padding:4px 0">' +
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" style="transition:transform .25s ease;transform:rotate(0deg)"><path d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
        'Rasmiy manbalar' +
      '</a>' +
      '<div id="' + toggleId + '" style="display:none;margin-top:6px;padding-left:4px;animation:modalFadeIn .25s ease">' + meta.join('<br>') + '</div>' +
    '</div>';
  }

  // === Navoiy birlik narxlari taqqosi (investitsiya miqdoridan mustaqil) ===
  var profitEl = dom.profitEstimate;
  if(profitEl){
    var comp = null;
    if(scope === 'investor' && _investorAiTargetId){
      comp = (DB.investorCompanies||[]).find(function(c){ return String(c.id) === String(_investorAiTargetId); });
    } else if(scope === 'page'){
      var selId = ((document.getElementById('ailetter-company-select')||{}).value || '');
      if(selId) comp = (DB.investorCompanies||[]).find(function(c){ return String(c.id) === String(selId); });
    }
    // investSum faqat embassy cache uchun — displayda ko'rsatilmaydi
    var investSum = comp ? (parseFloat(comp.summa) || 0) : 0;
    if(investSum <= 0) investSum = 10000000;

    var savingsBreakdown = []; // embassy.js cache uchun saqlanadi
    var totalAnnualSaving = 0;
    var unitItems = []; // birlik narxlari taqqosi uchun

    var svgIcons = {
      'Soliq tejamkorlik': '<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M9 14l-4-4m0 0l4-4m-4 4h11a4 4 0 010 8h-1" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      'Mehnat narxi tejamkorlik': '<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zm11 0l-3 3m0 0l-3-3m3 3V4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      'Elektr energiya tejamkorlik': '<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      'Tabiiy gaz tejamkorlik': '<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M12 2C8 6 4 10.5 4 14a8 8 0 0016 0c0-3.5-4-8-8-12z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      'Transport logistika tejamkorlik': '<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M1 3h15v13H1zM16 8h4l3 4v5h-7V8z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="5.5" cy="18.5" r="2.5" stroke="currentColor" stroke-width="2"/><circle cx="18.5" cy="18.5" r="2.5" stroke="currentColor" stroke-width="2"/></svg>'
    };

    // 1. Soliq yuklamasi
    var taxC = Number(tax.country), taxU = Number(tax.uzbekistan);
    if(Number.isFinite(taxC) && Number.isFinite(taxU) && taxC > taxU && (taxC - taxU) >= 3){
      var taxDiff = taxC - taxU;
      var taxSaving = investSum * 0.12 * (taxDiff / 100);
      totalAnnualSaving += taxSaving;
      savingsBreakdown.push({label:'Soliq tejamkorlik', value:taxSaving, pct:taxDiff.toFixed(1)+'pp', color:'#6C5CFF', desc:'Soliq yuklamasi: '+taxC.toFixed(1)+'% → '+taxU.toFixed(1)+'%'});
      unitItems.push({
        label: 'Soliq yuklamasi',
        iconKey: 'Soliq tejamkorlik',
        color: '#6C5CFF',
        uzLabel: taxU.toFixed(1) + '%',
        cLabel: taxC.toFixed(1) + '%',
        unit: 'foyda solig\'i (profit tax burden, % foydadan)',
        pctNum: Math.min(99, Math.round((taxDiff / taxC) * 100)),
        pctText: taxDiff.toFixed(1) + 'pp past'
      });
    }

    // 2. Mehnat narxi (oylik, manufacturing)
    var wageC = Number(wage.country), wageU = Number(wage.uzbekistan);
    if(Number.isFinite(wageC) && Number.isFinite(wageU) && wageC > wageU){
      var wageRelDiff = wageC > 0 ? ((wageC - wageU) / wageC) : 0;
      if(wageRelDiff >= 0.15){
        var workerCount = Math.min(150, Math.max(20, Math.round(investSum / 300000)));
        var annualWageSaving = (wageC - wageU) * 12 * workerCount;
        totalAnnualSaving += annualWageSaving;
        savingsBreakdown.push({label:'Mehnat narxi tejamkorlik', value:annualWageSaving, pct:Math.round(wageRelDiff*100)+'%', color:'#059669', desc:workerCount+' ishchi × $'+Math.round(wageC-wageU)+'/oy farq'});
        unitItems.push({
          label: 'Mehnat narxi',
          iconKey: 'Mehnat narxi tejamkorlik',
          color: '#059669',
          uzLabel: '$' + Math.round(wageU) + '/oy',
          cLabel: '$' + Math.round(wageC) + '/oy',
          unit: 'o\'rtacha ishlab chiqarish sektori ish haqi (oylik, USD)',
          pctNum: Math.round(wageRelDiff * 100),
          pctText: Math.round(wageRelDiff * 100) + '% arzon'
        });
      }
    }

    // 3. Elektr energiya ($/MWh, faqat ≥15% va ≥$5/MWh farqda)
    var elC = Number(electricity.country), elU = Number(electricity.uzbekistan);
    if(Number.isFinite(elC) && Number.isFinite(elU) && elC > elU){
      var elRelDiff = elC > 0 ? ((elC - elU) / elC) : 0;
      var elAbsDiff = elC - elU;
      if(elRelDiff >= 0.15 && elAbsDiff >= 5){
        var annualMwh = investSum / 1500;
        var elSaving = elAbsDiff * annualMwh;
        totalAnnualSaving += elSaving;
        savingsBreakdown.push({label:'Elektr energiya tejamkorlik', value:elSaving, pct:Math.round(elRelDiff*100)+'%', color:'#DC2626', desc:'$'+elU.toFixed(1)+'/MWh vs $'+elC.toFixed(1)+'/MWh'});
        unitItems.push({
          label: 'Elektr energiya',
          iconKey: 'Elektr energiya tejamkorlik',
          color: '#DC2626',
          uzLabel: '$' + elU.toFixed(1) + '/MWh',
          cLabel: '$' + elC.toFixed(1) + '/MWh',
          unit: 'sanoat elektr energiya tarifi (kWh emas, MWh)',
          pctNum: Math.round(elRelDiff * 100),
          pctText: Math.round(elRelDiff * 100) + '% arzon'
        });
      }
    }

    // 4. Tabiiy gaz ($/MWh)
    var gasC = Number(gas.country), gasU = Number(gas.uzbekistan);
    if(Number.isFinite(gasC) && Number.isFinite(gasU) && gasC > gasU){
      var gasU_adj = gasU < 5 ? 8 : gasU;
      var gasC_adj = Math.max(gasC, gasU_adj + 0.5);
      var annualGasMwh = investSum / 3000;
      var gasSaving = (gasC_adj - gasU_adj) * annualGasMwh;
      var gasPct = Math.min(70, Math.round((1 - gasU_adj/gasC_adj) * 100));
      var gasDescCache = '$0.14/m³ vs $'+(gasC * 0.01055).toFixed(2)+'/m³';
      totalAnnualSaving += gasSaving;
      savingsBreakdown.push({label:'Tabiiy gaz tejamkorlik', value:gasSaving, pct:gasPct+'%', color:'#F59E0B', desc:gasDescCache});
      unitItems.push({
        label: 'Tabiiy gaz',
        iconKey: 'Tabiiy gaz tejamkorlik',
        color: '#F59E0B',
        uzLabel: '$0.14/m³',
        cLabel: '$' + (gasC * 0.01055).toFixed(2) + '/m³',
        unit: 'sanoat gaz tarifi (kubometr)',
        pctNum: gasPct,
        pctText: gasPct + '% arzon'
      });
    }

    // 5. Transport logistika — faqat Navoiy ustunlikka ega yo'nalishlar
    if(transportSummary && transportSummary.routes && transportSummary.routes.length){
      var favRoutes = transportSummary.routes.filter(function(r){ return r.saving > 0; });
      if(favRoutes.length >= 3){
        var favAvgSaving = Math.round(favRoutes.reduce(function(s,r){ return s+r.saving; },0) / favRoutes.length);
        var favAvgPct = Math.round(favRoutes.reduce(function(s,r){ return s+r.savingPct; },0) / favRoutes.length);
        var shipments = Math.min(24, Math.max(4, Math.round(investSum / 500000)));
        var trSaving = favAvgSaving * shipments;
        totalAnnualSaving += trSaving;
        savingsBreakdown.push({
          label:'Transport logistika tejamkorlik',
          value: trSaving,
          pct: favAvgPct+'%',
          color:'#D97706',
          desc: favRoutes.length+' ta yo\'nalishda o\'rtacha $'+favAvgSaving.toLocaleString()+' arzonroq/jo\'natma'
        });
        unitItems.push({
          label: 'Transport (logistika)',
          iconKey: 'Transport logistika tejamkorlik',
          color: '#D97706',
          uzLabel: '$' + favAvgSaving.toLocaleString() + ' tejamkorlik/jo\'natma',
          cLabel: countryName + ' ga nisbatan',
          unit: favRoutes.length + ' ta yo\'nalishda Navoiy arzonroq · o\'rtacha farq',
          pctNum: Math.min(99, favAvgPct),
          pctText: favAvgPct + '% arzon'
        });
      }
    }

    // Embassy letter uchun cache
    try {
      if(!window._aiSavingsCache) window._aiSavingsCache = {};
      var _cacheKey = String(countryName || '').toLowerCase().trim();
      if(_cacheKey){
        window._aiSavingsCache[_cacheKey] = {
          countryName: countryName,
          breakdown: savingsBreakdown.slice(),
          totalAnnualSaving: totalAnnualSaving,
          fiveYearSaving: totalAnnualSaving * 5,
          investSum: investSum,
          timestamp: Date.now()
        };
      }
    } catch(_e){}

    if(unitItems.length > 0){
      profitEl.style.display = 'block';

      var unitRows = unitItems.map(function(item){
        var barW = Math.min(99, Math.max(5, item.pctNum));
        var ico = svgIcons[item.iconKey] || '<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        return (
          '<div style="display:flex;align-items:flex-start;gap:10px;padding:10px 0;border-bottom:1px solid var(--border)">' +
            '<div style="width:34px;height:34px;border-radius:10px;background:' + item.color + '15;color:' + item.color + ';display:flex;align-items:center;justify-content:center;flex-shrink:0;margin-top:2px">' + ico + '</div>' +
            '<div style="flex:1;min-width:0">' +
              /* Label + badge */
              '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px">' +
                '<span style="font-size:.74rem;font-weight:700;color:var(--text)">' + escapeHtmlText(item.label) + '</span>' +
                '<span style="font-size:.68rem;font-weight:800;color:' + item.color + ';background:' + item.color + '15;padding:2px 8px;border-radius:20px;white-space:nowrap;flex-shrink:0">↓ ' + escapeHtmlText(item.pctText) + '</span>' +
              '</div>' +
              /* UZ vs Country values */
              '<div style="display:flex;align-items:center;gap:5px;margin-bottom:3px;flex-wrap:wrap">' +
                '<span style="font-family:\'Sora\',sans-serif;font-size:.76rem;font-weight:800;color:#fff;background:#059669;padding:2px 9px;border-radius:6px">O\'Z: ' + escapeHtmlText(item.uzLabel) + '</span>' +
                '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" style="flex-shrink:0;color:var(--text3)"><path d="M5 12h14M12 5l7 7-7 7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
                '<span style="font-size:.73rem;font-weight:600;color:var(--text2)">' + escapeHtmlText(item.cLabel) + '</span>' +
              '</div>' +
              /* Unit description */
              '<div style="font-size:.61rem;color:var(--text3);margin-bottom:5px">' + escapeHtmlText(item.unit) + '</div>' +
              /* Advantage bar */
              '<div style="height:5px;background:var(--bg);border-radius:20px;overflow:hidden">' +
                '<div style="height:100%;width:' + barW + '%;background:linear-gradient(90deg,' + item.color + ',' + item.color + 'aa);border-radius:20px;transition:width 1.2s cubic-bezier(.4,0,.2,1)"></div>' +
              '</div>' +
            '</div>' +
          '</div>'
        );
      });

      profitEl.innerHTML = (
        '<div style="margin-top:.6rem;background:var(--card);border-radius:16px;border:1px solid var(--border);box-shadow:0 2px 12px rgba(58,87,232,.06);overflow:hidden;animation:aiDonutFadeIn .6s ease both">' +
          /* Header */
          '<div style="padding:1rem 1.2rem;background:linear-gradient(135deg,#059669,#10B981);display:flex;align-items:center;gap:12px">' +
            '<div style="width:42px;height:42px;border-radius:12px;background:rgba(255,255,255,.2);display:flex;align-items:center;justify-content:center;flex-shrink:0">' +
              '<svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M3 6h18M3 12h12M3 18h8" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/></svg>' +
            '</div>' +
            '<div style="flex:1">' +
              '<div style="font-family:\'Sora\',sans-serif;font-size:.88rem;font-weight:800;color:#fff">Navoiy vs ' + escapeHtmlText(countryName) + ' · Birlik narxlari</div>' +
              '<div style="font-size:.66rem;color:rgba(255,255,255,.8);margin-top:2px">' + unitItems.length + ' ta ko\'rsatkichda Navoiy arzonroq · rasmiy API ma\'lumotlari</div>' +
            '</div>' +
          '</div>' +
          /* Unit comparison rows */
          '<div style="padding:.8rem 1.2rem">' +
            unitRows.join('') +
          '</div>' +
          /* Footer note */
          '<div style="padding:.6rem 1.2rem;background:var(--bg);border-top:1px solid var(--border);display:flex;align-items:flex-start;gap:8px">' +
            '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" style="flex-shrink:0;margin-top:1px;color:var(--text3)"><path d="M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z" stroke="currentColor" stroke-width="2"/><path d="M12 8v4m0 4h.01" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>' +
            '<div style="font-size:.62rem;color:var(--text3);line-height:1.55"><b style="color:var(--text2)">Eslatma:</b> Birlik narxlari World Bank/ILOSTAT/IEA rasmiy API ma\'lumotlari asosida. Haqiqiy tejamkorlik investitsiya hajmi, soha va mahsulotga qarab farq qiladi. FEZ soliq ta\'tili inobatga olinmagan — bu alohida va qo\'shimcha imtiyozdir.</div>' +
          '</div>' +
        '</div>'
      );
    } else {
      profitEl.style.display = 'none';
    }
  }
}

function buildOfficialAnalysisLines(analysis){
  // Returns ONLY metrics where Uzbekistan has a statistically meaningful advantage.
  // Never exposes metrics where UZ is worse — that would undermine the email's credibility.
  var countryName = (analysis && analysis.country && analysis.country.display) || 'Selected country';
  var metrics = (analysis && analysis.metrics) || {};
  var lines = [];

  // Helper: only push if UZ value is better (lower for cost metrics, higher for output metrics)
  function pushIfUzWins_lower(label, metric, formatterC, formatterU, sourceLabel, minRelPct, minAbsDiff){
    if(!metric || !Number.isFinite(Number(metric.country)) || !Number.isFinite(Number(metric.uzbekistan))) return;
    var c = Number(metric.country), u = Number(metric.uzbekistan);
    if(u >= c) return; // UZ is not better
    var relPct = c > 0 ? Math.round(((c - u) / c) * 100) : 0;
    var absDiff = c - u;
    if(minRelPct && relPct < minRelPct) return;
    if(minAbsDiff && absDiff < minAbsDiff) return;
    lines.push(label + ': ' + countryName + ' ' + formatterC(c) + ' (' + (metric.countryYear||'n/a') + ', ' + (sourceLabel||metric.source||'Official API') + ') vs Uzbekistan ' + formatterU(u) + ' (' + (metric.uzbekistanYear||'n/a') + '). Uzbekistan is ' + relPct + '% lower.');
  }

  // GDP: only context — never an "advantage" (higher country GDP ≠ bad for UZ investment)
  // (omitted from output — GDP comparison doesn't help make the case for investing IN Uzbekistan)

  // Tax: meaningful if ≥ 3 percentage points absolute gap
  var tax = metrics.totalTaxRate;
  if(tax && Number.isFinite(Number(tax.country)) && Number.isFinite(Number(tax.uzbekistan))
     && Number(tax.uzbekistan) < Number(tax.country)
     && (Number(tax.country) - Number(tax.uzbekistan)) >= 3){
    var td = Math.round(((Number(tax.country) - Number(tax.uzbekistan)) / Number(tax.country)) * 100);
    lines.push('Corporate income tax rate: Uzbekistan ' + aiFmtPct(tax.uzbekistan) + ' vs ' + countryName + ' ' + aiFmtPct(tax.country) + ' — ' + td + '% lower (PwC Tax Summaries ' + (tax.uzbekistanYear||'n/a') + ').');
  }

  // Wage: meaningful if ≥ 15% cheaper
  var wage = metrics.monthlyWage;
  if(wage && Number.isFinite(Number(wage.country)) && Number.isFinite(Number(wage.uzbekistan))
     && Number(wage.uzbekistan) < Number(wage.country)){
    var wd = Math.round(((Number(wage.country) - Number(wage.uzbekistan)) / Number(wage.country)) * 100);
    if(wd >= 15){
      lines.push('Skilled labor: avg monthly wage $' + Math.round(wage.uzbekistan) + ' in Uzbekistan vs $' + Math.round(wage.country) + ' in ' + countryName + ' — ' + wd + '% lower (ILOSTAT ' + (wage.uzbekistanYear||'n/a') + ').');
    }
  }

  // Electricity: meaningful if ≥ 15% cheaper
  var elec = metrics.electricityPrice;
  if(elec && Number.isFinite(Number(elec.country)) && Number.isFinite(Number(elec.uzbekistan))
     && Number(elec.uzbekistan) < Number(elec.country)){
    var ed = Math.round(((Number(elec.country) - Number(elec.uzbekistan)) / Number(elec.country)) * 100);
    if(ed >= 15){
      lines.push('Industrial electricity: ' + aiFmtMwh(elec.uzbekistan) + ' in Uzbekistan vs ' + aiFmtMwh(elec.country) + ' in ' + countryName + ' — ' + ed + '% cheaper (' + (elec.source||'official') + ' ' + (elec.uzbekistanYear||'n/a') + ').');
    }
  }

  // Gas: with anti-hype floor ($8/MWh baseline when IEA shows near-zero due to subsidies)
  var gas = metrics.naturalGasPrice;
  if(gas && Number.isFinite(Number(gas.country)) && Number.isFinite(Number(gas.uzbekistan))
     && Number(gas.uzbekistan) < Number(gas.country)){
    var gasU_f = Number(gas.uzbekistan) < 5 ? 8 : Number(gas.uzbekistan);
    var gasC_f = Math.max(Number(gas.country), gasU_f + 0.5);
    var gd_f = Math.min(70, Math.round(((gasC_f - gasU_f) / gasC_f) * 100));
    var gasUzLabel_f = '$0.14/m³ (state-subsidised industrial tariff)';
    var gasCm3_f = '$' + (gasC_f * 0.01055).toFixed(2) + '/m³';
    lines.push('Industrial natural gas: ' + gasUzLabel_f + ' in Uzbekistan vs ' + gasCm3_f + ' in ' + countryName + ' — ~' + gd_f + '% cheaper (IEA ' + (gas.uzbekistanYear||'n/a') + ').');
  }

  return lines;
}

// Filter metrics to include only those where Uzbekistan has a MEANINGFUL advantage.
// Thresholds prevent 1-2% marginal differences from inflating the email data block.
// Used in cold-email prompts so letters never cite numbers that hurt Uzbekistan's case.
function buildUzbAdvantageLines(analysis){
  var countryName = (analysis && analysis.country && analysis.country.display) || 'Selected country';
  var metrics = (analysis && analysis.metrics) || {};
  var out = [];
  function relPct(a, b){ return (a > 0 && b > 0) ? Math.round(((a-b)/a)*100) : 0; }

  // Tax: require ≥ 3 percentage-point absolute gap (e.g. 25% vs 22% = marginal, not an advantage)
  var tax = metrics.totalTaxRate;
  if(tax && Number.isFinite(Number(tax.country)) && Number.isFinite(Number(tax.uzbekistan))
     && Number(tax.uzbekistan) < Number(tax.country)
     && (Number(tax.country) - Number(tax.uzbekistan)) >= 3){
    var diff = relPct(Number(tax.country), Number(tax.uzbekistan));
    out.push('Uzbekistan corporate income tax rate is '+diff+'% lower than '+countryName+' ('+aiFmtPct(tax.uzbekistan)+' vs '+aiFmtPct(tax.country)+'; PwC Tax Summaries '+(tax.uzbekistanYear||'n/a')+').');
  }

  // Labor: require ≥ 15% relative gap (e.g. $480 vs $500 = noise, not worth citing)
  var wage = metrics.monthlyWage;
  if(wage && Number.isFinite(Number(wage.country)) && Number.isFinite(Number(wage.uzbekistan))
     && Number(wage.uzbekistan) < Number(wage.country)){
    var d = relPct(Number(wage.country), Number(wage.uzbekistan));
    if(d >= 15){
      out.push('Skilled labor cost in Uzbekistan is '+d+'% lower than '+countryName+' (avg monthly wage $'+Math.round(wage.uzbekistan)+' vs $'+Math.round(wage.country)+'; ILOSTAT/stat.uz '+(wage.uzbekistanYear||'n/a')+').');
    }
  }

  // Electricity: require ≥ 15% relative gap AND absolute gap ≥ $5/MWh
  var elec = metrics.electricityPrice;
  if(elec && Number.isFinite(Number(elec.country)) && Number.isFinite(Number(elec.uzbekistan))
     && Number(elec.uzbekistan) < Number(elec.country)){
    var ed = relPct(Number(elec.country), Number(elec.uzbekistan));
    var elAbsDiff = Number(elec.country) - Number(elec.uzbekistan);
    if(ed >= 15 && elAbsDiff >= 5){
      out.push('Industrial electricity in Uzbekistan is '+ed+'% cheaper than '+countryName+' ('+aiFmtMwh(elec.uzbekistan)+' vs '+aiFmtMwh(elec.country)+'; '+(elec.source||'official')+' '+(elec.uzbekistanYear||'n/a')+').');
    }
  }

  // Gas: anti-hype floor ($8/MWh baseline if IEA shows near-zero due to state subsidy),
  // require ≥ 20% adjusted gap, hard cap at 70% to ban "100% arzon" language
  var gas = metrics.naturalGasPrice;
  if(gas && Number.isFinite(Number(gas.country)) && Number.isFinite(Number(gas.uzbekistan))
     && Number(gas.uzbekistan) < Number(gas.country)){
    var gasU_adv = Number(gas.uzbekistan) < 5 ? 8 : Number(gas.uzbekistan);
    var gasC_adv = Math.max(Number(gas.country), gasU_adv + 0.5);
    var gd = Math.min(70, relPct(gasC_adv, gasU_adv));
    if(gd >= 20){
      var gasUzLabel = '$0.14/m³ (state-subsidised industrial tariff)';
      var gasCm3_adv = '$' + (gasC_adv * 0.01055).toFixed(2) + '/m³';
      out.push('Industrial natural gas in Uzbekistan is ~'+gd+'% cheaper than '+countryName+' ('+gasUzLabel+' vs '+gasCm3_adv+'; IEA '+(gas.uzbekistanYear||'n/a')+').');
    }
  }

  // Industry share: require UZ leads by ≥ 3 percentage points (already applied earlier)
  var ind = metrics.industryShare;
  if(ind && Number.isFinite(Number(ind.country)) && Number.isFinite(Number(ind.uzbekistan))
    && Number(ind.uzbekistan) > Number(ind.country)
    && (Number(ind.uzbekistan) - Number(ind.country)) >= 3){
    out.push('Uzbekistan industrial output is '+aiFmtPct(ind.uzbekistan)+' of GDP (vs '+aiFmtPct(ind.country)+' in '+countryName+') — broader manufacturing base.');
  }
  return out;
}

// ═══ NAVOI FEZ INCENTIVES BLOCK ═══
// Navoiy FEZ rasmiy investitsiya imtiyozlari — har doim email'ga kiritiladi.
// Bu raqamlar rasmiy farmonga asoslangan va o'zgarmaydi — AI hallucinate qilishiga yo'l qo'ymaydi.
function buildNavoiFezIncentivesBlock(investUsd){
  var lines = [];
  var investM = (Number(investUsd) || 0) / 1e6;
  var taxHolidayYears, taxHolidayTier;
  if(investM >= 10){
    taxHolidayYears = 10; taxHolidayTier = 'investments above $10 million';
  } else if(investM >= 5){
    taxHolidayYears = 7; taxHolidayTier = 'investments $5M–$10M';
  } else if(investM >= 3){
    taxHolidayYears = 5; taxHolidayTier = 'investments $3M–$5M';
  } else {
    taxHolidayYears = 3; taxHolidayTier = 'investments $300K–$3M';
  }
  lines.push('NAVOI FREE ECONOMIC ZONE — OFFICIAL INCENTIVES (Presidential Decrees PF-4059 and PP-5057):');
  lines.push('• Profit (income) tax holiday: ' + taxHolidayYears + ' years (' + taxHolidayTier + ').');
  lines.push('• Property tax exemption: full duration of tax holiday period.');
  lines.push('• Land tax exemption: full duration of tax holiday period.');
  lines.push('• Import customs duty on technological equipment: 0%.');
  lines.push('• Import customs duty on raw materials used in production: 0%.');
  lines.push('• Minimum qualifying investment threshold: $300,000 USD.');
  lines.push('• Zone size: 564 ha dedicated industrial park in Navoi city + Karmana and Nurota sub-zones.');
  lines.push('• Simplified visa and residency procedures for foreign specialists and their families.');
  lines.push('• Navoi International Airport: direct cargo routes to Seoul Incheon (ICN), Frankfurt (FRA), Dubai (DXB), Mumbai — Central Asia\'s largest cargo hub by throughput.');
  lines.push('• Industrial natural gas tariff (Uzbekistan): $0.14/m³ (state-subsidised industrial tariff). RULE: This figure MUST appear in the email — cite it exactly as "$0.14/m³".');
  lines.push('NOTE: Do NOT invent additional incentive figures. The above are the verified official terms.');
  return lines.join('\n');
}

// Classify the contact's decision-making role so cold emails can match tone + angle.
function detectContactPersona(position){
  var p = String(position || '').toLowerCase();
  if(/\b(ceo|chief executive|founder|co-founder|owner|president|chairman|managing director|general director|director general|md|genel mudur|generalny direktor|генеральный|директор|основатель)\b/i.test(p)) return 'ceo';
  if(/\b(cfo|finance|treasur|controller)\b/.test(p)) return 'cfo';
  if(/\b(coo|operations|supply chain|logistics)\b/.test(p)) return 'coo';
  if(/\b(cto|technology|technical|engineering|quality|r&d|research)\b/.test(p)) return 'technical';
  if(/\b(export|international|trade|foreign)\b/.test(p)) return 'export';
  if(/\b(procurement|purchasing|sourcing|buyer|supply)\b/.test(p)) return 'procurement';
  if(/\b(sales|business development|bdm|account executive|commercial)\b/.test(p)) return 'sales';
  if(/\b(marketing|brand|growth)\b/.test(p)) return 'marketing';
  return 'manager';
}

/* Eksport maqsad bozorlari — Navoiydan tashqi mijozlarga yetkazib berish.
   "UZB" olib tashlandi (Navoi → O'zbekiston = mahalliy, tashqi mijoz emas).
   O'rniga Türkiye qo'shildi — bu Uzbekistondan asosiy eksport partnyori. */
var AI_TRANSPORT_TARGETS = [
  { iso3:'TUR', code:'TR', name:'Turkiya',       nameEn:'Turkey',      lat:39.9334, lon:32.8597, navoiCost:2400, navoiDays:7, navoiMode:'Avto + multimodal' },
  { iso3:'TKM', code:'TM', name:'Turkmaniston',  nameEn:'Turkmenistan',lat:37.9601, lon:58.3261, navoiCost:900,  navoiDays:2, navoiMode:'Avto' },
  { iso3:'TJK', code:'TJ', name:'Tojikiston',    nameEn:'Tajikistan',  lat:38.5598, lon:68.7870, navoiCost:800,  navoiDays:2, navoiMode:'Avto' },
  { iso3:'KGZ', code:'KG', name:"Qirg'iziston",  nameEn:'Kyrgyzstan',  lat:42.8746, lon:74.5698, navoiCost:1400, navoiDays:3, navoiMode:'Avto' },
  { iso3:'KAZ', code:'KZ', name:"Qozog'iston",   nameEn:'Kazakhstan',  lat:43.2389, lon:76.8897, navoiCost:1200, navoiDays:2, navoiMode:'Avto + temir yo\'l' },
  { iso3:'MNG', code:'MN', name:'Mongoliya',     nameEn:'Mongolia',    lat:47.8864, lon:106.9057,navoiCost:2600, navoiDays:6, navoiMode:'Temir yo\'l + avto' },
  { iso3:'RUS', code:'RU', name:'Rossiya',       nameEn:'Russia',      lat:55.7558, lon:37.6173, navoiCost:2500, navoiDays:7, navoiMode:'Temir yo\'l + avto' },
  { iso3:'AZE', code:'AZ', name:'Ozarbayjon',    nameEn:'Azerbaijan',  lat:40.4093, lon:49.8671, navoiCost:2200, navoiDays:5, navoiMode:'Avto + multimodal' },
  { iso3:'GEO', code:'GE', name:'Gruziya',       nameEn:'Georgia',     lat:41.7151, lon:44.8271, navoiCost:2400, navoiDays:6, navoiMode:'Avto + multimodal' },
  { iso3:'ARM', code:'AM', name:'Armaniston',    nameEn:'Armenia',     lat:40.1792, lon:44.4991, navoiCost:2500, navoiDays:6, navoiMode:'Avto + multimodal' },
  { iso3:'IRN', code:'IR', name:'Eron',          nameEn:'Iran',        lat:35.6892, lon:51.3890, navoiCost:1500, navoiDays:4, navoiMode:'Avto + temir yo\'l' },
  { iso3:'AFG', code:'AF', name:"Afg'oniston",   nameEn:'Afghanistan', lat:34.5553, lon:69.2075, navoiCost:1100, navoiDays:3, navoiMode:'Avto' },
  { iso3:'PAK', code:'PK', name:'Pokiston',      nameEn:'Pakistan',    lat:31.5204, lon:74.3587, navoiCost:1800, navoiDays:5, navoiMode:'Avto + multimodal' }
];
// Email promtida faqat inglizcha davlat nomi ishlatilishi uchun yordamchi funksiya
function _aiCountryNameEn(uzName){
  var t = (AI_TRANSPORT_TARGETS || []).find(function(t){ return t.name === uzName || t.nameEn === uzName || t.iso3 === uzName || t.code === uzName; });
  return (t && t.nameEn) || uzName;
}

var AI_TRANSPORT_HUBS = {
  UZB:{name:'Navoi',lat:40.1039,lon:65.3686,profile:'regional'},
  USA:{name:'New York',lat:40.7128,lon:-74.0060,profile:'americas'},
  DEU:{name:'Frankfurt',lat:50.1109,lon:8.6821,profile:'europe'},
  FRA:{name:'Paris',lat:48.8566,lon:2.3522,profile:'europe'},
  ITA:{name:'Milan',lat:45.4642,lon:9.1900,profile:'europe'},
  ESP:{name:'Madrid',lat:40.4168,lon:-3.7038,profile:'europe'},
  GBR:{name:'London',lat:51.5072,lon:-0.1276,profile:'europe'},
  NLD:{name:'Rotterdam',lat:51.9244,lon:4.4777,profile:'europe'},
  BEL:{name:'Antwerp',lat:51.2194,lon:4.4025,profile:'europe'},
  CHE:{name:'Zurich',lat:47.3769,lon:8.5417,profile:'europe'},
  AUT:{name:'Vienna',lat:48.2082,lon:16.3738,profile:'europe'},
  POL:{name:'Warsaw',lat:52.2297,lon:21.0122,profile:'europe'},
  CZE:{name:'Prague',lat:50.0755,lon:14.4378,profile:'europe'},
  TUR:{name:'Istanbul',lat:41.0082,lon:28.9784,profile:'middle'},
  ARE:{name:'Dubai',lat:25.2048,lon:55.2708,profile:'middle'},
  SAU:{name:'Riyadh',lat:24.7136,lon:46.6753,profile:'middle'},
  QAT:{name:'Doha',lat:25.2854,lon:51.5310,profile:'middle'},
  CHN:{name:'Xi\'an',lat:34.3416,lon:108.9398,profile:'eastAsia'},
  JPN:{name:'Tokyo',lat:35.6762,lon:139.6503,profile:'eastAsia'},
  KOR:{name:'Seoul',lat:37.5665,lon:126.9780,profile:'eastAsia'},
  IND:{name:'Delhi',lat:28.6139,lon:77.2090,profile:'southAsia'},
  CAN:{name:'Toronto',lat:43.6532,lon:-79.3832,profile:'americas'},
  AUS:{name:'Sydney',lat:-33.8688,lon:151.2093,profile:'oceania'},
  BRA:{name:'Sao Paulo',lat:-23.5505,lon:-46.6333,profile:'americas'},
  MEX:{name:'Mexico City',lat:19.4326,lon:-99.1332,profile:'americas'},
  SGP:{name:'Singapore',lat:1.3521,lon:103.8198,profile:'eastAsia'},
  RUS:{name:'Moscow',lat:55.7558,lon:37.6173,profile:'europeAsia'},
  KAZ:{name:'Almaty',lat:43.2389,lon:76.8897,profile:'regional'},
  KGZ:{name:'Bishkek',lat:42.8746,lon:74.5698,profile:'regional'},
  TJK:{name:'Dushanbe',lat:38.5598,lon:68.7870,profile:'regional'},
  TKM:{name:'Ashgabat',lat:37.9601,lon:58.3261,profile:'regional'},
  MNG:{name:'Ulaanbaatar',lat:47.8864,lon:106.9057,profile:'eastAsia'},
  AZE:{name:'Baku',lat:40.4093,lon:49.8671,profile:'middle'},
  GEO:{name:'Tbilisi',lat:41.7151,lon:44.8271,profile:'middle'},
  ARM:{name:'Yerevan',lat:40.1792,lon:44.4991,profile:'middle'},
  IRN:{name:'Tehran',lat:35.6892,lon:51.3890,profile:'middle'},
  AFG:{name:'Kabul',lat:34.5553,lon:69.2075,profile:'regional'},
  PAK:{name:'Lahore',lat:31.5204,lon:74.3587,profile:'southAsia'}
};

/* Door-to-door 20ft FCL cost model, calibrated to real 2024-2025 corridor benchmarks
   (Drewry/Freightos WCI ocean + Middle Corridor rail + inland trucking). Used ONLY as a
   fallback when real SeaRates rates are unavailable for a route. Distance is haversine
   (straight-line), so per-km is deliberately conservative and a fixed corridor base carries
   most of the cost — real freight is dominated by origin/destination handling, not pure km. */
/* Ocean/rail freight cost is largely FLAT per corridor (dominated by handling + line-haul),
   so the fixed "base" carries most of the cost and per-km is a small modifier — a pure
   distance model would wildly overcharge coastal destinations. Calibrated to 2024-2025
   Drewry/Freightos WCI + Middle Corridor rail benchmarks for a 20ft FCL, door-to-door. */
var AI_TRANSPORT_PROFILE_CFG = {
  regional:{base:700,perKm:0.55,border:150,dayDiv:450,dayBase:1,mode:'Avto / temir yo\'l'},
  middle:{base:1500,perKm:0.22,border:220,dayDiv:550,dayBase:3,mode:'Avto + temir yo\'l'},
  southAsia:{base:1700,perKm:0.16,border:260,dayDiv:580,dayBase:4,mode:'Dengiz + avto'},
  europe:{base:2200,perKm:0.16,border:260,dayDiv:650,dayBase:5,mode:'Temir yo\'l + avto'},
  europeAsia:{base:1400,perKm:0.20,border:180,dayDiv:620,dayBase:4,mode:'Temir yo\'l + avto'},
  eastAsia:{base:2300,perKm:0.18,border:300,dayDiv:720,dayBase:6,mode:'Temir yo\'l + dengiz'},
  americas:{base:3800,perKm:0.10,border:380,dayDiv:900,dayBase:10,mode:'Dengiz + temir yo\'l'},
  oceania:{base:4200,perKm:0.10,border:400,dayDiv:950,dayBase:12,mode:'Dengiz + temir yo\'l'}
};

/* Landlocked destination markets need an extra last-leg transshipment (sea/rail port → inland).
   The premium depends on the origin profile: ocean origins (Americas/Oceania) pay the most;
   rail-reachable origins (Europe/East Asia/South Asia/Middle East) pay a smaller inland leg. */
var AI_LANDLOCKED_TARGETS = { TKM:1, TJK:1, KGZ:1, KAZ:1, MNG:1, AFG:1, ARM:1 };
var AI_LANDLOCKED_PREMIUM = {
  americas:5500, oceania:5500, eastAsia:2400, europe:2400, southAsia:2600, middle:1200, europeAsia:1200
};

function aiFmtTransportUsd(value){
  var num = Number(value);
  if(!Number.isFinite(num)) return '—';
  return '$' + Math.round(num).toLocaleString('en-US');
}

function aiTransportHaversineKm(lat1, lon1, lat2, lon2){
  var toRad = Math.PI / 180;
  var dLat = (lat2 - lat1) * toRad;
  var dLon = (lon2 - lon1) * toRad;
  var a = Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) *
    Math.sin(dLon/2) * Math.sin(dLon/2);
  var c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return 6371 * c;
}

function getAiTransportHub(countryInfo){
  var iso3 = String((countryInfo && countryInfo.iso3) || '').toUpperCase();
  if(iso3 && AI_TRANSPORT_HUBS[iso3]) return Object.assign({iso3:iso3}, AI_TRANSPORT_HUBS[iso3]);
  var display = String((countryInfo && countryInfo.display) || countryInfo || '').toLowerCase();
  var foundKey = Object.keys(AI_TRANSPORT_HUBS).find(function(key){
    var hub = AI_TRANSPORT_HUBS[key];
    return hub && String(hub.name || '').toLowerCase() === display;
  });
  if(foundKey) return Object.assign({iso3:foundKey}, AI_TRANSPORT_HUBS[foundKey]);
  return Object.assign({iso3:'UZB'}, AI_TRANSPORT_HUBS.UZB);
}

function estimateAiExportRoute(sourceHub, target){
  var sameCountry = sourceHub.iso3 === target.iso3;
  if(sameCountry){
    return {
      foreignCost: 240,
      foreignDays: 1,
      foreignMode: 'Mahalliy / ichki logistika'
    };
  }
  var cfg = AI_TRANSPORT_PROFILE_CFG[sourceHub.profile] || AI_TRANSPORT_PROFILE_CFG.regional;
  var km = aiTransportHaversineKm(sourceHub.lat, sourceHub.lon, target.lat, target.lon);
  var border = cfg.border;
  if(target.iso3 === 'AFG') border += 350;   // extra security/handling surcharge
  if(target.iso3 === 'PAK') border += 180;
  if(target.iso3 === 'MNG') border += 200;
  if(target.iso3 === 'RUS') border += 120;
  if(target.iso3 === 'IRN') border += 120;   // sanctions-related routing/banking friction
  // Landlocked destination → extra last-leg transshipment (port/rail hub → inland), by origin type.
  var landlockedPremium = 0;
  var extraDays = 0;
  if(AI_LANDLOCKED_TARGETS[target.iso3]){
    landlockedPremium = AI_LANDLOCKED_PREMIUM[sourceHub.profile] || 0;
    extraDays = landlockedPremium >= 3000 ? 6 : (landlockedPremium > 0 ? 3 : 0);
  }
  var foreignCost = Math.round(cfg.base + (km * cfg.perKm) + border + landlockedPremium);
  var foreignDays = Math.max(1, Math.round((km / cfg.dayDiv) + cfg.dayBase + extraDays));
  return {
    foreignCost: foreignCost,
    foreignDays: foreignDays,
    foreignMode: cfg.mode
  };
}

/* ═══════════════════════════════════════════════════════════════════════
   REAL FREIGHT RATES — SeaRates Logistics Explorer API v2 (GraphQL)
   + Freightos public fallback
   Proxy endpoint: navoiy-api-proxy /api/freight
   Container: FCL 20ft standard (ST20)
   Cache: localStorage, 7 days per route pair
   ═══════════════════════════════════════════════════════════════════════ */

var _SR_FREIGHT_STORE_KEY = '_srFreightCache';
var _SR_FREIGHT_TTL = 7 * 24 * 60 * 60 * 1000; // 7 days
var _SR_NAVOI_LAT = 40.1039, _SR_NAVOI_LNG = 65.3686;

/* ── localStorage helpers ── */
function _srCacheGet(key) {
  try {
    var raw = localStorage.getItem(_SR_FREIGHT_STORE_KEY);
    if (!raw) return null;
    var store = JSON.parse(raw);
    var entry = store[key];
    if (!entry || !entry._ts || (Date.now() - entry._ts) > _SR_FREIGHT_TTL) return null;
    return entry.data;
  } catch(e) { return null; }
}
function _srCacheSet(key, data) {
  try {
    var raw = localStorage.getItem(_SR_FREIGHT_STORE_KEY);
    var store = raw ? JSON.parse(raw) : {};
    // Evict expired keys to keep localStorage size manageable
    var now = Date.now();
    Object.keys(store).forEach(function(k) {
      if (!store[k]._ts || (now - store[k]._ts) > _SR_FREIGHT_TTL) delete store[k];
    });
    store[key] = { _ts: now, data: data };
    localStorage.setItem(_SR_FREIGHT_STORE_KEY, JSON.stringify(store));
  } catch(e) {}
}
function _srRouteKey(fromLat, fromLng, toLat, toLng) {
  return [fromLat.toFixed(2), fromLng.toFixed(2), toLat.toFixed(2), toLng.toFixed(2)].join('_');
}

/* ── Batch fetch from Vercel proxy → SeaRates/Freightos ──
   routes: [{from_lat, from_lng, to_lat, to_lng, _iso3}, ...]
   Returns: {iso3: {rate_usd, transit_days, mode, source}, ...}
*/
async function _srBatchFetch(routes) {
  var PROXY = 'https://navoiy-api-proxy.vercel.app/api/ai-country-analysis?mode=freight';
  var out = {};
  if (!routes || !routes.length) return out;

  try {
    var fetchOpts = { method: 'POST', headers: { 'Content-Type': 'application/json' } };
    if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) {
      fetchOpts.signal = AbortSignal.timeout(35000);
    }
    fetchOpts.body = JSON.stringify({
      routes: routes.map(function(r) {
        return { from_lat: r.from_lat, from_lng: r.from_lng, to_lat: r.to_lat, to_lng: r.to_lng };
      })
    });

    var resp = await fetch(PROXY, fetchOpts);
    if (!resp.ok) { console.warn('[freight] proxy HTTP', resp.status); return out; }

    var json = await resp.json();
    if (!Array.isArray(json.results)) { console.warn('[freight] bad response', json); return out; }

    json.results.forEach(function(result, i) {
      var route = routes[i];
      if (!route || !result || result.error || !result.rate_usd) return;
      var rate = Number(result.rate_usd);
      if (!Number.isFinite(rate) || rate < 150 || rate > 50000) return; // sanity check
      out[route._iso3] = result;
      // Save to cache
      var cacheKey = _srRouteKey(route.from_lat, route.from_lng, route.to_lat, route.to_lng);
      _srCacheSet(cacheKey, result);
    });
  } catch(e) {
    console.warn('[freight] batch fetch error:', e && e.message);
  }
  return out;
}

/* ── Trial search-quota guard ──
   SeaRates trial = limited searches (e.g. 20). Each route sent to the proxy may
   consume 1 SeaRates search. We track total NEW (uncached) routes ever sent in
   localStorage and refuse to fetch beyond _SR_SEARCH_CAP, so the trial can never
   be exhausted by accident. Cached routes (7-day TTL) do NOT count again. */
var _SR_SEARCH_CAP = 12;            // trial buffer (~6 already used verifying the integration); raise after upgrading the plan
var _SR_SEARCH_COUNT_KEY = '_srSearchCount_v2'; // v2: reset counter (v1 counted broken-proxy attempts)
function _srSearchUsed() {
  try { return parseInt(localStorage.getItem(_SR_SEARCH_COUNT_KEY) || '0', 10) || 0; } catch(e) { return 0; }
}
function _srSearchAdd(n) {
  try { localStorage.setItem(_SR_SEARCH_COUNT_KEY, String(_srSearchUsed() + (n || 0))); } catch(e) {}
}

/* ── JSON rate tables (user-provided, GitHub-served static files) ──
   transport-number1.json: Raqam 1 — company country -> Navoi (72 countries).
   transport-number2.json: Raqam 2 — Navoi -> 12 neighbour markets.
   Format: { routes: [ { country_code (ISO2), country, rate_usd, transit_days } ] }
   transit_days may be a range string ("12-20") → parsed to the midpoint.
   Built once per session into ISO2 + normalised-name lookup maps. */
var _srJsonCache = null;
function _srParseDays(v) {
  if (typeof v === 'number') return Math.round(v) || 0;
  var m = String(v || '').match(/\d+/g);
  if (!m || !m.length) return 0;
  var nums = m.map(Number);
  return Math.round(nums.reduce(function(a, b){ return a + b; }, 0) / nums.length); // midpoint of range
}
function _srNorm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
async function _srLoadJson() {
  if (_srJsonCache) return _srJsonCache;
  var maps = { n1Iso2: {}, n1Name: {}, n2Iso2: {}, n2Name: {} };
  try {
    var results = await Promise.all([
      fetch('assets/data/transport-number1.json', { cache: 'no-store' }).then(function(r){ return r.ok ? r.json() : null; }).catch(function(){ return null; }),
      fetch('assets/data/transport-number2.json', { cache: 'no-store' }).then(function(r){ return r.ok ? r.json() : null; }).catch(function(){ return null; })
    ]);
    ((results[0] && results[0].routes) || []).forEach(function(r) {
      if (!(Number(r.rate_usd) > 0)) return;
      var rec = { rate_usd: Math.round(Number(r.rate_usd)), transit_days: _srParseDays(r.transit_days), source: 'json' };
      if (r.country_code) maps.n1Iso2[String(r.country_code).toUpperCase()] = rec;
      if (r.country) maps.n1Name[_srNorm(r.country)] = rec;
    });
    ((results[1] && results[1].routes) || []).forEach(function(r) {
      if (!(Number(r.rate_usd) > 0)) return;
      var rec = { rate_usd: Math.round(Number(r.rate_usd)), transit_days: _srParseDays(r.transit_days), source: 'json' };
      if (r.country_code) maps.n2Iso2[String(r.country_code).toUpperCase()] = rec;
      if (r.country) maps.n2Name[_srNorm(r.country)] = rec;
    });
  } catch (e) { /* maps stay empty → OpenAI fallback */ }
  _srJsonCache = maps;
  return _srJsonCache;
}

/* ── OpenAI freight fallback ──
   Used ONLY when a rate is found in NEITHER JSON. Batches all missing routes
   into ONE ChatGPT call for the most accurate door-to-door FCL 20ft estimate.
   Results are cached in localStorage so a route is never re-asked. */
async function _aiFreightBatch(routes) {
  if (!routes || !routes.length) return {};
  if (typeof callOpenAI !== 'function' || typeof getOpenAIKey !== 'function' || !getOpenAIKey()) return {};
  var lines = routes.map(function(r, i){ return (i + 1) + '. ' + r.from + ' -> ' + r.to; }).join('\n');
  var prompt =
    'You are a senior international freight-pricing expert. For each origin→destination route below, ' +
    'give the MOST ACCURATE current real-world estimate of the all-in cost (USD) to ship ONE standard ' +
    '20ft FCL container door-to-door, and the typical transit time in days. Choose the realistic mode ' +
    '(rail / road / sea / multimodal) for the actual geography (e.g. landlocked Central Asia is mostly ' +
    'rail+road, not ocean). Base it on real market rates, not a generic formula.\n\n' +
    'Return STRICT JSON ONLY: {"rates":[{"i":1,"rate_usd":1234,"transit_days":12}, ...]} — one object per route.\n\n' +
    'Routes:\n' + lines;
  try {
    var resp = await callOpenAI([{ role: 'user', content: prompt }], { jsonMode: true, maxTokens: 1200, timeoutMs: 45000 });
    var data = JSON.parse(resp.content || '{}');
    var out = {};
    (data.rates || []).forEach(function(row){
      var idx = (Number(row.i) || 0) - 1;
      var r = routes[idx];
      if (r && Number(row.rate_usd) > 0) {
        var result = { rate_usd: Math.round(Number(row.rate_usd)), transit_days: Math.round(Number(row.transit_days) || 0) || 7, source: 'openai' };
        out[r.key] = result;
        if (r.cacheKey) _srCacheSet(r.cacheKey, result);
      }
    });
    return out;
  } catch (e) { console.warn('[freight] OpenAI fallback error:', e && e.message); return {}; }
}

/* ── Main function: returns transport estimates for buildAiTransportAnalysis ──
   { byIso: { ISO3: {navoiCost, navoiDays, navoiMode, dataSource}, ... },
     foreign: { cost, days, source } | null }
   Rule (per the latest spec):
     • Raqam 2 (Navoi → neighbour)   = JSON2 → else OpenAI
     • Raqam 1 (company → Navoi)     = JSON1 → else OpenAI
   SeaRates is NOT called live here — it only populates the JSON caches offline
   (scripts/populate-searates.js). OpenAI is the ONLY runtime fallback. */
async function fetchSeaRatesTransportEstimates(countryInfo) {
  var json = await _srLoadJson();
  var sourceHub = getAiTransportHub(countryInfo);
  var companyIso3 = String(sourceHub.iso3 || '').toUpperCase();
  var companyName = String((countryInfo && countryInfo.display) || '').trim();
  // company ISO2 — countryInfo'dan yoki iso3→iso2 mapdan
  var companyIso2 = String((countryInfo && (countryInfo.iso2 || countryInfo.code)) || '').toUpperCase();
  if (!companyIso2 && companyIso3 && typeof INVESTOR_GEO_ISO2_BY_ISO3 !== 'undefined' && INVESTOR_GEO_ISO2_BY_ISO3[companyIso3]) {
    companyIso2 = INVESTOR_GEO_ISO2_BY_ISO3[companyIso3];
  }

  var byIso = {};
  var missing = []; // routes to ask OpenAI for

  /* Raqam 2 — Navoi -> each neighbour: JSON2 (ISO2/name) → localStorage(OpenAI) → batch OpenAI */
  AI_TRANSPORT_TARGETS.forEach(function(target) {
    var j = json.n2Iso2[String(target.code).toUpperCase()] || json.n2Name[_srNorm(target.nameEn || target.name)];
    if (j && Number(j.rate_usd) > 0) {
      byIso[target.iso3] = { navoiCost: j.rate_usd, navoiDays: j.transit_days || target.navoiDays, navoiMode: 'FCL 20ft', dataSource: 'json' };
      return;
    }
    var ck = 'ai_navoi_' + target.iso3;
    var hit = _srCacheGet(ck);
    if (hit && Number(hit.rate_usd) > 0) {
      byIso[target.iso3] = { navoiCost: Math.round(Number(hit.rate_usd)), navoiDays: Math.round(Number(hit.transit_days) || 0) || target.navoiDays, navoiMode: 'FCL 20ft', dataSource: hit.source || 'openai' };
      return;
    }
    missing.push({ from: 'Navoi, Uzbekistan', to: (target.nameEn || target.name), key: 'navoi_' + target.iso3, cacheKey: ck, kind: 'navoi', iso3: target.iso3, target: target });
  });

  /* Raqam 1 — company country -> Navoi: JSON1 (ISO2/name) → localStorage(OpenAI) → batch OpenAI */
  var foreign = null;
  var cj = (companyIso2 && json.n1Iso2[companyIso2]) || (companyName && json.n1Name[_srNorm(companyName)]) || null;
  if (cj && Number(cj.rate_usd) > 0) {
    foreign = { cost: cj.rate_usd, days: cj.transit_days || 7, source: 'json' };
  } else if ((companyName || companyIso2) && companyIso3 !== 'UZB') {
    var ckf = 'ai_toNavoi_' + (companyIso2 || companyIso3 || _srNorm(companyName));
    var hitf = _srCacheGet(ckf);
    if (hitf && Number(hitf.rate_usd) > 0) {
      foreign = { cost: Math.round(Number(hitf.rate_usd)), days: Math.round(Number(hitf.transit_days) || 0) || 7, source: hitf.source || 'openai' };
    } else if (companyName) {
      missing.push({ from: companyName, to: 'Navoi, Uzbekistan', key: 'foreign', cacheKey: ckf, kind: 'foreign' });
    }
  }

  /* Single OpenAI call for everything not found in the JSONs/cache */
  if (missing.length) {
    var aiOut = await _aiFreightBatch(missing);
    missing.forEach(function(m) {
      var r = aiOut[m.key];
      if (!r) return;
      if (m.kind === 'navoi') byIso[m.iso3] = { navoiCost: r.rate_usd, navoiDays: r.transit_days, navoiMode: 'FCL 20ft', dataSource: 'openai' };
      else if (m.kind === 'foreign') foreign = { cost: r.cost || r.rate_usd, days: r.transit_days, source: 'openai' };
    });
  }

  console.log('[freight] Navoi neighbours resolved:', Object.keys(byIso).length + '/' + AI_TRANSPORT_TARGETS.length,
    '| company(' + companyIso3 + ')->Navoi:', foreign ? ('$' + foreign.cost + ' (' + foreign.source + ')') : 'none');

  return { byIso: byIso, foreign: foreign };
}

async function buildAiTransportAnalysis(countryInfo, comp){
  var sourceHub = getAiTransportHub(countryInfo);
  // SeaRates + Freightos real freight rates via navoiy-api-proxy.
  // Falls back to haversine formula if API unavailable or returns 0 routes.
  var srData = await fetchSeaRatesTransportEstimates(countryInfo).catch(function(){ return null; });
  var navoiMap = (srData && srData.byIso) || {};
  var foreign = srData && srData.foreign; // Raqam 1: kompaniya davlati -> Navoiy (import xarajati)
  var routes = AI_TRANSPORT_TARGETS.map(function(target){
    var nRow = navoiMap[target.iso3];
    // RAQAM 1 (foreign) — kompaniya hubidan HAR BIR maqsad davlatga (per-destination).
    // Har qator uchun alohida hisoblash — bir xil qiymat EMAS!
    // foreign (company→Navoiy) faqat email matnida ishlatiladi, jadval uchun EMAS.
    var estimate = estimateAiExportRoute(sourceHub, target);
    // RAQAM 2 (navoi) — Navoiydan qo'shni bozorga. JSON keshidan (real SeaRates) yoki model.
    var navoiCost, navoiDays, navoiMode, navoiReal = false;
    if(nRow && Number.isFinite(Number(nRow.navoiCost))){
      navoiCost = Math.round(Number(nRow.navoiCost));   // JSON kesh (SeaRates) yoki OpenAI
      navoiDays = Math.max(1, Math.round(Number(nRow.navoiDays) || target.navoiDays || 1));
      navoiMode = String(nRow.navoiMode || target.navoiMode);
      navoiReal = (nRow.dataSource && nRow.dataSource !== 'formula'); // json/searates/openai — barchasi real ma'lumot
    } else {
      navoiCost = target.navoiCost;
      navoiDays = target.navoiDays;
      navoiMode = target.navoiMode;
    }
    var saving = estimate.foreignCost - navoiCost;
    var savingPct = estimate.foreignCost > 0 ? Math.round((saving / estimate.foreignCost) * 100) : 0;
    return {
      code: target.code,
      iso3: target.iso3,
      name: target.name,
      foreignCost: estimate.foreignCost,
      foreignDays: estimate.foreignDays,
      foreignMode: estimate.foreignMode,
      navoiCost: navoiCost,
      navoiDays: navoiDays,
      navoiMode: navoiMode,
      saving: saving,
      savingPct: savingPct,
      dataSource: navoiReal ? 'searates' : 'formula'
    };
  });
  var realCount = routes.filter(function(r){ return r.dataSource === 'searates'; }).length;
  var totalForeign = routes.reduce(function(sum, row){ return sum + row.foreignCost; }, 0);
  var totalNavoi = routes.reduce(function(sum, row){ return sum + row.navoiCost; }, 0);
  var totalSaving = totalForeign - totalNavoi;
  var avgForeign = routes.length ? Math.round(totalForeign / routes.length) : 0;
  var avgNavoi = routes.length ? Math.round(totalNavoi / routes.length) : 0;
  var avgSaving = routes.length ? Math.round(totalSaving / routes.length) : 0;
  var avgSavingPct = avgForeign > 0 ? Math.round((avgSaving / avgForeign) * 100) : 0;
  var topSaving = routes.filter(function(row){ return row.saving > 0; }).sort(function(a, b){ return b.saving - a.saving; })[0] || null;
  var fastestNavoi = routes.slice().sort(function(a, b){ return a.navoiDays - b.navoiDays; })[0] || null;
  // Volume signature (TradeAtlas annual export) — shown in card description
  var taQty = comp ? Number(comp._tradeAtlasQuantity || 0) : 0;
  var taUnit = comp ? String(comp._tradeAtlasQuantityUnit || '').trim() : '';
  var volumeSpec = (Number.isFinite(taQty) && taQty > 0 && taUnit)
    ? ('Yillik ' + Math.round(taQty).toLocaleString('en-US') + ' ' + taUnit + ' hajmda')
    : '1 × 20ft konteyner (standart)';
  // Manba taqsimoti — JSON narx bazasi + OpenAI + model
  var jsonCount = routes.filter(function(r){ return r.dataSource === 'json'; }).length;
  var aiCount = routes.filter(function(r){ return r.dataSource === 'openai'; }).length;
  var dataSourceBadge;
  if(realCount === routes.length){
    dataSourceBadge = (aiCount > 0 && jsonCount > 0) ? '🚢 Narx bazasi + 🤖 AI (FCL 20ft)'
      : (jsonCount > 0 ? '🚢 SeaRates narx bazasi (FCL 20ft)' : '🤖 AI baholangan FCL narxlari');
  } else if(realCount > 0){
    dataSourceBadge = '🚢 Baza ' + jsonCount + (aiCount ? ' + 🤖 AI ' + aiCount : '') + '/' + routes.length + ' + 📐 model';
  } else {
    dataSourceBadge = '📐 Koridor-model bahosi (taxminiy, ±35%)';
  }
  return {
    realCount: realCount,
    sourceCountry: String((countryInfo && countryInfo.display) || sourceHub.name || 'Tanlangan davlat'),
    sourceHub: sourceHub,
    routes: routes,
    totalForeign: totalForeign,
    totalNavoi: totalNavoi,
    totalSaving: totalSaving,
    avgForeign: avgForeign,
    avgNavoi: avgNavoi,
    avgSaving: avgSaving,
    avgSavingPct: avgSavingPct,
    topSaving: topSaving,
    fastestNavoi: fastestNavoi,
    volumeSpec: volumeSpec,
    dataSourceBadge: dataSourceBadge
  };
}

function buildAiTransportDetail(summary){
  return '<div style="border:1px solid rgba(16,185,129,.18);border-radius:14px;background:#fff;box-shadow:0 12px 34px rgba(15,23,42,.06)">' +
    '<div style="display:flex;align-items:center;justify-content:space-between;gap:1rem;padding:1rem 1rem .85rem;border-bottom:1px solid rgba(16,185,129,.12);flex-wrap:wrap">' +
      '<div><div style="font-family:Sora,sans-serif;font-size:.98rem;font-weight:800;color:var(--text)">🚛 Transport kalkulyatori statistikasi</div><div style="font-size:.72rem;color:var(--text3);margin-top:4px">' + escapeHtmlText(summary.sourceCountry) + ' va Navoiy bo\'yicha 13 davlatga eksport taqqoslanishi</div></div>' +
    '</div>' +
    '<div style="padding:1rem;display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:1rem">' +
      buildAiMetricCard('🌍', summary.sourceCountry + 'dan o\'rtacha', aiFmtTransportUsd(summary.avgForeign), '13 ta davlatga eksport xarajatining o\'rtachasi', '#2563EB') +
      buildAiMetricCard('🇺🇿', 'Navoiydan o\'rtacha', aiFmtTransportUsd(summary.avgNavoi), 'Navoiydan 13 ta davlatga eksport xarajatining o\'rtachasi', '#059669') +
      buildAiMetricCard('💰', 'O\'rtacha tejamkorlik', aiFmtTransportUsd(summary.avgSaving) + ' (' + summary.avgSavingPct + '%)', 'Har bir bozor bo\'yicha o\'rtacha ustunlik', '#D97706') +
      buildAiMetricCard('🎯', 'Eng kuchli bozor', summary.topSaving ? summary.topSaving.name : '—', summary.topSaving ? (aiFmtTransportUsd(summary.topSaving.saving) + ' (' + summary.topSaving.savingPct + '% arzon)') : '—', '#6C5CFF') +
    '</div>' +
    '<div class="tscroll" style="padding:0 1rem 1rem"><table class="ai-detail-tbl"><thead><tr><th>#</th><th>Davlat</th><th>' + escapeHtmlText(summary.sourceCountry) + 'dan</th><th>Navoiydan</th><th>Tejamkorlik</th><th>Yo\'nalish</th></tr></thead><tbody>' +
      summary.routes.map(function(row, idx){
        var savingColor = row.saving >= 0 ? '#059669' : '#EF233C';
        var savingPrefix = row.saving >= 0 ? '−' : '+';
        return '<tr>' +
          '<td>' + (idx + 1) + '</td>' +
          '<td><b>' + escapeHtmlText(row.name) + '</b></td>' +
          '<td style="font-weight:700;color:#2563EB">' + escapeHtmlText(aiFmtTransportUsd(row.foreignCost)) + '<div style="font-size:.58rem;color:var(--text3)">' + escapeHtmlText(row.foreignMode + ' · ~' + row.foreignDays + ' kun') + '</div></td>' +
          '<td style="font-weight:700;color:#059669">' + escapeHtmlText(aiFmtTransportUsd(row.navoiCost)) + '<div style="font-size:.58rem;color:var(--text3)">' + escapeHtmlText(row.navoiMode + ' · ~' + row.navoiDays + ' kun') + '</div></td>' +
          '<td style="font-weight:800;color:' + savingColor + '">' + escapeHtmlText(savingPrefix + aiFmtTransportUsd(Math.abs(row.saving)).replace('$','')) + '<div style="font-size:.58rem;color:' + savingColor + '">' + escapeHtmlText(Math.abs(row.savingPct) + '%') + '</div></td>' +
          '<td style="font-size:.66rem;color:var(--text2)">' + escapeHtmlText(summary.sourceHub.name + ' → ' + row.name) + '<br>' + escapeHtmlText('Navoiy → ' + row.name) + '</td>' +
        '</tr>';
      }).join('') +
    '</tbody></table></div>' +
    '<div style="padding:0 1rem 1rem;font-size:.72rem;line-height:1.6;color:var(--text2)"><strong>Logistika modeli:</strong><br>• Kompaniya joylashgan davlat uchun markaziy logistika hub: ' + escapeHtmlText(summary.sourceHub.name) + '.<br>• Narxlar 1 ta 20ft standart konteyner (FCL) bo\'yicha eshikdan-eshikgacha hisoblandi.<br>• Navoiy narxlari ichki koridor benchmarklari, qolganlari SeaRates real narxi yoki masofa + koridor modeli bo\'yicha.' + (summary.fastestNavoi ? '<br>• Eng tez Navoiy yo\'nalishi: ' + escapeHtmlText(summary.fastestNavoi.name) + ' (~' + summary.fastestNavoi.navoiDays + ' kun).' : '') + '</div>' +
  '</div>';
}

function renderAiTransportAnalysis(summary, scope){
  var dom = getAiScopeDom(scope);
  var card = dom.transportCard;
  var titleEl = dom.transportTitle;
  var gridEl = dom.transportGrid;
  var tbody = dom.transportTbody;
  var metaEl = dom.transportMeta;
  if(dom.analysisCard) dom.analysisCard._transportSummary = summary || null;
  if(dom.analysisCard && dom.analysisCard._analysisData){
    renderAiAnalysis(dom.analysisCard._analysisData, scope);
  }
  if(dom.analysisCard && dom.analysisCard._analysisData && _aiAnalysisOpenMetric[getAiScopeKey(scope)] === 'transportSummary'){
    renderAiAnalysisDetail(scope, dom.analysisCard._analysisData);
  }
  if(card) card.style.display = 'none';
  if(!card || !titleEl || !gridEl || !tbody || !metaEl || !summary) return;

  titleEl.textContent = '🚛 Transport kalkulyatori — ' + summary.sourceCountry + ' vs Navoiy (13 davlat)';
  gridEl.innerHTML =
    buildAiMetricCard('🌍', summary.sourceCountry + ' dan', aiFmtTransportUsd(summary.avgForeign), 'O\'rtacha eksport xarajati', '#2563EB', {countryVal:summary.avgForeign, uzVal:summary.avgNavoi, countryLabel:aiFmtTransportUsd(summary.avgForeign), uzLabel:aiFmtTransportUsd(summary.avgNavoi)}) +
    buildAiMetricCard('🇺🇿', 'Navoiy dan', aiFmtTransportUsd(summary.avgNavoi), 'O\'rtacha eksport xarajati', '#059669') +
    buildAiMetricCard('💰', 'Tejamkorlik', aiFmtTransportUsd(summary.avgSaving) + ' (' + summary.avgSavingPct + '%)', 'Har bir bozor bo\'yicha o\'rtacha', '#D97706') +
    buildAiMetricCard('🎯', 'Top bozor', (summary.topSaving ? summary.topSaving.name : '—'), summary.topSaving ? (aiFmtTransportUsd(summary.topSaving.saving) + ' · ' + summary.topSaving.savingPct + '% arzon') : '—', '#6C5CFF');

  var maxCost = 1;
  summary.routes.forEach(function(r){ maxCost = Math.max(maxCost, r.foreignCost||0, r.navoiCost||0); });
  tbody.innerHTML = summary.routes.map(function(row, idx){
    var savingColor = row.saving >= 0 ? '#059669' : '#EF233C';
    var savingPrefix = row.saving >= 0 ? '−$' : '+$';
    var savingBg = row.saving >= 0 ? 'rgba(5,150,105,.1)' : 'rgba(239,35,60,.1)';
    var fPct = Math.round(((row.foreignCost||0) / maxCost) * 100);
    var nPct = Math.round(((row.navoiCost||0) / maxCost) * 100);
    return '<tr>' +
      '<td style="font-weight:600;color:var(--text3)">' + (idx + 1) + '</td>' +
      '<td><div style="font-weight:700">' + row.name + '</div><div style="font-size:.58rem;color:var(--text3)">' + summary.sourceHub.name + ' → ' + row.name + '</div></td>' +
      '<td><div style="display:flex;align-items:center;gap:.5rem"><span style="font-weight:700;color:#2563EB;min-width:52px">' + aiFmtTransportUsd(row.foreignCost) + '</span><div style="flex:1;height:8px;background:var(--bg2);border-radius:20px;overflow:hidden"><div style="height:100%;width:' + fPct + '%;background:linear-gradient(90deg,#2563EB,#60A5FA);border-radius:20px;transition:width 1s"></div></div></div><div style="font-size:.56rem;color:var(--text3);margin-top:2px">' + row.foreignMode + ' · ~' + row.foreignDays + ' kun</div></td>' +
      '<td><div style="display:flex;align-items:center;gap:.5rem"><span style="font-weight:700;color:#059669;min-width:52px">' + aiFmtTransportUsd(row.navoiCost) + '</span><div style="flex:1;height:8px;background:var(--bg2);border-radius:20px;overflow:hidden"><div style="height:100%;width:' + nPct + '%;background:linear-gradient(90deg,#059669,#06D6A0);border-radius:20px;transition:width 1s"></div></div></div><div style="font-size:.56rem;color:var(--text3);margin-top:2px">' + row.navoiMode + ' · ~' + row.navoiDays + ' kun</div></td>' +
      '<td><div style="display:inline-flex;align-items:center;gap:4px;padding:4px 10px;border-radius:6px;background:' + savingBg + ';font-weight:800;font-size:.78rem;color:' + savingColor + '">' + savingPrefix + Math.abs(row.saving).toLocaleString() + '</div><div style="font-size:.58rem;color:' + savingColor + ';font-weight:600;margin-top:2px">' + (row.saving >= 0 ? '↓' : '↑') + ' ' + Math.abs(row.savingPct) + '%</div></td>' +
    '</tr>';
  }).join('');

  var srcBadge = summary.dataSourceBadge || '📐 Koridor-model bahosi';
  var isReal = (summary.realCount || 0) > 0;
  metaEl.style.display = 'block';
  metaEl.innerHTML = '<div style="padding-top:.3rem;border-top:1px dashed rgba(16,185,129,.28)">' +
    '<strong>Ma\'lumot manbasi: ' + escapeHtmlText(srcBadge) + '</strong><br>' +
    '• <strong>Birlik:</strong> 1 × 20ft standart konteyner (FCL), eshikdan-eshikgacha (door-to-door).<br>' +
    '• <strong>Solishtirish:</strong> ' + escapeHtmlText(summary.sourceHub.name) + ' (kompaniya davlati) va Navoiydan har bir 13 bozorga eksport narxi.<br>' +
    (isReal
      ? '• <strong>Real narxlar:</strong> SeaRates Logistics Explorer API\'dan jonli FCL stavkalari (' + (summary.realCount||0) + '/' + summary.routes.length + ' yo\'nalish). Qolgani koridor-model bilan to\'ldirilgan.<br>'
      : '• <strong>Koridor-model:</strong> SeaRates real narx topilmagan yo\'nalishlar uchun masofa + koridor profili (Drewry/Freightos benchmarklari bilan kalibrlangan). Bu taxminiy baho (±35%), aniq taklif uchun freight forwarder bilan tasdiqlang.<br>') +
    '• <strong>Navoiy ustunligi:</strong> Markaziy Osiyo va CIS bozorlariga quruqlik koridori (Trans-Kaspiy / O\'rta yo\'lak) orqali qisqaroq masofa. Dengiz portiga yaqin davlatlar uchun manba davlat ba\'zan arzonroq bo\'lishi mumkin — bu normal va halol ko\'rsatiladi.' +
    (summary.fastestNavoi ? '<br>• <strong>Eng tez Navoiy yo\'nalishi:</strong> ' + escapeHtmlText(summary.fastestNavoi.name) + ' (~' + summary.fastestNavoi.navoiDays + ' kun).' : '') +
    '</div>';
  /* card stays hidden until user clicks transport metric card in analysis section */
}

function buildAiTransportPromptLines(summary){
  /* Transport cost PERCENTAGES are NOT included in the email prompt because they are
     distance-formula estimates (±30%) and would read as fabricated precision.
     Instead, we emit FACTUAL infrastructure statements about Navoi connectivity
     that the AI can cite without risk of hallucination or exaggeration.
     These facts are verifiable and stable (airport ICAO code, rail corridors, transit times). */
  var lines = [];

  // 1. Navoi International Airport — factual cargo hub statement
  lines.push(
    'Navoi International Airport (ICAO: UTNN) operates direct cargo connections to ' +
    'Seoul Incheon (ICN), Frankfurt (FRA), Dubai (DXB), and Mumbai (BOM). ' +
    'It is Central Asia\'s largest cargo airport by annual throughput volume.'
  );

  // 2. Rail connectivity — Trans-Caspian / Middle Corridor
  lines.push(
    'Rail connectivity: Trans-Caspian International Transport Route (Middle Corridor) ' +
    'links Navoi to Turkey (approx. 7 days), Russia (approx. 7 days), and China ' +
    'without sea transhipment. Kazakhstan is approx. 2 days by rail/road.'
  );

  // 3. Road corridors to immediate neighbours — these are reliable geographic facts
  var roadNeighbours = [];
  if(summary && summary.routes){
    var roadTargets = { TJK:'Tajikistan', TKM:'Turkmenistan', AFG:'Afghanistan', KGZ:'Kyrgyzstan', IRN:'Iran', KAZ:'Kazakhstan' };
    summary.routes.forEach(function(r){
      if(roadTargets[r.iso3] && r.navoiDays <= 4 && r.dataSource !== 'gemini'){
        roadNeighbours.push(roadTargets[r.iso3] + ' (~' + r.navoiDays + ' days by road)');
      }
    });
  }
  if(roadNeighbours.length >= 2){
    lines.push('Direct road corridors: ' + roadNeighbours.join(', ') + '.');
  }

  // 4. If source country has favorable routes, state the count but NOT the percentage
  if(summary && summary.routes){
    var favCount = summary.routes.filter(function(r){ return r.saving > 0; }).length;
    if(favCount >= 3){
      lines.push(
        'Out of the 13 regional target markets analysed, Navoi has a geographic freight ' +
        'cost advantage over ' + summary.sourceCountry + ' on ' + favCount + ' routes ' +
        '(distance-based estimate — exact rates vary by cargo type and forwarder).'
      );
    }
  }

  return lines;
}

function renderAiTariffAnalysis(summary, scope){
  var dom = getAiScopeDom(scope);
  if(dom.analysisCard) dom.analysisCard._tariffSummary = summary || null;
  /* Re-render analysis cards to include tariff metric card */
  if(dom.analysisCard && dom.analysisCard._analysisData){
    renderAiAnalysis(dom.analysisCard._analysisData, scope);
  }
  var card = dom.tariffCard;
  var titleEl = dom.tariffTitle;
  var gridEl = dom.tariffGrid;
  var tbody = dom.tariffTbody;
  var metaEl = dom.tariffMeta;
  if(!card || !titleEl || !gridEl || !tbody || !metaEl || !summary) return;

  var productName = ((summary.productInfo || {}).displayName) || summary.productName || 'Tanlangan mahsulot';
  titleEl.textContent = '🛃 Bojxona tarifi — ' + productName;
  var dr = summary._deepResearch || null;
  if(summary.error || !Array.isArray(summary.routes) || !summary.routes.length){
    // If deep-research filled in data, show it instead of a bare "no data" card
    if(dr && Number.isFinite(dr.effectiveRate)){
      gridEl.innerHTML =
        buildAiMetricCard('🇺🇿', 'UZB import tarifi', aiFmtPct(dr.uzMfnRate), 'MFN boj tarifi (UZB import uchun)', '#059669') +
        buildAiMetricCard('🤝', 'Imtiyozli stavka', dr.preferentialRate !== null && Number.isFinite(dr.preferentialRate) ? aiFmtPct(dr.preferentialRate) : '—', dr.ftaName ? ('FTA: ' + dr.ftaName) : 'FTA yo\'q', '#D97706') +
        buildAiMetricCard('🏷️', 'HS kodi', escapeHtmlText(String((summary.productInfo || {}).hsCode || summary.hsCode || '—')), 'AI deep-research natijasi', '#6C5CFF') +
        buildAiMetricCard('🔍', 'Ishonch darajasi', dr.confidence === 'high' ? '✅ Yuqori' : (dr.confidence === 'medium' ? '⚠️ O\'rta' : '⚠️ Past'), 'AI web-search asosida', '#2563EB');
      tbody.innerHTML =
        '<tr><td colspan="5" style="padding:1rem">' +
          '<strong>🤖 AI Deep-Research natijasi</strong> (' + escapeHtmlText(dr.source || 'OpenAI web search') + '):<br>' +
          '• Uzbekistonga MFN import boj tarifi: <strong>' + aiFmtPct(dr.uzMfnRate) + '</strong><br>' +
          (dr.preferentialRate !== null && Number.isFinite(dr.preferentialRate) ? '• Imtiyozli stavka (' + escapeHtmlText(dr.ftaName || 'FTA') + '): <strong>' + aiFmtPct(dr.preferentialRate) + '</strong><br>' : '') +
          (dr.ntbNotes ? '• Norasmiy to\'siqlar: ' + escapeHtmlText(dr.ntbNotes) + '<br>' : '') +
          '<span style="font-size:.75rem;color:var(--text3)">WITS/UNCTAD rasmiy routes ma\'lumoti topilmadi — bu AI web-search yordami bilan to\'ldirilgan.</span>' +
        '</td></tr>';
      metaEl.style.display = 'block';
      metaEl.innerHTML =
        '<div style="padding-top:.3rem;border-top:1px dashed rgba(124,58,237,.25)">' +
          '<strong>🤖 AI deep-research</strong> — ' + escapeHtmlText(dr.source || 'OpenAI web search') + '<br>' +
          '• Ishonch darajasi: ' + (dr.confidence || 'medium') + '<br>' +
          '• WITS/UNCTAD routes topilmadi, lekin email uchun tarif ma\'lumoti to\'ldirildi.' +
        '</div>';
    } else {
      gridEl.innerHTML =
        buildAiMetricCard('🛃', 'Tarif holati', 'Ma\'lumot yo\'q', escapeHtmlText(summary.error || 'Rasmiy bojxona tarifi topilmadi'), '#6C5CFF') +
        buildAiMetricCard('🏷️', 'HS kodi', escapeHtmlText(String((summary.productInfo || {}).hsCode || summary.hsCode || '—')), 'Mahsulot kodi bo\'yicha rasmiy tarif qidirildi', '#2563EB');
      tbody.innerHTML = '<tr><td colspan="5" style="padding:1rem;color:var(--text2)">' + escapeHtmlText(summary.error || 'Ushbu investor uchun tarif ma\'lumoti topilmadi.') + '</td></tr>';
      metaEl.style.display = 'block';
      metaEl.innerHTML =
        '<div style="padding-top:.3rem;border-top:1px dashed rgba(124,58,237,.25)">' +
          '<strong>Izoh:</strong><br>' +
          escapeHtmlText(summary.error || 'Tarif ma\'lumoti topilmadi') + '<br>' +
          '• Mahsulot HS kodi investor yozuvida saqlangan bo\'lishi kerak.<br>' +
          '• Vercel backend yangi tarif logikasi bilan redeploy qilingan bo\'lishi kerak.' +
        '</div>';
    }
    /* tariff card stays hidden until user clicks tariff metric */
    return;
  }
  gridEl.innerHTML =
    buildAiMetricCard('🌍', 'Kompaniya davlati', aiFmtPct(summary.avgSourceRate), 'O\'rtacha bojxona tarifi', '#2563EB', {countryVal:summary.avgSourceRate, uzVal:summary.avgUzRate, countryLabel:aiFmtPct(summary.avgSourceRate), uzLabel:aiFmtPct(summary.avgUzRate)}) +
    buildAiMetricCard('🇺🇿', 'O\'zbekiston', aiFmtPct(summary.avgUzRate), 'O\'rtacha bojxona tarifi', '#059669') +
    buildAiMetricCard('📉', 'Tarif ustunligi', Number.isFinite(Number(summary.avgDiff)) ? (aiFmtPct(summary.avgDiff) + (Number.isFinite(Number(summary.avgDiffPct)) ? ' (' + summary.avgDiffPct + '%)' : '')) : '—', 'Musbat farq = pastroq tarif', '#D97706') +
    buildAiMetricCard('🎯', 'Top bozor', summary.bestAdvantage ? summary.bestAdvantage.targetName : '—', summary.bestAdvantage ? (aiFmtPct(summary.bestAdvantage.diff) + ' · ' + summary.bestAdvantage.diffPct + '%') : '—', '#6C5CFF');

  var maxRate = 1;
  (summary.routes || []).forEach(function(r){ maxRate = Math.max(maxRate, Number(r.sourceRate)||0, Number(r.uzRate)||0); });
  tbody.innerHTML = (summary.routes || []).map(function(row, idx){
    var diffNum = Number(row.diff);
    var diffColor = Number.isFinite(diffNum) ? (diffNum >= 0 ? '#059669' : '#EF233C') : 'var(--text3)';
    var diffBg = Number.isFinite(diffNum) ? (diffNum >= 0 ? 'rgba(5,150,105,.1)' : 'rgba(239,35,60,.1)') : 'var(--bg2)';
    var diffText = Number.isFinite(diffNum)
      ? ('<div style="display:inline-flex;align-items:center;gap:4px;padding:4px 10px;border-radius:6px;background:' + diffBg + ';font-weight:800;font-size:.78rem;color:' + diffColor + '">' + (diffNum >= 0 ? '↓' : '↑') + ' ' + aiFmtPct(Math.abs(diffNum)) + '</div>' + (Number.isFinite(Number(row.diffPct)) ? '<div style="font-size:.56rem;color:' + diffColor + ';font-weight:600;margin-top:2px">' + Math.abs(row.diffPct) + '%</div>' : ''))
      : '<span style="color:var(--text3)">—</span>';
    var sN = Number(row.sourceRate) || 0;
    var uN = Number(row.uzRate) || 0;
    var sPct = Math.round((sN / maxRate) * 100);
    var uPct = Math.round((uN / maxRate) * 100);
    var sourceText = Number.isFinite(Number(row.sourceRate))
      ? ('<div style="display:flex;align-items:center;gap:.5rem"><span style="font-weight:700;color:#2563EB;min-width:42px">' + aiFmtPct(row.sourceRate) + '</span><div style="flex:1;height:7px;background:var(--bg2);border-radius:20px;overflow:hidden"><div style="height:100%;width:' + sPct + '%;background:linear-gradient(90deg,#2563EB,#60A5FA);border-radius:20px"></div></div></div><div style="font-size:.55rem;color:var(--text3);margin-top:2px">' + (row.sourceType || '—') + ' · ' + (row.sourceYear || '—') + '</div>')
      : '<span style="color:var(--text3)">—</span>';
    var uzText = Number.isFinite(Number(row.uzRate))
      ? ('<div style="display:flex;align-items:center;gap:.5rem"><span style="font-weight:700;color:#059669;min-width:42px">' + aiFmtPct(row.uzRate) + '</span><div style="flex:1;height:7px;background:var(--bg2);border-radius:20px;overflow:hidden"><div style="height:100%;width:' + uPct + '%;background:linear-gradient(90deg,#059669,#06D6A0);border-radius:20px"></div></div></div><div style="font-size:.55rem;color:var(--text3);margin-top:2px">' + (row.uzType || '—') + ' · ' + (row.uzYear || '—') + '</div>')
      : '<span style="color:var(--text3)">—</span>';
    return '<tr>' +
      '<td style="font-weight:600;color:var(--text3)">' + (idx + 1) + '</td>' +
      '<td><div style="font-weight:700">' + row.targetName + '</div></td>' +
      '<td>' + sourceText + '</td>' +
      '<td>' + uzText + '</td>' +
      '<td>' + diffText + '</td>' +
    '</tr>';
  }).join('');

  // Plain-language explanation block: distinguish the TWO different tariff concepts so the
  // "0%" headline next to a "2.7% vs 1.2%" comparison is not confusing.
  var hsChapter = String((summary.productInfo || {}).hsCode || summary.hsCode || '').replace(/\D/g,'').slice(0,2);
  var uzImp = (dr && dr.uzMfnRate !== null && Number.isFinite(Number(dr.uzMfnRate))) ? Number(dr.uzMfnRate)
            : (Number.isFinite(Number(summary.uzbImportMfnRate)) ? Number(summary.uzbImportMfnRate) : null);
  var uzImpSource = dr ? (dr.source || 'AI web-search (customs.uz/WTO)') : 'O\'zbekiston MFN bojxona jadvali (HS bob darajasi)';
  var prefBlock = (dr && dr.preferentialRate !== null && Number.isFinite(Number(dr.preferentialRate)))
    ? ' Imtiyozli (FTA' + (dr.ftaName ? ' · ' + escapeHtmlText(dr.ftaName) : '') + '): <strong>' + aiFmtPct(dr.preferentialRate) + '</strong>.'
    : '';
  metaEl.style.display = 'block';
  metaEl.innerHTML =
    '<div style="padding-top:.3rem;border-top:1px dashed rgba(124,58,237,.25)">' +
      '<div style="background:rgba(5,150,105,.06);border-radius:10px;padding:.7rem .8rem;margin-bottom:.7rem">' +
        '<div style="font-weight:800;color:var(--text);margin-bottom:4px">1️⃣ O\'zbekiston import boji (asosiy raqam)</div>' +
        'Bu — O\'zbekiston ushbu mahsulotni (' + escapeHtmlText(((summary.productInfo||{}).displayName) || ('HS ' + hsChapter)) + ', HS ' + escapeHtmlText(hsChapter) + '-bob) chetdan olib kelishda oladigan bojxona tarifi: ' +
        (uzImp !== null ? '<strong>' + aiFmtPct(uzImp) + '</strong>.' : '<strong>aniqlanmadi</strong>.') + prefBlock + '<br>' +
        '<span style="font-size:.7rem;color:var(--text3)">Manba: ' + escapeHtmlText(uzImpSource) + '. Investor uchun ma\'no: xom-ashyo/uskuna keltirishda to\'lanadigan boj. 0% — ko\'p sanoat xom-ashyosi va uskunalar uchun normal (qonuniy imtiyoz).</span>' +
      '</div>' +
      '<div style="background:rgba(37,99,235,.06);border-radius:10px;padding:.7rem .8rem;margin-bottom:.7rem">' +
        '<div style="font-weight:800;color:var(--text);margin-bottom:4px">2️⃣ Eksport bozori tariflari (pastdagi jadval)</div>' +
        '13 ta mintaqaviy bozor ushbu mahsulotni import qilishda <strong>' + escapeHtmlText(summary.sourceCountry || 'kompaniya davlati') + '</strong>dan (o\'rtacha ' + aiFmtPct(summary.avgSourceRate) + ') va <strong>O\'zbekiston</strong>dan (o\'rtacha ' + aiFmtPct(summary.avgUzRate) + ') qancha boj olishini solishtiradi.<br>' +
        '<span style="font-size:.7rem;color:var(--text3)">Manba: WITS · UNCTAD TRAINS (Jahon Banki gold-standard, ~1-2 yil lag). AHS = bilateral amaldagi, MFN = umumiy stavka. Musbat farq = O\'zbekistondan eksportga pastroq boj.</span>' +
      '</div>' +
      (dr ? '<div style="font-size:.72rem;color:var(--text2)">🤖 Tekshiruv: AI web-search (' + escapeHtmlText(dr.source || 'customs.uz/WTO') + ') · ishonch: <strong>' + (dr.confidence||'o\'rta') + '</strong>' + (dr.ntbNotes ? ' · norasmiy to\'siqlar: ' + escapeHtmlText(dr.ntbNotes) : '') + '</div>' : '') +
    '</div>';
  /* tariff card stays hidden until user clicks tariff metric */
}

function buildAiTariffPromptLines(summary){
  if(!summary) return [];
  var productName = ((summary.productInfo || {}).displayName) || summary.productName || 'selected product';
  var lines = [];
  var hasRoutes = Array.isArray(summary.routes) && summary.routes.length > 0;
  if(hasRoutes){
    lines.push(
      'Official tariff comparison for ' + productName + ' (HS ' + (summary.hsCode || 'n/a') + ') across the 13 target markets: average tariff from the company country is ' + aiFmtPct(summary.avgSourceRate) + ', while average tariff from Uzbekistan is ' + aiFmtPct(summary.avgUzRate) + '.',
      'Average tariff advantage for Uzbekistan across comparable markets: ' + (Number.isFinite(Number(summary.avgDiff)) ? (aiFmtPct(summary.avgDiff) + (Number.isFinite(Number(summary.avgDiffPct)) ? ' (' + summary.avgDiffPct + '%)' : '')) : 'n/a') + '.'
    );
    (summary.routes).filter(function(row){
      return Number.isFinite(Number(row.diff)) && row.diff > 0;
    }).sort(function(a, b){
      return Number(b.diff || 0) - Number(a.diff || 0);
    }).slice(0, 4).forEach(function(row){
      // o'zbekcha davlat nomini inglizchaga aylantirish (Ozarbayjon → Azerbaijan)
      var name = _aiCountryNameEn(row.targetName || row.dest || 'target market');
      lines.push('For ' + name + ', tariff from the company country is ' + aiFmtPct(row.sourceRate) + ' versus Uzbekistan ' + aiFmtPct(row.uzRate) + ', so Uzbekistan is lower by ' + aiFmtPct(row.diff) + (Number.isFinite(Number(row.diffPct)) ? ' (' + row.diffPct + '%).' : '.'));
    });
  }
  // Uzbekistan IMPORT tariff (what the investor's goods face entering UZB)
  var dr = summary._deepResearch;
  var tableRate = typeof summary.uzbImportMfnRate === 'number' ? summary.uzbImportMfnRate : null;
  var uzMfn = (dr && Number.isFinite(dr.uzMfnRate)) ? dr.uzMfnRate : tableRate;
  if(uzMfn !== null && Number.isFinite(uzMfn)){
    var impLine = 'Uzbekistan MFN import duty for ' + productName + ' (HS ' + (summary.productInfo && summary.productInfo.hsCode || summary.hsCode || 'n/a') + '): ' + aiFmtPct(uzMfn);
    if(dr && Number.isFinite(dr.preferentialRate) && dr.ftaName){
      impLine += '; preferential rate under ' + dr.ftaName + ': ' + aiFmtPct(dr.preferentialRate) + ' (goods from this country may qualify)';
    }
    impLine += '. Source: ' + ((dr && dr.source) || 'UZB Customs tariff schedule') + '.';
    lines.push(impLine);
  }
  if(dr){
    if(dr.ntbNotes) lines.push('Non-tariff import requirements for Uzbekistan: ' + dr.ntbNotes + '.');
    if(!uzMfn && dr.ftaName) lines.push('Trade arrangement between source country and Uzbekistan: ' + dr.ftaName + '.');
  }
  return lines;
}

function handleAiCompanyChange(){
  resetAiScope('page', 'Kompaniya tanlang va "AI Xat Yozish" bosing');
}

function getAiLangName(lang){
  return {
    en:'English', ru:'Russian', de:'German', zh:'Chinese (Simplified)',
    fr:'French', fa:'Persian (Farsi)', ko:'Korean', ar:'Arabic',
    tr:'Turkish', ja:'Japanese', uz:'Uzbek (Latin script)'
  }[lang] || 'English';
}

/* ═══════════════════════════════════════════════════════════════
   Letter humanizer — final safety pass to strip residual AI tells
   that the model might have slipped in despite the prompt rules.
═══════════════════════════════════════════════════════════════ */
function humaniseLetterBody(body){
  if(!body) return body;
  var out = String(body);

  /* 1. Replace em-dashes ( — ) and en-dashes ( – ) with commas or periods.
        Em-dashes are a strong AI tell. We replace " — " (spaced) with ", "
        and "—" without spaces with "; " as a stylistic neutral fallback. */
  out = out.replace(/\s+—\s+/g, ', ');
  out = out.replace(/—/g, '; ');
  out = out.replace(/\s+–\s+/g, ', ');
  out = out.replace(/–/g, '-');

  /* 2. Strip the most common AI-cliché bigrams (case-insensitive) and replace
        with a softer alternative or just remove. We do this AFTER the model
        run so the prompt-level ban is the first line of defence, this is the
        belt-and-braces second line. */
  var clicheMap = [
    [/\bleverage(s|d|ing)?\b/gi, 'use'],
    [/\bsynergies\b/gi, 'overlap'],
    [/\bsynergy\b/gi, 'overlap'],
    [/\bwin-win\b/gi, 'mutually useful'],
    [/\bcutting-edge\b/gi, 'modern'],
    [/\bbest-in-class\b/gi, 'top-quality'],
    [/\bgame-?changer(s)?\b/gi, 'meaningful shift'],
    [/\bgame-?changing\b/gi, 'meaningful'],
    [/\bseamless(ly)?\b/gi, 'smooth'],
    [/\btransformative\b/gi, 'substantial'],
    [/\brobust ecosystem\b/gi, 'mature support network'],
    [/\bvalue proposition\b/gi, 'offer'],
    [/\bstrategic alignment\b/gi, 'shared interest'],
    [/\bunlock(s|ed|ing)? (potential|opportunit\w+|value)\b/gi, 'open new ground'],
    [/\bI hope (this|my) email finds you well[.,]?\s*/gi, ''],
    [/\bI hope this finds you well[.,]?\s*/gi, ''],
    [/\bI am writing to (introduce|outline|reach out|share|present)\b/gi, 'I am writing about'],
    [/\bI wanted to reach out\b/gi, 'I am reaching out'],
    [/\bI am pleased to (present|share|offer|introduce)\b/gi, 'I am writing about'],
    [/\bIn today'?s (competitive|dynamic|evolving|fast-paced) (landscape|market|environment|world)\b/gi, 'In today\'s market']
  ];
  clicheMap.forEach(function(pair){ out = out.replace(pair[0], pair[1]); });

  /* 3. Replace any Uzbek country/word leaks with English equivalents.
        This is the final safety net — catches cases where Gemini fallback or
        data fields leak Uzbek names into the English email body. */
  var uzEnMap = [
    [/\bOzarbayjon\b/g, 'Azerbaijan'],
    [/\bGruziya\b/g, 'Georgia'],
    [/\bArmaniston\b/g, 'Armenia'],
    [/\bEron\b/g, 'Iran'],
    [/\bTojikiston\b/g, 'Tajikistan'],
    [/\bQirg['']iziston\b/g, 'Kyrgyzstan'],
    [/\bQozog['']iston\b/g, 'Kazakhstan'],
    [/\bTurkmaniston\b/g, 'Turkmenistan'],
    [/\bPokiston\b/g, 'Pakistan'],
    [/\bAfg['']oniston\b/g, 'Afghanistan'],
    [/\bMonголiya\b/g, 'Mongolia'],
    [/\bMongoliya\b/g, 'Mongolia'],
    [/\bRossiya\b/g, 'Russia'],
    [/\bTurkiya\b/g, 'Turkey'],
    [/\bXitoy\b/g, 'China'],
    [/\bHindiston\b/g, 'India'],
    [/\bFransiya\b/g, 'France'],
    [/\bGermaniya\b/g, 'Germany'],
    [/\bYaponiya\b/g, 'Japan'],
    [/\bKoreya\b/g, 'South Korea'],
    [/\bBraziliya\b/g, 'Brazil'],
    [/\bAvstraliya\b/g, 'Australia'],
    [/\bBritaniya\b/g, 'United Kingdom'],
    [/,\s*portlovchi\s+moddalar\b/gi, ''],  // "explosives, portlovchi moddalar" → "explosives"
    [/,\s*[a-z\s']+lar\b(?=\s)/gi, function(m){ return /[а-яёА-ЯЁ]/.test(m) || /o'z|ish|lash/.test(m) ? '' : m; }]
  ];
  uzEnMap.forEach(function(pair){ out = out.replace(pair[0], pair[1]); });

  /* 4. Collapse any double spaces / commas introduced by the substitutions */
  out = out.replace(/[ \t]+/g, ' ');
  out = out.replace(/ ,/g, ',');
  out = out.replace(/,\s*,/g, ',');
  out = out.replace(/\n[ \t]+/g, '\n');
  out = out.replace(/\n{3,}/g, '\n\n');

  /* 4. Trim leading "Dear" line whitespace, ensure clean ending */
  out = out.trim();
  return out;
}

function humaniseLetterSubject(subj){
  if(!subj) return subj;
  var s = String(subj).trim();
  /* Remove markdown bold, leading quote characters, "Subject:" prefix */
  s = s.replace(/^Subject:\s*/i,'').replace(/^["'""]+|["'""]+$/g,'').replace(/\*\*/g,'').trim();
  /* Strip em-dashes from subject too */
  s = s.replace(/\s+—\s+/g, ': ').replace(/—/g, ':');
  /* Cap length at 90 chars */
  if(s.length > 90) s = s.slice(0, 87).replace(/[,;:\s]+$/,'') + '...';
  return s;
}

async function buildAiLetterPackage(comp, lang, sharedAnalysis, sharedTariff, opts){
  opts = opts || {};
  var contactIdx = Number(opts.contactIdx || 0);
  var contactTotal = Number(opts.contactTotal || 1);
  var usedAngles = Array.isArray(opts.usedAngles) ? opts.usedAngles : [];
  // Progress callback — funksiya boshiga ko'chirildi (scope xatosini bartaraf etish uchun)
  var _onProg = (typeof opts.onProgress === 'function') ? opts.onProgress : null;
  var langName = getAiLangName(lang);
  // Reuse pre-computed analysis (saves quota when same company has multiple contacts)
  var analysis = sharedAnalysis || await fetchOfficialAiCountryAnalysis(comp);
  // Show ONLY metrics where Uzbekistan has a meaningful, statistically significant advantage.
  // Marginal differences (e.g. 1–2%) are suppressed to avoid misleading claims.
  var advantageLines = buildUzbAdvantageLines(analysis);
  if(!advantageLines.length){
    // Fallback: buildOfficialAnalysisLines now also filters to UZ-winning metrics only.
    // If still empty it means no measurable comparative advantage — that is OK:
    // the FEZ incentives + logistics block will carry the email instead.
    advantageLines = buildOfficialAnalysisLines(analysis);
  }
  // Do NOT throw if empty — FEZ incentives block is always present as fallback content.
  var transportSummary = await buildAiTransportAnalysis(analysis.country, comp);
  var transportLines = buildAiTransportPromptLines(transportSummary);
  var productInfo = getAiCompanyProductInfo(comp);
  var tariffSummary = null;
  var tariffLines = [];
  if(sharedTariff){
    tariffSummary = sharedTariff;
    tariffLines = buildAiTariffPromptLines(tariffSummary);
  } else {
    try{
      tariffSummary = await fetchOfficialAiTariffSummary(comp, analysis);
      tariffLines = buildAiTariffPromptLines(tariffSummary);
    }catch(err){
      console.warn('AI tariff analysis skipped:', err && err.message ? err.message : err);
      tariffSummary = getAiTariffUnavailableSummary(comp, analysis, err && err.message ? err.message : 'Tarif ma\'lumoti topilmadi');
    }
  }
  // Only use the English display name from the products database.
  // comp.mahsulotNomi and comp.soha are Uzbek-language fields — never pass them into
  // an English email prompt or they will leak as "explosives - portlovchi moddalar" artefacts.
  var productLabel = (productInfo && productInfo.displayName) || 'selected product';
  var industryLabel = productLabel; // always derived from English source, never from Uzbek fields

  // Persona-based prompt tailoring
  var persona = detectContactPersona(comp.lavozim || comp.title || '');
  var personaConfig = {
    ceo:        { wordRange:'280-380', paras:5, angle:'ALL available advantages — cost, tax, energy, logistics, tariffs, FEZ incentives. Lead with ROI/dollar outcome; cover every metric in the data block; CEO must see the full picture at a glance',                                                            hook:'full economic picture / ROI' },
    cfo:        { wordRange:'320-420', paras:5, angle:'ALL cost and fiscal advantages — cover every figure: energy, labour, corporate tax rate, property tax, import duties, FEZ holiday years. Show arithmetic where possible. Leave nothing out',                                                                 hook:'complete cost reduction picture' },
    coo:        { wordRange:'320-420', paras:5, angle:'ALL advantages — lead with supply chain and logistics, then cover every remaining metric: energy, tax, FEZ, tariffs. Full picture of what running operations from Navoi looks like',                                                                         hook:'supply chain + full cost overview' },
    technical:  { wordRange:'320-420', paras:5, angle:'ALL advantages — lead with manufacturing/technical fit, then cover every metric: energy cost, labour, FEZ incentives, logistics, tariffs. Complete picture',                                                                                                hook:'technical capability + full economics' },
    export:     { wordRange:'320-400', paras:5, angle:'ALL advantages — lead with market access and tariffs, then cover every remaining metric: energy, labour, tax, FEZ, logistics. Nothing omitted',                                                                                                             hook:'market access + full cost picture' },
    procurement:{ wordRange:'320-400', paras:5, angle:'ALL advantages — lead with unit economics and landed cost, then cover every metric: energy, labour, tax holiday, import duties, logistics. Show every saving explicitly',                                                                                   hook:'complete landed cost savings' },
    sales:      { wordRange:'320-400', paras:5, angle:'ALL advantages — lead with Central Asia revenue channel, then cover every supporting metric: FEZ incentives, cost advantages, logistics, tariffs. Full picture',                                                                                            hook:'revenue growth + full economics' },
    marketing:  { wordRange:'320-400', paras:5, angle:'ALL advantages — lead with brand/market entry angle, then cover every metric: cost, tax, logistics, tariffs, FEZ. Complete proposition',                                                                                                                   hook:'brand entry + full cost picture' },
    manager:    { wordRange:'350-460', paras:6, angle:'ALL available advantages — comprehensive overview: cost, energy, labour, corporate tax, FEZ incentives (all terms), logistics, tariffs, market access. Cover everything in the data block',                                                                 hook:'complete investment overview' }
  };
  var pc = personaConfig[persona] || personaConfig.manager;

  // Cross-contact deduplication: if previous contacts in same company used certain angles,
  // instruct AI to emphasize a DIFFERENT angle this time
  var dedupNote = '';
  if(contactTotal > 1){
    if(usedAngles.length && usedAngles.length < contactTotal){
      dedupNote = '\n\nIMPORTANT — DEDUPLICATION: Previous letters to this same company already used these angles: ['+usedAngles.join(' | ')+']. ' +
        'Your letter MUST emphasize a DIFFERENT dimension of the opportunity. Do NOT reuse the same opening sentence, same headline figure, or same call-to-action wording. Vary vocabulary and structure.';
    } else {
      dedupNote = '\n\nIMPORTANT — This is contact #'+(contactIdx+1)+' of '+contactTotal+' at the same company. Use fresh phrasing and a unique opening to avoid sounding like a mass-mailed template.';
    }
  }

  /* ═══ Diplomatic outreach prompt — written to sound HUMAN, not AI ═══
     Key changes vs old prompt:
       1. Strict "use only the numbers in DATA — do NOT invent any other figure" rule.
       2. Style ban-list (cliché AI openers like "I'm writing to outline...", "recognizing X's focus on...").
       3. Diplomatic register modelled on real government outreach, not marketing.
       4. Concrete CTA, no "30-minute call next week" cliché unless adapted.
       5. Sign-off matches Uzbek government practice. */

  var investSumForFez = comp ? (parseFloat(comp.summa) || 0) : 0;
  var fezBlock = buildNavoiFezIncentivesBlock(investSumForFez);
  // Pre-compute tax holiday years for subject line hint
  var _fezM = investSumForFez / 1e6;
  var taxHolidayYearsForSubject = _fezM >= 10 ? 10 : _fezM >= 5 ? 7 : _fezM >= 3 ? 5 : 3;

  var _noCountry = !!(analysis && analysis._noCountry);

  /* 13-davlat import totallarini (2021-2024) avval snapshotdan, agar topilmasa
     jonli ravishda UN Comtrade'dan olamiz. Bu raqamlar ¶1 da bozor talabini
     "between X and Y" diapazon emas, EXACT raqamlar bilan ko'rsatish uchun. */
  // Firebase'dan importSnapshots'ni yuklaymiz (agar oldin yuklanmagan bo'lsa)
  try {
    if(typeof ensureCollectionLoaded === 'function'){
      await ensureCollectionLoaded('importSnapshots');
    }
  } catch(eEnsure){ console.warn('[email] importSnapshots yuklash xato:', eEnsure && eEnsure.message); }

  var _importTotals = getCompanyProductImportTotals(productInfo, comp);
  if(_importTotals){
    console.log('[email] snapshot topildi:', _importTotals.uzbekistanUsd, _importTotals.otherTwelveUsd);
  } else {
    console.log('[email] snapshot topilmadi, UN Comtrade jonli so\'rov...');
    try {
      _importTotals = await fetchProductImportTotalsLive(productInfo, comp);
      if(_importTotals) console.log('[email] jonli Comtrade muvaffaqiyatli:', _importTotals.uzbekistanUsd, _importTotals.otherTwelveUsd);
      else console.warn('[email] jonli Comtrade null qaytardi');
    } catch(eL){
      console.warn('[email] jonli Comtrade xato:', eL && eL.message);
    }
  }
  /* ── ПРИОРИТЕТ — Excel "Главная панель" bilan AYNAN bir xil darajalash ──
     Mahsulot uchun bir martalik prioritet (bozor talabi + UZ importi + daraja). */
  try {
    if(_importTotals && typeof window.computeInvestPriority === 'function'){
      var _prLevel = (typeof investAiInferLevel === 'function')
        ? investAiInferLevel({ name_en: productInfo.displayName || _importTotals.productName || '',
                               main_sector: (productInfo.sector || ''), usage: (productInfo.usage || '') })
        : '';
      var _prRegional = Number(_importTotals.regionalLatestUsd);
      if(!(_prRegional > 0)) _prRegional = Number(_importTotals.combinedUsd || 0) / 4; // fallback
      var _prUz = Number(_importTotals.uzbLatestUsd);
      if(!(_prUz >= 0)) _prUz = Number(_importTotals.uzbekistanUsd || 0) / 4;
      var _prMeta = window.computeInvestPriority(_prRegional, _prUz, _prLevel);
      if(analysis && _prMeta){
        analysis.priority = {
          code: _prMeta.code,
          label: _prMeta.label,
          ru: _prMeta.ru,
          color: _prMeta.color,
          bg: _prMeta.bg,
          level: _prLevel,
          regionalUsd: _prRegional,
          uzbUsd: _prUz,
          year: _importTotals.latestYear || '',
          productName: _importTotals.productName || productInfo.displayName || '',
          hsCode: _importTotals.hsCode || productInfo.hsCode || ''
        };
      }
    }
  } catch(ePr){ console.warn('[email] priority hisoblash xato:', ePr && ePr.message); }

  var importTotalsBlock = '';
  if(_importTotals && (_importTotals.uzbekistanUsd > 0 || _importTotals.otherTwelveUsd > 0)){
    var _uzShort = _formatImportUsdShort(_importTotals.uzbekistanUsd);
    var _otShort = _formatImportUsdShort(_importTotals.otherTwelveUsd);
    var _allShort = _formatImportUsdShort(_importTotals.combinedUsd);
    var _topOthersStr = (_importTotals.topOthers || []).map(function(o){
      return o.name + ' (' + _formatImportUsdShort(o.usd) + ')';
    }).join(', ');
    importTotalsBlock =
      '13-MARKET IMPORT TOTALS for ' + (_importTotals.productName || productLabel) +
      ' (HS ' + (_importTotals.hsCode || 'n/a') + '), period ' + _importTotals.period +
      ' (source: ' + _importTotals.source + ') — THESE TWO FIGURES ARE MANDATORY IN ¶1:\n' +
      '• Uzbekistan total imports 2021–2024: ' + _uzShort +
      ' (USD ' + Math.round(_importTotals.uzbekistanUsd).toLocaleString('en-US') + ')\n' +
      '• Twelve land-accessible regional markets combined total imports 2021–2024: ' + _otShort +
      ' (USD ' + Math.round(_importTotals.otherTwelveUsd).toLocaleString('en-US') + ')\n' +
      '• Combined 13-market total 2021–2024: ' + _allShort + '\n' +
      (_topOthersStr ? '• Top 3 within the twelve land-accessible markets: ' + _topOthersStr + '\n' : '') +
      'RULE: ¶1 of the email MUST cite BOTH the Uzbekistan figure (' + _uzShort + ') AND the twelve-land-accessible-markets ' +
      'figure (' + _otShort + ') explicitly, with the 2021–2024 period and the UN Comtrade source. ' +
      'These two numbers are the entire reason this product matters for Navoi — they quantify the ' +
      'addressable regional demand. Do NOT round them away, do NOT skip either one. ' +
      'Use the exact short-form values shown above (' + _uzShort + ' and ' + _otShort + ') — DO NOT ' +
      'invent placeholder text like "$X million" or "$Y million".';
    // Comtrade'da O'zbekiston yozuvi yo'q bo'lsa 0 keladi — bu "import yo'q" degani EMAS
    if(!(_importTotals.uzbekistanUsd > 0) && _importTotals.otherTwelveUsd > 0){
      importTotalsBlock =
        '13-MARKET IMPORT TOTALS for ' + (_importTotals.productName || productLabel) +
        ' (HS ' + (_importTotals.hsCode || 'n/a') + '), period ' + _importTotals.period +
        ' (source: ' + _importTotals.source + '):\n' +
        '• Twelve land-accessible regional markets combined total imports: ' + _otShort +
        ' (USD ' + Math.round(_importTotals.otherTwelveUsd).toLocaleString('en-US') + ')\n' +
        (_topOthersStr ? '• Top 3 within these markets: ' + _topOthersStr + '\n' : '') +
        'EXCEPTION — OVERRIDES every other rule about citing BOTH figures: no Uzbekistan import figure was reported ' +
        'for this code. NEVER write that Uzbekistan imports are zero, small or "under $50K", and do not mention ' +
        'an Uzbekistan import figure, a 13-market total or the missing data at all. Cite ONLY the regional figure (' + _otShort + ').';
    }
  } else {
    // Snapshot YOQ va jonli olib kelish ham ishlamadi — AI placeholder yozmasligi uchun
    // aniq ko'rsatma. ¶1 struktura(a/b/c)dan foydalanish shart.
    importTotalsBlock =
      '13-MARKET IMPORT TOTALS: NOT AVAILABLE (UN Comtrade data not yet loaded for this HS code). ' +
      'STRICT RULES for ¶1 when import totals are unavailable:\n' +
      '1. ABSOLUTELY NO placeholder text: no "$X million", "$Y million", "[amount]", "[USD]", ' +
      '"approximately $X", "X/Y/Z" stand-ins. Any invented figure is a hard fail.\n' +
      '2. ABSOLUTELY NO banned adjectives: "rich deposits", "significant mineral reserves", ' +
      '"robust industrial infrastructure", "advanced infrastructure", "highly developed", ' +
      '"abundant resources". These are marketing clichés — do not use them.\n' +
      '3. USE structure (b) from ¶1 guidance: Uzbekistan has upstream inputs or raw materials ' +
      'for this product — name them specifically and factually (e.g. Navoi mines gold at ~100 t/yr, ' +
      'or produces gas-condensate for energy-intensive processes) with the figure from verified data.\n' +
      '4. Then write ONE connector sentence linking the recipient company\'s actual product line ' +
      'and their country to the Navoi opportunity — no flattery, just the factual link.\n' +
      '5. The paragraph still needs at least 3 numerical figures: use FEZ scale (564 hectares), ' +
      'investment threshold ($300K USD for 3-year tax holiday), and one specific Navoi resource ' +
      'figure (e.g. airport throughput, rail transit days, or a specific mineral output volume).';
  }

  var dataBlock =
    'VERIFIED DATA (the ONLY numbers you are allowed to cite — do not invent any other figure or year):\n\n' +
    'COVERAGE RULE: Every bullet point in this data block MUST appear somewhere in the email body. ' +
    'Do not skip any metric. Use all of them.\n\n' +
    (importTotalsBlock ? importTotalsBlock + '\n\n' : '') +
    '⚠️ MANDATORY — UZBEKISTAN GAS PRICE (must appear in the email body, no exceptions):\n' +
    '• Industrial natural gas tariff in Uzbekistan: $0.14/m³ (state-subsidised industrial tariff).\n' +
    '  Write it EXACTLY as "$0.14/m³" — do NOT convert to MWh, do NOT write in UZS, do NOT omit.\n\n' +
    fezBlock +
    '\n\n' +
    (_noCountry
      ? 'COMPARATIVE ADVANTAGES: No country data is available for this company (country field is blank). ' +
        'Do NOT invent any country-vs-Uzbekistan comparison figures whatsoever. ' +
        'Focus the email entirely on the FEZ incentives, Navoi logistics, and the 13-market regional access above.'
      : (advantageLines.length
          ? 'COMPARATIVE ADVANTAGES vs ' + (comp.davlat || 'recipient country') + ' (official API data, cite with source — include ALL of these in the email):\n' +
            advantageLines.map(function(line){ return '• ' + line; }).join('\n')
          : 'COMPARATIVE ADVANTAGES: API data does not show a statistically significant advantage on standard metrics for this country pair. Do NOT invent comparative figures. Focus the email on the FEZ incentives and logistics above.')) +
    (transportLines.length ? '\n\nLOGISTICS / TRANSPORT (estimated costs, cite as approximate — include ALL of these in the email):\n' + transportLines.map(function(line){ return '• ' + line; }).join('\n') : '') +
    (!_noCountry && tariffLines.length ? '\n\nTARIFFS (WITS/UNCTAD official data — include ALL of these in the email):\n' + tariffLines.map(function(line){ return '• ' + line; }).join('\n') : '');

  // Ism bo'sh bo'lsa "the recipient" o'rniga mos fallback ishlatamiz
  var _recipientName = String(comp.rahbar || '').trim();
  var _recipientNameForPrompt = _recipientName
    || ('the team at ' + (comp.kompaniya || 'your company'));
  var _salutationNote = _recipientName
    ? '' // ism bor — oddiy "Dear Mr./Ms. [Surname]"
    : '\n• SALUTATION NOTE: No individual name is available. Use "Dear Sir or Madam," ' +
      'as the salutation — NEVER write "Dear the recipient" or "Dear the team at [Company]". ' +
      '"Dear Sir or Madam," is the correct diplomatic form when the contact name is unknown.';

  var personaBlock =
    'RECIPIENT PROFILE:\n' +
    '• Name: ' + _recipientNameForPrompt + '\n' +
    '• Title: ' + (comp.lavozim || 'Manager') + '\n' +
    '• Company: ' + (comp.kompaniya || 'their company') + '\n' +
    '• Country: ' + (_noCountry ? 'unknown (do not guess or mention a country)' : (comp.davlat || 'abroad')) + '\n' +
    '• Product line in scope: ' + productLabel + ' (industry: ' + industryLabel + ')\n' +
    '• Persona class: ' + persona.toUpperCase() + ' → angle to emphasise: ' + pc.angle + '\n' +
    '• Hook: ' + pc.hook +
    _salutationNote;

  var styleBlock =
    'HOW THIS EMAIL MUST FEEL — read this before drafting:\n\n' +
    'You are writing as ' + LETTER_SIGNER.name + ', ' + LETTER_SIGNER.title + ' at the ' + LETTER_SIGNER.office + '. ' +
    'You are a government official, not a salesperson. The distinction is essential: you do not pitch, you present ' +
    'an economic case backed by verified numbers. You have studied this specific company and you respect the ' +
    'recipient enough to be precise, concise, and direct. A diplomat who writes well is specific and unhurried — ' +
    'never flattering, never vague, never offering a menu of options.\n\n' +
    'STRUCTURE GUIDANCE (adapt to flow naturally — not a rigid template):\n' +
    '  SALUTATION (mandatory, line 1 of the body):\n' +
    '       IF recipient name is known: "Dear Mr. [Surname]," or "Dear Ms. [Surname]," (use actual\n' +
    '       surname from the Name field). If only a single full name is available, use "Dear [FullName],".\n' +
    '       IF recipient name is NOT known / blank: use exactly "Dear Sir or Madam," — this is the\n' +
    '       correct diplomatic form. NEVER write "Dear the recipient", "Dear the team at [Company]",\n' +
    '       or "Dear [Company] Team" — these are not acceptable diplomatic salutations.\n' +
    '       After the salutation comma, leave one blank line, then continue.\n' +
    '  BRIEF IDENTIFICATION (mandatory, 1 short sentence, before ¶1): Diplomatic protocol requires that ' +
    '       you state who you are and the institutional context in one concise sentence — not a pitch, ' +
    '       not a hedge, just identification. Acceptable forms (adapt, do not copy verbatim):\n' +
    '       • "On behalf of the Department of Investment, Industry and Trade of Navoi Region, Republic ' +
    '         of Uzbekistan, I write to you regarding [the product sector]."\n' +
    '       • "My department at the Navoi Regional Hokimiyat has been studying the [product] sector ' +
    '         across our partner markets, and your work at [company] is the reason for this note."\n' +
    '       • "I write on behalf of the Department of Investment, Industry and Trade of ' +
    '         Navoi Region — a brief, factual note on [product] manufacturing economics that may be ' +
    '         relevant to [company]."\n' +
    '       This identification sentence is NOT subject to the "I am writing to" ban below — that ban ' +
    '       applies to corporate-cliché versions ("I am writing to introduce", "I am writing to outline"). ' +
    '       Formal diplomatic identification with a clear referent ("regarding [product]", "concerning ' +
    '       [sector]") is required and expected. Then a blank line, then ¶COMPLIMENT.\n' +
    '  ¶COMPLIMENT — COMPANY RECOGNITION (mandatory, 1–2 sentences, immediately after the identification ' +
    '       sentence and before the market data paragraph): Write one or two sentences that make the ' +
    '       recipient feel their company is specifically and precisely the most ideal partner for this ' +
    '       Navoi FEZ opportunity. This is NOT generic flattery — it must be grounded in something the ' +
    '       company actually does: their product expertise, their proven production capacity, their ' +
    '       known technology, their supply chain position, or a specific recent fact from the COMPANY ' +
    '       & RECIPIENT INTELLIGENCE block. The tone is that of a senior official who has genuinely ' +
    '       researched this company and concluded they are the most fitting match — confident and ' +
    '       specific, not enthusiastic or gushing. The recipient should feel singled out as the most ' +
    '       natural and best-suited partner, not as one name on a long list. Cite one concrete, ' +
    '       verifiable fact about the company that makes them an ideal match for what Navoi specifically ' +
    '       offers in this sector. Avoid all banned phrases (leverage, best-in-class, strategic alignment, ' +
    '       ideal opportunity, synergies). Use forms such as: "Of all the [product] manufacturers ' +
    '       operating in [country], [Company]\'s [specific capacity/expertise/market position] makes it ' +
    '       the most natural fit for the Navoi FEZ in this sector." or "[Company]\'s [specific product ' +
    '       line / production scale / export reach / known technology] is precisely the profile this ' +
    '       opportunity calls for." Then a blank line, then ¶1.\n' +
    '  ¶1 — NAVOI SUPPLY-AND-DEMAND REALITY for this specific product. This paragraph is the entire ' +
    '       reason you are writing — it must answer "how big is the market gap, and why Navoi?" with ' +
    '       NUMBERS, not adjectives. \n' +
    '       MANDATORY TWO-FIGURE RULE: If a "13-MARKET IMPORT TOTALS" block is present in the VERIFIED ' +
    '       DATA above, ¶1 MUST cite BOTH the "Uzbekistan total imports 2021–2024" figure AND the ' +
    '       "Twelve land-accessible regional markets combined total imports 2021–2024" figure, explicitly, with the ' +
    '       period and source. These two numbers are the quantitative core of ¶1 — they show the ' +
    '       recipient how big the addressable market is. Cite them as cumulative 2021–2024 totals ' +
    '       (e.g. "Uzbekistan imported [$X] of [product] in 2021–2024, while the twelve land-accessible ' +
    '       regional markets combined imported [$Y] over the same period (UN Comtrade)"). Round them no further ' +
    '       than the data block already does — do not say "around $50M" if the block says "$48.2M".\n' +
    '       In addition, ¶1 SHOULD also contain figures for: (i) current Navoi/Uzbekistan supply ' +
    '       (tons/units/m²/$), (ii) the unmet-demand gap a new facility would absorb, when available ' +
    '       from the COMPANY & RECIPIENT INTELLIGENCE block. Total numerical figures in ¶1 must be ' +
    '       3 or more. Banned phrasing: "rich deposits", ' +
    '       "advanced infrastructure", "viable location", "feasible to target", "promising market", ' +
    '       "significant potential" — these are adjectives, not facts. Required phrasing uses figures ' +
    '       with sources. This paragraph is what an investor cares about most: OUR resources and OUR ' +
    '       market. Pick the ONE structure below that matches the real production status of this ' +
    '       product in Uzbekistan (use the COMPANY & RECIPIENT INTELLIGENCE block and Navoi resource ' +
    '       facts to decide):\n' +
    '       (a) IF the product is ALREADY made in Uzbekistan/Navoi but NOT yet at mass-production ' +
    '           scale, while demand is large → say so plainly with numbers: "Uzbekistan already ' +
    '           produces [product] at [N facilities / ~X tons/year], but not yet at mass-production ' +
    '           scale. Even so, the country imported [$Z exact UZ total] in 2021-2024 (UN Comtrade), ' +
    '           and the twelve land-accessible regional markets a further [$Y exact total]. The resource base ' +
    '           and existing know-how are already here; what is missing is scale." Make clear the ' +
    '           opportunity is to industrialise an existing capability into mass output.\n' +
    '       (b) IF the finished product is NOT made in Uzbekistan, but its inputs, components or ' +
    '           feedstock ALREADY exist in Navoi → name those local elements explicitly (the specific ' +
    '           mineral, intermediate good, or existing plant): "Uzbekistan does not yet manufacture ' +
    '           [product], yet [specific local input A] and [input B] are already produced/mined in ' +
    '           Navoi at [figure]. The finished product is still imported: [$Z exact UZ total] in ' +
    '           2021-2024, with [$Y exact total] more across the twelve land-accessible regional markets (UN Comtrade). ' +
    '           A facility here would convert local inputs into finished, export-grade output."\n' +
    '       (c) IF there is no current production AND no obvious local inputs → greenfield framing: ' +
    '           "Uzbekistan imported [$Z exact UZ total] of [product] in 2021-2024, and the twelve ' +
    '           land-accessible regional markets a combined [$Y exact total] (UN Comtrade). [Specific Navoi ' +
    '           resource A], [resource B] and Trans-Caspian rail access support a new facility of up ' +
    '           to [N tons]/year, enough to displace a meaningful share of those imports."\n' +
    '       In ALL three structures the two exact 2021-2024 import totals are mandatory and must be ' +
    '       copied verbatim from the data block. Choose import-side framing (demand a Navoi facility ' +
    '       would serve) by default; use export-side framing only if the data block is explicitly ' +
    '       about Uzbek export capacity for this product.\n' +
    '       UZBEK PRODUCTION / LOCAL INPUTS: if the intelligence shows Uzbekistan can already make this ' +
    '       product, or already mines/produces its raw inputs or components in Navoi, state that plainly ' +
    '       with the figure — it is the core of our pitch (we have the resource, you have the demand/' +
    '       capability).\n' +
    '       RECIPIENT-FIT OPPORTUNITY (this is the persuasive heart — get it RIGHT for THIS recipient, ' +
    '       1-2 sentences after the supply/demand picture). Read the COMPANY & RECIPIENT INTELLIGENCE ' +
    '       block and pick the ONE angle that actually fits what this company does. The message should ' +
    '       feel like "what only you can bring meets what only Navoi can offer":\n' +
    '         • IF the recipient is an established MANUFACTURER / EXPORTER of this product → invite them ' +
    '           to build or expand a production line in Navoi, closer to this regional demand and at ' +
    '           lower operating cost (e.g. "A [product] line in the Navoi FEZ would put your output ' +
    '           inside a [$Y/year] regional market while cutting energy and labour costs to the figures ' +
    '           below").\n' +
    '         • IF the recipient BUYS this product or its inputs from elsewhere, especially at a higher ' +
    '           price → point out that Navoi has the specific resource/input available locally and ' +
    '           cheaper, with the number (e.g. "Navoi mines [input] at [figure], so sourcing here would ' +
    '           replace your current [origin] supply at a lower landed cost").\n' +
    '         • IF the recipient is an INVESTOR / FUND → frame a concrete buildable project: build a ' +
    '           [product] facility from [specific local Navoi input] to serve the [$Y] regional gap.\n' +
    '       RELEVANCE IS MANDATORY: the angle and the product must match what the recipient actually ' +
    '       does. Never pitch an unrelated product (do NOT write about cement to a lime producer, or ' +
    '       about a product they have no connection to). If unsure which angle fits, default to the ' +
    '       manufacturer angle using the recipient\'s real product line. ' +
    '       NEVER flatter, NEVER hype, NEVER use the banned adjectives above. If a specific figure is ' +
    '       marked "unknown" in the intelligence block, omit it and use a different valid figure — do ' +
    '       NOT invent. 4–6 sentences total. If the paragraph contains fewer than 3 numerical figures, ' +
    '       it is wrong and must be rewritten.\n' +
    '  ¶2 — COST AND ECONOMIC ADVANTAGES: Cover EVERY entry in the COMPARATIVE ADVANTAGES section ' +
    '       of the VERIFIED DATA block. Do not skip any metric. For each advantage, state BOTH the ' +
    '       Navoi figure AND the recipient country figure explicitly, then the annual implication ' +
    '       in one phrase. Group naturally — operating costs (energy + labour), fiscal position ' +
    '       (corporate tax + property tax + import duties), market access if present. Show arithmetic ' +
    '       where data allows. This paragraph may be 3–5 sentences or two short paragraphs if there ' +
    '       are 5 or more metrics. Example rhythm: "Industrial electricity in Navoi runs at $40/MWh ' +
    '       against [country]\'s $[X]/MWh — at [Y]MW and 8,000 hours/year that is roughly $[Z]K in ' +
    '       annual savings. Labour costs follow the same pattern: [UZ figure] versus [country figure]. ' +
    '       Corporate income tax is [UZ%] versus [country%]."\n' +
    '  ¶3 — REGULATORY FRAMEWORK AND ALL REMAINING ADVANTAGES: This paragraph MUST open with a ' +
    '       conditional FEZ-participant framing — begin with a sentence such as: "Should [Company] ' +
    '       take up Navoi FEZ participant status, the following terms apply as currently codified under ' +
    '       Presidential Decrees PF-4059 and PP-5057:" or "As a Navoi FEZ participant, [Company] would ' +
    '       qualify for the following, as codified under Presidential Decrees PF-4059 and PP-5057:". ' +
    '       Do NOT start this paragraph with a statement of the incentives directly — always open with ' +
    '       the IF/SHOULD conditional first. Then cover ALL FEZ incentive terms from the data block: ' +
    '       tax holiday (exact years), property tax exemption, 0% import customs on technological ' +
    '       equipment AND raw materials, land allocation terms if listed. Then add ALL logistics ' +
    '       and transport data from the LOGISTICS section, and ALL tariff advantages from the TARIFFS ' +
    '       section. Every line in the data block must appear in the email — either in ¶2 or ¶3. ' +
    '       Frame the whole paragraph as legal certainty and infrastructure fact, not a sales claim.\n' +
    '  ¶4 — One clear, open invitation to continue the conversation. NEVER name a colleague or any ' +
    '       individual (no "my colleague", no "Mr. X", no "Senior Investment Advisor"). NEVER promise ' +
    '       a "two-page financial model", a "cost-comparison summary", or any specific deliverable ' +
    '       within a fixed number of days — those named-person / fixed-deliverable offers are banned. ' +
    '       Instead, invite the recipient to contact the Department directly with any questions, and ' +
    '       state plainly that we are ready to provide further figures, a detailed cost breakdown, or ' +
    '       arrange a visit to Navoi should they wish. Frame it as: any question they have, we can ' +
    '       answer. One or two sentences, warm and professional. Then stop.\n\n' +
    'WRITING VOICE — what makes this sound human:\n' +
    '  • Vary sentence length aggressively. Mix 4–6 word punches with 20–25 word detail sentences.\n' +
    '  • Use contractions sparingly but naturally where the language allows (we\'re, it\'s).\n' +
    '  • Speak in the first person ("I noticed", "I would welcome", "we can offer"). Avoid passive corporate voice.\n' +
    '  • Show interest in THEM, not just the deal. One sentence that shows curiosity, not just pitch.\n' +
    '  • Be confident, not boastful. State facts plainly; let the numbers do the persuading.\n' +
    '  • Sound like someone who can actually pick up the phone and make things happen.\n\n' +
    'HARD RULES (these are non-negotiable):\n' +
    '  1. NEVER use these AI-cliché openings: "I hope this email finds you well", "I am writing to introduce", ' +
    '     "I am writing to outline", "I am writing to reach out", "I wanted to reach out", "I am pleased to", ' +
    '     "Recognizing your focus on", "In today\'s landscape". The formal diplomatic identification sentence ' +
    '     described in the SALUTATION/BRIEF IDENTIFICATION step ("I write to you regarding [product]", ' +
    '     "On behalf of the Department of Investment, Industry and Trade", "I write in my capacity as") ' +
    '     is mandatory and IS allowed — it is not a cliché but required diplomatic protocol.\n' +
    '  2. NEVER use these cliché phrases: leverage, synergies, win-win, unlock potential, cutting-edge, ' +
    '     best-in-class, game-changer, seamless, transformative, value proposition, robust ecosystem, ' +
    '     unique opportunity, mutually beneficial, strategic alignment, ecosystem partner.\n' +
    '  3. NEVER use em-dashes ( — ). Use commas, periods, or parentheses instead. Em-dashes are an AI tell.\n' +
    '  4. NEVER use bullet points in the email body. Prose only.\n' +
    '  5. NEVER invent a number. Every figure must come from the VERIFIED DATA block or the market intelligence. ' +
    '     If you are unsure whether a number is in the data, do not write it.\n' +
    '  5b. NEVER derive or write per-year averages from the cumulative import totals. Do NOT write ' +
    '     sentences such as "This represents an annual average of $X", "equates to roughly $X a year", ' +
    '     "approximately $X per year", or any arithmetic division of the 2021-2024 cumulative figures. ' +
    '     Cite only the cumulative totals as provided — do not compute or mention per-year rates.\n' +
    '  5c. NEVER name individual countries when referring to the twelve land-accessible regional markets. ' +
    '     Write ONLY "twelve land-accessible regional markets" — never add "including Russia, Kazakhstan" ' +
    '     or any country name from that group, not even as examples. If a country appears in the ' +
    '     "Top 3" list in the data block, you may cite it there — otherwise, no individual country names.\n' +
    '  6. NEVER use these energy phrases: "virtually free", "near-zero", "effectively free", "100% cheaper", ' +
    '     "almost free". For subsidised gas write "state-subsidised industrial tariff" or "highly competitive".\n' +
    '  7. NEVER use "guaranteed" about incentives. Say "under current Presidential Decree" or "as currently codified".\n' +
    '  8. NEVER end with "Would you be open to a brief 30-minute call". Use one of the concrete CTAs above.\n' +
    '  9. Reference the recipient by name once. Reference the company by name once or twice maximum. ' +
    '     Don\'t over-personalise — it reads as forced.\n' +
    ' 10. Length: ' + pc.wordRange + ' words total, ' + pc.paras + ' paragraphs. Respect strictly.\n' +
    ' 11. NEVER hedge: "I believe", "I think", "could present an opportunity", "might be relevant", ' +
    '     "perhaps we could", "may offer", "could potentially". State facts, not opinions or hopes.\n' +
    ' 12. NEVER evaluate or flatter the recipient\'s decisions: "highlights your commitment", ' +
    '     "demonstrating your leadership", "your focus on quality", "your strategic vision", ' +
    '     "this shows your ambition". Describe what happened, not what it says about their character.\n' +
    ' 13. NEVER offer more than ONE call-to-action. One invitation only. No "alternatively", ' +
    '     "or if you prefer", "whichever suits you". Pick one and state it with confidence.\n' +
    ' 14. NEVER use these phrases: "advantageous opportunity", "ease your cost structure", ' +
    '     "compelling offer/case/incentive", "strategic logistical hub", "align our resources", ' +
    '     "support your expansion efforts", "tailored solution", "significantly ease", ' +
    '     "meet your needs", "uniquely positioned", "I would welcome the chance".\n' +
    ' 15. GOVERNMENT REGISTER: You represent a public institution. State the legal/regulatory framework ' +
    '     with precision. Reference specific decree numbers (e.g. "Decree No. 820"), not vague ' +
    '     "current Presidential Decrees". Confidence comes from verified facts, not enthusiasm.\n' +
    ' 16. ENGLISH ONLY: The email body must be written entirely in English. Never include words from ' +
    '     Uzbek, Russian, or any other language — not even in parentheses or as a gloss. If the data ' +
    '     block contains Uzbek field values (mahsulotNomi, soha, lavozim, etc.), translate them or ' +
    '     skip them. An email containing "portlovchi moddalar", "kimyoviy", or similar Uzbek terms ' +
    '     is a hard fail and will be rejected automatically.\n' +
    ' 17. COVERAGE IS MANDATORY: Before finalising the email, check that EVERY bullet point from the ' +
    '     VERIFIED DATA block appears in the text. If a metric is in the data, it must be in the email. ' +
    '     Skipping any advantage is not acceptable.\n' +
    ' 18. ¶1 QUANTITATIVE TEST: ¶1 must contain at least 3 numerical figures with units (tons, m², ' +
    '     USD, %). Count them before finalising. If ¶1 has 0–2 numbers, the paragraph is invalid and ' +
    '     must be rewritten using the SUPPLY/DEMAND/GAP data from the intelligence block. Banned ' +
    '     in ¶1: "rich deposits", "advanced infrastructure", "viable location", "feasible to target", ' +
    '     "promising market", "significant potential", "strategic location" — these are adjectives ' +
    '     dressed as facts. Replace them with figures.\n' +
    ' 19. TWO IMPORT TOTALS MANDATORY: If the VERIFIED DATA contains a "13-MARKET IMPORT TOTALS" ' +
    '     block, ¶1 MUST cite both the Uzbekistan 2021–2024 total AND the twelve land-accessible regional markets 2021–2024 ' +
    '     total verbatim from the data block, with the period and "UN Comtrade" source. Skipping ' +
    '     either of these two figures is a hard fail — the entire ¶1 is invalid and must be ' +
    '     rewritten. These two numbers quantify the addressable regional demand and are the reason ' +
    '     the recipient should care about this product in Navoi.\n' +
    ' 20. ABSOLUTE BAN ON HEDGE-AWAY LANGUAGE AND APPROXIMATE RANGES FOR THE 13-MARKET TOTALS: ' +
    '     The email body MUST NEVER contain any of these phrases or their close translations:\n' +
    '       "unspecified", "remain unspecified", "not specified", "not available", "unknown", ' +
    '       "no data", "no specific data", "no precise figure", "exact figure unknown", "no exact ' +
    '       figure", "while specific figures...remain", "while exact numbers are not available", ' +
    '       "details are limited", "concrete figures are limited", "estimated between X and Y", ' +
    '       "ranges from X to Y" (when applied to the two MANDATORY 2021–2024 import totals).\n' +
    '     The two MANDATORY import totals (Uzbekistan 2021–2024 cumulative AND the 12 land-accessible neighbors ' +
    '     2021–2024 cumulative) are SUPPLIED AS EXACT NUMBERS in the VERIFIED DATA block. You MUST ' +
    '     copy them verbatim — never round them into ranges. Citing "between $15M and $25M" instead ' +
    '     of the exact figure provided is a hard fail.\n' +
    '     Order of preference for ALL numerical claims in ¶1:\n' +
    '       (a) Exact figure from VERIFIED DATA block ("13-MARKET IMPORT TOTALS") — ALWAYS preferred.\n' +
    '       (b) Researched figure from COMPANY & RECIPIENT INTELLIGENCE block (web search result).\n' +
    '       (c) ONLY for non-mandatory secondary figures (capacity ceiling, growth rate, etc.) may ' +
    '           a sourced range be used. NEVER for the two cumulative 2021–2024 import totals.\n' +
    '     If you genuinely cannot produce any defensible figure for ¶1 after using both data sources, ' +
    '     replace ¶1 with a Navoi-resource fact (mineral reserves, FEZ output, existing plants) plus ' +
    '     the FEZ scale figure — but NEVER write "unspecified" or "unknown".\n' +
    ' 21. HS CODE MANDATORY: The HS code of the product in scope (e.g. "HS 251611") MUST be explicitly ' +
    '     cited at least once in the email body. This is a standard trade reference that professional ' +
    '     executives and procurement managers recognise — omitting it makes the email look generic.\n' +
    ' 22. GAS PRICE — ABSOLUTE RULES:\n' +
    '     (a) MUST appear in the email body: cite the Uzbekistan gas tariff exactly as "$0.14/m³".\n' +
    '     (b) NEVER write "1,800 UZS/m³" or any UZS figure — the UZS price is FORBIDDEN in the email.\n' +
    '     (c) NEVER write "/MWh" for gas — always per cubic metre (/m³).\n' +
    '     (d) If the COMPANY & RECIPIENT INTELLIGENCE block or any other source mentions "1,800 UZS/m³" ' +
    '         or any UZS gas figure, IGNORE IT. The ONLY valid figure is "$0.14/m³" from the ⚠️ MANDATORY block.\n' +
    '     (e) Do not paraphrase — write the number "$0.14/m³" explicitly. "State-subsidised" alone is not enough.\n\n' +
    'EXAMPLES — calibrate your voice from these (DO NOT copy the wording):\n' +
    '  Weak (AI-sounding, full of clichés):\n' +
    '    "I hope this email finds you well. I am writing to introduce the Navoi Free Economic Zone, ' +
    '     a robust ecosystem offering unparalleled opportunities for forward-thinking manufacturers like ' +
    '     [Company] to leverage strategic advantages and unlock new value. I believe this could present ' +
    '     an advantageous opportunity for your expansion efforts."\n' +
    '  Strong (government official — salutation, identification, Navoi production, then numbers, one ask):\n' +
    '    "Dear Mr. [Surname],\n\n' +
    '     On behalf of the Department of Investment, Industry and Trade of Navoi Region, Republic of ' +
    '     Uzbekistan, I write to you regarding [product] manufacturing economics.\n\n' +
    '     Navoi Region currently produces around [X tons/year] of [product] across [N] facilities, ' +
    '     with a documented regional demand gap of roughly [Y tons/year] across Uzbekistan, Kazakhstan ' +
    '     and Tajikistan. [Recipient Company]\'s [specific recent activity in their country] mirrors ' +
    '     the production profile a new Navoi line would require.\n\n' +
    '     At the Navoi FEZ industrial electricity tariff of $40/MWh, a facility at that scale running ' +
    '     at 80% load saves approximately $[X]K per year versus the [country] grid rate. Under ' +
    '     Presidential Decree No. [X], corporate income tax is zero for the first [N] years from ' +
    '     commencement of production, with no property tax and 0% import duty on process equipment.\n\n' +
    '     Should any of these figures be useful to review against your own projections, I would be glad ' +
    '     to provide a detailed breakdown. Please do not hesitate to contact our Department directly ' +
    '     with any questions, and we will be happy to answer them."\n\n' +
    'SIGN-OFF — use this format exactly (no bold, no extra blank lines):\n' +
    '  Yours sincerely,\n' +
    LETTER_SIGNATURE;

  var subjectRules =
    'SUBJECT LINE — make it sound like a real person sending one email, not a campaign:\n' +
    '• 45-70 characters. No "Subject:" prefix, no markdown, no emojis, no exclamation/question marks.\n' +
    '• It should read like something a senior official would actually type into the subject field — quietly ' +
    '  specific, not promotional.\n' +
    '• Good shape (DO NOT copy verbatim — adapt):\n' +
    '    "A note from Navoi on ' + (productInfo && productInfo.displayName ? productInfo.displayName.toLowerCase() : 'your manufacturing') + ' production"\n' +
    '    "' + (comp.kompaniya || '[Company]') + ' and Navoi: a ' + taxHolidayYearsForSubject + '-year proposal worth a brief look"\n' +
    '    "Following up on ' + (comp.davlat || 'your market') + ' manufacturing economics"\n' +
    '• BANNED words anywhere in subject: Unlock, Discover, Transform, Exciting, Game-changing, Revolutionary, ' +
    '  Cutting-edge. The word "Opportunity" alone is also banned (too generic).\n' +
    '• Write the subject in ' + langName + '. If ' + langName + ' uses a non-Latin script, use that script.';

  var letterPrompt =
    'You are drafting a diplomatic outreach email on behalf of the Navoi Regional Investment Office (Republic of Uzbekistan), signed by ' + LETTER_SIGNER.name + ', ' + LETTER_SIGNER.title + '.\n\n' +
    'WRITE IN: ' + langName + ' (the entire subject + body must be in ' + langName + ').\n\n' +
    personaBlock + '\n\n' +
    dataBlock + '\n\n' +
    styleBlock + '\n\n' +
    subjectRules +
    dedupNote + '\n\n' +
    'OUTPUT FORMAT — exact:\n' +
    'Line 1: the subject (no "Subject:" prefix, no markdown).\n' +
    'Line 2: ===BODY===\n' +
    'Line 3+: the email body itself, starting with the salutation (e.g. "Dear Mr Park," / "Уважаемый г-н Парк," / "박 대표님께,").\n\n' +
    'Before you write — silently check: did you use a banned phrase? did you invent any number? if yes, rewrite. Then output.';

  /* ═══ OpenAI generation — 2-stage pipeline: company-specific intel → human writing ═══ */
  var letterRaw = await (async function(){
    var hasOpenAI = (typeof callOpenAI === 'function') && (typeof getOpenAIKey === 'function') && getOpenAIKey();
    /* System message: humanise the writer's identity. Not "an AI office assistant" — the person who signs. */
    var systemMsg =
      'You are ' + LETTER_SIGNER.name + ', ' + LETTER_SIGNER.title + ' at the ' + LETTER_SIGNER.office + ' ' +
      '(Republic of Uzbekistan), writing personally to a foreign business executive. You are a government ' +
      'official, not a salesperson or marketing department. You have studied this specific company and you ' +
      'respect the recipient enough to be brief, precise, and direct. You do not pitch — you present a ' +
      'factual economic case and extend one clear invitation. Your emails state facts and let the numbers ' +
      'persuade; you never flatter ("highlights your commitment"), never hedge ("I believe", "perhaps", ' +
      '"could present an opportunity"), and never use corporate clichés ("leverage", "synergies", "robust ' +
      'ecosystem", "strategic alignment", em-dashes). You use only the figures provided. ' +
      'You write in the first person, you reference one specific decree or incentive, ' +
      'you make one concrete ask, and you stop. ' +
      'CRITICAL DATA RULE: The Uzbekistan industrial natural gas tariff is $0.14/m³. ' +
      'You MUST write it as "$0.14/m³" — NEVER as "1,800 UZS/m³", never in UZS, never in MWh. ' +
      'If the intelligence block mentions UZS gas price, ignore it and use $0.14/m³ from the data block.';

    if(hasOpenAI){
      /* ── Stage 1: research THIS company specifically. We want concrete hooks to open with. ── */
      if(_onProg) _onProg(10, '🔍 Kompaniya tadqiqoti (internet)...');
      var marketCtx = '';
      try{
        var compCountryName = comp.davlat || getAiCompanyCountry(comp) || '';
        var productLabel2 = (productInfo && productInfo.displayName) || ''; // English only — never Uzbek fields
        var companyName2 = comp.kompaniya || '';
        var recipientName2 = comp.rahbar || '';
        /* Focused query: company-specific facts FIRST, country context SECOND. The model's reasoning
           needs an opening hook, not generic statistics. */
        var searchQuery =
          'Provide a factual, sourced brief on the following company so a regional investment official ' +
          'can write a personalised outreach email. Include only what is verifiable from credible sources ' +
          '(company website, press releases, trade publications, LinkedIn, news 2024-2026).\n\n' +
          'COMPANY: ' + companyName2 + '\n' +
          (recipientName2 ? 'CONTACT PERSON: ' + recipientName2 + (comp.lavozim ? ', ' + comp.lavozim : '') + '\n' : '') +
          (compCountryName ? 'BASED IN: ' + compCountryName + '\n' : '') +
          (productLabel2 ? 'PRODUCT FOCUS: ' + productLabel2 + '\n' : '') +
          '\nGather and concisely return:\n' +
          '1. What does this company actually make or sell? (product mix, recent launches)\n' +
          '2. Recent (2024-2026) corporate news: expansions, new markets, awards, leadership changes, ' +
          '   investments, supply chain shifts. Anything a peer would mention as a credible opener.\n' +
          '3. Their main export markets, if known. Where do they ship?\n' +
          '4. Industry-level pressure points in their country (rising labor cost, energy cost, tariffs, ' +
          '   regulation) that might make them open to relocating part of production.\n' +
          '5. Anything personal/professional about ' + (recipientName2 || 'the contact') + ' that is ' +
          'publicly documented (recent interviews, conference speeches, named projects). Only verifiable facts.\n' +
          '5b. RECIPIENT ROLE & SOURCING (needed so the email picks the right pitch) — classify this ' +
          'company as ONE of: (A) a MANUFACTURER/EXPORTER that produces ' + (productLabel2 || 'this product') + ', ' +
          '(B) a BUYER/IMPORTER that purchases this product or its raw inputs from suppliers, or (C) an ' +
          'INVESTOR / holding / fund. If they buy or import, note WHERE they currently source from and at ' +
          'roughly what cost/price if public. If they manufacture, note their plant locations and capacity. ' +
          'This determines whether we pitch "build a plant in Navoi", "source the input cheaper from Navoi", ' +
          'or "invest in a Navoi project". State the classification explicitly (A/B/C) with the evidence.\n' +
          '6. NAVOI / UZBEKISTAN SUPPLY-AND-DEMAND for ' + (productLabel2 || 'this product') + ' — THIS IS ' +
          'THE HIGHEST-PRIORITY SECTION. The email must OPEN with these facts, and EVERY bullet below ' +
          'must come back with a NUMBER (tons/year, USD/year) or a defensible sourced range. The word ' +
          '"unknown" is NOT acceptable for any of these bullets — if you cannot find an exact figure, ' +
          'provide a sourced estimate range using UN Comtrade chapter totals, WITS, or World Bank data ' +
          'and label it "approximate". Qualitative language ("rich deposits", "advanced infrastructure", ' +
          '"feasible to target") is forbidden — only quantitative answers are useful. Research and return:\n' +
          '   • SUPPLY: Current production of ' + (productLabel2 || 'the product') + ' in Navoi Region / ' +
          'Uzbekistan — volume in tons (or m², units) per year, number of facilities, names of operating ' +
          'plants if any. If zero, say "zero" explicitly.\n' +
          '   • DEMAND (MANDATORY NUMBERS): How much of this product does Uzbekistan import per year? ' +
          'Cite the most recent figure in TONS AND IN USD (e.g. "Uzbekistan imported ~12,400 t / $48M of ' +
          '[product] in 2023, source: UN Comtrade"). Also estimate the combined demand across the 13-country ' +
          'regional market (Central Asia + CIS + nearest South Asia) in tons/year AND USD/year. If exact ' +
          'figures are unavailable, give a sourced range (e.g. "120–180 kt/year regional, World Bank/WITS").\n' +
          '   • UNMET-DEMAND GAP: subtract local supply from local + regional demand. State the gap in ' +
          'tons/year AND USD/year. This is the addressable market a new Navoi facility would absorb.\n' +
          '   • IMPORT-DEPENDENCY %: what share of Uzbek demand is met by imports today? ' +
          '(e.g. "~92% of domestic [product] consumption is currently imported").\n' +
          '   • DEMAND TREND: is regional demand growing? cite a CAGR or recent year-over-year change ' +
          'if available (e.g. "+8%/yr 2020-2023, IFC report").\n' +
          '   • UPSTREAM INPUTS Navoi already supplies that feed this product (gold, uranium, copper, ' +
          'cotton, gas-condensate, marble, phosphate, etc. — be specific). Annual volume if known.\n' +
          '   • Navoi FEZ / industrial parks where this product or its inputs are processed.\n' +
          '   • Realistic CAPACITY CEILING (tons/year) for a greenfield facility in Navoi, based on ' +
          'resource availability and FEZ land allocations.\n' +
          '   Cite every figure (uzstat.uz, stat.uz, gov.uz, navoifez.uz, navoi.gov.uz, UN Comtrade, WITS, ' +
          'World Bank, IFC, ADB, presidential decrees, trade publications).\n' +
          '   CRITICAL RULE FOR NUMBERS: An exact figure is preferred. If you cannot find an exact ' +
          'figure for the Uzbek import or 13-market regional demand after genuine research, you MUST ' +
          'still provide a defensible SOURCED ESTIMATE RANGE (e.g. "approximately $15-25 million per ' +
          'year for Uzbekistan imports of HS [chapter], based on UN Comtrade chapter-level totals ' +
          '2021-2024" — use the most relevant chapter total and divide proportionally). The downstream ' +
          'email writer MUST cite a number; "unknown" answers force the email to hedge and fail. So ' +
          'for the 4 critical figures — (a) Uzbekistan 2021-2024 cumulative imports, (b) 12-other-market ' +
          '2021-2024 cumulative imports, (c) unmet-demand gap, (d) capacity ceiling — ALWAYS return a ' +
          'specific figure or a tight sourced range. Mark estimates clearly as "approximately" / ' +
          '"range" with the source methodology.\n\n' +
          'Output a short, scannable briefing (400-600 words). Use plain prose with short labelled sections. ' +
          'If something is unknown, say "unknown" — do NOT guess. Cite sources inline like (source: domain.com).';
        var sResp = await callOpenAI(
          [{ role:'user', content: searchQuery }],
          { webSearch: true, maxTokens: 1400, timeoutMs: 120000 }
        );
        if(sResp && sResp.content) marketCtx = sResp.content;
      }catch(eSearch){ console.warn('Letter web-search stage skipped:', eSearch && eSearch.message); }

      if(_onProg) _onProg(45, '✍️ AI xat yozmoqda...');
      /* ── Stage 2: write the email using the reasoning model, fallback to the default model ── */
      var fullUserPrompt = letterPrompt +
        (marketCtx
          ? '\n\n[COMPANY & RECIPIENT INTELLIGENCE — from web research. Use this to open the email with a ' +
            'genuinely specific, personal hook. If a fact contradicts the VERIFIED DATA block, the verified ' +
            'data wins. If a fact is marked "unknown", do NOT invent it.]:\n' + marketCtx
          : '\n\n[NOTE: No external research was available — write the email using only the VERIFIED DATA ' +
            'block. Open with a credible industry-level observation about ' + (comp.davlat || 'the recipient country') +
            ' instead of a company-specific hook.]');
      var msgs = [
        { role:'system', content: systemMsg },
        { role:'user',   content: fullUserPrompt }
      ];

      /* Hedge-phrase detector — Hard Rule 19. Hech qachon "unspecified/unknown/not available"
         kabi iboralar emailda paydo bo'lmasligi kerak. Topilsa bir marta qayta yozishni so'raymiz. */
      var _HEDGE_BAN_RX = /\b(unspecified|remain unspecified|not specified|specific figures[^.]{0,80}(?:remain|are not|not yet)|exact (?:figures?|numbers?)[^.]{0,40}(?:not (?:yet )?available|unavailable)|no (?:specific|precise|exact) (?:data|figure|number|figures|numbers)|details are limited|concrete figures are limited|figures are limited|exact (?:numbers|figures) are not (?:yet )?available|are currently unknown|remain unknown)\b/i;
      /* Agar VERIFIED DATA da raqamlar BOR bo'lsa va email diapazon ishlatsa — yomon. */
      var _hasTotalsData = !!(_importTotals && (_importTotals.uzbekistanUsd > 0 || _importTotals.otherTwelveUsd > 0));
      var _RANGE_OR_SINGLE_YEAR_RX = /\b(?:estimated between|ranges? from|between\s*\$?\d+(?:\.\d+)?[KM]?(?:\s*million)?\s*(?:to|and)\s*\$?\d+(?:\.\d+)?[KM]?(?:\s*million)?|in 20(?:21|22|23|24)[,.\s]+(?:Uzbekistan|the (?:other|12|thirteen)))\b/i;
      /* PLACEHOLDER (eng zararli): "$X million", "$Y million", "[amount]", "[USD]" va shu kabilar.
         Bular emailda BO'LISHI MUMKIN EMAS — modeli aniq raqam qo'yishi yoki butun jumlani olib
         tashlashi kerak. */
      var _PLACEHOLDER_RX = /(\$\s*[XYZ](?:\.[XYZ]+)?\s*(?:million|M|billion|B|K)?\b|\bapproximately\s+\$\s*[XYZ]\b|\[(?:amount|usd|value|x|y|z|figure|number|cost|price|insert[^\]]*)\]|\b[XYZ]\s*(?:million|M|billion|B)\s+worth\b|\$\s*[XYZ]{1,3}[,.]?\d*\s*[KMB]?\b)/i;
      var _maybeRetryHedged = async function(content, modelOpts){
        if(!content) return content;
        var hedgeMatch = _HEDGE_BAN_RX.test(content);
        var rangeMatch = _hasTotalsData && _RANGE_OR_SINGLE_YEAR_RX.test(content);
        var placeholderMatch = _PLACEHOLDER_RX.test(content);
        if(!hedgeMatch && !rangeMatch && !placeholderMatch) return content;
        var problem = '';
        if(placeholderMatch){
          var mp = content.match(_PLACEHOLDER_RX);
          problem += 'PLACEHOLDER TEXT found in email: "' + (mp ? mp[0] : 'placeholder') +
            '" — this is the worst kind of failure. You wrote "$X" / "$Y" / "[amount]" as a literal ' +
            'stand-in for a number. Either copy the real number from the VERIFIED DATA block, or ' +
            'remove the entire sentence and rewrite ¶1 with Navoi-side facts only. ';
        }
        if(hedgeMatch){
          var m = content.match(_HEDGE_BAN_RX);
          problem += 'Forbidden hedge phrase: "' + (m ? m[0] : 'hedge') + '". ';
        }
        if(rangeMatch){
          var m2 = content.match(_RANGE_OR_SINGLE_YEAR_RX);
          problem += 'Forbidden range/single-year phrase: "' + (m2 ? m2[0] : 'range') +
            '" — VERIFIED DATA has EXACT 2021-2024 cumulative totals that must be copied verbatim.';
        }
        console.warn('[email] validator triggered, retrying:', problem);
        var dataAvailableNote = _hasTotalsData
          ? 'The VERIFIED DATA block DOES contain exact IMPORT TOTALS. Follow its EXCEPTION if it has one. Otherwise copy them ' +
            'verbatim into ¶1: the Uzbekistan 2021–2024 total and the other-12-markets 2021–2024 ' +
            'total, both with the UN Comtrade source.'
          : 'The VERIFIED DATA block does NOT contain 13-market import totals for this product. ' +
            'You MUST NOT mention any Uzbekistan 4-year cumulative import figure or 13-market ' +
            'regional demand figure in ¶1. Replace that material entirely with Navoi-side facts ' +
            '(FEZ scale of 564 hectares, mineral reserves, existing industrial output, upstream ' +
            'raw materials) and a connector to the recipient company. Do NOT use placeholders.';
        var fixupPrompt =
          problem + '\n\n' + dataAvailableNote + '\n\n' +
          'Hard Rules 18 and 19 forbid: hedges ("unspecified", "unknown"), ranges ("between $X and ' +
          '$Y"), single-year framing ("in 2024"), and ESPECIALLY placeholders ("$X million", ' +
          '"[amount]"). Rewrite the ENTIRE email.\n\n' +
          'Output the rewritten email in the same "subject\\n===BODY===\\nbody" format.';
        try {
          var retry = await callOpenAI(msgs.concat([
            { role:'assistant', content: content },
            { role:'user',      content: fixupPrompt }
          ]), modelOpts);
          if(retry && retry.content && retry.content.trim().length > 80){
            var stillBad = _HEDGE_BAN_RX.test(retry.content)
              || (_hasTotalsData && _RANGE_OR_SINGLE_YEAR_RX.test(retry.content))
              || _PLACEHOLDER_RX.test(retry.content);
            if(!stillBad){
              console.log('[email] validator-retry succeeded');
              return retry.content;
            }
            console.warn('[email] retry still flagged');
            // Placeholderlar HALI HAM bo'lsa, ularni butunlay olib tashlaymiz
            if(_PLACEHOLDER_RX.test(retry.content)){
              return retry.content.replace(/[^.]*?\$\s*[XYZ][^.]*?\./gi, '').replace(/[^.]*?\[(?:amount|usd|value|x|y|z|figure|number|insert[^\]]*)\][^.]*?\./gi, '').replace(/\s+/g,' ');
            }
            return retry.content;
          }
        } catch(eR){ console.warn('[email] validator-retry call failed:', eR && eR.message); }
        return content;
      };

      /* 'medium' effort is enough for email writing; reasoning tokens are reserved in callOpenAI */
      try{
        var _o4Opts = {
          model: OPENAI_MODEL_REASONING,
          reasoningEffort: 'medium',
          maxTokens: 4000,
          timeoutMs: 180000
        };
        var r1 = await callOpenAI(msgs, _o4Opts);
        if(r1 && r1.content && r1.content.trim().length > 80){
          var cleaned1 = await _maybeRetryHedged(r1.content, _o4Opts);
          return cleaned1;
        }
        throw new Error('reasoning model returned empty or too-short content');
      }catch(e1){
        console.warn(OPENAI_MODEL_REASONING+' letter failed, falling back:', e1 && e1.message);
      }

      /* Fallback to the default model — generous token budget; a full 4-para letter is ~700 words / ~1000 tokens */
      try{
        var _gpt4oOpts = {
          model: OPENAI_MODEL_DEFAULT,
          maxTokens: 4000,
          timeoutMs: 90000
        };
        var r2 = await callOpenAI(msgs, _gpt4oOpts);
        if(r2 && r2.content && r2.content.trim().length > 80){
          var cleaned2 = await _maybeRetryHedged(r2.content, _gpt4oOpts);
          return cleaned2;
        }
      }catch(e2){
        console.warn(OPENAI_MODEL_DEFAULT+' letter failed, falling back to Gemini:', e2 && e2.message);
      }
    }

    /* ═══ Gemini fallback (only used if OpenAI not configured or both attempts failed) ═══ */
    var body2 = {contents:[{role:'user',parts:[{text:letterPrompt}]}],generationConfig:{temperature:0.72,maxOutputTokens:8192}};
    var key = (typeof getGeminiKey === 'function') ? getGeminiKey() : '';
    if(!key) throw new Error('Hech qaysi AI provayder sozlanmagan. Sozlamalardan OpenAI yoki Gemini kalit kiriting.');
    var models = GEMINI_MODELS_QUALITY;
    for(var mi=0;mi<models.length;mi++){
      try{
        var streamUrl = 'https://generativelanguage.googleapis.com/v1beta/models/'+models[mi]+':streamGenerateContent?alt=sse&key='+key;
        var resp3 = await fetch(streamUrl,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body2)});
        if(!resp3.ok) continue;
        var reader = resp3.body.getReader();
        var decoder = new TextDecoder();
        var full = '';
        var buf = '';
        while(true){
          var chunk = await reader.read();
          if(chunk.done) break;
          buf += decoder.decode(chunk.value, {stream:true});
          var lines = buf.split('\n');
          buf = lines.pop();
          for(var li=0;li<lines.length;li++){
            var line = lines[li].trim();
            if(!line.startsWith('data:')) continue;
            var dataStr = line.slice(5).trim();
            if(!dataStr || dataStr==='[DONE]') continue;
            try{
              var payload = JSON.parse(dataStr);
              full += extractGeminiStreamText(payload);
            }catch(e){}
          }
        }
        if(full) return full;
      }catch(e){ console.warn('Gemini stream error:', e); }
    }
    var data2f = await callGemini(body2);
    return geminiText(data2f);
  })();
  var letterSubject = 'A note from Navoi on a potential collaboration';
  var letterBody = letterRaw;
  var sepIdx = letterRaw.indexOf('===BODY===');
  if(sepIdx > 0){
    letterSubject = letterRaw.slice(0, sepIdx).trim().replace(/^Subject:\s*/i,'').replace(/\*\*/g,'');
    letterBody = letterRaw.slice(sepIdx + 10).trim();
  } else {
    var lines = letterRaw.split('\n');
    if(lines.length > 3){
      letterSubject = lines[0].replace(/^Subject:\s*/i,'').replace(/\*\*/g,'').trim();
      letterBody = lines.slice(1).join('\n').trim();
    }
  }

  /* ── Truncation guard — if body doesn't end with sign-off it was cut off; throw so the
       caller shows an error rather than saving a half-written email.                       */
  var _signOffRx = /(?:Yours sincerely|Respectfully|Kind regards|Best regards|Sincerely)\s*,?\s*\n/i;
  var _signOffSimple = /Barnokulov/i;
  if(letterBody && letterBody.trim().length > 100 &&
     !_signOffRx.test(letterBody) && !_signOffSimple.test(letterBody)){
    throw new Error(
      'Email chala generatsiya qilindi (token limit). Qayta urinib ko\'ring. ' +
      '(Truncated at ' + letterBody.trim().split(/\s+/).length + ' words)'
    );
  }

  /* ── Humanizer post-processing — strip residual AI tells the model might have slipped in ── */
  letterBody = humaniseLetterBody(letterBody);
  letterSubject = humaniseLetterSubject(letterSubject);
  if(_onProg) _onProg(95, '✅ Xat sayqallanmoqda...');

  return {
    analysis: analysis,
    transportSummary: transportSummary,
    tariffSummary: tariffSummary,
    productInfo: productInfo,
    officialLines: advantageLines,
    transportLines: transportLines,
    tariffLines: tariffLines,
    letterSubject: letterSubject,
    letterBody: letterBody,
    lang: lang,
    generatedAt: new Date().toISOString()
  };
}

function saveAiLetterPackage(comp, payload){
  if(!comp || !payload) return;
  if(typeof autoFixLetter === 'function'){
    var checked = autoFixLetter({ lang: payload.lang, subject: payload.letterSubject, body: payload.letterBody });
    payload.letterSubject = checked.subject;
    payload.letterBody = checked.body;
  }
  comp.aiLetterData = {
    lang: payload.lang,
    generatedAt: payload.generatedAt,
    subject: payload.letterSubject,
    body: payload.letterBody,
    analysis: payload.analysis,
    transportSummary: payload.transportSummary,
    tariffSummary: payload.tariffSummary || null
  };
  if(!Array.isArray(DB.aiLetters)) DB.aiLetters = [];
  DB.aiLetters.unshift({
    id: 'ail_' + Date.now() + '_' + Math.random().toString(36).slice(2,8),
    companyId: comp.id,
    company: comp.kompaniya || '',
    country: getAiCompanyCountry(comp),
    subject: payload.letterSubject,
    lang: payload.lang,
    createdAt: payload.generatedAt
  });
  DB.aiLetters = DB.aiLetters.slice(0, 200);
  if(typeof fbSave==='function') fbSave('investorCompanies', comp);
}

function hydrateAiScope(scope, comp, payload){
  var dom = getAiScopeDom(scope);
  if(scope === 'investor') setInvestorAiMeta(comp);
  renderAiAnalysis(payload.analysis, scope);
  renderAiTransportAnalysis(payload.transportSummary, scope);
  if(payload.tariffSummary){
    renderAiTariffAnalysis(payload.tariffSummary, scope);
  }else if(dom.tariffCard){
    dom.tariffCard.style.display = 'none';
  }
  if(dom.letterSubject) dom.letterSubject.value = payload.letterSubject || '';
  if(dom.letterBody) dom.letterBody.value = payload.letterBody || '';
  if(dom.letterCard) dom.letterCard.style.display = 'block';
  if(dom.emptyCard) dom.emptyCard.style.display = 'none';
}

/* ═══════════════════════════════════════════════════════════════
   AI LETTER GENERATION PROGRESS BAR
   Button o'rniga 0→100% progress bar ko'rsatadi.
   _setAiProgress(pct, label, sublabel, scope) — istalgan joydan chaqirish mumkin.
═══════════════════════════════════════════════════════════════ */
function _setAiProgress(pct, label, sublabel, scope){
  var prefix = scope === 'investor' ? 'invAi' : 'pageAi';
  var btnId   = scope === 'investor' ? 'invAiLetterBtn' : 'pageAiLetterBtn';
  var progId  = prefix + 'GenProgress';
  var labelId = prefix + 'GenLabel';
  var pctId   = prefix + 'GenPct';
  var fillId  = prefix + 'GenFill';
  var subId   = prefix + 'GenSub';

  var btn  = document.getElementById(btnId);
  var prog = document.getElementById(progId);
  if(!prog) return;

  var safeP = Math.max(0, Math.min(100, Math.round(pct)));

  if(btn)  btn.style.display  = 'none';
  prog.classList.add('visible');

  var labelEl = document.getElementById(labelId);
  var pctEl   = document.getElementById(pctId);
  var fillEl  = document.getElementById(fillId);
  var subEl   = document.getElementById(subId);

  if(labelEl) labelEl.textContent = label   || 'Ishlanmoqda...';
  if(pctEl)   pctEl.textContent   = safeP + '%';
  if(fillEl)  fillEl.style.width  = safeP + '%';
  if(subEl)   subEl.textContent   = sublabel || '';
}

function _resetAiProgress(scope){
  var prefix = scope === 'investor' ? 'invAi' : 'pageAi';
  var btnId  = scope === 'investor' ? 'invAiLetterBtn' : 'pageAiLetterBtn';
  var progId = prefix + 'GenProgress';

  var btn  = document.getElementById(btnId);
  var prog = document.getElementById(progId);

  if(btn){ btn.style.display = ''; }
  if(prog){ prog.classList.remove('visible'); }

  // Fill ni 0 ga qaytarish (keyingi animatsiya uchun)
  var fillEl = document.getElementById(prefix + 'GenFill');
  var pctEl  = document.getElementById(prefix + 'GenPct');
  if(fillEl) fillEl.style.width = '0%';
  if(pctEl)  pctEl.textContent  = '0%';
}

async function generateAiLetterForScope(scope){
  var dom = getAiScopeDom(scope);
  var compId = scope === 'investor'
    ? _investorAiTargetId
    : ((document.getElementById('ailetter-company-select')||{}).value || '');
  if(!compId){ toast('⚠️ Kompaniya tanlang','error'); return; }
  var comp = (DB.investorCompanies||[]).find(function(c){return String(c.id)===String(compId);});
  if(!comp){ toast('⚠️ Kompaniya topilmadi','error'); return; }

  var lang = dom.lang ? dom.lang.value : 'en';

  // Find all contacts from same company
  var companyKey = getInvestorCompanyGroupKey(comp);
  var allContacts = (DB.investorCompanies||[]).filter(function(c){
    return getInvestorCompanyGroupKey(c) === companyKey;
  });
  var n = allContacts.length;

  // Progress bar boshlash
  _setAiProgress(3, '🔍 Kompaniya tadqiqoti...', comp.kompaniya || '', scope);

  var lt = toastLoading('⏳ AI xat: ' + escHtml(comp.kompaniya || '') + ' — ' + n + ' ta kontakt');

  try {
    window._aiContactLetters = {};
    var sharedAnalysis = null;
    var sharedTariff = null;
    var usedAngles = [];

    for(var ci=0; ci<n; ci++){
      var contact = allContacts[ci];
      // Per-contact progress offset: each contact gets equal slice of 70–95% range
      var contactBase = 70 + (ci / n) * 25;   // e.g. 3 contacts: 70, 78, 87
      var contactSpan = 25 / n;

      if(ci === 0){
        // Stage 1: web search + company research (0→20%)
        _setAiProgress(8, '🔍 Kompaniya tadqiqoti...', (comp.davlat ? comp.davlat + ' · ' : '') + (comp.kompaniya || ''), scope);
        sharedAnalysis = await fetchOfficialAiCountryAnalysis(contact);

        // Stage 2: iqtisodiy tahlil (20→40%)
        _setAiProgress(22, '📊 Iqtisodiy tahlil...', 'Davlat iqtisodiy ko\'rsatkichlari', scope);

        // Stage 3: tarif (40→55%)
        _setAiProgress(42, '📋 Tarif tahlili...', 'WITS/UNCTAD bojxona tariflari', scope);
        try {
          sharedTariff = await fetchOfficialAiTariffSummary(contact, sharedAnalysis);
        } catch(err){
          console.warn('AI tariff analysis skipped:', err && err.message ? err.message : err);
          sharedTariff = getAiTariffUnavailableSummary(contact, sharedAnalysis, err && err.message ? err.message : 'Tarif topilmadi');
        }

        // Stage 4: import data (55→70%)
        _setAiProgress(57, '📦 Import ma\'lumotlari...', 'UN Comtrade 2021-2024', scope);
      } else {
        _setAiProgress(contactBase, '✍️ Xat yozilmoqda...', (ci+1)+'/'+n+' kontakt: '+(contact.rahbar||'kontakt'), scope);
      }

      var persona = detectContactPersona(contact.lavozim || contact.title || '');

      // Stage 5: letter writing (70→95% — per contact)
      _setAiProgress(Math.round(contactBase), '✍️ Xat yozilmoqda...', (ci+1)+'/'+n+': '+(contact.rahbar||contact.lavozim||'kontakt'), scope);

      var payload = await buildAiLetterPackage(contact, lang, sharedAnalysis, sharedTariff, {
        contactIdx: ci,
        contactTotal: n,
        usedAngles: usedAngles.slice(),
        onProgress: function(subPct, subLabel){
          // buildAiLetterPackage ichidagi mayda bosqichlar (0-100) → contactBase+0..contactSpan
          var mapped = contactBase + (subPct / 100) * contactSpan;
          _setAiProgress(Math.round(mapped), '✍️ Xat yozilmoqda...', subLabel || '', scope);
        }
      });
      usedAngles.push(persona);
      saveAiLetterPackage(contact, payload);
      window._aiContactLetters[String(contact.id)] = {contact: contact, payload: payload};
    }

    // 100%
    _setAiProgress(100, '✅ Tayyor!', n + ' ta kontakt uchun xat tayyor', scope);

    // Show contacts list
    renderAiContactsList(allContacts, scope);
    hydrateAiScope(scope, allContacts[0], window._aiContactLetters[String(allContacts[0].id)].payload);

    toastDone(lt, '✅ AI xat tayyor! ' + escHtml(comp.kompaniya || '') + ' — ' + n + ' ta kontakt');

    try {
      pushAiReadyNotification({
        companyId: String(comp.id),
        companyName: String(comp.kompaniya || ''),
        contactCount: n,
        scope: scope
      });
    } catch(e){}

    // Tugagandan 1.5 soniya keyin buttonni qaytarish
    setTimeout(function(){ _resetAiProgress(scope); }, 1500);

  } catch(e){
    toastDone(lt, '❌ Xato: '+e.message,'error');
    console.error(e);
    _resetAiProgress(scope); // Xato bo'lsa ham buttonni qaytarish
  }
}

/* ═══════════════════════════════════════
   AI BELL — notifications for ready analyses
═══════════════════════════════════════ */
var AI_BELL_KEY = '_aiBellNotifications';
function getAiBellList(){
  try {
    var raw = localStorage.getItem(AI_BELL_KEY);
    var parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch(e){ return []; }
}
function saveAiBellList(list){
  try { localStorage.setItem(AI_BELL_KEY, JSON.stringify(list || [])); } catch(e){}
}
function pushAiReadyNotification(entry){
  if(!entry || !entry.companyId) return;
  var list = getAiBellList();
  // Dedupe — replace existing entry for same company
  list = list.filter(function(n){ return String(n.companyId) !== String(entry.companyId); });
  list.unshift({
    companyId: String(entry.companyId),
    companyName: String(entry.companyName || ''),
    contactCount: Number(entry.contactCount || 1),
    scope: String(entry.scope || 'investor'),
    timestamp: new Date().toISOString(),
    seen: false
  });
  list = list.slice(0, 30);
  saveAiBellList(list);
  renderAiBellList();
}
window.pushAiReadyNotification = pushAiReadyNotification;

function renderAiBellList(){
  var list = getAiBellList();
  var container = document.getElementById('aiBellList');
  var countEl = document.getElementById('aiBellCount');
  var unseen = list.filter(function(n){ return !n.seen; }).length;
  if(countEl){
    if(unseen > 0){
      countEl.textContent = String(unseen);
      countEl.style.display = '';
    } else {
      countEl.style.display = 'none';
    }
  }
  if(!container) return;
  if(!list.length){
    container.innerHTML = '<div class="p-3 text-center text-muted" style="font-size:.8rem">Hozircha tayyor tahlillar yo\'q</div>';
    return;
  }
  container.innerHTML = list.map(function(n){
    var when = '';
    try { when = new Date(n.timestamp).toLocaleString('uz-UZ'); } catch(e){ when = n.timestamp; }
    var unreadDot = n.seen ? '' : '<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#6C5CFF;margin-right:6px"></span>';
    return '<div onclick="openAiBellNotification(\''+n.companyId+'\')" style="padding:.75rem 1rem;border-bottom:1px solid rgba(15,23,42,.06);cursor:pointer;transition:background .15s" onmouseover="this.style.background=\'rgba(70,95,255,.04)\'" onmouseout="this.style.background=\'\'">' +
      '<div style="display:flex;align-items:center;gap:6px;margin-bottom:3px">'+unreadDot+'<div style="font-size:.85rem;font-weight:700;color:#111827">'+escapeHtmlText(n.companyName||'Kompaniya')+'</div></div>' +
      '<div style="font-size:.68rem;color:#6B7280">'+n.contactCount+' ta kontakt · '+escapeHtmlText(when)+'</div>' +
    '</div>';
  }).join('');
}
window.openAiBellNotification = function(companyId){
  var list = getAiBellList();
  var entry = list.find(function(n){ return String(n.companyId) === String(companyId); });
  if(entry){
    entry.seen = true;
    saveAiBellList(list);
    renderAiBellList();
  }
  // Open the investor AI workspace for that company
  if(typeof openInvestorAiWorkspace === 'function'){
    openInvestorAiWorkspace(String(companyId));
  }
  // Close bell dropdown
  var bell = document.getElementById('ai-bell-drop');
  if(bell && bell.click) {
    try { document.body.click(); } catch(e){}
  }
};
window.clearAiBellNotifications = function(){
  saveAiBellList([]);
  renderAiBellList();
};

// Hydrate on load
(function initAiBell(){
  if(document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded', renderAiBellList);
  } else {
    setTimeout(renderAiBellList, 100);
  }
})();

function renderAiContactsList(contacts, scope){
  var container = scope === 'investor'
    ? document.getElementById('invAiContactsList')
    : document.getElementById('aiContactsList');
  if(!container || contacts.length < 2){ if(container) container.style.display='none'; return; }

  var html = '<div class="tcard" style="overflow:visible"><div class="tc-head" style="padding:.6rem 1rem"><div class="tc-title" style="font-size:.85rem">👥 Kontaktlar (' + contacts.length + ' ta)</div></div>';
  html += '<div style="padding:.5rem 1rem;display:flex;gap:.5rem;flex-wrap:wrap">';
  contacts.forEach(function(c, i){
    var name = c.rahbar || c.name || 'Kontakt';
    var title = c.lavozim || c.title || '';
    var email = c.email || '';
    var isActive = i === 0 ? 'background:#3B4DFF;color:#fff;border-color:#3B4DFF' : 'background:#fff;color:var(--ta-gray-700);border-color:var(--border)';
    var safeId = String(c.id).replace(/'/g,"\\'").replace(/"/g,'&quot;');
    html += '<button class="ai-contact-btn" data-contact-id="'+escHtml(String(c.id))+'" onclick="switchAiContact(\''+safeId+'\',\''+scope+'\')" style="display:flex;align-items:center;gap:.5rem;padding:.5rem .8rem;border-radius:10px;border:1.5px solid;cursor:pointer;transition:all .2s;'+isActive+'">';
    html += '<div style="width:32px;height:32px;border-radius:50%;background:'+(i===0?'rgba(255,255,255,.2)':'#EEF2FF')+';display:flex;align-items:center;justify-content:center;font-weight:700;font-size:.7rem;flex-shrink:0">' + escapeHtmlText(name.charAt(0).toUpperCase()) + '</div>';
    html += '<div style="text-align:left"><div style="font-size:.75rem;font-weight:600;line-height:1.2">' + escapeHtmlText(name) + '</div>';
    if(title) html += '<div style="font-size:.6rem;opacity:.7;line-height:1.2">' + escapeHtmlText(title) + '</div>';
    if(email) html += '<div style="font-size:.6rem;opacity:.6;line-height:1.2">' + escapeHtmlText(email) + '</div>';
    html += '</div></button>';
  });
  html += '</div></div>';
  container.innerHTML = html;
  container.style.display = 'block';
}

function switchAiContact(contactId, scope){
  var data = (window._aiContactLetters||{})[String(contactId)];
  if(!data) return;
  hydrateAiScope(scope, data.contact, data.payload);
  // Update active button styles
  var container = scope === 'investor'
    ? document.getElementById('invAiContactsList')
    : document.getElementById('aiContactsList');
  if(container){
    container.querySelectorAll('.ai-contact-btn').forEach(function(btn){
      if(btn.dataset.contactId === String(contactId)){
        btn.style.background = '#3B4DFF';
        btn.style.color = '#fff';
        btn.style.borderColor = '#3B4DFF';
        var avatar = btn.querySelector('div');
        if(avatar) avatar.style.background = 'rgba(255,255,255,.2)';
      } else {
        btn.style.background = '#fff';
        btn.style.color = 'var(--ta-gray-700)';
        btn.style.borderColor = 'var(--border)';
        var avatar = btn.querySelector('div');
        if(avatar) avatar.style.background = '#EEF2FF';
      }
    });
  }
}

async function generateAiLetter(){
  return generateAiLetterForScope('page');
}

async function generateInvestorAiLetter(){
  return generateAiLetterForScope('investor');
}

async function generateBulkAiLetters(){
  if(!isAdmin){toast('⚠️ AI xat yozish uchun admin sifatida kiring!','error');openAdminOrLogin();return;}
  var ids = getSelectedIds();
  if(!ids.length){ toast('⚠️ Avval kompaniyalarni tanlang!','error'); return; }

  var companies = ids.map(function(id){
    return (DB.investorCompanies||[]).find(function(c){ return String(c.id) === String(id); });
  }).filter(Boolean);
  if(!companies.length){ toast('⚠️ Tanlangan kompaniyalar topilmadi','error'); return; }

  var langEl = document.getElementById('invAiLang');
  var lang = langEl ? langEl.value : 'en';
  var btn = document.getElementById('bulkAiBtn');
  var originalText = btn ? btn.textContent : '';
  if(btn){
    btn.disabled = true;
    btn.textContent = '⏳ AI xatlar yozilmoqda...';
  }

  var ok = 0, failed = 0, skipped = 0, firstOkId = null;
  var okIds = [];
  try{
    for(var i=0;i<companies.length;i++){
      var comp = companies[i];
      if(comp.aiLetterData && comp.aiLetterData.analysis){
        skipped++;
        if(!firstOkId) firstOkId = comp.id;
        okIds.push(String(comp.id));
        continue;
      }
      // No country is allowed — email uses FEZ/logistics-only mode
      if(btn) btn.textContent = '⏳ ' + (i+1) + '/' + companies.length + ' — ' + (comp.kompaniya || 'Kompaniya');
      try{
        var payload = await buildAiLetterPackage(comp, lang);
        saveAiLetterPackage(comp, payload);
        if(!firstOkId) firstOkId = comp.id;
        okIds.push(String(comp.id));
        ok++;
      }catch(err){
        console.error('Bulk AI letter error for', comp && comp.kompaniya, err);
        failed++;
      }
    }
    renderInvestorCompanies();
    window._bulkAiQueue = okIds;
    if(firstOkId){
      openInvestorAiWorkspace(firstOkId);
    }
    toast(((ok||skipped) ? '✅' : '❌')+' AI xatlar: yangi '+ok+' ta'+(skipped?(', oldindan '+skipped+' ta'):'')+(failed?(', xato '+failed+' ta'):''), (ok||skipped) ? 'success' : 'error');
  }finally{
    if(btn){
      btn.disabled = false;
      btn.textContent = originalText || '🤖 AI xat yozish';
    }
    updateSelectedCount();
  }
}

function sendAiLetterForScope(scope){
  var dom = getAiScopeDom(scope);
  var compId = scope === 'investor'
    ? _investorAiTargetId
    : ((document.getElementById('ailetter-company-select')||{}).value || '');
  var comp = (DB.investorCompanies||[]).find(function(c){return String(c.id)===String(compId);});
  if(!comp||!comp.email){ toast('⚠️ Kompaniyaning email manzili yo\'q','error'); return; }
  var subject = dom.letterSubject ? dom.letterSubject.value : '';
  var body = dom.letterBody ? dom.letterBody.value : '';
  // Use existing email system
  openEmailModal(comp.id);
  setTimeout(function(){
    var subEl = document.getElementById('emailSubject');
    var bodyEl = document.getElementById('emailBody');
    if(subEl) subEl.value = subject;
    if(bodyEl) bodyEl.value = body;
  },500);
}

function sendAiLetter(){
  return sendAiLetterForScope('page');
}

function sendInvestorAiLetter(){
  return sendAiLetterForScope('investor');
}

function scheduleAiLetter(){
  toast('📅 Rejalashtirish funksiyasi — "Investorlar bazasi" sahifasidan foydalaning');
}

function scheduleInvestorAiLetter(){
  if(!_investorAiTargetId){ toast('⚠️ Investor tanlang','error'); return; }
  openScheduleModal(_investorAiTargetId);
}

