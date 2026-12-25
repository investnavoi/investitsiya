/* ═══════════════════════════════════════
   XAT ILOVALARI — xatga qo'shiladigan fayllar. Ro'yxat kalit bo'yicha alohida turadi,
   shuning uchun bir kompaniyaga tanlangan fayl boshqasiga o'tib ketmaydi.
   Kalitlar: "rec:<id>" (kompaniya xati), "bulk" (ommaviy), "embassy" (elchixona), "sched:<id>" (vaqti belgilangan).
   "Keyingi xatlarga ham" belgilansa, kompaniya xatlarining hammasiga bitta ro'yxat ishlaydi.
   Fayllar faqat xotirada turadi: sahifa yangilansa, qaytadan tanlanadi.
   Tayyor prezentatsiyalar ro'yxati deck-library.js dan olinadi.
═══════════════════════════════════════ */
var MAIL_MAX_MB = 3;      // server chegarasi bilan bir xil (navoiy-api-proxy: lib/mail-message.js)
var MAIL_MAX_FILES = 10;
var MAIL_BLOCKED_FILES = /\.(exe|js|bat|cmd|com|scr|msi|vbs|ps1|jar|lnk)$/i; // pochta xizmatlari bunday xatni qaytaradi

(function(){
  var own = {}, shared = null;
  var menuKey = '', decks = [];   // prezentatsiya ro'yxati qaysi xatda ochiq

  function esc(value){ return escHtml(String(value)).replace(/"/g, '&quot;'); }
  function canShare(key){ return key.indexOf('rec:') === 0; }
  function list(key){ return (canShare(key) && shared) || own[key] || []; }
  function totalSize(files){ return files.reduce(function(sum, f){ return sum + f.size; }, 0); }
  function sizeText(bytes){ return bytes < 1024 * 1024 ? Math.max(1, Math.round(bytes / 1024)) + ' KB' : (bytes / 1024 / 1024).toFixed(1) + ' MB'; }

  function setList(key, files){
    if(canShare(key) && shared) shared = files.length ? files : null;
    else own = Object.assign({}, own, { [key]: files });
    render();
  }

  function decksHtml(key){
    if(menuKey !== key) return '';
    if(!decks.length) return '<div class="mf-decks">Hali tayyor prezentatsiya yo\'q. <a href="?page=products#teaserPanel" target="_blank" rel="noopener">Mahsulotlar sahifasida tayyorlang</a>, keyin shu tugmani yana bosing.</div>';
    return '<div class="mf-decks" role="group" aria-label="Tayyor prezentatsiyalar">' + decks.map(function(d, i){
      return '<button type="button" data-mfpick="' + i + '">' + esc(d.name.replace(/\.pptx$/i, '')) + ' <small>' + new Date(d.at).toLocaleDateString('ru-RU') + '</small></button>';
    }).join('') + '</div>';
  }

  function innerHtml(key){
    var files = list(key);
    return '<button type="button" class="mf-add" data-mfadd>📎 ' + (files.length ? 'Yana fayl qo\'shish' : 'Fayl qo\'shish') + '</button>' +
      '<button type="button" class="mf-add" data-mfdeck aria-expanded="' + (menuKey === key) + '">📊 Prezentatsiya qo\'shish</button>' +
      files.map(function(f, i){
        return '<span class="mf-file">' + esc(f.name) + ' <small>' + sizeText(f.size) + '</small><button type="button" data-mfdel="' + i + '" aria-label="' + esc(f.name) + ' faylini olib tashlash">✕</button></span>';
      }).join('') +
      (files.length && canShare(key) ? '<label class="mf-share"><input type="checkbox" data-mfshare' + (shared ? ' checked' : '') + '> Keyingi xatlarga ham qo\'shilsin</label>' : '') +
      '<input type="file" multiple hidden data-mfinput aria-label="Xatga fayl qo\'shish">' + decksHtml(key);
  }

  function render(){
    document.querySelectorAll('[data-mailfiles]').forEach(function(host){ host.innerHTML = innerHtml(host.dataset.mailfiles); });
  }

  function readFile(file){
    return new Promise(function(resolve, reject){
      var reader = new FileReader();
      reader.onload = function(){ resolve({ name: file.name, size: file.size, base64: String(reader.result).split(',')[1] || '' }); };
      reader.onerror = function(){ reject(new Error('"' + file.name + '" o\'qilmadi')); };
      reader.readAsDataURL(file);
    });
  }

  function findProblem(files){
    var blocked = files.find(function(f){ return MAIL_BLOCKED_FILES.test(f.name); }), empty = files.find(function(f){ return !f.size; });
    if(blocked) return '"' + blocked.name + '" turidagi faylni pochta xizmatlari o\'tkazmaydi';
    if(empty) return '"' + empty.name + '" fayli bo\'sh';
    if(files.length > MAIL_MAX_FILES) return 'Bitta xatga ko\'pi bilan ' + MAIL_MAX_FILES + ' ta fayl qo\'shiladi';
    if(totalSize(files) > MAIL_MAX_MB * 1024 * 1024) return 'Fayllar birga ' + sizeText(totalSize(files)) + ', chegara ' + MAIL_MAX_MB + ' MB. Faylni kichraytiring yoki xatga havolasini yozing';
    return '';
  }

  async function addFiles(key, picked){
    if(!picked.length) return;
    var problem = findProblem(list(key).concat(picked));
    if(problem){ toast(problem, 'error'); return; }
    try {
      var added = await Promise.all(picked.map(readFile)), all = list(key).concat(added);
      problem = findProblem(all);
      if(problem) toast(problem, 'error'); else setList(key, all);
    } catch(e){ toast(e.message, 'error'); }
  }

  /* Bitta tayyor prezentatsiya bo'lsa, darhol biriktiriladi; ko'p bo'lsa, ro'yxat ochiladi */
  async function openDecks(key){
    if(menuKey === key){ menuKey = ''; render(); return; }
    try { decks = await listDecks(); }
    catch(e){ console.error('[prezentatsiya]', e); toast('Tayyor prezentatsiyalar ochilmadi: ' + e.message, 'error'); return; }
    if(decks.length === 1) return addDeck(key, decks[0]);
    menuKey = key; render();
  }

  function addDeck(key, deck){
    menuKey = ''; render();
    if(list(key).some(function(f){ return f.name === deck.name; })){ toast('Bu prezentatsiya xatga allaqachon qo\'shilgan'); return; }
    return addFiles(key, [new File([deck.blob], deck.name, { type: deck.blob.type })]);
  }

  function setShared(key, isOn){
    var files = list(key);
    if(isOn) shared = files;
    else { own = Object.assign({}, own, { [key]: files }); shared = null; }
    render();
  }

  function hostOf(e){ return e.target.closest && e.target.closest('[data-mailfiles]'); }

  // Ushlash bosqichi: fayl tugmalari o'zi turgan oynaning boshqa amallarini ishga tushirmasin
  document.addEventListener('click', function(e){
    var host = hostOf(e), button = host && e.target.closest('button');
    if(!button) return;
    e.stopPropagation();
    var key = host.dataset.mailfiles;
    if('mfadd' in button.dataset) host.querySelector('[data-mfinput]').click();
    if('mfdeck' in button.dataset) openDecks(key);
    if(button.dataset.mfpick) addDeck(key, decks[Number(button.dataset.mfpick)]);
    if(button.dataset.mfdel) setList(key, list(key).filter(function(f, i){ return i !== Number(button.dataset.mfdel); }));
  }, true);
  document.addEventListener('change', function(e){
    var host = hostOf(e);
    if(!host) return;
    e.stopPropagation();
    if(e.target.matches('[data-mfinput]')){ addFiles(host.dataset.mailfiles, Array.from(e.target.files)); e.target.value = ''; }
    if(e.target.matches('[data-mfshare]')) setShared(host.dataset.mailfiles, e.target.checked);
  }, true);
  document.addEventListener('dragover', function(e){ if(hostOf(e)) e.preventDefault(); });
  document.addEventListener('drop', function(e){
    var host = hostOf(e);
    if(!host) return;
    e.preventDefault();
    addFiles(host.dataset.mailfiles, Array.from(e.dataTransfer.files));
  });

  window.mailFilesKey = function(rec){ return 'rec:' + rec.id; };
  window.mailFilesHtml = function(key){ return '<div class="mf" data-mailfiles="' + esc(key) + '">' + innerHtml(key) + '</div>'; };
  window.getMailFiles = function(key){ return list(key).map(function(f){ return { name: f.name, base64: f.base64 }; }); };
  window.setMailFiles = function(key, files){ setList(key, files.map(function(f){ return { name: f.name, base64: f.base64, size: Math.floor(f.base64.length * 3 / 4) }; })); };
  /* Xat ketgach yoki oyna yopilgach. Umumiy ro'yxat keyingi xatlar uchun qoladi. */
  window.clearMailFiles = function(key){ own = Object.assign({}, own, { [key]: [] }); render(); };
})();
