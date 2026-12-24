/* ═══════════════════════════════════════
   MAHSULOT TANLASH — "Mahsulotni tanlang" ro'yxatining o'zi (guruhlar bilan).
   Yozib qidirsa bo'ladi; ro'yxatda yo'q mahsulot yozilsa, shu nomning o'zi ishlatiladi.
   Yangi kompaniya topish va prezentatsiya oynalarida ishlaydi.
═══════════════════════════════════════ */
/* prefix: har oynada boshqa bo'ladi. onPick(product yoki null, matn) tanlanganda chaqiriladi */
function mountProductPicker(wrapId, prefix, onPick){
  'use strict';
  var wrap = document.getElementById(wrapId);
  var hidden = wrap.querySelector('input[name="product"]'), display = wrap.querySelector('.custom-select-display'), list = wrap.querySelector('.custom-select-dropdown');

  function choose(value, label, picked){
    hidden.value = value;
    display.textContent = label || 'Mahsulotni tanlang';
    display.classList.toggle('is-placeholder', !value);
    close();
    display.focus();
    if(onPick) onPick(picked, value);
  }

  function close(){
    list.classList.remove('open');
    display.setAttribute('aria-expanded', 'false');
  }

  function open(){
    list.innerHTML = productDropdownHtml(prefix + 'Filter', prefix + 'FilterList', prefix + 'Pick');
    list.querySelector('.csd-filter-wrap').insertAdjacentHTML('afterend', '<button type="button" class="ld-custom" hidden></button>');
    list.classList.add('open');
    display.setAttribute('aria-expanded', 'true');
    document.getElementById(prefix + 'Filter').focus();
  }

  /* AI uchun inglizcha nom va HS kod — aniqroq qidiradi */
  function pickById(id){
    var product = (DB.products || []).find(function(p){ return String(p.id) === String(id); });
    if(!product) return;
    var hs = product.hs_code ? String(product.hs_code) : '';
    choose((product.name_en || product.name_uz) + (hs ? ' (HS ' + hs + ')' : ''), formatBilingualProductName(product) + (hs ? ' (' + hs + ')' : ''), product);
  }

  function typedText(){ return document.getElementById(prefix + 'Filter').value.trim().slice(0, 120); }

  window[prefix + 'Pick'] = function(el, id){ pickById(id); };
  window[prefix + 'FilterList'] = function(){
    var text = typedText(), custom = list.querySelector('.ld-custom');
    filterProductList(list, text);
    custom.hidden = !text;
    custom.textContent = '"' + text + '" nomi bilan davom etish';
  };

  display.addEventListener('click', function(){ if(list.classList.contains('open')) close(); else open(); });
  list.addEventListener('click', function(e){ if(e.target.closest('.ld-custom')) choose(typedText(), typedText()); });
  wrap.addEventListener('keydown', function(e){
    if(e.key === 'Escape' && list.classList.contains('open')){ close(); display.focus(); }
    if(e.key !== 'Enter' || e.target.id !== prefix + 'Filter') return;
    e.preventDefault(); // formani yubormasin
    var text = typedText();
    var matches = Array.from(list.querySelectorAll('.csd-item[data-pid]')).filter(function(item){ return item.offsetParent; });
    if(text && matches.length === 1) pickById(matches[0].dataset.pid);
    else if(text) choose(text, text);
  });
  document.addEventListener('click', function(e){ if(!wrap.contains(e.target)) close(); });
  return { pick: pickById };
}
mountProductPicker('leadProductWrap', 'leadProduct');
