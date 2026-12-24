/* ═══════════════════════════════════════
   SAVDO: DAVLAT VA MINTAQA TANLASH
   Bitta davlat, butun mintaqa yoki bir nechta davlat tanlanadi.
   Bitta davlat kodi eski kod uchun yashirin input'da turadi;
   bir nechta bo'lsa u bo'sh, ro'yxat getTradeSelection() da.
═══════════════════════════════════════ */
var TRADE_CONTINENT_ORDER = ['Osiyo','Yevropa','Shimoliy Amerika','Markaziy Amerika','Janubiy Amerika','Afrika','Okeaniya'];
var TRADE_PICKERS = {
  country: { hidden:'trade-country', input:'trade-country-search', list:'trade-country-list', wrap:'trade-country-wrap', empty:'Sotuvchi davlat yoki mintaqa' },
  partner: { hidden:'trade-partner-country', input:'trade-partner-search', list:'trade-partner-list', wrap:'trade-partner-wrap', empty:'Xaridor davlat, shart emas' }
};
var TRADE_NAMES_SHOWN = 3;            // shungacha davlat nomma-nom yoziladi, ko'pi sanab ko'rsatiladi
var _tradeCountryAtOpen = '';
var _tradeSelection = { country: [], partner: [] };
var _tradeOpenGroups = { country: {}, partner: {} };
var _tradePickerQuery = { country: '', partner: '' };

// Mayda hududlar → qit'alar
function _tradeRegionToContinent(region){
  var s = String(region || '');
  if(s.indexOf('Yevropa') !== -1 || s === 'MDH') return 'Yevropa';
  if(s.indexOf('Osiyo') !== -1 || s === 'Yaqin Sharq') return 'Osiyo';
  if(s === 'J. Amerika') return 'Janubiy Amerika';
  if(s === 'M. Amerika' || s === 'Karib') return 'Markaziy Amerika';
  if(s.indexOf('Afrika') !== -1) return 'Afrika';
  return s;
}

function getTradeSelection(side){ return _tradeSelection[side].slice(); }

function getTradeContinents(){
  var groups = {};
  TRADE_COUNTRIES.forEach(function(c){
    var name = _tradeRegionToContinent(c.g);
    groups[name] = (groups[name] || []).concat(c.c);
  });
  return groups;
}

/* "Xitoy", "Xitoy, Turkiya", "Osiyo (44 davlat)", "Osiyo: 43 ta davlat" */
function describeTradeSelection(side){
  var codes = _tradeSelection[side];
  if(!codes.length) return '';
  if(codes.length <= TRADE_NAMES_SHOWN) return codes.map(_getTradeCountryNameByCode).join(', ');
  var continents = getTradeContinents();
  var touched = Object.keys(continents).filter(function(name){
    return continents[name].some(function(code){ return codes.indexOf(code) !== -1; });
  });
  var isWhole = touched.every(function(name){
    return continents[name].every(function(code){ return codes.indexOf(code) !== -1; });
  });
  if(touched.length > 2) return codes.length + ' ta davlat';
  return touched.join(', ') + (isWhole ? ' (' + codes.length + ' davlat)' : ': ' + codes.length + ' ta davlat');
}

function setTradeSelection(side, codes){
  _tradeSelection = Object.assign({}, _tradeSelection, { [side]: codes.slice() });
  refreshTradePicker(side);
  _updateTradeFlowVisibility();
}

function refreshTradePicker(side){
  var p = TRADE_PICKERS[side], codes = _tradeSelection[side], name = describeTradeSelection(side);
  var hidden = document.getElementById(p.hidden), input = document.getElementById(p.input);
  if(hidden) hidden.value = codes.length === 1 ? codes[0] : '';
  if(input){ input.value = name; input.placeholder = p.empty; }
  var clear = document.getElementById('trade-partner-clear');
  if(side === 'partner' && clear) clear.style.display = codes.length ? 'inline-flex' : 'none';
}

function openTradePicker(side, query){
  closeTradePicker(side === 'country' ? 'partner' : 'country');
  _tradePickerQuery[side] = query || '';
  if(side === 'country') _tradeCountryAtOpen = _tradeSelection.country.join();
  document.getElementById(TRADE_PICKERS[side].list).style.display = 'block';
  document.getElementById(TRADE_PICKERS[side].wrap).classList.add('is-open');
  renderTradePicker(side);
  var search = document.querySelector('#' + TRADE_PICKERS[side].list + ' .tp-search');
  if(search){ search.focus(); search.setSelectionRange(search.value.length, search.value.length); }
}

