/* ═══════════════════════════════════════
   GLOBUS XARITASI — globus bosilganda u butun ekranga yoyilib
   yassi xaritaga aylanadi. globe.js dan keyin ulanadi.
═══════════════════════════════════════ */
(function(){
  'use strict';
  if(!window.GlobeKit) return;

  var kit = window.GlobeKit;
  var OPEN_MS = 1100, CLOSE_MS = 450;
  var CENTER_LON = 10;
  var LAT_TOP = 80, LAT_BOTTOM = -56;
  var MAP_RATIO = 2.1;
  var MIN_MAP_WIDTH = 860;
  // Globus ro'yxatida yo'q davlatlarning o'zbekcha nomi
  var UZ_NAMES = { UZ:'Oʻzbekiston', SE:'Shvetsiya', BE:'Belgiya', GR:'Gretsiya', DZ:'Jazoir', MX:'Meksika', PE:'Peru', PH:'Filippin', ID:'Indoneziya', TN:'Tunis', TH:'Tailand', FI:'Finlandiya', DK:'Daniya', NO:'Norvegiya', RO:'Ruminiya', BG:'Bolgariya', HU:'Vengriya', UA:'Ukraina', KG:'Qirgʻiziston', TM:'Turkmaniston', BD:'Bangladesh' };
  var state = null;

  var flatLand = kit.land.map(function(v){
    return { v: v, lat: Math.asin(v[1]) * 180 / Math.PI, lon: Math.atan2(v[0], v[2]) * 180 / Math.PI };
  });

  function createDialog(){
    var el = document.createElement('dialog');
    el.className = 'globe-map';
    el.setAttribute('aria-labelledby', 'globeMapTitle');
    el.innerHTML =
      '<header><div><h2 id="globeMapTitle">Kompaniyalar xaritasi</h2><p class="globe-map-meta"></p></div>' +
      '<button type="button" class="btn btn-ghost">Yopish</button></header>' +
      '<div class="globe-map-scroll"><div class="globe-map-stage"><canvas></canvas><div class="globe-map-marks"></div></div></div>';
    document.body.appendChild(el);
    el.querySelector('header button').addEventListener('click', closeMap);
    el.addEventListener('cancel', function(e){ e.preventDefault(); closeMap(); });
    el.querySelector('.globe-map-marks').addEventListener('click', function(e){
      var mark = e.target.closest('button[data-code]');
      if(mark) selectCountry(mark.getAttribute('data-code'));
    });
    window.addEventListener('resize', function(){ if(state && state.isOpen) layout(); });
    return el;
  }
  var dialog = createDialog();
  var canvas = dialog.querySelector('canvas');
  var ctx = canvas.getContext('2d');
  var marks = dialog.querySelector('.globe-map-marks');
  var scroller = dialog.querySelector('.globe-map-scroll');

  function readCountries(){
    var all = window._icAllCountries || {};
    var list = Object.keys(all).map(function(code){ return all[code]; }).filter(function(c){
      return c.count > 0 && typeof c.lat === 'number' && typeof c.lon === 'number';
    }).map(function(c){
      var known = kit.countries.filter(function(k){ return k[3].test(c.name); })[0];
      return { code: c.code, name: UZ_NAMES[c.code] || (known ? known[0] : c.name), count: c.count, lat: c.lat, lon: c.lon };
    });
    return list.sort(function(a, b){ return b.count - a.count; });
  }

  function flatPoint(lon, lat){
    var m = state.map, turned = ((lon - CENTER_LON + 540) % 360) - 180;
    return { x: m.x + (turned + 180) / 360 * m.w, y: m.y + (LAT_TOP - lat) / (LAT_TOP - LAT_BOTTOM) * m.h };
  }

  function layout(){
    var viewW = scroller.clientWidth, viewH = scroller.clientHeight;
    var stageW = Math.max(viewW, MIN_MAP_WIDTH);
    var w = Math.min(stageW - 40, (viewH - 40) * MAP_RATIO), h = w / MAP_RATIO;
    if(w < MIN_MAP_WIDTH - 40){ w = MIN_MAP_WIDTH - 40; h = w / MAP_RATIO; }
    var stageH = Math.max(viewH, h + 40);
    state.size = { w: stageW, h: stageH };
    state.map = { x: (stageW - w) / 2, y: (stageH - h) / 2, w: w, h: h };
    canvas.parentNode.style.width = stageW + 'px';
    canvas.parentNode.style.height = stageH + 'px';
    var ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(stageW * ratio); canvas.height = Math.round(stageH * ratio);
    state.ratio = ratio; state.landImage = null;
    if(state.isSettled) state.frame = requestAnimationFrame(frame);
    placeMarks();
  }

  /* Katta davlatlar avval joylashadi; sig'magan nomlar kichik nuqta bo'lib qoladi */
  function placeMarks(){
    var measure = document.createElement('canvas').getContext('2d');
    measure.font = "600 13.5px 'Onest',sans-serif";
    var home = flatPoint(kit.navoi[0], kit.navoi[1]);
    var taken = [{ x: home.x - 44, y: home.y - 41, w: 88, h: 50 }];
    var points = state.countries.map(function(c){ return flatPoint(c.lon, c.lat); });
    points.forEach(function(p){ taken.push({ x: p.x - 5, y: p.y - 5, w: 10, h: 10 }); });
    marks.textContent = '';
    state.countries.forEach(function(c, i){
      var width = measure.measureText(c.name + ' ' + c.count).width + 26, height = 26;
      var box = findNearbyBox(points[i], width, height, taken);
      if(box) taken.push(box);
      marks.appendChild(createMark(c, points[i], box));
    });
    var navoi = document.createElement('span');
    navoi.className = 'globe-map-navoi'; navoi.textContent = 'Navoiy';
    navoi.style.left = home.x + 'px'; navoi.style.top = home.y + 'px';
    marks.appendChild(navoi);
  }

  /* Yonida joy bo'lmasa, nom biroz pastroq yoki teparoqda turadi */
  function findNearbyBox(point, width, height, taken){
    var shifts = [0, 20, -20, 38, -38];
    for(var i = 0; i < shifts.length; i++){
      var box = kit.findLabelBox({ x: point.x, y: point.y + shifts[i] }, width, height, taken, state.size.w, undefined, state.size.h);
      if(box) return box;
    }
    return null;
  }

  function createMark(country, point, box){
    var mark = document.createElement('button');
    mark.type = 'button';
    mark.className = box ? 'globe-map-mark' : 'globe-map-mark is-dot';
    mark.title = country.name + ' — ' + country.count + ' ta kompaniya';
    mark.setAttribute('aria-label', mark.title);
    mark.setAttribute('data-code', country.code);
    mark.style.left = (box ? box.x : point.x) + 'px';
    mark.style.top = (box ? box.y : point.y) + 'px';
    if(!box) return mark;
    mark.style.width = box.w + 'px'; mark.style.height = box.h + 'px';
    mark.textContent = country.name + ' ';
    var count = document.createElement('b');
    count.textContent = country.count;
    mark.appendChild(count);
    return mark;
  }

  function ease(t){ return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  function drawSphere(fade){
    if(fade <= 0) return;
    var s = state.sphere, g = ctx.createRadialGradient(s.x - s.r * .35, s.y - s.r * .4, s.r * .1, s.x, s.y, s.r);
    g.addColorStop(0, 'rgba(255,255,255,.96)'); g.addColorStop(.75, 'rgba(224,235,255,.85)'); g.addColorStop(1, 'rgba(172,194,255,.8)');
    ctx.globalAlpha = fade; ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
  }

  function drawLand(target, k){
    var s = state.sphere, dot = Math.max(1.1, state.map.w * .00165), startDot = s.r / 320;
    flatLand.forEach(function(p){
      if(p.lat < LAT_BOTTOM && k > .98) return;
      var from = kit.rotate(p.v, s.rotation), to = flatPoint(p.lon, p.lat);
      var startAlpha = from.depth < 0 ? 0 : .25 + from.depth * .75;
      var endAlpha = p.lat < LAT_BOTTOM ? 0 : .85;
      var x = (s.x + from.x * s.r) * (1 - k) + to.x * k, y = (s.y + from.y * s.r) * (1 - k) + to.y * k;
      target.fillStyle = 'hsla(' + (212 + (to.x / state.size.w) * 40) + ',88%,60%,' + (startAlpha * (1 - k) + endAlpha * k) + ')';
      target.beginPath(); target.arc(x, y, startDot * (1 - k) + dot * k, 0, Math.PI * 2); target.fill();
    });
  }

  /* Yoyilgandan keyin quruqlik o'zgarmaydi — bir marta chizib, rasm sifatida qayta ishlatamiz */
  function landImage(){
    if(state.landImage) return state.landImage;
    var image = document.createElement('canvas');
    image.width = canvas.width; image.height = canvas.height;
    var target = image.getContext('2d');
    target.setTransform(state.ratio, 0, 0, state.ratio, 0, 0);
    drawLand(target, 1);
    state.landImage = image;
    return image;
  }

  function drawArcs(time, alpha){
    var home = flatPoint(kit.navoi[0], kit.navoi[1]);
    ctx.lineCap = 'round'; ctx.globalAlpha = alpha;
    state.countries.forEach(function(c, i){
      var a = flatPoint(c.lon, c.lat), lift = Math.min(130, Math.hypot(home.x - a.x, home.y - a.y) * .28);
      var mid = { x: (a.x + home.x) / 2, y: (a.y + home.y) / 2 - lift };
      ctx.setLineDash([]); ctx.strokeStyle = 'rgba(59,77,255,.22)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(mid.x, mid.y, home.x, home.y); ctx.stroke();
      if(!kit.isStill){
        ctx.setLineDash([26, 900]); ctx.lineDashOffset = -((time / 5 + i * 140) % 926);
        ctx.strokeStyle = '#3B4DFF'; ctx.lineWidth = 2.6; ctx.stroke();
      }
      ctx.setLineDash([]); ctx.fillStyle = '#1B2559';
      ctx.beginPath(); ctx.arc(a.x, a.y, 3.5, 0, Math.PI * 2); ctx.fill();
    });
    ctx.fillStyle = '#FF6F9E'; ctx.beginPath(); ctx.arc(home.x, home.y, 7, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }

  function frame(time){
    if(!state) return;
    if(!state.startedAt) state.startedAt = time;
    var t = Math.min(1, (time - state.startedAt) / (state.isOpen ? OPEN_MS : CLOSE_MS));
    var k = ease(state.isOpen ? t : 1 - t);
    ctx.setTransform(state.ratio, 0, 0, state.ratio, 0, 0);
    ctx.clearRect(0, 0, state.size.w, state.size.h);
    if(k >= 1) ctx.drawImage(landImage(), 0, 0, state.size.w, state.size.h);
    else { drawSphere(1 - k * 1.6); drawLand(ctx, k); }
    if(k > .8) drawArcs(time, (k - .8) / .2);
    dialog.classList.toggle('is-flat', state.isOpen && t >= 1);
    if(!state.isOpen && t >= 1){ finishClose(); return; }
    // Harakat yo'q bo'lsa qayta chizishning hojati yo'q
    state.isSettled = kit.isStill && state.isOpen && t >= 1;
    if(!state.isSettled) state.frame = requestAnimationFrame(frame);
  }

  function openMap(source, rotation){
    if(state) return;
    var rect = source.getBoundingClientRect(), countries = readCountries();
    state = { isOpen: true, countries: countries, startedAt: 0, afterClose: null };
    var total = window._icStats ? window._icStats.jami : 0;
    dialog.querySelector('.globe-map-meta').textContent = countries.length
      ? countries.length + ' ta davlat' + (total ? ', bazada ' + total + ' ta kompaniya' : '') + '. Davlatni bossangiz, uning kompaniyalari ochiladi.'
      : 'Davlati ko\'rsatilgan kompaniyalar hali yo\'q.';
    dialog.showModal();
    document.documentElement.style.overflow = 'hidden';
    layout();
    var home = flatPoint(kit.navoi[0], kit.navoi[1]);
    scroller.scrollLeft = home.x - scroller.clientWidth / 2;
    var area = scroller.getBoundingClientRect();
    state.sphere = {
      x: rect.left + rect.width / 2 - area.left + scroller.scrollLeft,
      y: rect.top + rect.height / 2 - area.top + scroller.scrollTop,
      r: rect.width * kit.radius, rotation: rotation
    };
    state.frame = requestAnimationFrame(frame);
  }

  function closeMap(){
    if(!state || !state.isOpen) return;
    state.isOpen = false; state.startedAt = 0;
    if(state.isSettled) state.frame = requestAnimationFrame(frame);
    dialog.classList.remove('is-flat');
  }

  function finishClose(){
    var afterClose = state.afterClose;
    state = null;
    dialog.close();
    document.documentElement.style.overflow = '';
    if(afterClose) afterClose();
  }

  function selectCountry(code){
    if(!state || !state.isOpen || !code) return;
    state.afterClose = function(){
      if(currentPage !== 'investor') showPage('investor');
      // showPage keyingi kadrda ishlaydi — ro'yxat shundan keyin saralanadi
      setTimeout(function(){
        window._investorGeoStateStats = window._icAllCountries;
        _showInvestorGeoCountryPanel(code);
      }, 200);
    };
    closeMap();
  }

  window.openGlobeMap = openMap;
})();
