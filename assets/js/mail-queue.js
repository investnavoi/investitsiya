/* ═══════════════════════════════════════
   XAT NAVBATI — odam tasdiqlagan xatlar oraliq bilan, birma-bir ketadi (sayt ochiq turganda).
   Navbat shu brauzerda saqlanadi. Aynan tasdiqlangan matn yuboriladi: xat, email yoki holat o'zgargan bo'lsa,
   xat ketmaydi va sababi ko'rsatiladi. Ketgan-ketmagani noma'lum xat hech qachon o'zi qayta yuborilmaydi.
═══════════════════════════════════════ */
var MAIL_QUEUE_KEY = '_mailQueue';
var QUEUE_FIRST_MS = 60 * 1000;          // tasdiqlagandan keyin fikrdan qaytish uchun vaqt
var QUEUE_GAP_MS = [2 * 60 * 1000, 4 * 60 * 1000];
var QUEUE_TICK_MS = 5000;
var QUEUE_ASLEEP_MS = 10 * 60 * 1000;    // sayt shuncha yopiq tursa, davom ettirishni odam tasdiqlaydi

function readQueue(){
  try { var q = JSON.parse(localStorage.getItem(MAIL_QUEUE_KEY)); if(q && Array.isArray(q.items)) return q; } catch(e){ console.warn('[navbat] o\'qilmadi:', e.message); }
  return { items: [], nextAt: 0, tickAt: 0, isPaused: false, reason: '' };
}
function updateQueue(change){
  var next = Object.assign({}, readQueue(), change(readQueue()));
  localStorage.setItem(MAIL_QUEUE_KEY, JSON.stringify(next));
  return next;
}
function updateQueueItem(id, change){
  return updateQueue(function(q){ return { items: q.items.map(function(i){ return i.id === id ? Object.assign({}, i, change) : i; }) }; });
}
function getWaiting(queue){ return queue.items.filter(function(i){ return !i.error; }); }
function getQueuedIds(){ return readQueue().items.map(function(i){ return i.id; }); }

/* Biriktirilgan fayllar sahifa yangilansa ham yo'qolmasin */
function useQueueFiles(mode, work){ return useBrowserStore('navoi-navbat', 'files', 'id', mode, work); }

async function addToQueue(rec, now){
  var id = String(rec.id), files = getMailFiles(mailFilesKey(rec));
  if(files.length) await useQueueFiles('readwrite', function(store){ store.put({ id: id, files: files }); });
  updateQueue(function(q){
    var isFirst = !getWaiting(q).length;
    return {
      items: q.items.filter(function(i){ return i.id !== id; }).concat({ id: id, name: rec.kompaniya || rec.email, email: rec.email, subject: rec.aiLetterData.subject, body: rec.aiLetterData.body, files: files.length }),
      nextAt: isFirst ? Math.max(q.nextAt, now + QUEUE_FIRST_MS) : q.nextAt, tickAt: now
    };
  });
  clearMailFiles(mailFilesKey(rec));
}

async function removeFromQueue(id){
  updateQueue(function(q){ return { items: q.items.filter(function(i){ return i.id !== id || i.isSending; }) }; });
  try { await useQueueFiles('readwrite', function(store){ store.delete(id); }); } catch(e){ console.warn('[navbat] fayl o\'chirilmadi:', e.message); }
}

/* Tasdiqlangandan keyin nimadir o'zgargan bo'lsa, sababini qaytaradi */
function findQueueProblem(item, rec, fresh){
  if(!rec) return 'Kompaniya bazada topilmadi';
  if(rec.emailSent || (fresh && fresh.emailSent)) return 'Bu odamga xat allaqachon yuborilgan';
  if([rec, fresh || {}].some(function(r){ return r.status === 'not_interested'; })) return 'Kompaniya "Qiziqmadi" deb belgilangan';
  if(rec.email !== item.email || isEmailUnverified(rec)) return 'Email o\'zgargan yoki tasdiqlanmagan';
  if(!rec.aiLetterData || rec.aiLetterData.subject !== item.subject || rec.aiLetterData.body !== item.body) return 'Xat matni tasdiqlangandan keyin o\'zgargan, qaytadan tasdiqlang';
  return '';
}

function pauseQueue(reason){ updateQueue(function(){ return { isPaused: true, reason: reason || '' }; }); }
function resumeQueue(now){ updateQueue(function(q){ return { isPaused: false, reason: '', tickAt: now, nextAt: Math.max(q.nextAt, now + 5000) }; }); }
function getQueueGap(){ return QUEUE_GAP_MS[0] + Math.random() * (QUEUE_GAP_MS[1] - QUEUE_GAP_MS[0]); }

async function sendQueueItem(item){
  var rec = DB.investorCompanies.find(function(r){ return String(r.id) === item.id; });
  // Boshqa kompyuterda hozirgina yuborilgan bo'lishi mumkin
  var problem = findQueueProblem(item, rec, rec ? await fbGetDoc('investorCompanies', item.id) : null);
  if(problem) return updateQueueItem(item.id, { error: problem });
  var stored = item.files ? await useQueueFiles('readonly', function(store){ return store.get(item.id); }) : null, files = stored ? stored.files : [];
  if(files.length !== item.files) return updateQueueItem(item.id, { error: 'Biriktirilgan fayl topilmadi, qaytadan tasdiqlang' });
  // Odam shu orada olib tashlagan bo'lishi mumkin
  if(getQueuedIds().indexOf(item.id) === -1) return;
  updateQueueItem(item.id, { isSending: true });
  try {
    var result = await sendMail({ to: item.email, toName: rec.rahbar, subject: item.subject, text: item.body, files: files });
  } catch(e){
    console.error('[navbat]', e);
    updateQueueItem(item.id, e.isFatal ? { isSending: false } : { isSending: false, error: e.message });
    if(e.isFatal) pauseQueue(e.message);
    return;
  }
  updateQueueItem(item.id, { isSending: false });
  await removeFromQueue(item.id);
  markMailSent(rec.id, result.from, files);
  toast('✅ ' + item.name + ': xat yuborildi');
}

