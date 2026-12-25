/* ═══════════════════════════════════════
   MAHSULOTLAR SAHIFASI KARTOCHKALARI — bosilganda nima ochiladi.
═══════════════════════════════════════ */
var MAIN_PRODUCT_SECTION = 'build'; // eng ko'p mahsulot shu bo'limda

function getNearMarkets(){ return FINDER_ALWAYS_TARGET_COUNTRIES.filter(function(c){ return c !== 'Uzbekistan'; }).map(uzCountryName); }

function toggleNearMarkets(){
  var box = document.getElementById('nearMarkets');
  box.hidden = !box.hidden;
  if(box.hidden) return;
  box.innerHTML = '<h3>Navoiydan eksport qilish qulay davlatlar</h3><ul>' + getNearMarkets().map(function(name){ return '<li>' + escHtml(name) + '</li>'; }).join('') + '</ul>';
}

function openProductCard(card){
  if(card === 'markets') return toggleNearMarkets();
  var area = document.getElementById('resursExpandArea');
  // resursSlideClick ochiq bo'limni yopadi, shuning uchun ochiq bo'lsa chaqirilmaydi
  if(card === 'products' && (area.style.display === 'none' || area.dataset.active !== MAIN_PRODUCT_SECTION)) resursSlideClick(MAIN_PRODUCT_SECTION);
  (card === 'products' ? area : document.getElementById('rawMaterialsCard')).scrollIntoView({ block: 'start', behavior: 'smooth' });
}
