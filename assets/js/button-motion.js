/* ═══════════════════════════════════════
   TUGMA HARAKATI: bosilganda botadi, qo'yib yuborilganda prujinadek qaytadi, bosilgan joydan to'lqin tarqaladi.
   Saytning hamma tugmasida ishlaydi, keyin chizilganlarida ham. Tugmaning o'ziga element qo'shilmaydi.
   Windows'da animatsiya o'chirilgan bo'lsa ham ishlaydi: harakat kichik va tugmaning ichida qoladi (egasi so'ragan).
   transform emas, scale ishlatiladi: tugmalarning o'z transform'i buzilmasin.
═══════════════════════════════════════ */
(function(){
  'use strict';
  var TARGETS = 'button, .btn, [role="button"], #navbarContent .nav-link, .dropdown-item, .top-brand, summary, .kpi-card[onclick], .kpi-card [onclick], .ta-metric[onclick], .resurs-slide';
  var PRESS_PX = 7, MIN_SCALE = .88, PRESS_MS = 110, SPRING_MS = 420, RIPPLE_MS = 560;
  var pressed = null;

  function findTarget(e){
    var el = e.target.closest && e.target.closest(TARGETS);
    return el && !el.disabled && el.getAttribute('aria-disabled') !== 'true' && el.nodeName !== 'CANVAS' ? el : null;
  }

  /* Katta tugma ham, kichigi ham bir xil masofaga botsin */
  function pressScale(width){ return Math.max(MIN_SCALE, 1 - PRESS_PX / Math.max(width, 1)); }

  function press(el){
    var scale = pressScale(el.getBoundingClientRect().width);
    pressed = { el: el, scale: scale, motion: el.animate({ scale: [1, scale] }, { duration: PRESS_MS, easing: 'ease-out', fill: 'forwards' }) };
  }

  function spring(el, scale){
    var over = 1 + (1 - scale) * .6;
    el.animate({ scale: [scale, over, 1 - (1 - scale) * .2, 1] }, { duration: SPRING_MS, easing: 'ease-out' });
  }

  function release(){
    if(!pressed) return;
    var last = pressed;
    pressed = null;
    spring(last.el, last.scale);
    last.motion.cancel();
  }

  /* To'lqin alohida qatlamda: tugma bosilishi bilan qayta chizilsa ham oxirigacha ko'rinadi */
  function ripple(el, x, y){
    var box = el.getBoundingClientRect(), style = getComputedStyle(el), layer = document.createElement('div'), wave = document.createElement('i');
    var reach = Math.hypot(Math.max(x - box.left, box.right - x), Math.max(y - box.top, box.bottom - y));
    layer.className = 'tap-layer';
    layer.style.cssText = 'left:' + box.left + 'px;top:' + box.top + 'px;width:' + box.width + 'px;height:' + box.height + 'px;border-radius:' + style.borderRadius + ';scale:' + pressScale(box.width);
    wave.style.cssText = 'left:' + (x - box.left - reach) + 'px;top:' + (y - box.top - reach) + 'px;width:' + reach * 2 + 'px;height:' + reach * 2 + 'px;background:' + style.color;
    layer.appendChild(wave);
    document.body.appendChild(layer);
    wave.animate([{ transform: 'scale(.1)', opacity: .32 }, { opacity: .2, offset: .5 }, { transform: 'scale(1)', opacity: 0 }], { duration: RIPPLE_MS, easing: 'cubic-bezier(.2,.7,.3,1)' });
    setTimeout(function(){ layer.remove(); }, RIPPLE_MS + 50);
  }

  document.addEventListener('pointerdown', function(e){
    var el = e.button === 0 && findTarget(e);
    if(!el) return;
    release();
    press(el);
    ripple(el, e.clientX, e.clientY);
  }, true);
  ['pointerup', 'pointercancel', 'dragstart'].forEach(function(name){ document.addEventListener(name, release, true); });

  // Sahifa siljisa, to'lqin eski joyida osilib qolmasin
  window.addEventListener('scroll', function(){ document.querySelectorAll('.tap-layer').forEach(function(layer){ layer.remove(); }); }, { passive: true });

  // Klaviaturadan (Enter, bo'sh joy) bosilganda ham sezilsin
  document.addEventListener('click', function(e){
    var el = e.detail === 0 && e.isTrusted && findTarget(e);
    if(!el) return;
    var box = el.getBoundingClientRect();
    spring(el, pressScale(box.width));
    ripple(el, box.left + box.width / 2, box.top + box.height / 2);
  }, true);
})();
