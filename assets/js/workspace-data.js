/* ═══════════════════════════════════════
   ISH BOSQICHLARI — ma'lumot qismi
   Kompaniya yo'li: topildi → emaili bor → xat yuborildi → javob keldi → kelishuv.
   Bir kompaniyaning hamma kontaktlari bitta guruh bo'ladi.
═══════════════════════════════════════ */
var WORK_STAGES = [
  { tab: 'Emaili yo\'q', wait: 'Kompaniyani tanlang va emailini toping.' },
  { tab: 'Xat yuborish kerak', wait: 'Kompaniyani tanlang, xatni o\'qing va yuboring.' },
  { tab: 'Javob kutilmoqda', wait: 'Xat yuborilgan, hali javob yo\'q.' },
  { tab: 'Javob berdi', wait: 'Javobni o\'qing va uchrashuvga chaqiring.' },
  { tab: 'Kelishuv', wait: 'Uchrashuv va shartnoma bosqichidagilar.' }
];
var WORK_STAGE_BY_STATUS = { email_sent: 2, replied: 3, meeting: 4, loi: 4, contract: 4 };
var WORK_STAGE_BY_PIPELINE = { sent: 2, opened: 2, replied: 3, meeting: 4, customer: 4 };
var WORK_PIPELINE_BY_STATUS = { 'new': 'new', email_sent: 'sent', replied: 'replied', meeting: 'meeting', loi: 'meeting', contract: 'customer', not_interested: 'new' };

function isWorkImporter(rec){
  var mode = String(rec.finderMode || rec.role || '').toLowerCase();
  if(mode.indexOf('importer') === 0) return true;
  if(mode.indexOf('exporter') === 0) return false;
  var partnerRole = rec._partners && rec._partners[0] && rec._partners[0].role;
  if(partnerRole) return partnerRole === 'exporter';
  var ownerRole = rec._partnerOf && rec._partnerOf[0] && rec._partnerOf[0].role;
  return ownerRole === 'exporter';
}

function hasWorkEmail(rec){ return String(rec.email || '').indexOf('@') > 0; }
/* Manbasi tasdiqlanmagan email: odam tasdiqlamaguncha xat yuborilmaydi. Email o'zgarsa, belgi o'z-o'zidan kuchini yo'qotadi. */
function isEmailUnverified(rec){ return !!rec.unverifiedEmail && rec.unverifiedEmail === String(rec.email || '').trim().toLowerCase(); }
function canMailRecord(rec){ return !!rec && !!rec.email && !isEmailUnverified(rec); }
function hasWorkLetter(rec){ return !!(rec.aiLetterData && rec.aiLetterData.body); }
function isWorkPlaceholder(value){ return !value || /^[.\-–—_\s]+$/.test(String(value)) || /^tradeatlas/i.test(String(value)); }

/* Qo'lda belgilangan holat ustun; bo'lmasa tizim yozgan belgilar bo'yicha aniqlanadi */
function getWorkContactStage(rec, repliedEmails){
  var base = hasWorkEmail(rec) ? 1 : 0;
  if(rec.statusSetAt) return WORK_STAGE_BY_STATUS[rec.status] || base;
  return Math.max(base,
    WORK_STAGE_BY_STATUS[rec.status] || 0,
    WORK_STAGE_BY_PIPELINE[rec.pipelineStage] || 0,
    rec.emailSent ? 2 : 0,
    rec.emailReplied || (hasWorkEmail(rec) && repliedEmails[rec.email.toLowerCase()]) ? 3 : 0,
    rec.holat === 'Tayyor' ? 4 : 0);
}

/* ── Emaili yo'q kompaniyalar ──
   Saytda ko'rinmaydi, lekin bazadan o'chirilmaydi. Yangi topilgani 30 kun
   ko'rinib turadi — emailini izlashga vaqt bo'lsin. Ish boshlangani yashirilmaydi. */
var NO_EMAIL_GRACE_DAYS = 30;
var _isShowingNoEmail = false;

function isRecentRecord(rec, now){
  var added = Date.parse(rec.createdAt || rec.sana || '');
  return !isNaN(added) && now - added < NO_EMAIL_GRACE_DAYS * 86400000;
}

function getActiveInvestorRecords(){
  var records = DB.investorCompanies || [];
  if(_isShowingNoEmail) return records;
  var now = Date.now(), active = Object.create(null);
  records.forEach(function(rec){
    if(hasWorkEmail(rec) || getWorkContactStage(rec, {}) > 0 || isRecentRecord(rec, now)) active[getInvestorCompanyGroupKey(rec)] = true;
  });
  return records.filter(function(rec){ return active[getInvestorCompanyGroupKey(rec)]; });
}