function closeTradePicker(side){
  var list = document.getElementById(TRADE_PICKERS[side].list);
  if(!list || list.style.display === 'none') return;
  list.style.display = 'none';
  document.getElementById(TRADE_PICKERS[side].wrap).classList.remove('is-open');
  // Eski kod bitta davlat almashganini bilishi kerak
  if(side === 'country' && _tradeSelection.country.length === 1 && _tradeSelection.country.join() !== _tradeCountryAtOpen) onTradeCountryChange();
}

function renderTradePicker(side){
  var list = document.getElementById(TRADE_PICKERS[side].list);
  if(!list) return;
  if(!list.querySelector('.tp-search')) buildTradePickerShell(side, list);
  var search = list.querySelector('.tp-search');
  if(search.value !== _tradePickerQuery[side]) search.value = _tradePickerQuery[side];

  var q = _tradePickerQuery[side].toLowerCase().trim(), groups = {};
  TRADE_COUNTRIES.forEach(function(c){
    var name = c.n.slice(c.n.indexOf(' ') + 1), continent = _tradeRegionToContinent(c.g);
    var isMatch = !q || [name, c.g, continent, c.c].some(function(t){ return t.toLowerCase().indexOf(q) !== -1; });
    if(isMatch) groups[continent] = (groups[continent] || []).concat({ code: c.c, name: name });
  });
  var names = TRADE_CONTINENT_ORDER.filter(function(n){ return groups[n]; });
  list.querySelector('.tp-groups').innerHTML = names.length
    ? names.map(function(n){ return tradeGroupHtml(side, n, groups[n], !!q); }).join('')
    : '<p class="tp-empty">Topilmadi</p>';
  // "Qisman tanlangan" holati faqat JS orqali beriladi
  list.querySelectorAll('.tp-check[data-partial="1"]').forEach(function(box){ box.indeterminate = true; });
  var count = _tradeSelection[side].length;
  list.querySelector('.tp-done').textContent = count ? 'Tayyor (' + count + ')' : 'Yopish';
  list.querySelector('.tp-picked').innerHTML = tradePickedHtml(side);
}

/* Tanlanganlar tepada turadi: bosilsa ro'yxatdan chiqadi */
function tradePickedHtml(side){
  var codes = _tradeSelection[side];
  if(!codes.length) return '<p>Bir yoki bir nechta davlatni belgilang</p>';
  var chips = codes.length > 12 ? '<p>' + escHtml(describeTradeSelection(side)) + '</p>' : codes.map(function(code){
    var name = escHtml(_getTradeCountryNameByCode(code));
    return '<button type="button" class="tp-chip" aria-pressed="true" data-code="' + code + '" aria-label="' + name + ', olib tashlash">' + name + ' ×</button>';
  }).join('');
  return chips + '<button type="button" class="tp-clear">Tozalash</button>';
}

function tradeGroupHtml(side, name, countries, isSearch){
  var all = getTradeContinents()[name], selected = _tradeSelection[side];
  var picked = all.filter(function(code){ return selected.indexOf(code) !== -1; }).length;
  var isOpen = isSearch || !!_tradeOpenGroups[side][name];
  var chips = countries.map(function(c){
    var isOn = selected.indexOf(c.code) !== -1;
    return '<button type="button" class="tp-chip" aria-pressed="' + isOn + '" data-code="' + c.code + '">' + escHtml(c.name) + '</button>';
  }).join('');
  return '<section class="tp-group"><header>' +
    '<label><input type="checkbox" class="tp-check" data-group="' + escHtml(name) + '"' + (picked === all.length ? ' checked' : '') +
      (picked && picked < all.length ? ' data-partial="1"' : '') + '>' + escHtml(name) + '</label>' +
    '<button type="button" class="tp-toggle" data-toggle="' + escHtml(name) + '" aria-expanded="' + isOpen + '"><b>' + picked + '/' + all.length + '</b><span aria-hidden="true">›</span></button>' +
    '</header>' + (isOpen ? '<div class="tp-chips">' + chips + '</div>' : '') + '</section>';
}

function buildTradePickerShell(side, list){
  list.classList.add('tp-list');
  list.innerHTML = '<div class="tp-head"><input class="tp-search form-input" type="text" autocomplete="off" placeholder="Davlat yoki mintaqa qidirish..." aria-label="Davlat yoki mintaqa qidirish">' +
    '<button type="button" class="btn btn-blue btn-sm tp-done">Yopish</button><div class="tp-picked"></div></div><div class="tp-groups"></div>';
  list.querySelector('.tp-search').addEventListener('input', function(e){ _tradePickerQuery[side] = e.target.value; renderTradePicker(side); });
  list.querySelector('.tp-done').addEventListener('click', function(){ closeTradePicker(side); });
  list.addEventListener('change', function(e){
    if(e.target.matches('.tp-check')) toggleTradeRegion(side, e.target.getAttribute('data-group'), e.target.checked);
  });
  list.addEventListener('click', function(e){
    var chip = e.target.closest('.tp-chip'), toggle = e.target.closest('.tp-toggle');
    if(chip) pickTradeCountry(side, chip.getAttribute('data-code'));
    if(e.target.closest('.tp-clear')){ setTradeSelection(side, []); renderTradePicker(side); }
    if(toggle){
      var name = toggle.getAttribute('data-toggle');
      _tradeOpenGroups[side][name] = !_tradeOpenGroups[side][name];
      renderTradePicker(side);
    }
  });
}

