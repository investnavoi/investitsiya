/* ═══════════════════════════════════════
   SILLIQ O'TISH: tugma almashganda rangi eskisidan yangisiga sirg'alib boradi,
   ostidagi mazmun mayin almashadi. Tugmalar qayta chizilsa ham ishlaydi:
   bosishdan oldingi o'rni eslab qolinadi, keyin yangisi bilan solishtiriladi.
═══════════════════════════════════════ */
(function(){
  'use strict';
  var GLIDE_MS = 380, CONTENT_MS = 340, MAX_WAIT_FRAMES = 20;
  var EASE = 'cubic-bezier(.22,.8,.24,1)';
  // Ish oynasida ro'yxat bo'limga bog'liq: bo'lim almashsa, faqat bo'lim tugmasi harakatlanadi
  var GROUPS = [
    { host: '#topNav', active: 'button.on', content: '.page.active > div' },
    { host: '#crm-tabs', active: '.crm-tab.active', content: '.crm-section' },
    { host: '#workHost .wk-tabs', active: '[aria-pressed="true"]', content: '#workHost .wk-stage, #workHost .wk-empty' },
    { host: '#workHost .wk-items', active: '[aria-current="true"]', content: '#workHost .wk-detail', parent: '#workHost .wk-tabs' },
    { host: '#workHost .wk-people', active: '[aria-pressed="true"]', content: '#workHost .wk-detail > :not(h1,.wk-lead,.wk-people)', parent: '#workHost .wk-items' },
    { host: '.rs-periods', active: '[aria-pressed="true"]', content: '.rs-nums' },
    { host: '#intl-region-tabs', active: '.active', content: '#intl-forums-grid' },
    { host: '#tradeSubTabs', active: '.active', content: '#tradeTableCard .tscroll' },
    { host: '#tradeRegionViews', active: '[aria-pressed="true"]', content: '#tradeTableCard, #tradeChartCard' }
  ];
  // Windows'da animatsiya o'chirilgan bo'lsa ham rang sirg'aladi, faqat mazmun siljimay, asta ko'rinadi
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  function isShown(el){ return !!el && el.getClientRects().length > 0; }

  /* Tugma qayta chizilsa ham o'zgarmaydigan belgisi */
  function keyOf(button){ return button.id + '|' + JSON.stringify(button.dataset) + '|' + (button.getAttribute('onclick') || ''); }

  function read(group){
    var host = document.querySelector(group.host), button = host && host.querySelector(group.active);
    if(!isShown(button)) return null;
    var a = button.getBoundingClientRect(), b = host.getBoundingClientRect();
    return { host: host, button: button, key: keyOf(button), x: a.left - b.left + host.scrollLeft, y: a.top - b.top + host.scrollTop, w: a.width, h: a.height };
  }

  function glide(from, to){
    var button = to.button;
    button.classList.add('glide-still'); // rang o'zgarishi yarmida emas, oxirgi rang o'qilsin
    var style = getComputedStyle(button), ink = style.color;
    var fill = style.backgroundImage === 'none' ? style.backgroundColor : style.backgroundImage;
    button.style.setProperty('--glide-fill', fill);
    button.classList.add('glide-to');
    var move = button.animate([
      { transform: 'translate(' + (from.x - to.x) + 'px,' + (from.y - to.y) + 'px) scale(' + from.w / to.w + ',' + from.h / to.h + ')' },
      { transform: 'none' }
    ], { duration: GLIDE_MS, easing: EASE, pseudoElement: '::before' });
    // Yozuv oqarishi rang yetib kelishi bilan birga bo'ladi
    var idle = Array.from(to.host.querySelectorAll('button')).filter(function(b){ return b !== button; }).pop();
    if(idle) button.animate([{ color: getComputedStyle(idle).color }, { color: ink, offset: .6 }, { color: ink }], { duration: GLIDE_MS });
    function finish(){
      button.classList.remove('glide-to');
      requestAnimationFrame(function(){ requestAnimationFrame(function(){ button.classList.remove('glide-still'); }); });
    }
    move.finished.then(finish, finish);
  }

  function reveal(selector){
    document.querySelectorAll(selector).forEach(function(el){
      if(isShown(el)) el.animate(reduced.matches ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: CONTENT_MS, easing: EASE });
    });
  }

  function compare(before, framesLeft){
    var moved = GROUPS.map(function(group, i){
      var after = before[i] && read(group);
      return after && after.key !== before[i].key ? { group: group, from: before[i], to: after } : null;
    }).filter(Boolean);
    if(!moved.length){
      if(framesLeft > 0) requestAnimationFrame(function(){ compare(before, framesLeft - 1); });
      return;
    }
    var hosts = moved.map(function(m){ return m.group.host; });
    moved.filter(function(m){ return hosts.indexOf(m.group.parent) === -1; }).forEach(function(m){
      glide(m.from, m.to);
      reveal(m.group.content);
    });
  }

  document.addEventListener('click', function(){
    var before = GROUPS.map(read);
    if(before.some(Boolean)) requestAnimationFrame(function(){ compare(before, MAX_WAIT_FRAMES); });
  }, true);
})();