/* Yashirilgan kompaniyalar soni (importyorlar hisobga kirmaydi) */
function countHiddenCompanies(){
  var shown = {}, hidden = {};
  getActiveInvestorRecords().forEach(function(r){ shown[getInvestorCompanyGroupKey(r)] = true; });
  (DB.investorCompanies || []).forEach(function(r){ var k = getInvestorCompanyGroupKey(r); if(!shown[k] && !isWorkImporter(r)) hidden[k] = true; });
  return Object.keys(hidden).length;
}

function setNoEmailVisible(isVisible){ _isShowingNoEmail = !!isVisible; renderInvestorCompanies(); }

function pickWorkContact(contacts, stage){
  function weight(rec){
    return (hasWorkEmail(rec) ? (isEmailUnverified(rec) ? 1 : 4) : 0) + (hasWorkLetter(rec) ? 2 : 0) + (stage === 1 && rec.emailSent ? -5 : 0) + (stage > 1 && rec.emailSent ? 8 : 0) + (stage === 3 && rec.emailReplied ? 16 : 0) + (isWorkPlaceholder(rec.rahbar) ? 0 : 1);
  }
  return contacts.slice().sort(function(a, b){ return weight(b) - weight(a); })[0];
}

function buildWorkCompanies(){
  var repliedEmails = {};
  (typeof _notifications !== 'undefined' && Array.isArray(_notifications) ? _notifications : []).forEach(function(n){
    if(n.fromEmail) repliedEmails[n.fromEmail.toLowerCase()] = true;
  });
  var groups = new Map();
  getActiveInvestorRecords().forEach(function(rec){
    if(rec._isInMemoryOnly) return;
    var key = getInvestorCompanyGroupKey(rec);
    if(!groups.has(key)) groups.set(key, []);
    groups.get(key).push(rec);
  });
  return Array.from(groups.entries()).filter(function(entry){
    return entry[1].some(function(rec){ return !isWorkImporter(rec); });
  }).map(function(entry){
    var contacts = entry[1], isRejected = contacts.every(function(r){ return r.status === 'not_interested'; });
    var stage = Math.max.apply(null, contacts.map(function(r){ return getWorkContactStage(r, repliedEmails); }));
    var main = pickWorkContact(contacts, stage);
    function first(read){ for(var i = 0; i < contacts.length; i++){ var v = read(contacts[i]); if(!isWorkPlaceholder(v)) return String(v); } return ''; }
    return {
      key: entry[0], contacts: contacts, main: main, stage: stage, isRejected: isRejected,
      name: main.kompaniya || 'Nomsiz kompaniya',
      country: first(function(r){ return getInvestorGeoCountrySource(r); }),
      product: first(function(r){ return r.mahsulotNomi || r.soha; }),
      website: first(function(r){ return r.website; }),
      score: Math.max.apply(null, contacts.map(function(r){ return Number(r.score) || 0; })),
      hasEmail: contacts.some(hasWorkEmail),
      isLetterReady: contacts.some(function(r){ return hasWorkEmail(r) && !isEmailUnverified(r) && hasWorkLetter(r) && !r.emailSent; }),
      owner: contacts.map(getLeadOwner).filter(Boolean)[0] || ''
    };
  });
}

/* Ishga qulay tartib: tayyor xat, moslik, ma'lumoti to'liqroq bo'lgani oldinda */
function sortWorkCompanies(companies){
  function weight(c){ return (c.isLetterReady ? 1000 : 0) + c.score + (c.product ? 20 : 0) + (c.website ? 10 : 0) + (c.country ? 5 : 0); }
  return companies.slice().sort(function(a, b){ return weight(b) - weight(a) || a.name.localeCompare(b.name); });
}

/* Baza rad etsa, yozuv eski holatiga qaytadi (fbSave xatoni o'zi ko'rsatadi) */
async function saveWorkRecord(rec, change, message){
  var before = Object.assign({}, rec, { activityLog: (rec.activityLog || []).slice() });
  change(rec);
  var isSaved = await fbSave('investorCompanies', rec);
  if(!isSaved){
    Object.keys(rec).forEach(function(k){ if(!(k in before)) delete rec[k]; });
    Object.assign(rec, before);
  } else if(message) toast(message);
  renderInvestorCompanies();
  return isSaved;
}

function setWorkStatus(rec, status){
  return saveWorkRecord(rec, function(r){
    r.status = status;
    r.statusSetAt = new Date().toISOString();
    r.pipelineStage = WORK_PIPELINE_BY_STATUS[status];
    logLeadActivity(r, 'status', 'Holat: ' + LEAD_STATUS_LABELS[status]);
  }, 'Holat o\'zgardi: ' + LEAD_STATUS_LABELS[status]);
}