function toggleTradeRegion(side, name, isOn){
  var codes = getTradeContinents()[name] || [];
  var rest = _tradeSelection[side].filter(function(code){ return codes.indexOf(code) === -1; });
  setTradeSelection(side, isOn ? rest.concat(codes) : rest);
  renderTradePicker(side);
}

/* Har bosishda davlat qo'shiladi yoki chiqariladi; oyna "Tayyor" bosilguncha ochiq turadi */
function pickTradeCountry(side, code){
  var current = _tradeSelection[side], isOn = current.indexOf(code) !== -1;
  setTradeSelection(side, isOn ? current.filter(function(c){ return c !== code; }) : current.concat(code));
  renderTradePicker(side);
}

/* ── Eski nomlar: boshqa joylar shu funksiyalarni chaqiradi ── */
function showTradeCountries(){ openTradePicker('country'); }
function showTradePartnerCountries(){ openTradePicker('partner'); }
function setTradeCountrySelection(code){ setTradeSelection('country', code ? [String(code)] : []); closeTradePicker('country'); }
function selectTradePartnerCountry(code){ setTradeSelection('partner', code ? [String(code)] : []); closeTradePicker('partner'); }
function clearTradePartnerCountry(){ setTradeSelection('partner', []); closeTradePicker('partner'); }

function swapTradeCountries(){
  var exporters = getTradeSelection('country'), importers = getTradeSelection('partner');
  if(!exporters.length && !importers.length){ toast('Avval davlat tanlang', 'error'); return; }
  setTradeSelection('country', importers);
  setTradeSelection('partner', exporters);
  toast('🔄 Davlatlar almashtirildi', 'info');
}

// Eksportyor ham, importyor ham tanlansa yo'nalish aniq: eksport
function _updateTradeFlowVisibility(){
  var group = document.getElementById('trade-flow-group'), select = document.getElementById('trade-flow');
  if(!group || !select) return;
  var isPair = _tradeSelection.country.length > 0 && _tradeSelection.partner.length > 0;
  // Faqat xaridor tanlansa ham yo'nalish aniq: u sotib olgan mahsulotlar
  group.style.display = _tradeSelection.partner.length ? 'none' : '';
  if(isPair) select.value = 'X';
  document.getElementById('tradeSummary').innerHTML = describeTradeSearch();
}

/* Qidiruv nimani ko'rsatishini oddiy gap bilan aytadi */
function describeTradeSearch(){
  var seller = escHtml(describeTradeSelection('country')), buyer = escHtml(describeTradeSelection('partner'));
  var year = document.getElementById('trade-year').value + '-yil';
  if(!seller && !buyer) return 'Kamida bitta davlat tanlang.';
  if(seller && buyer) return 'Chiqadi: <b>' + seller + '</b> sotgan, <b>' + buyer + '</b> sotib olgan mahsulotlar, ' + year + '.';
  var isSold = seller && document.getElementById('trade-flow').value === 'X';
  return 'Chiqadi: <b>' + (seller || buyer) + '</b> boshqa davlatlar' + (isSold ? 'ga sotgan' : 'dan sotib olgan') + ' mahsulotlar, ' + year + '.';
}

document.addEventListener('click', function(e){
  Object.keys(TRADE_PICKERS).forEach(function(side){
    var wrap = document.getElementById(TRADE_PICKERS[side].wrap);
    // Ro'yxat qayta chizilganda bosilgan element DOM'dan chiqib ketadi — uni "tashqarida" deb hisoblamaymiz
    if(wrap && e.target.isConnected && !wrap.contains(e.target)) closeTradePicker(side);
  });
});
document.addEventListener('keydown', function(e){
  if(e.key === 'Escape') Object.keys(TRADE_PICKERS).forEach(closeTradePicker);
});
['trade-year', 'trade-flow'].forEach(function(id){ document.getElementById(id).addEventListener('change', _updateTradeFlowVisibility); });
Object.keys(TRADE_PICKERS).forEach(refreshTradePicker);
_updateTradeFlowVisibility();
