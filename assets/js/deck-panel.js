/* ═══════════════════════════════════════
   PREZENTATSIYA OYNASI (Mahsulotlar sahifasi): ma'lumot yig'iladi, odam ko'rib tuzatadi,
   keyin PowerPoint fayli yuklanadi. Har bir son yonida uning manbasi turadi.
═══════════════════════════════════════ */
(function(){
  'use strict';
  var CONTACT_KEY = '_teaserContact';
  var STEPS = [
    { id: 'trade', label: 'Savdo sonlari', from: 'BMT savdo bazasi' },
    { id: 'world', label: 'Dunyodagi eng katta importchilar', from: 'BMT savdo bazasi' },
    { id: 'market', label: 'Dunyo bozori hajmi', from: 'internet, sahifasi ochib tekshiriladi' },
    { id: 'rawFacts', label: 'Xomashyo haqida', from: 'internet, sahifasi ochib tekshiriladi' },
    { id: 'projects', label: 'O\'xshash zavodlar', from: 'internet, moliya uchun yordam' },
    { id: 'text', label: 'Tavsif matni', from: 'AI yozadi, ichida son bo\'lmaydi' }
  ];
  var STATE_TEXT = { wait: 'kutmoqda', run: 'qidirilmoqda...', done: 'tayyor', none: 'topilmadi', own: 'namunadan olinadi', error: 'olinmadi' };
  var TEXT_FIELDS = [['subtitle', 'Qisqa izoh'], ['hsNote', 'Muqovadagi nom'], ['category', 'Soha'], ['about', 'Loyiha haqida'], ['what', 'Mahsulot nima'], ['drivers', 'Talabni nima oshiradi'], ['next', 'Keyingi qadam']];
  var CONTACT_FIELDS = [['name', 'Ism-familiya (inglizcha)'], ['role', 'Lavozim (inglizcha)'], ['phone', 'Telefon'], ['email', 'Email']];
  var host = document.getElementById('teaserPanel');
  var view = { product: null, run: 0, states: {}, data: {}, errors: {} };

  function esc(value){ return escHtml(String(value == null ? '' : value)).replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
  function part(name){ return host.querySelector('[data-' + name + ']'); }
  function isBusy(){ return STEPS.some(function(s){ return view.states[s.id] === 'run' || view.states[s.id] === 'wait'; }); }
  /* Odam o'zinikini yozmagan bo'lsa, xatlar imzosidagi aloqa olinadi (letter-check.js) */
  function readContact(){
    var saved = {};
    try { saved = JSON.parse(localStorage.getItem(CONTACT_KEY) || '{}') || {}; } catch(e){ saved = {}; }
    var isEmpty = !CONTACT_FIELDS.some(function(f){ return saved[f[0]]; });
    return isEmpty ? { name: LETTER_SIGNER.name, role: LETTER_SIGNER.title, phone: OFFICE_PHONE, email: OFFICE_EMAIL } : saved;
  }

  function formHtml(){
    return '<h2>Investorga prezentatsiya</h2><p class="ld-hint">Mahsulotni tanlang. Sayt ma\'lumotni BMT savdo bazasi va internetdan yig\'adi, siz ko\'rib chiqasiz va PowerPoint faylini yuklab olasiz. Manbasi yo\'q son faylga tushmaydi.</p>' +
      '<form data-form><div class="ld-field"><span>Mahsulot</span><div class="custom-select-wrap finder-search-input" id="teaserProductWrap"><input type="hidden" name="product">' +
        '<button type="button" class="custom-select-display is-placeholder" aria-haspopup="true" aria-expanded="false" aria-label="Mahsulot">Mahsulotni tanlang</button><div class="custom-select-dropdown"></div></div></div>' +
      '<label>Nomi (inglizcha)<input name="name" required maxlength="42" autocomplete="off"></label>' +
      '<label>HS kod, 6 xonali<input name="hs" required inputmode="numeric" pattern="[0-9 ]{6,7}" title="6 ta raqam" autocomplete="off"></label>' +
      '<label>Xomashyo (inglizcha)<input name="raw" maxlength="40" autocomplete="off"></label>' +
      '<button type="submit" class="wk-go" data-start>Ma\'lumot yig\'ish</button></form>' +
      '<ul class="ts-steps" data-steps aria-live="polite" hidden></ul><div data-review hidden></div>';
  }

  /* ── Bosqichlar ── */
  function renderSteps(){
    var box = part('steps');
    box.hidden = !Object.keys(view.states).length;
    box.innerHTML = STEPS.map(function(s){
      var state = view.states[s.id];
      return '<li class="is-' + state + '"><b>' + s.label + '</b><small>' + s.from + '</small><i>' + STATE_TEXT[state] + '</i>' + (view.errors[s.id] ? '<em>' + esc(view.errors[s.id]) + '</em>' : '') + '</li>';
    }).join('');
    part('start').disabled = isBusy();
  }

  async function step(run, id, work){
    if(run !== view.run) return null;
    view.states[id] = 'run'; renderSteps();
    var result = null, state = 'none';
    try { result = await work(); state = result && (!Array.isArray(result) || result.length) ? 'done' : 'none'; }
    catch(e){ console.error('[teaser] ' + id, e); state = 'error'; if(run === view.run) view.errors[id] = e.message || 'noma\'lum xato'; }
    if(run !== view.run) return null;
    view.states[id] = state; view.data[id] = result;
    renderSteps(); renderReview(id);
    return result;
  }

  async function collect(product){
    var run = view.run + 1;
    view = { product: product, run: run, states: {}, data: {}, errors: {} };
    STEPS.forEach(function(s){ view.states[s.id] = 'wait'; });
    part('review').hidden = false;
    part('review').innerHTML = reviewShellHtml();
    renderSteps();
    renderCover();
    var isStone = !!stoneKind(product.raw);
    if(isStone) view.states.rawFacts = 'own';
    await Promise.all([
      step(run, 'trade', function(){ return loadTradeFacts(product.hs, new Date()); }).then(function(trade){
        return step(run, 'world', function(){ return trade ? loadWorldImporters(product.hs, trade.year) : null; });
      }),
      step(run, 'text', function(){ return loadTeaserText(product); }),
      step(run, 'market', function(){ return loadMarketFact(product); }),
      isStone ? null : step(run, 'rawFacts', function(){ return loadRawFacts(product); }),
      step(run, 'projects', function(){ return loadProjectFacts(product); })
    ]);
  }

  /* ── Ko'rib chiqish ── */
  function reviewShellHtml(){
    var contact = readContact();
    return '<section><h3>1. Sonlar va manbalari</h3><div data-numbers><p class="ts-note">Yig\'ilmoqda...</p></div></section>' +
      '<section><h3>2. Matn</h3><p class="ts-note">Ingliz tilida, prezentatsiyaga shu holicha tushadi. Xohlagan joyini tuzating.</p><div data-text></div></section>' +
      '<section><h3>3. Moliyaviy hisob <small>shart emas</small></h3><p class="ts-note">Bu sonlar hech qaysi bazada yo\'q, ularni loyiha bo\'yicha o\'zingiz kiritasiz va manbasini yozasiz. Bo\'sh qoldirsangiz, slaydda daromadlilik o\'rniga savdo sonlari turadi.</p><div data-projects></div>' + financeHtml() + '</section>' +
      '<section><h3>4. Rasm va aloqa</h3><div class="ts-cover"><img data-preview alt="Muqova rasmi" width="96" height="143"><div><p data-covernote></p><button type="button" class="wk-alt" data-pickphoto>Rasm tanlash</button><button type="button" class="wk-alt" data-dropphoto hidden>O\'zimnikini olib tashlash</button>' +
        '<input type="file" accept="image/jpeg,image/png,image/webp" data-photo hidden></div></div><div class="ts-grid">' + CONTACT_FIELDS.map(function(f){
        return '<label>' + f[1] + '<input data-contact="' + f[0] + '" maxlength="60" value="' + esc(contact[f[0]]) + '" autocomplete="off"></label>';
      }).join('') + '</div></section>' +
      '<div class="ts-final"><button type="button" class="wk-go" data-download disabled>PowerPoint yuklab olish</button><p data-message role="status"></p></div>';
  }

  function financeHtml(){
    return '<div class="ts-finance"><div class="ts-money"><label>O\'lchov birligi<input data-unit maxlength="12" placeholder="t, m\u00b2, units"></label></div>' + TEASER_INPUTS.map(function(f){
      return '<div class="ts-money"><label>' + f.label + '<input data-money="' + f.id + '" inputmode="decimal" autocomplete="off"></label><label>Manbasi<input data-source="' + f.id + '" maxlength="60" placeholder="Masalan, zavod taklifi" autocomplete="off"></label></div>';
    }).join('') + '</div><p class="ts-note" data-result></p>';
  }

  function link(url, text){ return '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(text) + '</a>'; }
  function numberRow(label, value, source){ return '<li><span>' + esc(label) + '</span><b>' + esc(value) + '</b><small>' + source + '</small></li>'; }

  /* Tasdiqlanmagan ma'lumot belgilanmagan holda turadi: odam havolani ochib ko'rib, o'zi belgilaydi */
  function factRow(fact, text, key){
    var isOk = fact.state === 'confirmed';
    return '<li class="ts-fact"><label><input type="checkbox" data-fact="' + key + '"' + (isOk ? ' checked' : '') + '><span>' + esc(text) + '</span></label>' +
      '<small>' + link(fact.url, fact.publisher) + '</small><i class="ld-tag is-' + (isOk ? 'ok">Sahifada tasdiqlandi' : 'warn">Tekshirilmagan: havolani ochib, o\'zingiz belgilang') + '</i></li>';
  }

  function numbersHtml(){
    var t = view.data.trade, w = view.data.world, m = view.data.market, base = 'BMT savdo bazasi (UN Comtrade)', rows = [];
    if(t){
      var source = base + ', ' + t.year + '-yil';
      rows.push(numberRow('Mintaqa importi, ' + t.region.length + ' davlat', formatUsd(t.total), source), numberRow('O\'zbekiston importi', formatUsd(t.uz.value) + (t.uz.weight ? ', ' + groupDigits(t.uz.weight / 1000) + ' t' : ''), source));
      if(t.uz.price) rows.push(numberRow('O\'zbekistonga o\'rtacha import narxi', '$' + groupDigits(t.uz.price) + '/t', source));
      rows.push(numberRow('Eng katta xaridorlar', t.region.slice(0, 3).map(function(r){ return uzCountryName(r.name) + ' ' + formatUsd(r.value); }).join(', '), source));
    }
    if(w && w.top.length) rows.push(numberRow('Dunyodagi eng katta importchilar', w.top.map(function(r){ return uzCountryName(r.name) + ' ' + formatUsd(r.value); }).join(', '), base + ', ' + w.year + '-yil, ' + w.checked + ' ta yirik davlat ichidan'));
    var facts = (m ? [factRow(m, 'Dunyo bozori: ' + m.size + ' (' + m.year + ')' + (m.forecast ? ', ' + m.forecast + ' (' + m.forecastYear + ')' : '') + (m.cagr ? ', yiliga ' + m.cagr : '') + '. ' + m.segment, 'market')] : [])
      .concat((view.data.rawFacts || []).map(function(f, i){ return factRow(f, f.text, 'raw' + i); }));
    var jumps = t ? t.jumps : [];
    var late = t && t.missingYear ? '<p class="ts-warn">BMT bazasi ' + t.missingYear + '-yil sonlarini bermadi, shuning uchun ' + t.year + '-yil olindi. Keyinroq qayta yig\'ib ko\'ring.</p>' : '';
    return late + (rows.length || facts.length ? '<ul class="ts-numbers">' + rows.join('') + '</ul><ul class="ts-facts">' + facts.join('') + '</ul>' : '<p class="ts-note">' + (isBusy() ? 'Yig\'ilmoqda...' : 'Bu HS kod bo\'yicha savdo sonlari topilmadi. Kodni tekshiring.') + '</p>') +
      (jumps.length ? '<p class="ts-warn">E\'tibor bering, bazada birdan sakragan sonlar bor: ' + jumps.map(function(j){ return esc(uzCountryName(j.name)) + ' ' + j.year + '-yil, ' + formatUsd(j.value) + (j.isUsed ? '' : ' (ishlatilmadi)'); }).join('; ') + '.</p>' : '');
  }

  function textHtml(){
    var t = view.data.text || { process: [], uses: [], why: [] }, L = TEASER_TEXT_LIMITS;
    function input(path, value, limit, label){ return '<input data-t="' + path + '" maxlength="' + limit + '" value="' + esc(value) + '" aria-label="' + label + '" placeholder="' + label + '">'; }
    var six = [0, 1, 2, 3, 4, 5];
    return (view.data.text ? '' : '<p class="ts-note">' + (isBusy() ? 'AI yozyapti...' : 'AI matn yozolmadi, o\'zingiz to\'ldirishingiz mumkin.') + '</p>') +
      '<div class="ts-grid">' + TEXT_FIELDS.map(function(f){
        var isLong = L[f[0]] > 80;
        return '<label' + (isLong ? ' class="is-wide"' : '') + '>' + f[1] + (isLong ? '<textarea rows="2" data-t="' + f[0] + '" maxlength="' + L[f[0]] + '">' + esc(t[f[0]]) + '</textarea>' : input(f[0], t[f[0]], L[f[0]], f[1])) + '</label>';
      }).join('') + '</div><details><summary>Ishlab chiqarish bosqichlari, qo\'llanishi va afzalliklari</summary><div class="ts-rows">' +
      six.map(function(i){ var p = t.process[i] || {}; return '<div>' + input('process.' + i + '.step', p.step, L.step, (i + 1) + '-bosqich') + input('process.' + i + '.detail', p.detail, L.detail, 'izohi') + '</div>'; }).join('') +
      six.map(function(i){ var u = t.uses[i] || {}; return '<div>' + input('uses.' + i + '.title', u.title, L.title, (i + 1) + '-qo\'llanishi') + input('uses.' + i + '.text', u.text, L.text, 'tavsifi') + input('uses.' + i + '.buyers', u.buyers, L.buyers, 'kim sotib oladi') + '</div>'; }).join('') +
      [0, 1].map(function(i){ return '<div>' + input('why.' + i, t.why[i], L.why, (i + 1) + '-afzalligi') + '</div>'; }).join('') + '</div></details>';
  }

  function projectsHtml(){
    var list = view.data.projects || [];
    return list.length ? '<p class="ts-note">Solishtirish uchun topilgan zavodlar (faylga tushmaydi):</p><ul class="ts-facts">' + list.map(function(p){
      return '<li class="ts-fact"><span>' + esc(p.text) + '</span><small>' + link(p.url, p.publisher) + '</small><i class="ld-tag is-' + (p.state === 'confirmed' ? 'ok">Sahifada tasdiqlandi' : 'warn">Tekshirilmagan') + '</i></li>';
    }).join('') + '</ul>' : '';
  }

  function renderReview(id){
    if(id === 'text') part('text').innerHTML = textHtml();
    else if(id === 'projects') part('projects').innerHTML = projectsHtml();
    else {
      // Odam qo'ygan belgilar qayta chizilganda saqlanadi
      var marks = {};
      part('numbers').querySelectorAll('[data-fact]').forEach(function(box){ marks[box.dataset.fact] = box.checked; });
      part('numbers').innerHTML = numbersHtml();
      part('numbers').querySelectorAll('[data-fact]').forEach(function(box){ if(box.dataset.fact in marks) box.checked = marks[box.dataset.fact]; });
    }
    var isReady = !!view.data.trade && view.states.text !== 'run';
    part('download').disabled = !isReady;
    part('message').textContent = !isReady || !isBusy() ? '' : view.states.world === 'run' ? 'Yuklab olsa bo\'ladi. Kutsangiz, faylga dunyodagi eng katta importchilar ham qo\'shiladi.' : 'Yuklab olsa bo\'ladi, lekin internetdagi qidiruv hali tugamadi.';
  }

  /* ── Yig'ish ── */
  function readText(){
    var out = { process: [], uses: [], why: [] };
    part('text').querySelectorAll('[data-t]').forEach(function(el){
      var path = el.dataset.t.split('.'), value = el.value.replace(/\s+/g, ' ').trim();
      if(path.length === 1) out[path[0]] = value;
      else if(path.length === 2) out.why.push(value);
      else { out[path[0]][path[1]] = Object.assign({}, out[path[0]][path[1]], { [path[2]]: value }); }
    });
    return Object.assign(out, { process: out.process.filter(function(p){ return p.step; }), uses: out.uses.filter(function(u){ return u.title && u.text; }), why: out.why.filter(Boolean) });
  }

  function readFinance(){
    var values = { unit: part('unit').value }, sources = {};
    host.querySelectorAll('[data-money]').forEach(function(el){ values[el.dataset.money] = el.value; });
    host.querySelectorAll('[data-source]').forEach(function(el){ sources[el.dataset.source] = el.value.trim(); });
    var read = readFinanceInputs(values, sources);
    return Object.assign(read, { source: Object.keys(sources).map(function(k){ return sources[k]; }).filter(function(s, i, all){ return s && all.indexOf(s) === i; }).join(', ').slice(0, 160) });
  }

  function showFinance(){
    var read = readFinance(), out = part('result');
    if(read.state === 'empty'){ out.textContent = ''; return; }
    if(read.state === 'partial'){ out.textContent = 'Hisob uchun yetishmayapti: ' + read.problems[0] + (read.problems.length > 1 ? ' va yana ' + (read.problems.length - 1) + ' ta.' : '.'); return; }
    var f = calculateTeaserFinance(read.numbers);
    out.textContent = 'Hisob: yillik tushum $' + f.revenue.toFixed(1) + ' mln, EBITDA $' + f.ebitda.toFixed(1) + ' mln, daromadlilik ' + (f.irr ? Math.round(f.irr * 100) + '%' : 'chiqmadi') + ', qoplash ' + (f.payback ? f.payback.toFixed(1) + ' yil.' : '10 yildan ko\'p.');
  }

  /* ── Muqova rasmi: odam tanlagani, bo'lmasa marmar uchun namunadagi rasm, qolganiga ko'k fon ── */
  function coverSource(){ return part('photo').files[0] || (/marble|marmar/i.test(view.product.name + ' ' + view.product.raw) ? TEASER_MARBLE_PHOTO : null); }

  function renderCover(){
    var source = coverSource(), isOwn = source instanceof File, img = part('preview');
    if(img.src.indexOf('blob:') === 0) URL.revokeObjectURL(img.src);
    img.hidden = !source;
    if(source) img.src = isOwn ? URL.createObjectURL(source) : source; else img.removeAttribute('src');
    part('covernote').textContent = isOwn ? 'Siz tanlagan rasm: ' + source.name : source ? 'Marmar uchun namunadagi rasm turibdi. Mahsulotga mosrog\'i bo\'lsa, almashtiring.' : 'Mahsulot rasmini tanlang. Tanlamasangiz, muqovada ko\'k fon chiqadi.';
    part('pickphoto').textContent = source ? 'Boshqa rasm tanlash' : 'Rasm tanlash';
    part('dropphoto').hidden = !isOwn;
  }

  function isChecked(key){ var box = host.querySelector('[data-fact="' + key + '"]'); return !!box && box.checked; }

  /* Xat oynasidagi "Prezentatsiya qo'shish" shu yerdan oladi. Saqlanmasa ham fayl yuklab olinadi */
  async function keepForLetters(name, blob){
    try { await saveDeck(name, blob); return ' Xat oynasidagi "Prezentatsiya qo\'shish" tugmasida ham turadi. PowerPoint\'da o\'zgartirsangiz, xatga o\'zgartirilgan faylni "Fayl qo\'shish" bilan biriktiring.'; }
    catch(e){ console.error('[teaser] saqlash', e); return ' Xat uchun saqlab bo\'lmadi, faylni xatga "Fayl qo\'shish" bilan biriktiring.'; }
  }

  async function download(){
    var finance = readFinance(), contact = {}, button = part('download');
    if(finance.state === 'partial'){ toast('Moliyaviy hisobni to\'ldiring yoki hammasini bo\'shating. ' + finance.problems[0], 'error'); return; }
    host.querySelectorAll('[data-contact]').forEach(function(el){ contact[el.dataset.contact] = el.value.trim(); });
    try { localStorage.setItem(CONTACT_KEY, JSON.stringify(contact)); } catch(e){ console.warn('[teaser] aloqa saqlanmadi:', e.message); }
    button.disabled = true;
    try {
      var data = { product: view.product, trade: view.data.trade, world: view.data.world, market: isChecked('market') ? view.data.market : null,
        rawFacts: (view.data.rawFacts || []).filter(function(f, i){ return isChecked('raw' + i); }), text: readText(),
        finance: finance.numbers ? calculateTeaserFinance(finance.numbers) : null, financeSource: finance.source, contact: contact, now: new Date() };
      var blob = await buildTeaserBlob(data, coverSource()), a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = view.product.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() + ' - Investment Teaser.pptx';
      a.click();
      setTimeout(function(){ URL.revokeObjectURL(a.href); }, 60000);
      part('message').textContent = 'Fayl yuklandi. Yuborishdan oldin PowerPoint\'da ochib, bir ko\'rib chiqing.' + await keepForLetters(a.download, blob);
    } catch(e){ console.error('[teaser] fayl', e); toast('Fayl tayyorlanmadi: ' + e.message, 'error'); }
    finally { button.disabled = false; }
  }

  host.innerHTML = formHtml();
  var form = part('form');
  var picker = mountProductPicker('teaserProductWrap', 'teaserProduct', function(product, text){
    form.elements.name.value = String(product ? product.name_en || product.name_uz || '' : text).slice(0, 42);
    form.elements.hs.value = product ? teaserHs(product.hs_code) : '';
    form.elements.raw.value = product ? String(product.raw_name || '').slice(0, 40) : '';
    form.dataset.section = product ? product.section || '' : '';
  });

  form.addEventListener('submit', function(e){
    e.preventDefault();
    if(isBusy()) return;
    if(!isAdmin){ toast('Bu amal uchun admin sifatida kiring', 'error'); return; }
    var f = form.elements, product = { name: f.name.value.trim(), hs: teaserHs(f.hs.value), raw: f.raw.value.trim(), section: form.dataset.section || '' };
    if(product.hs.length !== 6){ toast('HS kod 6 ta raqamdan iborat bo\'lsin', 'error'); return; }
    collect(product);
  });
  host.addEventListener('click', function(e){ 
    if(e.target.closest('[data-download]')) download();
    if(e.target.closest('[data-pickphoto]')) part('photo').click();
    if(e.target.closest('[data-dropphoto]')){ part('photo').value = ''; renderCover(); }
  });
  host.addEventListener('change', function(e){ if(e.target.matches('[data-photo]')) renderCover(); });
  host.addEventListener('input', function(e){ if(e.target.matches('[data-money],[data-source],[data-unit]')) showFinance(); });

  window.openTeaser = function(id){
    picker.pick(id);
    host.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
})();
