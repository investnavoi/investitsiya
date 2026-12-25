/* ═══════════════════════════════════════
   TIL (UZ / RU / EN) — sayt o'zbekcha yozilgan, boshqa tillar tayyor lug'atdan olinadi: assets/i18n/ru.json, en.json.
   Kalit — o'zbekcha matn, {0} {1} — o'zgaruvchi joy (son, nom). Internetdagi tarjimon chaqirilmaydi, shuning uchun
   til darhol almashadi va limitga bog'liq emas. Lug'atda yo'q matn (kompaniya nomi, xatlar) o'z holicha qoladi.
   Yangi matn qo'shilsa: npm run i18n — lug'atda yo'q matnlarni ko'rsatadi.
═══════════════════════════════════════ */
var I18N_VERSION = '1';
var I18N_ATTRS = ['placeholder', 'title', 'aria-label', 'alt', 'label'];
// Odam yozgan yoki investorga ketadigan matn tarjima qilinmaydi
var I18N_SKIP = 'script,style,code,pre,textarea,canvas,noscript,[contenteditable="true"],[data-no-translate],.wk-answer > p,.wk-answer > b,.wk-uz p';
var I18N_MAX_DEPTH = 4;
var I18N_MAX_LIST = 110;
var I18N_SEPARATORS = [' - ', ' — ', ' · ', ' | ', ' / ', ', '];
var I18N_WEAK_LETTERS = 5; // bundan kam harfli qolip ("{0} ta") faqat son bilan ishlaydi

