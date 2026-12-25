/* ═══════════════════════════════════════
   GLOBUS — investorlar kelgan davlatlardan Navoiyga nurlar.
   Kutubxonasiz, oddiy canvas. Faqat ko'rinib turganda chiziladi.
═══════════════════════════════════════ */
(function(){
  'use strict';

  var POINT_COUNT = 15000;
  // Fibonacci sferasidagi qaysi nuqtalar quruqlikka tushishi (bit xarita)
  var LAND_BITS = 'AAAAAAAAABAAQkJIAAhJIQsgJIQEhIAUEBICAkrAAJkKAAcgYAAMmJEjM3AADszYgZgxEkNiZsjMmolpefFt7rXNp7zXVv/+yttf+ztfe+Xt9++Vtbv2Vv732tv5fztvf+Wt/PWVt/P2Vtbu21l5eytn9++trJ2Vs/I3VsbOz0h5OSsrZe6kjIyRknJ3UmbOzEm5OyMrZ+ak7JyRkzNzQn7OzemZOSEmZ6bE7JyZkzNzQm7OzemxKTE35+bk/Jyb03NTQm7PzenxOTU35+bk3Jybk3Nzek7Ozck5OTU35ebUnJyb03Nyam5Ozek5OTW35ebUnJya03Nyak7Kzak5ODUn4WbUnJyaU3Jxak7GzSg5OTWj5uZUnIyZUXJyakbCyeg5OTWj5uSEjI6REXJ6akbByIg5NSej5GTEjIqRE1N6Qk7FyYkZNScnZ+TEnIqTEzNqQk7EySk5NScmZ9SEnIoREzNqRkzMyQk5FSMmZtSEnIgRE3NqREbOyAkZMSOmZsSEjJ4RUzJiRkzNiAkZPSOmZvSEiJoREzJqQkzNiAkZNSOmZPSEmJoREzJqQkzJ6AkZNSemZNSEmJJTUzJqQkzJqCkxNaWm5NSEGJJTU3JqSkzJKSgxJaWk5JSUmJJTUnJqSkzJKSgxJaWk5JSUkJJTUnJqTknJKSgxJaWkZJSUkpJTUmIqTknJKSg1JaWkRBSUkpJTUGIKTknBKSglBaWkRJSUkoJTUmoKSkmBKSklBaWkVJSUkgJTUkoKSkmBqSklBaSkVNCUkgJTUkoKSEmhISklBaSkVFCQkgJDQkoKSE2hICElBaakkFSQmgJDQkoKSEmhICA1FYaElBCQkkJDUGoKCEmhoCA1BYSE1BSQkkJDQGoKCEmhICA1BYWA1BQQkkJAQGoKCEEpICAkhYSA1BAQikJAQGgKCUEpISAUhYSA1BQQikJCQCgKCQEpISAUhYSAFBQQgkJCQCgKCQEpICAUhYSAEBAQglJAQCgKCQEpKCAEhYSAkBAQAlJAQSgKCQEhoSAEhISCkFAQAlJCQAgoCQEhoSAUhISCEFAQCkJSQQgoCQUhoSAElISCAFAWClJCQQgoCQUhoCAElISCEFAQCkJQQQAoCUUhoCAElISCAFAQCkpQQQgoCEUBoCAQFIACAFCQigpAQQAoCAUBoCAQFaCCAFAQigpAQSAqAAUBoCAUFaCCAFAACgpAQSAqQAUBqAAUFYCCQFSACgJAQSgqQAWBqAAUEICCQFSACgpAASgqAAWBqAAUFIACUFSAigpBASggAAWBqAgUFYACUFSACgpRASgoQgWEqAgUFYECUlCECgpBASgoAgWEoAAUFYMCUlCECohBASgoAgWEoAAUFIMCUlAECogBASkoAgWEoAAUEIMCUlCECggBASgoRgWkoAAUEIMCUlAECghBASgoBAWkoAAUEAMCUlAECghBASgiBAWkqAAUAIMCUFAACghBASggBAWgoAAUEIICUFAACkgBASggBAWgoAgUEIICUFAIikBBASggBEWgoAAUgYICUEAIikJBESggBAWgoAAUgYICUEQIikBBESgiBQWgiAAUhYICUEQIikBBESgKBQWgiAAUgYIiUFQCikARESAKBQWgiAAUgSIiUBQCikARASgKBUSgiAAUgSIiUBQCikARASgCRUSgKAAUgSIiUBSKiEARESgCRUSgKAQVgSIiUASKiEBRACoCRUSgKBQVgSIgVASKiEBRACoCRUCgCBQRgSIgVASKgEBRICoCRUCoCBQBgaIgVASKgEARKCICRUCoCBQBgSIgRASKgEARKAICRUCoCBQBgSJgRASKgFARKAICRUCICBQBgSJgBASKgFARKAICRcCICBQBgSJQBASKgBARKAICRcAICBQBASJQBASKgBEQKAICRYAICBQAISJQBAQKgBEQKAACBIAICBQAIQBQAAQIAAEQIABCAIAACBAAAiBAAAQAAIEQIAACQIAACBAAAgBAAAQAAAEQIAAEAIAACAAAAiBAAAgAAIEAIAAEAIAAAAAAAgEAAAgAAAEAAAAEAAAAAAAAAgEAAAgAAAAQAAAEAgAAAAAAAgAAAAgEAAAQAAAEAAAAEAAAAAAAAAgAAAAAEAAEAAAAEAAAAAAAAAgAAAAgEAAAAAAAEAAAAAAAAAgAAAAgAAAAAAAAEAAAAEAAAAAAAAAgAAAAgAAAAAAAAAAAAAAAAAAAAAAAgAAAAAAAAkAAAAAAAAAAAAAAgAAAAAAAAEAAAAAAAAAgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgQAAACQAAASEApESEkJASEFICSkpIiQkpIaWntPSUltLSU1paS09p6T0trae3tPSe39Lze37vz+/5+T+//+f/////////////////////////';
  var NAVOI = [65.4, 40.1];
  var MAX_LABELS = 9;
  var TILT = 0.55;
  var BASE_ROTATION = -1.05;
  var FONT = "'Onest',sans-serif";

  // [nom, uzunlik, kenglik, bazadagi yozilishlari]
  var COUNTRIES = [
    ['Xitoy',116,40,/xitoy|хитой|китай|china/i], ['Rossiya',37.6,55.7,/rossiya|россия|russia/i], ['Turkiya',33,39,/t[uü]e?rki|турк|турц|turkey/i],
    ['Germaniya',10.4,51.2,/german|герман/i], ['Koreya',127,37,/kore|коре/i], ['Italiya',12.5,42,/ital|итал/i], ['Hindiston',78,22,/[hx]indis|ҳинд|инди|india/i],
    ['AQSh',-98,39,/aqsh|ақш|сша|usa|united states|amerika/i], ['BAA',54,24,/\bbaa\b|amirlik|амирлик|оаэ|emirates/i], ['Saudiya',45,24,/saud|сауд/i],
    ['Eron',53,32,/eron|эрон|иран|iran/i], ['Yaponiya',138,36,/yapon|япон|japan/i], ['Fransiya',2.5,46.5,/fran|фран/i], ['Britaniya',-1.5,52.5,/brit|брит|англ|kingdom/i],
    ['Polsha',19,52,/pol[sʻ']?sha|польш|poland/i], ['Belarus',28,53.5,/belar|белар/i], ['Ispaniya',-3.7,40,/ispan|испан|spain/i], ['Shveytsariya',8,47,/shveyt|швейц|switz/i],
    ['Avstriya',14,47.5,/avstriya|австрия|austria/i], ['Qozog\'iston',68,48,/qozog|қозоғ|казах|kazakh/i], ['Ozarbayjon',48,40.3,/ozarb|озарб|азерб|azerb/i], ['Pokiston',69,30,/pokis|покис|пакис|pakis/i],
    ['Singapur',104,1.3,/singap|сингап/i], ['Malayziya',102,4,/malay|малай/i], ['Kanada',-100,56,/kanad|канад|canad/i], ['Isroil',35,31.5,/isro|исро|израил|israel/i], ['Chexiya',15.5,49.8,/chex|чех|czech/i],
    ['Niderlandiya',5.3,52.2,/niderl|gollan|нидер|голлан|nether/i], ['Misr',30,27,/misr|миср|египет|egypt/i], ['Vyetnam',106,16,/v[iy]etn|вьетн/i], ['Gruziya',43.5,42,/gruz|груз|georgia/i], ['Tojikiston',69,38.8,/toj|тож|тадж|tajik/i], ['Tayvan',121,23.7,/tayvan|тайван|taiwan/i], ['Serbiya',21,44,/serb|серб/i],
    ['Portugaliya',-8,39.5,/portug|португ/i], ['Tatariston',50,55.5,/tatar|татар/i], ['Braziliya',-52,-10,/brazil|бразил/i], ['JAR',24,-29,/south africa|юар|janubiy afrika/i], ['Avstraliya',134,-25,/avstral|австрал|australia/i],
    ['Afgʻoniston',66,34,/afg|афг/i], ['Gretsiya',22,39,/gree|gre[ct]|грец/i], ['Marokash',-6,32,/maro[kc]|moroc|марок/i], ['Latviya',25,57,/latv|латв/i]
  ];

  function toVector(lon, lat){
    var lo = lon * Math.PI / 180, la = lat * Math.PI / 180;
    return [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)];
  }

  function decodeLand(){
    var raw = atob(LAND_BITS), points = [];
    for(var i = 0; i < POINT_COUNT; i++){
      if(!(raw.charCodeAt(i >> 3) & (1 << (i & 7)))) continue;
      var y = 1 - 2 * (i + 0.5) / POINT_COUNT, r = Math.sqrt(1 - y * y), t = i * 2.399963;
      points.push([r * Math.sin(t), y, r * Math.cos(t)]);
    }
    return points;
  }

  var land = decodeLand();
  var RADIUS = .42;
  var CLICK_SLOP = 6;
  var LAYERS = 8;
  var TURN_MS = 60000;        // bir to'liq aylanish — 1 daqiqa
  var MAX_STEP_MS = 100;      // sahifa to'xtab qolsa globus sakramaydi
  var FADE_FROM = .1, FADE_RANGE = .18;   // chetga yetgan yozuv asta yo'qoladi
  var FRAME_MS = 1000 / 30;   // aylanish uchun 30 kadr yetarli

  function countryText(record){
    return String(record.davlat || record.country || '').split(',').pop().trim();
  }

  /* Bir kompaniyaning bir nechta kontakti bitta hisoblanadi */
  function uniqueCompanyCountries(){
    var rows = typeof DB !== 'undefined' && typeof getActiveInvestorRecords === 'function' ? getActiveInvestorRecords() : [];
    var byCompany = {};
    rows.forEach(function(r){
      var country = countryText(r);
      if(!country) return;
      var key = typeof getInvestorCompanyGroupKey === 'function' ? getInvestorCompanyGroupKey(r) : String(r.kompaniya || r.id);
      byCompany[key] = country;
    });
    return Object.keys(byCompany).map(function(key){ return byCompany[key]; });
  }

  /* Bazadagi eng ko'p kompaniyali davlatlar; bo'sh bo'lsa asosiylari */
  function originCountries(){
    var countries = uniqueCompanyCountries();
    var counted = COUNTRIES.map(function(c){
      return { name: c[0], vector: toVector(c[1], c[2]), count: countries.filter(function(name){ return c[3].test(name); }).length };
    });
    var used = counted.filter(function(c){ return c.count > 0; }).sort(function(a, b){ return b.count - a.count; });
    return (used.length ? used : counted).slice(0, MAX_LABELS);
  }

  /* Yozuv uchun nuqta atrofidan bo'sh joy: o'ng, chap, past, tepa */
  function findLabelBox(point, width, height, taken, size, preferred, areaHeight){
    var gap = 9;
    var spots = [
      [point.x + gap, point.y - height / 2], [point.x - gap - width, point.y - height / 2],
      [point.x - width / 2, point.y + gap], [point.x - width / 2, point.y - gap - height],
      [point.x + gap, point.y + gap], [point.x - gap - width, point.y + gap],
      [point.x + gap, point.y - gap - height], [point.x - gap - width, point.y - gap - height]
    ];
    for(var i = -1; i < spots.length; i++){
      // Avvalgi joy bo'sh bo'lsa o'sha qoladi — aylanganda yozuv sakramaydi
      var spot = i < 0 ? preferred : i;
      if(spot === undefined) continue;
      var box = { x: spots[spot][0], y: spots[spot][1], w: width, h: height, spot: spot };
      var isInside = box.x >= 2 && box.y >= 2 && box.x + width <= size - 2 && box.y + height <= (areaHeight || size) - 2;
      if(isInside && !taken.some(function(t){ return overlaps(box, t); })) return box;
    }
    return null;
  }

  function overlaps(a, b){
    return a.x < b.x + b.w + 3 && a.x + a.w + 3 > b.x && a.y < b.y + b.h + 3 && a.y + a.h + 3 > b.y;
  }

  function createGlobe(canvas){
    var ctx = canvas.getContext('2d');
    var navoi = toVector(NAVOI[0], NAVOI[1]);
    var isStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var rotation = BASE_ROTATION, dragX = null;
    var origins = [], labelSpots = {}, lastDrawn = 0, lastCount = -1, frame = 0;

    function project(p, scale, center){
      var c = Math.cos(rotation), s = Math.sin(rotation);
      var x = p[0] * c + p[2] * s, z = -p[0] * s + p[2] * c;
      return { x: center + x * scale, y: center - (p[1] * Math.cos(TILT) - z * Math.sin(TILT)) * scale, depth: p[1] * Math.sin(TILT) + z * Math.cos(TILT), side: x };
    }

    function drawSphere(size, radius){
      var o = size / 2, g = ctx.createRadialGradient(o - radius * .35, o - radius * .4, radius * .1, o, o, radius);
      g.addColorStop(0, 'rgba(255,255,255,.96)'); g.addColorStop(.75, 'rgba(224,235,255,.85)'); g.addColorStop(1, 'rgba(172,194,255,.8)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(o, o, radius, 0, Math.PI * 2); ctx.fill();
      // Nuqtalar 8 xil yorqinlikka guruhlanadi: minglab alohida chizish o'rniga 8 ta
      var layers = Array.from({ length: LAYERS }, function(){ return new Path2D(); });
      land.forEach(function(p){
        var q = project(p, radius, o);
        if(q.depth < 0) return;
        var r = (.7 + q.depth * 1.1) * size / 760, layer = layers[Math.min(LAYERS - 1, Math.floor(q.depth * LAYERS))];
        layer.moveTo(q.x + r, q.y); layer.arc(q.x, q.y, r, 0, Math.PI * 2);
      });
      var tint = ctx.createLinearGradient(o - radius, 0, o + radius, 0);
      tint.addColorStop(0, 'hsl(212,88%,60%)'); tint.addColorStop(1, 'hsl(256,88%,60%)');
      ctx.fillStyle = tint;
      layers.forEach(function(layer, i){ ctx.globalAlpha = .25 + (i + .5) / LAYERS * .75; ctx.fill(layer); });
      ctx.globalAlpha = 1;
    }

    function arcPoints(from, size, radius){
      var angle = Math.acos(Math.min(1, from[0]*navoi[0] + from[1]*navoi[1] + from[2]*navoi[2])), out = [];
      for(var k = 0; k <= 40; k++){
        var t = k / 40, u = Math.sin((1 - t) * angle) / Math.sin(angle), v = Math.sin(t * angle) / Math.sin(angle);
        var lift = 1 + Math.sin(Math.PI * t) * angle * .2;
        out.push(project([0,1,2].map(function(j){ return (from[j] * u + navoi[j] * v) * lift; }), radius, size / 2));
      }
      return out;
    }

    function strokeArc(points, from, to, color, width){
      var isDrawing = false;
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.beginPath();
      for(var k = from; k <= to; k++){
        var q = points[k];
        if(!q || q.depth < 0){ isDrawing = false; continue; }
        if(isDrawing) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y);
        isDrawing = true;
      }
      ctx.stroke();
    }

    function fillPill(box, color){
      ctx.fillStyle = color; ctx.beginPath();
      if(ctx.roundRect) ctx.roundRect(box.x, box.y, box.w, box.h, box.h / 2); else ctx.rect(box.x, box.y, box.w, box.h);
      ctx.fill();
    }

    function drawLabel(country, label, box, padding, nameWidth){
      fillPill(box, "rgba(255,255,255,.94)");
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#1B2559"; ctx.fillText(label, box.x + padding, box.y + box.h / 2 + 1);
      if(country.count){ ctx.fillStyle = "#3B4DFF"; ctx.fillText(country.count, box.x + padding + nameWidth, box.y + box.h / 2 + 1); }
      ctx.textBaseline = "alphabetic";
    }

    function drawOrigins(time, size, radius){
      var home = project(navoi, radius, size / 2), homeBox = navoiBox(home, size);
      var visible = origins.map(function(c, i){ return { country: c, index: i, point: project(c.vector, radius, size / 2) }; })
        // Globusning narigi tomoni va chetidagi davlat chizigʻi havoda osilib qolmasin
        .filter(function(v){ return v.point.depth > FADE_FROM; });
      function fade(v){ return Math.min(1, (v.point.depth - FADE_FROM) / FADE_RANGE); }
      visible.forEach(function(v){
        var arc = arcPoints(v.country.vector, size, radius), head = Math.floor(((time / 2800 + v.index * .17) % 1) * 52);
        ctx.globalAlpha = fade(v);
        strokeArc(arc, 0, 40, "rgba(59,77,255,.3)", 1.6);
        strokeArc(arc, Math.max(0, head - 12), Math.min(40, head), "#3B4DFF", 3);
      });
      // Navoiy narigi tomonda bo'lsa uning joyi band hisoblanmaydi
      var taken = (home.depth > 0 ? [homeBox, { x: home.x - 8, y: home.y - 8, w: 16, h: 16 }] : []).concat(visible.map(function(v){ return { x: v.point.x - 4, y: v.point.y - 4, w: 8, h: 8 }; }));
      var fontSize = size < 420 ? 12 : 13.5, padding = 9, height = fontSize + 10;
      visible.forEach(function(v){
        ctx.globalAlpha = fade(v);
        ctx.fillStyle = "#1B2559"; ctx.beginPath(); ctx.arc(v.point.x, v.point.y, 3.5, 0, Math.PI * 2); ctx.fill();
        ctx.font = "600 " + fontSize + "px " + FONT;
        var label = translateText(v.country.name), nameWidth = ctx.measureText(label + " ").width;
        var width = padding * 2 + (v.country.count ? nameWidth + ctx.measureText(v.country.count).width : ctx.measureText(label).width);
        var box = findLabelBox(v.point, width, height, taken, size, labelSpots[v.country.name]);
        if(!box) return;
        labelSpots[v.country.name] = box.spot;
        taken.push(box);
        drawLabel(v.country, label, box, padding, nameWidth);
      });
      ctx.globalAlpha = 1;
    }

    function navoiBox(point, size){
      var isSmall = size < 420, width = isSmall ? 70 : 88, height = isSmall ? 24 : 28;
      return { x: point.x - width / 2, y: point.y - height - 13, w: width, h: height };
    }

    function drawNavoi(time, size, radius){
      var q = project(navoi, radius, size / 2), pulse = (time / 1700) % 1;
      if(q.depth <= 0) return;
      ctx.globalAlpha = Math.min(1, q.depth / FADE_RANGE);
      ctx.strokeStyle = "rgba(255,111,158," + (1 - pulse) * .8 + ")"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(q.x, q.y, 6 + pulse * 18, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = "#FF6F9E"; ctx.beginPath(); ctx.arc(q.x, q.y, 7, 0, Math.PI * 2); ctx.fill();
      var box = navoiBox(q, size);
      fillPill(box, "#3B4DFF");
      ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.font = "600 " + (size < 420 ? 12 : 14) + "px 'Unbounded'," + FONT;
      ctx.fillText(translateText("Navoiy"), box.x + box.w / 2, box.y + box.h / 2 + 1);
      ctx.textAlign = "left"; ctx.textBaseline = "alphabetic"; ctx.globalAlpha = 1;
    }

    function draw(time){
      var size = canvas.clientWidth, ratio = Math.min(window.devicePixelRatio || 1, 2);
      if(!size) return;
      if(canvas.width !== Math.round(size * ratio)) canvas.width = canvas.height = Math.round(size * ratio);
      var recordCount = (DB.investorCompanies || []).length;
      if(lastCount !== recordCount){ lastCount = recordCount; origins = originCountries(); }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.clearRect(0, 0, size, size);
      var radius = size * RADIUS;
      drawSphere(size, radius); drawOrigins(time, size, radius); drawNavoi(time, size, radius);
    }

    /* Globus doim bir tekis aylanadi. Tizimda animatsiya o'chirilgan bo'lsa
       faqat miltillash va yuguruvchi chiziqlar to'xtaydi. */
    function loop(time){
      frame = requestAnimationFrame(loop);
      var elapsed = time - lastDrawn;
      if(elapsed < FRAME_MS) return;
      lastDrawn = time;
      if(dragX === null) rotation = (rotation + Math.min(elapsed, MAX_STEP_MS) / TURN_MS * Math.PI * 2) % (Math.PI * 2);
      draw(isStill ? 900 : time);
    }
    function setRunning(isVisible){
      if(isVisible && !frame) frame = requestAnimationFrame(loop);
      if(!isVisible && frame){ cancelAnimationFrame(frame); frame = 0; }
    }

    var dragged = 0;
    canvas.addEventListener('pointerdown', function(e){ dragX = e.clientX; dragged = 0; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', function(e){
      if(dragX === null) return;
      dragged += Math.abs(e.clientX - dragX);
      var delta = (e.clientX - dragX) / 260;
      rotation += delta; dragX = e.clientX;
    });
    ['pointerup','pointercancel'].forEach(function(n){ canvas.addEventListener(n, function(){ dragX = null; }); });
    // Bosilsa — xaritaga yoyiladi, surilsa — faqat aylanadi
    function expand(){ if(window.openGlobeMap) window.openGlobeMap(canvas, rotation); }
    canvas.addEventListener('click', function(){ if(dragged < CLICK_SLOP) expand(); });
    canvas.addEventListener('keydown', function(e){
      if(e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault(); expand();
    });
    new IntersectionObserver(function(entries){ setRunning(entries[0].isIntersecting); }).observe(canvas);
  }

  // globe-map.js shu ma'lumotlardan foydalanadi
  window.GlobeKit = {
    land: land, countries: COUNTRIES, navoi: NAVOI, radius: RADIUS, findLabelBox: findLabelBox,
    isStill: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    rotate: function(p, rotation){
      var c = Math.cos(rotation), s = Math.sin(rotation), z = -p[0] * s + p[2] * c;
      return { x: p[0] * c + p[2] * s, y: -(p[1] * Math.cos(TILT) - z * Math.sin(TILT)), depth: p[1] * Math.sin(TILT) + z * Math.cos(TILT) };
    }
  };

  ['investorGlobe','finderGlobe'].forEach(function(id){
    var canvas = document.getElementById(id);
    if(canvas) createGlobe(canvas);
  });
})();
