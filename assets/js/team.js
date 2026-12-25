/* ═══════════════════════════════════════════════════════════════
   TEAM.JS — Jamoa, lead egaligi (Mas'ul), band qilish va status tizimi
   ─────────────────────────────────────────────────────────────────
   Maqsad: 7 kishilik jamoada leadlar chalkashmasligi, bir leadga ikki
   marta email ketmasligi, har lead kimga tegishli ekani ko'rinishi.

   Dizayn: hozircha config asosida (TEAM_MEMBERS), lekin keyin Firestore/
   auth bilan kengaytirishga tayyor. Lead egaligi RECORD ustida saqlanadi
   (assignedTo, reservedBy, status, activityLog) — mavjud fbSave + data-loss
   backup infratuzilmasidan foydalanadi, alohida kolleksiya talab qilmaydi.

   MUHIM: hech qanday hudud/davlat biriktirish YO'Q — faqat shaxsiy egalik.
═══════════════════════════════════════════════════════════════ */
(function(){
  'use strict';

  /* ── Jamoa a'zolari ──────────────────────────────────────────────
     email — kishining tizimga kirish (login) emaili. To'ldirilsa, joriy
     foydalanuvchi avtomatik aniqlanadi. Bo'sh bo'lsa ham ishlaydi: har kim
     toolbar'dagi "Men:" tugmasidan o'zini bir marta tanlaydi (localStorage).
     Yangi a'zo qo'shish / emailni to'g'rilash uchun shu ro'yxatni tahrirlang. */
  window.TEAM_MEMBERS = window.TEAM_MEMBERS || [
    { id:'azizbek', name:'Azizbek', roleLabel:"Texnik ishlar",           role:'tech_lead',   email:'' },
    { id:'shahzod', name:'Shahzod', roleLabel:"Nazorat", role:'coordinator', email:'' },
    { id:'suhrob',  name:'Suhrob',  roleLabel:"Xat yozish",            role:'outreach',    email:'' },
    { id:'azo4',    name:"A'zo 4",  roleLabel:"Xat yozish",            role:'outreach',    email:'' },
    { id:'azo5',    name:"A'zo 5",  roleLabel:"Xat yozish",            role:'outreach',    email:'' },
    { id:'azo6',    name:"A'zo 6",  roleLabel:"Xat yozish",            role:'outreach',    email:'' },
    { id:'azo7',    name:"A'zo 7",  roleLabel:"Xat yozish",            role:'outreach',    email:'' }
  ];

  function members(){ return Array.isArray(window.TEAM_MEMBERS) ? window.TEAM_MEMBERS : []; }

  function teamMemberById(id){
    if(!id) return null;
    var s = String(id).toLowerCase();
    return members().find(function(m){ return String(m.id).toLowerCase() === s; }) || null;
  }
  function teamMemberByEmail(email){
    if(!email) return null;
    var e = String(email).toLowerCase().trim();
    return members().find(function(m){ return m.email && String(m.email).toLowerCase().trim() === e; }) || null;
  }

  /* Joriy foydalanuvchini aniqlash:
     1) login emaili TEAM_MEMBERS bilan mos kelsa — o'sha a'zo;
     2) aks holda — localStorage'dagi qo'lda tanlangan a'zo ("Men:" tugmasi). */
  function currentAuthEmail(){
    try {
      return String((window._currentUser && window._currentUser.email)
        || localStorage.getItem('_auth_email')
        || localStorage.getItem('_myEmail') || '').toLowerCase().trim();
    } catch(e){ return ''; }
  }
  function getCurrentMember(){
    var byEmail = teamMemberByEmail(currentAuthEmail());
    if(byEmail) return byEmail;
    try {
      var manual = localStorage.getItem('_myTeamMemberId');
      if(manual) return teamMemberById(manual);
    } catch(e){}
    return null;
  }
  function getCurrentMemberId(){ var m = getCurrentMember(); return m ? m.id : ''; }

  function setMyTeamMember(id){
    try { localStorage.setItem('_myTeamMemberId', String(id||'')); } catch(e){}
    if(typeof toast === 'function'){
      var m = teamMemberById(id);
      toast('👤 Siz: ' + (m ? m.name : '—'));
    }
    rerenderIc();
  }
  window.setMyTeamMember = setMyTeamMember;
  window.getCurrentMember = getCurrentMember;

  /* ── Lead status enum ──────────────────────────────────────────── */
  window.LEAD_STATUSES = ['new','email_sent','replied','meeting','loi','contract','not_interested'];
  window.LEAD_STATUS_LABELS = {
    'new':'Yangi',
    'email_sent':'Xat yuborilgan',
    'replied':'Javob keldi',
    'meeting':'Uchrashuv',
    'loi':'Niyat xati (LOI)',
    'contract':'Shartnoma',
    'not_interested':'Qiziqmadi'
  };
  window.LEAD_STATUS_COLORS = {
    'new':'#6B7280','email_sent':'#3B82F6','replied':'#8B5CF6',
    'meeting':'#0EA5E9','loi':'#D97706','contract':'#059669','not_interested':'#EF4444'
  };
  function getLeadStatus(rec){
    if(!rec) return 'new';
    if(rec.status && window.LEAD_STATUSES.indexOf(rec.status) !== -1) return rec.status;
    // Eski yozuvlar uchun fallback — emailSent bo'lsa "email_sent"
    if(rec.emailSent) return 'email_sent';
    return 'new';
  }
  window.getLeadStatus = getLeadStatus;

  /* ── Kompaniya nomini normalize qilish (dublikat aniqlash uchun) ── */
  function normalizeCompanyName(name){
    var s = String(name || '').toLowerCase().trim();
    if(!s) return '';
    // Diakritika va ortiqcha belgilarni soddalashtirish
    s = s.replace(/["'`’.,]/g,' ');
    s = s.replace(/&/g,' and ');
    // Keng tarqalgan yuridik shakl qo'shimchalarini olib tashlash
    s = s.replace(/\b(co|company|corp|corporation|inc|incorporated|ltd|limited|llc|llp|gmbh|ag|plc|sa|srl|bv|nv|pte|pvt|jsc|ojsc|pjsc|oao|ooo|zao|group|holding|holdings|industries|international|intl|trading|import|export|imp|exp)\b/g,' ');
    s = s.replace(/[^a-z0-9Ѐ-ӿ ]+/g,' '); // harflar/raqamlar/kirill qoladi
    s = s.replace(/\s+/g,' ').trim();
    return s;
  }
  window.normalizeCompanyName = normalizeCompanyName;

  /* DB.investorCompanies ichida shu nomli lead bormi? (excludeId — o'zini hisobga olmaslik) */
  function findDuplicateCompany(name, excludeId){
    var key = normalizeCompanyName(name);
    if(!key) return null;
    var list = (window.DB && Array.isArray(DB.investorCompanies)) ? DB.investorCompanies : [];
    return list.find(function(r){
      if(excludeId != null && String(r.id) === String(excludeId)) return false;
      return normalizeCompanyName(r.kompaniya) === key;
    }) || null;
  }
  window.findDuplicateCompany = findDuplicateCompany;
  window.isDuplicateCompany = function(name, excludeId){ return !!findDuplicateCompany(name, excludeId); };

  /* ── Yordamchi: record'ni DB.investorCompanies dan topish ──────── */
  function findRec(id){
    var list = (window.DB && Array.isArray(DB.investorCompanies)) ? DB.investorCompanies : [];
    return list.find(function(r){ return String(r.id) === String(id); }) || null;
  }

  /* Leadni o'zgartirib saqlaydi; baza rad etsa eski holatiga qaytaradi */
  async function saveLeadChange(rec, applyChange, successMsg){
    var before = Object.assign({}, rec, {
      activityLog: Array.isArray(rec.activityLog) ? rec.activityLog.slice() : []
    });
    applyChange();
    rerenderIc();
    var isSaved = typeof fbSave !== 'function' || await fbSave('investorCompanies', rec);
    if(isSaved){
      if(typeof toast === 'function') toast(successMsg);
      return true;
    }
    Object.keys(rec).forEach(function(k){ if(!(k in before)) delete rec[k]; });
    Object.assign(rec, before);
    if(typeof setLocalCollectionBackup === 'function') setLocalCollectionBackup('investorCompanies', DB.investorCompanies);
    rerenderIc();
    return false;
  }

  /* ── Activity log ──────────────────────────────────────────────── */
  function logLeadActivity(rec, action, detail){
    if(!rec) return;
    if(!Array.isArray(rec.activityLog)) rec.activityLog = [];
    var me = getCurrentMember();
    rec.activityLog.push({
      at: new Date().toISOString(),
      by: me ? me.id : (currentAuthEmail() || 'unknown'),
      action: String(action||''),
      detail: String(detail||'')
    });
    // Log cheksiz o'smasin — oxirgi 50 tasi yetarli
    if(rec.activityLog.length > 50) rec.activityLog = rec.activityLog.slice(-50);
    rec.lastActivityAt = new Date().toISOString();
    rec.updatedBy = me ? me.id : (currentAuthEmail() || '');
    rec.updatedAt = new Date().toISOString();
  }
  window.logLeadActivity = logLeadActivity;

  /* ── Lead egaligi (Mas'ul) ─────────────────────────────────────── */
  function getLeadOwner(rec){ return rec && rec.assignedTo ? String(rec.assignedTo) : ''; }
  window.getLeadOwner = getLeadOwner;

  function isLeadMine(rec){
    var mine = getCurrentMemberId();
    return !!mine && getLeadOwner(rec) === mine;
  }
  window.isLeadMine = isLeadMine;

  function assignLeadOwner(recId, memberId){
    var rec = findRec(recId);
    if(!rec) return;
    var label = memberId ? ('Mas\'ul: ' + memberName(memberId)) : 'Mas\'ul olib tashlandi';
    return saveLeadChange(rec, function(){
      rec.assignedTo = memberId ? String(memberId) : '';
      if(!rec.createdBy){ // eski yozuvlarda createdBy bo'lmasligi mumkin
        var me = getCurrentMember();
        rec.createdBy = me ? me.id : (currentAuthEmail() || '');
      }
      logLeadActivity(rec, 'assign', label);
    }, '👤 ' + label);
  }
  window.assignLeadOwner = assignLeadOwner;

  function memberName(id){
    if(!id) return "Mas'ul biriktirilmagan";
    var m = teamMemberById(id);
    return m ? m.name : String(id);
  }
  window.memberName = memberName;

  /* ── Band qilish (reserve / in-progress) ───────────────────────── */
  function getReservation(rec){
    if(!rec || !rec.reservedBy) return null;
    return { by: String(rec.reservedBy), at: rec.reservedAt || '' };
  }
  window.getReservation = getReservation;

  function isReservedByOther(rec){
    var r = getReservation(rec);
    if(!r) return false;
    var mine = getCurrentMemberId();
    return !!mine ? (r.by !== mine) : true; // kim ekaningiz noma'lum bo'lsa — ehtiyot chorasi
  }
  window.isReservedByOther = isReservedByOther;

  function reserveLead(recId){
    var rec = findRec(recId);
    if(!rec) return;
    if(isReservedByOther(rec)){
      var r = getReservation(rec);
      if(typeof toast === 'function') toast('🔒 Bu kompaniya bilan ' + memberName(r.by) + ' ishlayapti','error');
      return;
    }
    var me = getCurrentMember();
    return saveLeadChange(rec, function(){
      rec.reservedBy = me ? me.id : (currentAuthEmail() || 'unknown');
      rec.reservedAt = new Date().toISOString();
      logLeadActivity(rec, 'reserve', 'Band qilindi');
    }, '🔒 Belgilandi: bu kompaniya bilan siz ishlayapsiz');
  }
  window.reserveLead = reserveLead;

  function releaseLead(recId){
    var rec = findRec(recId);
    if(!rec) return;
    if(isReservedByOther(rec)){
      var r = getReservation(rec);
      if(typeof toast === 'function') toast('🔒 Buni faqat ' + memberName(r.by) + ' bo\'shata oladi','error');
      return;
    }
    return saveLeadChange(rec, function(){
      rec.reservedBy = '';
      rec.reservedAt = '';
      logLeadActivity(rec, 'release', 'Band bo\'shatildi');
    }, '🔓 Belgi olindi');
  }
  window.releaseLead = releaseLead;

  /* ── "Mening leadlarim" / owner filtri ─────────────────────────── */
  window._icOwnerFilter = window._icOwnerFilter || ''; // '' | 'mine' | 'unassigned'
  function setOwnerFilter(mode){
    window._icOwnerFilter = (window._icOwnerFilter === mode) ? '' : mode;
    updateOwnerFilterButtons();
    rerenderIc();
  }
  window.setOwnerFilter = setOwnerFilter;
  window.toggleMyLeadsFilter = function(){ setOwnerFilter('mine'); };

  function applyOwnerFilterToGroups(groups){
    var mode = window._icOwnerFilter;
    if(!mode || !Array.isArray(groups)) return groups;
    var mine = getCurrentMemberId();
    return groups.filter(function(g){
      var rec = (g && Array.isArray(g.records) && g.records[0]) ? g.records[0] : null;
      var owner = getLeadOwner(rec);
      if(mode === 'mine') return !!mine && owner === mine;
      if(mode === 'unassigned') return !owner;
      return true;
    });
  }
  window.applyOwnerFilterToGroups = applyOwnerFilterToGroups;

  function updateOwnerFilterButtons(){
    var mineBtn = document.getElementById('icMyLeadsBtn');
    var unBtn = document.getElementById('icUnassignedBtn');
    if(mineBtn) mineBtn.setAttribute('data-active', window._icOwnerFilter === 'mine' ? '1' : '0');
    if(unBtn) unBtn.setAttribute('data-active', window._icOwnerFilter === 'unassigned' ? '1' : '0');
  }
  window.updateOwnerFilterButtons = updateOwnerFilterButtons;

  /* ── UI: Mas'ul + band qilish badge (kompaniya katakchasiga) ───── */
  function ownerBadgeHtml(rec){
    if(!rec) return '';
    var owner = getLeadOwner(rec);
    var mine = getCurrentMemberId();
    var opts = ['<option value="">Mas\'ul yo\'q</option>'];
    members().forEach(function(m){
      opts.push('<option value="'+m.id+'"'+(owner===m.id?' selected':'')+'>'+escOpt(m.name)+'</option>');
    });
    var dotColor = owner ? '#3B4DFF' : '#9CA3AF';
    // Reserve holati
    var resv = getReservation(rec);
    var reserveHtml = '';
    if(resv){
      var byOther = isReservedByOther(rec);
      reserveHtml = '<span title="'+(byOther?'Boshqa a\'zo band qilgan':'Siz band qilgansiz')+'" style="display:inline-flex;align-items:center;gap:3px;font-size:.6rem;font-weight:700;padding:2px 7px;border-radius:6px;background:'+(byOther?'#FEF3F2':'#ECFDF5')+';color:'+(byOther?'#DC2626':'#059669')+'">🔒 '+escOpt(memberName(resv.by))+'</span>'+
        (byOther ? '' : '<button type="button" onclick="event.stopPropagation();releaseLead(\''+rec.id+'\')" title="Bo\'shatish" style="border:none;background:none;color:#6B7280;cursor:pointer;font-size:.66rem;padding:0 2px">✕</button>');
    } else {
      reserveHtml = '<button type="button" onclick="event.stopPropagation();reserveLead(\''+rec.id+'\')" title="Hamkasblar bu kompaniya bilan siz ishlayotganingizni ko\'radi" class="ic-reserve">Men ishlayapman</button>';
    }
    return '<div onclick="event.stopPropagation()" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:6px">'+
        '<span style="width:7px;height:7px;border-radius:50%;background:'+dotColor+';flex:none"></span>'+
        '<select onchange="event.stopPropagation();assignLeadOwner(\''+rec.id+'\',this.value)" title="Mas\'ulni tanlash" class="ic-owner" style="font-size:.64rem;font-weight:600;color:'+(owner?'#1F2937':'#9CA3AF')+';border:1px solid var(--ta-gray-200);border-radius:6px;padding:2px 6px;background:#fff;max-width:150px;cursor:pointer"'+
          (owner===mine?' data-mine="1"':'')+'>'+opts.join('')+'</select>'+
        reserveHtml+
      '</div>';
  }
  window.ownerBadgeHtml = ownerBadgeHtml;

  function escOpt(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

  /* ── Email yuborishdan oldingi ogohlantirish (email-modal ishlatadi) ── */
  function preSendLeadWarning(rec){
    if(!rec) return '';
    var parts = [];
    if(rec.emailSent){
      parts.push('⚠️ Bu kompaniyaga xat allaqachon yuborilgan' + (rec.emailSentDate ? ' (' + escOpt(rec.emailSentDate) + ')' : '') + '. Qayta yuborish faqat zarur bo\'lsa.');
    }
    var owner = getLeadOwner(rec);
    var mine = getCurrentMemberId();
    if(owner && mine && owner !== mine){
      parts.push('👤 Bu kompaniya <b>' + escOpt(memberName(owner)) + '</b>ga biriktirilgan. Xat yuborishdan oldin u bilan kelishing.');
    }
    if(isReservedByOther(rec)){
      var r = getReservation(rec);
      parts.push('🔒 Bu kompaniya bilan hozir <b>' + escOpt(memberName(r.by)) + '</b> ishlayapti.');
    }
    if(!parts.length) return '';
    return '<div style="margin:0 0 12px;padding:10px 12px;border-radius:10px;background:#FFFBEB;border:1px solid #FDE68A;color:#92400E;font-size:.74rem;line-height:1.5">'+
      parts.join('<br>')+
    '</div>';
  }
  window.preSendLeadWarning = preSendLeadWarning;

  /* ── Email yuborilganda lead bookkeeping (barcha yuborish yo'llari) ── */
  function markLeadEmailSent(rec, mailboxEmail, fileNames){
    if(!rec) return;
    rec.emailSent = true;
    // Bir martalik reja qolsa, xuddi shu xat ikkinchi marta ketadi
    if(rec.emailSchedule && rec.emailSchedule.active && rec.emailSchedule.type === 'once') rec.emailSchedule = Object.assign({}, rec.emailSchedule, { active: false });
    if(!rec.emailSentDate) rec.emailSentDate = new Date().toISOString().split('T')[0];
    rec.emailSentAt = new Date().toISOString();
    if(mailboxEmail) rec.sentByMailbox = mailboxEmail;
    var me = getCurrentMember();
    rec.sentBy = me ? me.id : (currentAuthEmail() || '');
    // Status faqat oldinga suriladi (replied/meeting/loi kabi holatlarni orqaga qaytarmaymiz)
    var order = window.LEAD_STATUSES;
    var cur = getLeadStatus(rec);
    if(order.indexOf(cur) < order.indexOf('email_sent') || !rec.status) rec.status = 'email_sent';
    logLeadActivity(rec, 'email_sent', 'Email yuborildi' + (mailboxEmail ? (' (' + mailboxEmail + ')') : '') + (fileNames && fileNames.length ? ', ilova: ' + fileNames.join(', ') : ''));
  }
  window.markLeadEmailSent = markLeadEmailSent;

  /* Status'ni qo'lda o'zgartirish (CRM/dashboard uchun) */
  function setLeadStatus(recId, status){
    if(window.LEAD_STATUSES.indexOf(status) === -1) return;
    var rec = findRec(recId);
    if(!rec) return;
    var label = 'Status: ' + (window.LEAD_STATUS_LABELS[status] || status);
    return saveLeadChange(rec, function(){
      rec.status = status;
      logLeadActivity(rec, 'status', label);
    }, '🔄 ' + label);
  }
  window.setLeadStatus = setLeadStatus;

  /* ── Yordamchi: IC jadvalini qayta render ──────────────────────── */
  function rerenderIc(){
    try { if(typeof renderInvestorCompanies === 'function') renderInvestorCompanies(); } catch(e){}
  }
  window.teamRerenderIc = rerenderIc;

  /* ── Backfill: eski leadlarga yetishmayotgan maydonlarni to'ldirish ──
     Xavfsiz va idempotent — faqat YO'Q maydonlarni qo'shadi, mavjudlarga
     tegmaydi. Admin konsoldan chaqiradi: backfillLeadFields()
     Eski data buzilmaydi; owner biriktirilmaydi (bo'sh qoldiriladi). */
  window.backfillLeadFields = async function(){
    if(!window.isAdmin){ if(typeof toast==='function') toast('⛔ Faqat admin'); return; }
    var list = (window.DB && Array.isArray(DB.investorCompanies)) ? DB.investorCompanies : [];
    var changed = 0;
    for(var i=0;i<list.length;i++){
      var r = list[i], dirty = false;
      if(r.status === undefined){ r.status = getLeadStatus(r); dirty = true; }        // emailSent'dan hosil
      if(r.assignedTo === undefined){ r.assignedTo = ''; dirty = true; }               // mas'ulsiz
      if(r.reservedBy === undefined){ r.reservedBy = ''; dirty = true; }
      if(r.createdAt === undefined){ r.createdAt = r.sana ? (r.sana + 'T00:00:00.000Z') : ''; dirty = true; }
      if(r.lastActivityAt === undefined){ r.lastActivityAt = r.emailSentDate ? (r.emailSentDate + 'T00:00:00.000Z') : (r.createdAt || ''); dirty = true; }
      if(dirty){
        changed++;
        if(typeof fbSave === 'function'){ try { await fbSave('investorCompanies', r); } catch(e){} }
      }
    }
    if(typeof toast === 'function') toast('✅ Backfill: ' + changed + ' ta lead yangilandi');
    console.log('[team] backfillLeadFields:', changed, 'ta yozuv yangilandi');
    rerenderIc();
    return changed;
  };

  /* ── Toolbar: "Men:" selektori + filtr tugmalarini yaratish ────── */
  window.mountTeamToolbar = function(){
    var host = document.getElementById('icTeamToolbar');
    if(!host) return;
    var me = getCurrentMember();
    var meOpts = ['<option value="">Ismingizni tanlang</option>'];
    members().forEach(function(m){
      meOpts.push('<option value="'+m.id+'"'+(me && me.id===m.id?' selected':'')+'>'+escOpt(m.name)+' · '+escOpt(m.roleLabel)+'</option>');
    });
    host.innerHTML =
      '<select id="icWhoAmI" onchange="setMyTeamMember(this.value)" title="Shu kompyuterda kim ishlayapti" style="font-size:.7rem;font-weight:600;border:1px solid var(--ta-gray-200);border-radius:8px;padding:4px 8px;background:#fff;color:#1F2937;cursor:pointer">'+meOpts.join('')+'</select>'+
      '<button id="icMyLeadsBtn" data-active="0" type="button" onclick="setOwnerFilter(\'mine\')" class="ic-filter">Mening kompaniyalarim</button>'+
      '<button id="icUnassignedBtn" data-active="0" type="button" onclick="setOwnerFilter(\'unassigned\')" class="ic-filter">Mas\'uli yo\'q</button>';
    updateOwnerFilterButtons();
  };

})();
