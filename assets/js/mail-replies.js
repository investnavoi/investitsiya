/* ═══════════════════════════════════════
   INVESTOR JAVOBLARI — Spacemail'ga kelgan javoblarni o'zi topib, kompaniyaga yozadi.
   Server faqat biz xat yozgan manzillardan kelgan xatlarni beradi (navoiy-api-proxy: lib/mail-replies.js).
   Javob kompaniya yozuvida saqlanadi (mailReplies), shuning uchun hamma kompyuterda ko'rinadi.
═══════════════════════════════════════ */
var REPLY_CHECK_MS = 5 * 60 * 1000;
var REPLY_FIRST_DAYS = 60;   // sahifa ochilgandagi birinchi tekshiruv
var REPLY_NEXT_DAYS = 2;     // keyingi tekshiruvlar
var MAX_STORED_REPLIES = 10;
var WEBMAIL_URL = 'https://www.spacemail.com/';

function getMailDomain(email){ return String(email || '').toLowerCase().split('@')[1] || ''; }

/* Xat saytdan yuborilgan yoki saytdan tashqarida yuborilib, holati qo'lda belgilangan */
function isMailedRecord(rec){ return hasWorkEmail(rec) && (!!rec.emailSent || getWorkContactStage(rec, {}) >= 2); }

/* Birinchi xat kuni: qayta yuborilganda emailSentDate yangilanib ketadi */
function getFirstSentDay(rec){
  var days = (rec.activityLog || []).filter(function(a){ return a.action === 'email_sent' && a.at; }).map(function(a){ return String(a.at).slice(0, 10); });
  return days.concat(rec.emailSentDate || []).sort()[0] || '';
}

/* Javob qaysi kontaktga tegishli: avval aniq manzil, keyin shu kompaniya domeni; bir nechtasi bo'lsa oxirgi yozilgani */
function findReplyRecord(reply, records){
  var day = reply.at.slice(0, 10);
  var mailed = records.filter(function(r){ return isMailedRecord(r) && getFirstSentDay(r) <= day; })
    .sort(function(a, b){ return String(b.emailSentDate || '').localeCompare(String(a.emailSentDate || '')); });
  return mailed.find(function(r){ return r.email.trim().toLowerCase() === reply.from; }) || mailed.find(function(r){ return getMailDomain(r.email.trim()) === getMailDomain(reply.from); }) || null;
}

/* Yozuvni o'zgartiradi. Avtomatik javob holatga ta'sir qilmaydi; holat faqat oldinga suriladi. */
function applyMailReply(rec, reply){
  var stored = { id: reply.id, at: reply.at, from: reply.from, name: reply.fromName, subject: reply.subject, text: reply.text, files: reply.files, references: reply.references || [], isAuto: reply.isAuto, isSpam: reply.isSpam };
  rec.mailReplies = (rec.mailReplies || []).concat(stored).slice(-MAX_STORED_REPLIES);
  if(reply.isAuto) return;
  rec.emailReplied = true;
  rec.replyReceivedAt = rec.replyReceivedAt || reply.at;
  rec.replyDate = rec.replyDate || reply.at.slice(0, 10);
  if(LEAD_STATUSES.indexOf(getLeadStatus(rec)) < LEAD_STATUSES.indexOf('replied')){
    rec.status = 'replied';
    rec.statusSetAt = new Date().toISOString();
    rec.pipelineStage = WORK_PIPELINE_BY_STATUS.replied;
  }
  logLeadActivity(rec, 'reply', 'Investor yozdi: ' + reply.subject);
}

function getStoredReplies(company){
  return company.contacts.reduce(function(all, r){ return all.concat((r.mailReplies || []).map(function(m){ return Object.assign({}, m, { recId: r.id }); })); }, []).sort(function(a, b){ return b.at.localeCompare(a.at); });
}

(function(){
  var isChecking = false, hasChecked = false;

  function byId(id){ return document.getElementById(id); }

  function showState(text){
    byId('gmailStatus').textContent = OFFICE_EMAIL;
    byId('notifLastCheck').textContent = text;
  }

  function addNotification(rec, reply){
    if(_notifications.some(function(n){ return n.id === reply.id; })) return;
    _notifications.push({
      id: reply.id, fromShort: reply.fromName || reply.from, fromEmail: reply.from, subject: reply.subject || '(mavzu yo\'q)',
      snippet: reply.text.slice(0, 200), body: reply.text + (reply.files.length ? '\n\nIlova: ' + reply.files.join(', ') + ' (Spacemail\'da oching)' : ''),
      companyName: rec.kompaniya || '', companyId: rec.id, toEmail: OFFICE_EMAIL, time: formatNotifTime(reply.at), dateRaw: reply.at, unread: true, ts: Date.now()
    });
    localStorage.setItem('_notifs', JSON.stringify(_notifications.slice(-100)));
    _unreadCount++;
    updateBellBadge(); renderNotifList(); updateRepliesKpi();
  }

  async function saveReply(reply){
    var rec = findReplyRecord(reply, DB.investorCompanies);
    if(!rec || (rec.mailReplies || []).some(function(r){ return r.id === reply.id; })) return false;
    var isSaved = await saveWorkRecord(rec, function(r){ applyMailReply(r, reply); });
    if(!isSaved || reply.isAuto) return false;
    addNotification(rec, reply);
    toast('📧 ' + (rec.kompaniya || reply.from) + ' javob yozdi');
    return true;
  }

  function buildRequest(){
    var mailed = DB.investorCompanies.filter(isMailedRecord);
    var since = new Date(Date.now() - (hasChecked ? REPLY_NEXT_DAYS : REPLY_FIRST_DAYS) * 86400000);
    return {
      action: 'replies', since: since.toISOString(),
      addresses: Array.from(new Set(mailed.map(function(r){ return r.email.trim().toLowerCase(); }))),
      known: mailed.reduce(function(ids, r){ return ids.concat((r.mailReplies || []).map(function(m){ return m.id; })); }, [])
    };
  }

  async function check(isManual){
    if(isChecking) return;
    if(!isAdmin){ if(isManual) toast('Javoblarni faqat admin tekshira oladi', 'error'); return; }
    isChecking = true;
    showState('Tekshirilmoqda...');
    try {
      var result = await callMailServer(buildRequest()), added = [];
      for(var i = 0; i < result.replies.length; i++) if(await saveReply(result.replies[i])) added.push(result.replies[i].id);
      hasChecked = true;
      showState('Oxirgi tekshiruv: ' + new Date().toLocaleTimeString('uz', { hour: '2-digit', minute: '2-digit' }));
      if(isManual && !added.length) toast('Yangi javob yo\'q');
      await translateNewReplies(added);
    } catch(e){
      console.error('[javoblar]', e);
      showState('Tekshirib bo\'lmadi: ' + e.message);
      if(isManual) toast('Javoblarni tekshirib bo\'lmadi: ' + e.message, 'error');
    } finally { isChecking = false; }
  }

  function isReady(){ return isAdmin && window._fbAuth && window._fbAuth.currentUser && (DB.investorCompanies || []).length > 0; }

  function start(){
    if(!isReady()){ setTimeout(start, 3000); return; }
    check(false);
    setInterval(function(){ if(!document.hidden && isReady()) check(false); }, REPLY_CHECK_MS);
  }

  window.checkMailReplies = check;
  window.addEventListener('load', function(){ showState('Hali tekshirilmagan'); start(); });
})();