function normalizeI18n(text){ return String(text).replace(/\s+/g, ' ').trim(); }
function wordsOf(text){ return text.match(/\p{L}[\p{L}'ʻ’‘]*/gu) || []; }

/* Lug'atdan tarjimon yasaydi: translate(matn) → tarjima yoki null */
function createTranslator(dictionary){
  var exact = new Map(), patterns = new Map(), memo = new Map();

  function addPattern(source, target){
    var order = [], parts = source.split(/\{(\d+)\}/), regex = '';
    parts.forEach(function(part, i){
      if(i % 2){ order.push(part); regex += '(.+?)'; }
      else regex += part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    });
    var literal = parts.filter(function(p, i){ return i % 2 === 0; }).join(' '), words = wordsOf(literal);
    if(!words.length) return;
    var key = words.reduce(function(a, b){ return b.length > a.length ? b : a; });
    var letters = words.join('').length;
    patterns.set(key, (patterns.get(key) || []).concat({ regex: new RegExp('^' + regex + '$'), order: order, target: target, letters: letters }));
  }

  Object.keys(dictionary).forEach(function(source){
    if(/\{\d+\}/.test(source)) addPattern(source, dictionary[source]); else exact.set(source, dictionary[source]);
  });

  function byPattern(text, depth){
    var seen = new Set(), candidates = [];
    wordsOf(text).forEach(function(w){ if(!seen.has(w)){ seen.add(w); candidates = candidates.concat(patterns.get(w) || []); } });
    candidates.sort(function(a, b){ return b.letters - a.letters; });
    for(var i = 0; i < candidates.length; i++){
      var p = candidates[i], match = text.match(p.regex);
      if(!match) continue;
      var holes = match.slice(1);
      if(p.letters < I18N_WEAK_LETTERS && !holes.every(function(h){ return /^[\d\s.,+%$-]+$/.test(h); })) continue;
      return p.target.replace(/\{(\d+)\}/g, function(all, n){ var hole = holes[p.order.indexOf(n)]; return find(hole.trim(), depth + 1) || hole; });
    }
    return null;
  }

  /* Bir nechta gap: hammasining tarjimasi topilsagina alohida-alohida olinadi */
  function bySentences(text, depth){
    var parts = text.split(/(?<=[.!?]) (?=\S)/);
    if(parts.length < 2) return null;
    var out = parts.map(function(part){ return find(part, depth + 1); });
    return out.every(Boolean) ? out.join(' ') : null;
  }

  /* "▸ Yangi:" → belgisiz qismi tarjima qilinadi */
  function byCore(text, depth){
    var match = text.match(/^([^\p{L}\d]*)([\s\S]*?)([^\p{L}\d)%]*)$/u);
    if(!match || !match[2] || match[2] === text) return null;
    var inner = find(match[2], depth + 1);
    return inner ? match[1] + inner + match[3] : null;
  }

  /* "Italiya, Granit - Tosh": kuchli ajratgichdan boshlab bo'linadi, har bir bo'lagi alohida tarjima qilinadi */
  function byParts(text, depth){
    var separator = I18N_SEPARATORS.find(function(s){ return text.indexOf(s) !== -1; });
    if(!separator || text.length > I18N_MAX_LIST) return null; // uzun gap chala tarjima bo'lib qolmasin
    var hasAny = false, out = text.split(separator).map(function(part){ var t = find(part.trim(), depth + 1); if(t) hasAny = true; return t || part; });
    return hasAny ? out.join(separator) : null;
  }

  function find(text, depth){
    if(!text || depth > I18N_MAX_DEPTH || !/\p{L}/u.test(text)) return null;
    if(exact.has(text)) return exact.get(text);
    if(memo.has(text)) return memo.get(text);
    var result = bySentences(text, depth) || byPattern(text, depth) || byCore(text, depth) || byParts(text, depth);
    if(depth === 0) memo.set(text, result);
    return result;
  }

  return function(text){ return find(normalizeI18n(text), 0); };
}

(function(){
  var translators = {}, translate = null, shown = new WeakMap(), observer = null;

  /* Chetdagi bo'sh joylar saqlanadi: so'zlar bir-biriga yopishib qolmasin */
  function render(source){
    var result = translate && translate(source);
    return result ? source.match(/^\s*/)[0] + result + source.match(/\s*$/)[0] : source;
  }

  /* Oxirgi marta o'zimiz yozgan matn bo'lsa, asli eslab qolingan; aks holda sayt yangi matn yozgan */
  function update(owner, slot, current, write){
    var memory = shown.get(owner) || {}, last = memory[slot], source = last && last.out === current ? last.source : current;
    var out = render(source);
    memory[slot] = { source: source, out: out };
    shown.set(owner, memory);
    if(out !== current) write(out);
  }

  function updateText(node){
    // Tarjimasida harf qolmagan matn ("245 ta" → "245") ham asliga qaytishi kerak
    if(!shown.has(node) && !/\p{L}/u.test(node.nodeValue)) return;
    var parent = node.parentNode;
    // value yozilmagan <option> qiymatini matnidan oladi: bazaga tarjimasi tushib qolmasin
    if(parent && parent.nodeName === 'OPTION' && !parent.hasAttribute('value')) parent.setAttribute('value', normalizeI18n(node.nodeValue));
    update(node, 'text', node.nodeValue, function(out){ node.nodeValue = out; });
  }

  function updateAttributes(el){
    I18N_ATTRS.forEach(function(name){
      var value = el.getAttribute(name);
      if(value) update(el, name, value, function(out){ el.setAttribute(name, out); });
    });
  }

  function walk(root){
    if(root.nodeType === 3){ if(root.parentElement && !root.parentElement.closest(I18N_SKIP)) updateText(root); return; }
    if(root.nodeType !== 1 || root.closest(I18N_SKIP)) return;
    updateAttributes(root);
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: function(n){ return n.nodeType === 1 && n.matches(I18N_SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; } });
    for(var node = walker.nextNode(); node; node = walker.nextNode()) if(node.nodeType === 3) updateText(node); else updateAttributes(node);
  }

  // Ekranga chiqishidan oldin ishlaydi, shuning uchun o'zbekchasi ko'rinib-yo'qolmaydi
  function watch(){
    if(observer) return;
    observer = new MutationObserver(function(records){
      records.forEach(function(r){ if(r.type === 'childList') r.addedNodes.forEach(walk); else if(r.type === 'characterData') walk(r.target); else if(!r.target.closest(I18N_SKIP)) updateAttributes(r.target); });
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: I18N_ATTRS });
  }

  async function loadTranslator(lang){
    if(translators[lang]) return translators[lang];
    var response = await fetch('assets/i18n/' + lang + '.json?v=' + I18N_VERSION);
    if(!response.ok) throw new Error('lug\'at ochilmadi (' + response.status + ')');
    translators[lang] = createTranslator(await response.json());
    return translators[lang];
  }

  /* Rasm ichiga chiziladigan yozuv uchun (globus): DOM'da turmagani sababli o'zi tarjima bo'lmaydi */
  window.translateText = function(text){ return render(String(text)); };

  /* Butun sahifani shu tilga o'tkazadi. Keyin chiqadigan matnlar ham o'sha tilda bo'ladi. */
  window.applyLanguage = async function(lang){
    var next = lang === 'uz' ? null : await loadTranslator(lang);
    if(window.currentLang !== lang) return; // shu orada boshqa til tanlangan
    translate = next;
    document.documentElement.lang = lang;
    walk(document.body);
    if(next) watch(); else if(observer){ observer.disconnect(); observer = null; }
  };

  // Eski tarjimonning xotirasi: endi kerak emas, joy egallab turmasin
  ['_autotr_ru', '_autotr_en', '_autotr_disabled'].forEach(function(key){ localStorage.removeItem(key); });

  /* Brauzer oynalari (tasdiqlash) ham tanlangan tilda */
  ['confirm', 'alert', 'prompt'].forEach(function(name){
    var original = window[name].bind(window);
    window[name] = function(message){
      var args = Array.from(arguments);
      if(translate && typeof message === 'string') args[0] = message.split('\n').map(render).join('\n');
      return original.apply(null, args);
    };
  });
})();
