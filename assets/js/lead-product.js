/* ═══════════════════════════════════════
   LEAD OYNASI: mahsulot tanlash — "Mahsulotni tanlang" ro'yxatining o'zi (guruhlar bilan).
   Yozib qidirsa bo'ladi; ro'yxatda yo'q mahsulot yozilsa, shu nomning o'zi ishlatiladi.
═══════════════════════════════════════ */
(function(){
  'use strict';
  var wrap = document.getElementById('leadProductWrap');
  var hidden = wrap.querySelector('input[name="product"]'), display = wrap.querySelector('.custom-select-display'), list = wrap.querySelector('.custom-select-dropdown');

  function choose(value, label){
    hidden.value = value;
    display.textContent = label || 'Mahsulotni tanlang';
    display.classList.toggle('is-placeholder', !value);
    close();
    display.focus();
  }

  function close(){
    list.classList.remove('open');
    display.setAttribute('aria-expanded', 'false');
  }

  function open(){
    list.innerHTML = productDropdownHtml('leadProductFilter', 'filterLeadProducts', 'pickLeadProduct');
    list.querySelector('.csd-filter-wrap').insertAdjacentHTML('afterend', '<button type="button" class="ld-custom" hidden></button>');
    list.classList.add('open');
    display.setAttribute('aria-expanded', 'true');
    document.getElementById('leadProductFilter').focus();
  }

  /* AI uchun inglizcha nom va HS kod — aniqroq qidiradi */
  function pickById(id){
    var product = (DB.products || []).find(function(p){ return String(p.id) === String(id); });
    if(!product) return;
    var hs = product.hs_code ? String(product.hs_code) : '';
    choose((product.name_en || product.name_uz) + (hs ? ' (HS ' + hs + ')' : ''), formatBilingualProductName(product) + (hs ? ' (' + hs + ')' : ''));
  }

  function typedText(){ return document.getElementById('leadProductFilter').value.trim().slice(0, 120); }

  window.pickLeadProduct = function(el, id){ pickById(id); };
  window.filterLeadProducts = function(){
    var text = typedText(), custom = list.querySelector('.ld-custom');
    filterProductList(list, text);
    custom.hidden = !text;
    custom.textContent = '"' + text + '" nomi bilan qidirish';
  };

  display.addEventListener('click', function(){ if(list.classList.contains('open')) close(); else open(); });
  list.addEventListener('click', function(e){ if(e.target.closest('.ld-custom')) choose(typedText(), typedText()); });
  wrap.addEventListener('keydown', function(e){
    if(e.key === 'Escape' && list.classList.contains('open')){ close(); display.focus(); }
    if(e.key !== 'Enter' || e.target.id !== 'leadProductFilter') return;
    e.preventDefault(); // formani yubormasin
    var text = typedText();
    var matches = Array.from(list.querySelectorAll('.csd-item[data-pid]')).filter(function(item){ return item.offsetParent; });
    if(text && matches.length === 1) pickById(matches[0].dataset.pid);
    else if(text) choose(text, text);
  });
  document.addEventListener('click', function(e){ if(!wrap.contains(e.target)) close(); });
})();