async function runQueue(now){
  var queue = readQueue(), item = getWaiting(queue)[0];
  if(!item || queue.isPaused) return false;
  if(now - queue.tickAt > QUEUE_ASLEEP_MS){ pauseQueue('Sayt yopiq turgan paytda xatlar ketmadi'); return true; }
  updateQueue(function(){ return { tickAt: now }; });
  if(now < queue.nextAt) return false;
  updateQueue(function(){ return { nextAt: now + getQueueGap() }; });
  await sendQueueItem(item);
  return true;
}

/* Yuborish paytida sahifa yopilib qolgan xat: ketgan bo'lishi mumkin */
function closeBrokenItems(){
  updateQueue(function(q){ return { items: q.items.map(function(i){ return i.isSending ? Object.assign({}, i, { isSending: false, error: 'Yuborish paytida sahifa yopilgan. Pochtadagi "Yuborilganlar"ni tekshiring' }) : i; }) }; });
}

/* ─── Ko'rinishi ─── */
function queueTime(ms){ return new Date(ms).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }); }

function queueHtml(){
  var queue = readQueue(), waiting = getWaiting(queue), failed = queue.items.filter(function(i){ return i.error; });
  if(!queue.items.length) return '';
  var state = queue.isPaused ? (queue.reason || 'To\'xtatib turilgan') : waiting.some(function(i){ return i.isSending; }) ? 'Hozir bittasi yuborilmoqda' : 'Keyingisi ' + queueTime(Math.max(queue.nextAt, Date.now())) + ' da ketadi. Sayt ochiq tursin';
  return '<section class="wk-queue" aria-label="Xat navbati">' +
    (waiting.length ? '<div><p><b>Navbatda ' + waiting.length + ' ta xat</b><span>' + escHtml(state) + '</span></p><button type="button" class="' + (queue.isPaused ? 'wk-go' : 'wk-alt') + '" data-queue="' + (queue.isPaused ? 'resume' : 'pause') + '">' + (queue.isPaused ? 'Davom ettirish' : 'To\'xtatib turish') + '</button></div>' +
      '<details><summary>Ro\'yxatni ko\'rish</summary><ul>' + waiting.map(function(i){ return '<li><span>' + escHtml(i.name) + '</span>' + (i.isSending ? '<i>Yuborilmoqda...</i>' : '<button type="button" class="wk-link" data-unqueue="' + escAttr(i.id) + '">Olib tashlash</button>') + '</li>'; }).join('') + '</ul></details>' : '') +
    (failed.length ? '<ul class="wk-failed">' + failed.map(function(i){ return '<li><span><b>' + escHtml(i.name) + ':</b> ' + escHtml(i.error) + '</span><button type="button" class="wk-link" data-unqueue="' + escAttr(i.id) + '">Tushundim</button></li>'; }).join('') + '</ul>' : '') + '</section>';
}

/* Navbatdagi xat kartada tahrirlanmaydi: avval navbatdan olinadi */
function queuedLetterHtml(rec){
  var item = readQueue().items.find(function(i){ return i.id === String(rec.id); });
  if(!item) return '';
  return '<div class="wk-box"><h2>' + (item.error ? 'Xat ketmadi' : 'Xat navbatda') + '</h2><p>' + escHtml(item.error || 'O\'z navbati kelganda o\'zi yuboriladi. O\'zgartirish uchun navbatdan oling.') + '</p>' +
    (item.isSending ? '' : '<div class="wk-bar"><button type="button" class="wk-alt" data-unqueue="' + escAttr(item.id) + '">Navbatdan olish</button></div>') + '</div>';
}

(function(){
  var isRunning = false;

  function isReady(){ return isAdmin && window._fbAuth && window._fbAuth.currentUser && (DB.investorCompanies || []).length > 0; }

  async function tick(){
    if(isRunning || !isReady() || !getWaiting(readQueue()).length) return;
    isRunning = true;
    try {
      // Bir nechta oyna ochiq bo'lsa ham xatni faqat bittasi yuboradi
      var hasChanged = await navigator.locks.request('navoi-xat-navbati', { ifAvailable: true }, function(lock){ return lock ? runQueue(Date.now()) : false; });
      if(hasChanged) renderInvestorCompanies();
    } catch(e){ console.error('[navbat]', e); pauseQueue('Navbat to\'xtadi: ' + e.message); renderInvestorCompanies(); }
    finally { isRunning = false; }
  }

  document.addEventListener('click', async function(e){
    var button = e.target.closest && e.target.closest('[data-queue],[data-unqueue]');
    if(!button) return;
    if(button.dataset.unqueue) await removeFromQueue(button.dataset.unqueue);
    else if(button.dataset.queue === 'pause') pauseQueue('');
    else resumeQueue(Date.now());
    renderInvestorCompanies();
  });
  window.addEventListener('beforeunload', function(e){
    var queue = readQueue();
    if(!queue.isPaused && getWaiting(queue).length) e.preventDefault();
  });
  window.addEventListener('load', function(){
    navigator.locks.request('navoi-xat-navbati', { ifAvailable: true }, function(lock){ if(lock) closeBrokenItems(); });
    setInterval(tick, QUEUE_TICK_MS);
  });
})();
