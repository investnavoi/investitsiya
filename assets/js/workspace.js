/* ═══════════════════════════════════════
   XAT YUBORISH — kompaniyalar holati bo'yicha ro'yxat va kompaniya oynasi (Investorlar bazasi sahifasida).
═══════════════════════════════════════ */
(function(){
  'use strict';
  var PAGE_SIZE = 60;
  var TODAY = 'today';
  var view = { stage: TODAY, key: '', contactId: '', query: '', limit: PAGE_SIZE, busy: '' };
  var companies = [], tasks = [], hiddenCount = 0, refreshTimer = null;

  function esc(value){ return escHtml(String(value == null ? '' : value)).replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
  function num(value){ return Number(value).toLocaleString('ru-RU'); }
  function byId(id){ return document.getElementById(id); }
  function isOpen(){ return currentPage === 'investor'; }

  function waiting(stage){
    if(stage === TODAY) return tasks.map(function(t){ return t.company; });
    return companies.filter(function(c){ return c.stage === stage && !c.isRejected; });
  }

  function myId(){ var me = getCurrentMember(); return me ? me.id : ''; }

  function tabsHtml(){
    return '<div class="wk-tabs" role="group" aria-label="Kompaniyalar holati"><button type="button" class="wk-today" data-today aria-pressed="' + (view.stage === TODAY) + '">Bugungi ishlar <b>' + num(tasks.length) + '</b></button>' + WORK_STAGES.map(function(s, i){
      if(i === 0 && !waiting(0).length) return '';
      return '<button type="button" data-open="' + i + '" aria-pressed="' + (view.stage === i) + '">' + s.tab + ' <b>' + num(waiting(i).length) + '</b></button>';
    }).join('') + hiddenHtml() + '</div>';
  }

  function hiddenHtml(){
    if(_isShowingNoEmail) return '<button type="button" class="wk-hidden" data-noemail="">Emaili yo\'qlarni yashirish</button>';
    return hiddenCount ? '<button type="button" class="wk-hidden" data-noemail="1">Emaili yo\'q, yashirilgan: ' + num(hiddenCount) + '</button>' : '';
  }

  /* ── Bosqich ro'yxati ── */
  function filteredCompanies(){
    var q = view.query.toLowerCase().trim();
    // Qidiruv yozilsa, holatidan qat'i nazar butun bazadan izlanadi
    if(!q && view.stage === TODAY) return waiting(TODAY);   // tartibi tayyor
    var source = q ? companies : waiting(view.stage);
    return sortWorkCompanies(source.filter(function(c){
      return !q || [c.name, c.country, uzCountryName(c.country), c.product].concat(c.contacts.map(function(r){ return r.rahbar + ' ' + r.email; })).join(' ').toLowerCase().indexOf(q) !== -1;
    }));
  }

  function coHtml(c, note){
    return '<li><button type="button" class="wk-co" data-key="' + esc(c.key) + '" aria-current="' + (c.key === view.key) + '"><b>' + esc(c.name) + '</b><i>' + note + '</i><small>' +
      esc([uzCountryName(c.country), c.product].filter(Boolean).join(', ') || c.website || 'Ma\'lumoti kam') + '</small></button></li>';
  }

  function todayListHtml(){
    return TODAY_GROUPS.map(function(group){
      var items = tasks.filter(function(t){ return t.group === group.id; });
      if(!items.length) return '';
      return '<h3 class="wk-group">' + group.title + ' <b>' + items.length + '</b></h3><ul>' + items.map(function(t){ return coHtml(t.company, t.note); }).join('') + '</ul>';
    }).join('');
  }

  /* Kim ishlayotgani: tanlansa, faqat o'ziniki va hali biriktirilmaganlar chiqadi */
  function todayHeadHtml(){
    var me = myId();
    return '<div class="wk-me"><label>Kim ishlayapti<select data-me><option value="">Hamma</option>' + TEAM_MEMBERS.map(function(m){
      return '<option value="' + esc(m.id) + '"' + (me === m.id ? ' selected' : '') + '>' + esc(m.name) + '</option>';
    }).join('') + '</select></label><p>Bugun yuborildi: <b>' + countSentToday(companies, new Date(), me) + ' ta</b><br>Kunlik chegara: <b>' + DAILY_LETTERS + ' ta</b></p></div>';
  }

  function listHtml(list){
    if(view.stage === TODAY && !view.query.trim()) return todayListHtml();
    if(!list.length) return '<p class="wk-none">Bu bo\'yicha kompaniya topilmadi.</p>';
    var queued = getQueuedIds();
    return '<ul>' + list.slice(0, view.limit).map(function(c){
      var note = queued.indexOf(String(c.main.id)) !== -1 ? 'Navbatda' : c.stage === 1 && isEmailUnverified(c.main) ? 'Emailni tekshiring' : c.isLetterReady && c.stage === 1 ? (hasLetterErrors(c.main) ? 'Tuzatish kerak' : 'Xat tayyor') : (c.score ? c.score + '% mos' : '');
      return coHtml(c, note);
    }).join('') + '</ul>' + (list.length > view.limit ? '<button type="button" class="wk-more" data-more>Yana ko\'rsatish (' + num(list.length - view.limit) + ')</button>' : '');
  }

  function renderStage(host){
    var isToday = view.stage === TODAY, list = filteredCompanies();
    if(!list.some(function(c){ return c.key === view.key; })){ view.key = list.length ? list[0].key : ''; view.contactId = ''; }
    var company = list.filter(function(c){ return c.key === view.key; })[0];
    if(!waiting(view.stage).length && !view.query){ host.innerHTML = tabsHtml() + queueHtml() + (isToday && companies.length ? '<div class="wk-list">' + todayHeadHtml() + '</div>' : '') + emptyHtml(); return; }
    var scroller = host.querySelector('.wk-items'), keepScroll = scroller ? scroller.scrollTop : 0;
    host.innerHTML = tabsHtml() + queueHtml() + '<div class="wk-stage"><section class="wk-list">' + (isToday ? todayHeadHtml() : '<p>' + WORK_STAGES[view.stage].wait + '</p>') +
      '<input type="search" id="wkSearch" placeholder="Butun bazadan qidirish" aria-label="Kompaniya, odam, davlat yoki mahsulot" value="' + esc(view.query) + '">' +
      fixAllHtml() + '<div class="wk-items">' + listHtml(list) + '</div></section><section class="wk-detail">' + (company ? detailHtml(company) : '') + '</section></div>';
    host.querySelector('.wk-items').scrollTop = keepScroll;
  }

  function emptyHtml(){
    if(companies.length && view.stage === TODAY) return '<div class="wk-empty"><h1>Bugungi ishlar tugadi</h1><p>Yangi xat tayyorlash uchun "Xat yuborish kerak" bo\'limini oching.</p></div>';
    return '<div class="wk-empty"><h1>' + (companies.length ? 'Bu yerda kompaniya yo\'q' : 'Yuklanmoqda...') + '</h1><p>' + (companies.length ? 'Tepadagi boshqa holatni tanlang.' : 'Kompaniyalar bazadan o\'qilyapti.') + '</p></div>';
  }

  /* ── Kompaniya oynasi ── */
  function currentContact(company){
    var task = view.stage === TODAY && tasks.filter(function(t){ return t.company.key === company.key; })[0];
    return company.contacts.filter(function(r){ return String(r.id) === view.contactId; })[0] || (task ? task.contact : company.main);
  }

  function row(label, value){ return '<li><span>' + label + '</span><b>' + (value || '<em>Yo\'q</em>') + '</b></li>'; }

  function link(url, text){
    var href = /^https?:\/\//i.test(url) ? url : 'https://' + url;
    return '<a href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(text) + '</a>';
  }

  function detailHtml(company){
    var rec = currentContact(company), isBusy = view.busy === String(rec.id);
    return '<h1>' + esc(company.name) + '</h1><p class="wk-lead">' + esc([uzCountryName(company.country), company.product].filter(Boolean).join(', ') || 'Davlati va mahsuloti hali aniqlanmagan') + '</p>' +
      contactsHtml(company, rec) + repliesHtml(company) + actionHtml(company, rec, isBusy) + (company.stage >= 3 || (rec.meetings || []).length ? meetingBoxHtml(rec, view.meetingDraft) : '') + (company.stage >= 3 ? outcomeHtml(company, rec) : '') +
      '<div class="wk-set"><label>Mas\'ul<select data-owner><option value="">Biriktirilmagan</option>' + TEAM_MEMBERS.map(function(m){
        return '<option value="' + esc(m.id) + '"' + (getLeadOwner(rec) === m.id ? ' selected' : '') + '>' + esc(m.name) + '</option>';
      }).join('') + '</select></label><label>Holati<select data-status>' + LEAD_STATUSES.map(function(s){
        return '<option value="' + s + '"' + (statusOf(company, rec) === s ? ' selected' : '') + '>' + LEAD_STATUS_LABELS[s] + '</option>';
      }).join('') + '</select></label></div>' +
      '<div class="wk-two"><div><h2>Nega shu kompaniya</h2><ul class="wk-facts">' + row('Mahsulot', esc(company.product)) + row('Davlat', esc(uzCountryName(company.country))) +
        (company.score ? row('Navoiyga mosligi', company.score + '%') : '') + row('Qayerdan topilgan', esc(rec.manba)) + (rec.leadReason ? row('Sabab', esc(rec.leadReason)) : '') + '</ul></div>' +
      '<div><h2>Aloqa</h2><ul class="wk-facts">' + row('Ism', isWorkPlaceholder(rec.rahbar) ? '' : esc(rec.rahbar)) + row('Lavozim', isWorkPlaceholder(rec.lavozim) ? '' : esc(rec.lavozim)) + row('Email', esc(rec.email)) + (rec.emailSource ? row('Email manbasi', link(rec.emailSource, 'Sahifani ochish')) : '') +
        row('Telefon', esc(rec.telefon || rec.tel)) + row('Sayt', company.website ? link(company.website, company.website.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')) : '') +
        (rec.linkedin ? row('LinkedIn', link(rec.linkedin, 'Profilni ochish')) : '') + '</ul></div></div>' + logHtml(rec);
  }

  /* "Natijalar" sahifasidagi tashrif, korxona, yer va javob vaqti shu yerdan olinadi */
  function outcomeHtml(company, rec){
    var at = rec.replyReceivedAt ? new Date(rec.replyReceivedAt) : null;
    var local = at && !isNaN(at) ? toDayKey(at) + 'T' + String(at.getHours()).padStart(2, '0') + ':' + String(at.getMinutes()).padStart(2, '0') : '';
    return '<div class="wk-box"><h2>Natija</h2><p>Bo\'lgan ishni belgilang, "Natijalar" sahifasida hisobga olinadi.</p><div class="wk-bar">' + RESULT_MILESTONES.map(function(m){
      var isOn = hasMilestone(company, m.field);
      return '<button type="button" class="wk-mark" data-mark="' + m.field + '" aria-pressed="' + isOn + '">' + (isOn ? '✓ ' : '') + m.label + '</button>';
    }).join('') + '</div><label class="wk-reply">Javob kelgan vaqti<input type="datetime-local" data-replyat max="' + toDayKey(new Date()) + 'T23:59" value="' + local + '"></label></div>';
  }

  function toggleMilestone(company, rec, field){
    // Belgi boshqa kontaktda turgan bo'lsa, o'sha yerdan olinadi
    var marked = company.contacts.filter(function(r){ return r[field]; })[0], label = RESULT_MILESTONES.filter(function(m){ return m.field === field; })[0].label;
    if(!marked && hasMilestone(company, field)){ toast('Bu uchrashuv natijasidan olingan', 'info'); return; }
    return saveWorkRecord(marked || rec, function(r){ r[field] = marked ? '' : new Date().toISOString(); logLeadActivity(r, 'milestone', marked ? label + ' belgisi olindi' : label); }, marked ? 'Belgi olindi' : 'Belgilandi: ' + label);
  }

  function saveReplyTime(rec, value){
    var at = value ? new Date(value) : null;
    if(at && (isNaN(at) || at > new Date())){ toast('Javob vaqti kelajakda bo\'lmaydi', 'error'); return renderView(); }
    return saveWorkRecord(rec, function(r){ r.replyReceivedAt = at ? at.toISOString() : ''; }, 'Javob vaqti saqlandi');
  }

  function statusOf(company, rec){
    if(rec.statusSetAt || WORK_STAGE_BY_STATUS[rec.status]) return rec.status;
    return ['new', 'new', 'email_sent', 'replied', 'meeting'][company.stage];
  }

  function contactsHtml(company, rec){
    if(company.contacts.length < 2) return '';
    return '<div class="wk-people" role="group" aria-label="Kontaktlar">' + company.contacts.slice(0, 12).map(function(r){
      return '<button type="button" data-contact="' + esc(r.id) + '" aria-pressed="' + (r === rec) + '">' + esc(isWorkPlaceholder(r.rahbar) ? (r.email || 'Kontakt') : r.rahbar) + (r.emailSent ? ' ✓' : '') + '</button>';
    }).join('') + '</div>';
  }

  function repliesHtml(company){
    var messages = getStoredReplies(company), target = findOpenMessage(messages), isBusy = !!view.busy;
    var isAnswered = !!target && messages.some(function(m){ return m.isMine && m.at > target.at; });
    return messages.slice(0, 6).map(function(m){
      var title = m.isMine ? 'Sizning javobingiz' : m.isAuto ? 'Avtomatik javob' : 'Investor javobi';
      return '<div class="wk-box wk-answer' + (m.isMine ? ' is-mine' : '') + '"><h2>' + title + '</h2><small>' + (m.isMine ? 'Kimga: ' + esc(m.to) : esc(m.name || m.from) + ', ' + esc(m.from)) + ', ' + new Date(m.at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + (m.isSpam ? ', spam papkasidan' : '') + '</small>' +
        '<b>' + esc(m.subject) + '</b><p>' + esc(m.text || 'Matni yo\'q') + '</p>' + translationHtml(m, isBusy) +
        (m.files && m.files.length ? '<small>Ilova: ' + esc(m.files.join(', ')) + (m.isMine ? '' : '. <a href="' + WEBMAIL_URL + '" target="_blank" rel="noopener">Faylni Spacemail\'da ochish</a>') + '</small>' : '') +
        (target && m.id === target.id ? answerFormHtml(m, isAnswered, isBusy) : '') + '</div>';
    }).join('');
  }

  function findReply(company, id){
    var message = getStoredReplies(company).find(function(m){ return m.id === id; });
    return { message: message, rec: company.contacts.find(function(r){ return r.id === message.recId; }) };
  }

  function sendAnswer(company, id){
    var now = findReply(company, id), text = document.querySelector('[data-answertext]').value;
    return runBusy(now.rec, function(){ return sendInvestorAnswer(now.rec, now.message, text); });
  }

  function translateReply(company, id){
    var now = findReply(company, id); return runBusy(now.rec, function(){ return translateInvestorReply(now.rec, now.message); }, 'translate');
  }

  function draftAnswer(company, id){
    var now = findReply(company, id);
    if(!canReplaceAnswer(now.message, document.querySelector('[data-answertext]').value)) return;
    return runBusy(now.rec, function(){ return draftInvestorAnswer(now.rec, now.message); }, 'draft');
  }

  function hasReplyNotice(rec){ return _notifications.some(function(n){ return n.fromEmail && n.fromEmail.toLowerCase() === rec.email.toLowerCase(); }); }

  function actionHtml(company, rec, isBusy){
    var wait = isBusy ? ' disabled' : '';
    if(!hasWorkEmail(rec)){
      return '<div class="wk-box"><h2>Email topish</h2><p>Apollo va Google AI orqali qidiriladi. Topilsa, kompaniya keyingi bosqichga o\'tadi.</p><div class="wk-bar"><button type="button" class="wk-go" data-find' + wait + '>' + (isBusy ? 'Qidirilmoqda...' : 'Email topish') + '</button></div>' +
        '<form class="wk-manual" data-manual><input type="email" required placeholder="Yoki emailni o\'zingiz yozing" aria-label="Email"><button type="submit" class="wk-alt">Saqlash</button></form></div>';
    }
    if(isEmailUnverified(rec)) return unverifiedHtml(rec);
    if(company.stage === 2 && isFollowUpDue(rec, new Date())) return followUpHtml(rec, isBusy);
    if(rec.emailSent || company.stage > 1){
      var isReplied = company.stage === 3;
      return '<div class="wk-bar">' + (isReplied
        ? (!getStoredReplies(company).length && hasReplyNotice(rec) ? '<button type="button" class="wk-go" data-reply>Javobni o\'qish</button>' : '')
        : company.stage === 4 ? '<button type="button" class="wk-go" data-set="contract">Shartnoma tuzildi</button><button type="button" class="wk-alt" data-set="loi">Niyat xati (LOI) imzolandi</button>'
        : '<button type="button" class="wk-go" data-set="replied">Javob keldi</button><button type="button" class="wk-alt" data-resend>Qayta yuborish</button>') +
        (rec.emailSentDate ? '<span>Xat ' + esc(rec.emailSentDate) + ' kuni yuborilgan</span>' : '') + '</div>';
    }
    if(!hasWorkLetter(rec)){
      return '<div class="wk-box"><h2>Xat hali yozilmagan</h2><p>AI kompaniya va davlat bozorini o\'rganib xat yozadi. Bu 1-2 daqiqa oladi, xat siz tasdiqlamaguncha yuborilmaydi.</p><div class="wk-bar"><button type="button" class="wk-go" data-write' + wait + '>' + (isBusy ? 'Xat yozilmoqda...' : 'AI xat yozsin') + '</button></div></div>';
    }
    if(getQueuedIds().indexOf(String(rec.id)) !== -1) return queuedLetterHtml(rec);
    var issues = checkLetter(rec.aiLetterData, rec.rahbar);
    return '<div class="wk-box wk-mail"><h2>Tayyor xat</h2>' + scheduleNoteHtml(rec) + issuesHtml(rec, issues, isBusy) + (typeof preSendLeadWarning === 'function' ? preSendLeadWarning(rec) : '') +
      '<input data-subject aria-label="Mavzu" value="' + esc(rec.aiLetterData.subject) + '"><textarea data-body rows="12" aria-label="Xat matni">' + esc(rec.aiLetterData.body) + '</textarea>' + mailFilesHtml(mailFilesKey(rec)) +
      '<div class="wk-bar"><button type="button" class="wk-go" data-approve' + wait + '>Tasdiqlash va keyingisi</button><button type="button" class="wk-alt" data-send' + wait + '>' + (isBusy ? 'Yuborilmoqda...' : 'Hozir yuborish') + '</button><button type="button" class="wk-alt" data-later>Vaqtini belgilash</button><button type="button" class="wk-alt" data-write' + wait + '>Qayta yozdirish</button><span>' + esc(rec.email) + '</span></div></div>';
  }

  function unverifiedHtml(rec){
    return '<div class="wk-box"><h2>Emailni tekshiring</h2><p>' + esc(rec.email) + ' kompaniyaniki ekani tasdiqlanmagan. Saytini ochib solishtiring. Tasdiqlanmaguncha bu manzilga xat yuborilmaydi.</p><div class="wk-bar">' +
      '<button type="button" class="wk-go" data-emailok>To\'g\'ri, tasdiqlayman</button><button type="button" class="wk-alt" data-emailbad>Noto\'g\'ri, o\'chirish</button>' +
      (rec.website ? '<span>' + link(rec.website, 'Saytini ochish') + '</span>' : '') + '</div></div>';
  }

  function issuesHtml(rec, issues, isBusy){
    if(!issues.length) return '<p class="wk-ok">Tekshirildi, xato topilmadi.' + (rec.aiLetterData.original ? ' <button type="button" class="wk-link" data-unfix>Tuzatishdan oldingi matn</button>' : '') + '</p>';
    var canFix = issues.some(function(i){ return i.fix; }), needsAi = issues.some(function(i){ return i.fix === 'ai'; });
    return '<div class="wk-warn"><b>Yuborishdan oldin tuzating</b><ul>' + issues.map(function(i){ return '<li>' + esc(i.text) + '</li>'; }).join('') + '</ul>' +
      (canFix ? '<button type="button" class="wk-alt" data-fix' + (isBusy ? ' disabled' : '') + '>' + (isBusy ? 'Tuzatilmoqda...' : needsAi ? 'AI bilan tuzatish' : 'Tuzatish') + '</button>' : 'Matnni pastda o\'zingiz tuzating.') + '</div>';
  }

  /* Ro'yxat tepasidagi umumiy xabar: oddiy xatolar hamma xatda birdan tuzatiladi */
  function fixableRecords(){
    return (DB.investorCompanies || []).filter(function(r){ return !r.emailSent && hasWorkLetter(r) && checkLetter(r.aiLetterData, r.rahbar).some(function(i){ return i.fix === 'auto' && i.level === 'error'; }); });
  }

  function fixAllHtml(){
    var count = view.stage === 1 || view.stage === TODAY ? fixableRecords().length : 0;
    return count ? '<button type="button" class="wk-fixall" data-fixall>' + count + ' ta xatda oddiy xato bor. Hammasini tuzatish</button>' : '';
  }

  async function fixAll(){
    var list = fixableRecords();
    if(!list.length || view.busy || !canEdit()) return;
    if(!confirm(list.length + ' ta xatda imzo, aloqa va davlat nomlari tuzatiladi. Asl matn saqlanib qoladi. Davom etilsinmi?')) return;
    view.busy = 'all'; toast('Tuzatilmoqda...', 'info');
    var saved = 0;
    for(var i = 0; i < list.length; i++){
      var rec = list[i], before = rec.aiLetterData;
      rec.aiLetterData = Object.assign(autoFixLetter(before), { original: before.original || { subject: before.subject, body: before.body }, fixedAt: new Date().toISOString() });
      if(await fbSave('investorCompanies', rec)) saved++; else rec.aiLetterData = before;
    }
    view.busy = ''; refresh(); renderView();
    toast(saved + ' ta xat tuzatildi' + (saved < list.length ? ', ' + (list.length - saved) + ' tasi saqlanmadi' : ''), saved < list.length ? 'error' : 'success');
  }

  function repairLetter(rec){
    return runBusy(rec, async function(){
      var fixed = await fixLetter(rec);
      await saveWorkRecord(rec, function(r){ r.aiLetterData = fixed; logLeadActivity(r, 'letter', 'Xatdagi xatolar tuzatildi'); }, 'Xat tuzatildi. Yuborishdan oldin o\'qib chiqing.');
    });
  }

  function restoreLetter(rec){
    return saveWorkRecord(rec, function(r){ var o = r.aiLetterData.original; r.aiLetterData = Object.assign({}, r.aiLetterData, { subject: o.subject, body: o.body, original: null }); }, 'Oldingi matn qaytarildi');
  }

  function followUpHtml(rec, isBusy){
    var wait = isBusy ? ' disabled' : '', draft = rec.followUpDraft, days = getSilentDays(rec, new Date());
    var replied = '<button type="button" class="wk-alt" data-set="replied">Javob kelgan</button><button type="button" class="wk-alt" data-set="not_interested">Qiziqmadi</button>';
    if(!draft) return '<div class="wk-box"><h2>' + days + ' kundan beri javob yo\'q</h2><p>AI birinchi xatga tayanib qisqa eslatma yozadi. Siz o\'qib, tasdiqlamaguncha yuborilmaydi. Kelgan javoblarni sayt o\'zi belgilaydi. Odam boshqa manzildan yozgan bo\'lishi ham mumkin, shuning uchun pochtangizga bir qarab qo\'ying.</p><div class="wk-bar"><button type="button" class="wk-go" data-follow' + wait + '>' + (isBusy ? 'Yozilmoqda...' : 'Eslatma yozsin') + '</button>' + replied + '</div></div>';
    return '<div class="wk-box wk-mail"><h2>Eslatma xat (' + ((rec.followUpCount || 0) + 1) + '/' + MAX_FOLLOW_UPS + ')</h2><input data-fsubject aria-label="Mavzu" value="' + esc(draft.subject) + '"><textarea data-fbody rows="10" aria-label="Eslatma matni">' + esc(draft.body) + '</textarea>' + mailFilesHtml(mailFilesKey(rec)) +
      '<div class="wk-bar"><button type="button" class="wk-go" data-fsend' + wait + '>' + (isBusy ? 'Bajarilmoqda...' : 'Yuborish va keyingisi') + '</button><button type="button" class="wk-alt" data-follow' + wait + '>Qayta yozdirish</button>' + replied + '<span>' + esc(rec.email) + '</span></div></div>';
  }

  function logHtml(rec){
    var log = (rec.activityLog || []).slice(-6).reverse();
    return '<form class="wk-manual wk-note" data-note><input required placeholder="Izoh qoldiring" aria-label="Izoh"><button type="submit" class="wk-alt">Qo\'shish</button></form>' +
      (log.length ? '<ul class="wk-log">' + log.map(function(item){
        return '<li>' + esc(item.detail || item.action) + '<small>' + esc(item.by && item.by !== 'unknown' ? memberName(item.by) : 'Noma\'lum') + ', ' + new Date(item.at).toLocaleDateString('ru-RU') + '</small></li>';
      }).join('') + '</ul>' : '');
  }

  /* ── Chizish ── */
  function refresh(){
    refreshTimer = null;
    companies = buildWorkCompanies();
    hiddenCount = countHiddenCompanies();
    companies.forEach(function(c){ c.countryCode = getInvestorGeoStateCode(c.contacts.filter(function(r){ return r.davlat || r.country || r.manzil; })[0] || c.main, {}); });
    updateTasks();
    if(!isOpen()) return;
    // Yozib turgan paytda oynani qayta chizmaymiz
    var active = document.activeElement;
    if(active && active.closest('#workHost') && /INPUT|TEXTAREA|SELECT/.test(active.tagName)) return;
    renderView();
  }

  function updateTasks(){
    tasks = buildTodayTasks(companies, new Date(), myId(), getQueuedIds());
    var button = byId('heroToday');
    if(!button) return;
    button.hidden = !companies.length;
    button.textContent = tasks.length ? 'Bugungi ishlar: ' + tasks.length + ' ta' : 'Bugungi ishlar tugadi';
  }

  function openToday(){
    open(TODAY);
    byId('workHost').scrollIntoView({ block: 'start', behavior: GlobeKit.isStill ? 'auto' : 'smooth' });
  }

  function renderView(){
    var host = byId('workHost');
    if(!host) return;
    renderStage(host);
  }

  function schedule(){ if(!refreshTimer) refreshTimer = setTimeout(refresh, 120); }

  function open(stage, options){
    options = options || {};
    view = Object.assign({}, view, { stage: stage, query: '', key: options.key || '', contactId: '', limit: PAGE_SIZE, meetingDraft: null });
    renderView();
  }

  function selected(){
    var company = companies.filter(function(c){ return c.key === view.key; })[0];
    return company ? { company: company, rec: currentContact(company) } : null;
  }

  /* ── Amallar ── */
  function canEdit(){
    if(isAdmin) return true;
    toast('Bu amal uchun admin sifatida kiring', 'error');
    return false;
  }

  async function runBusy(rec, work, aiTask){
    if(view.busy || !canEdit()) return;
    view.busy = String(rec.id); _mailAiTask = aiTask || ''; renderView();
    try { await work(); }
    catch(e){ console.error(e); toast('Bajarilmadi: ' + (e.message || e.text || 'noma\'lum xato'), 'error'); }
    finally { view.busy = ''; _mailAiTask = ''; refresh(); renderView(); }
  }

  function nextKey(){
    var list = filteredCompanies(), index = list.findIndex(function(c){ return c.key === view.key; });
    var next = list[index + 1] || list[index - 1];
    return next ? next.key : '';
  }

  function writeLetter(rec){
    return runBusy(rec, async function(){
      _investorAiTargetId = String(rec.id);
      await generateAiLetterForScope('investor');
    });
  }

  function sendLetter(rec){
    if(!confirmLetterErrors(rec)) return;
    var following = nextKey();
    return runBusy(rec, async function(){
      emailTarget = rec;
      await sendInvestorMail(rec.aiLetterData.body);
      if(!rec.emailSent) throw new Error('email xizmati xatni qabul qilmadi');
      view.key = following; view.contactId = '';
    });
  }

  async function approveLetter(rec){
    if(!canEdit() || !confirmLetterErrors(rec)) return;
    var following = nextKey();
    try { await addToQueue(rec, Date.now()); } catch(e){ console.error(e); toast('Navbatga qo\'shilmadi: ' + e.message, 'error'); return; }
    view = Object.assign({}, view, { key: following, contactId: '' });
    refresh(); renderView();
  }

  function writeReminder(rec){
    return runBusy(rec, async function(){
      var draft = await writeFollowUp(rec);
      await saveWorkRecord(rec, function(r){ r.followUpDraft = draft; });
    });
  }

  function sendReminder(rec){
    var following = nextKey(), draft = Object.assign({}, rec.followUpDraft), before = rec.emailSentAt;
    if(!String(draft.body || '').trim()){ toast('Eslatma matni bo\'sh', 'error'); return; }
    if(!confirmLetterErrors({ rahbar: rec.rahbar, aiLetterData: draft })) return;
    return runBusy(rec, async function(){
      // Mavzu eslatmaniki bo'lsin; birinchi xat yozuvda o'zgarmay qoladi
      emailTarget = Object.assign({}, rec, { aiLetterData: { subject: draft.subject, body: draft.body } });
      await sendInvestorMail(draft.body);
      if(rec.emailSentAt === before) throw new Error('email xizmati xatni qabul qilmadi');
      // Xat ketib bo'ldi: baza yozmasa ham belgi qoladi, aks holda ikkinchi marta yuboriladi
      rec.followUpCount = (rec.followUpCount || 0) + 1;
      rec.followUps = (rec.followUps || []).concat({ at: rec.emailSentAt, subject: draft.subject, body: draft.body });
      rec.followUpDraft = null;
      view = Object.assign({}, view, { key: following, contactId: '' });
      if(!(await fbSave('investorCompanies', rec))) toast('Eslatma yuborildi, lekin bazaga yozilmadi', 'error');
    });
  }

  function saveReminderDraft(rec){
    return saveWorkRecord(rec, function(r){
      r.followUpDraft = Object.assign({}, r.followUpDraft, { subject: document.querySelector('[data-fsubject]').value, body: document.querySelector('[data-fbody]').value });
    });
  }

  function saveDraft(rec){
    return saveWorkRecord(rec, function(r){
      r.aiLetterData = Object.assign({}, r.aiLetterData, { subject: document.querySelector('[data-subject]').value, body: document.querySelector('[data-body]').value });
    });
  }

  function saveManualEmail(rec, email){
    if(!canEdit()) return;
    view.key = nextKey();
    return saveWorkRecord(rec, function(r){ r.email = email.trim(); logLeadActivity(r, 'email', 'Email qo\'lda kiritildi'); }, 'Email saqlandi, kompaniya keyingi bosqichga o\'tdi');
  }

  function onClick(e){
    var t = e.target.closest('button'); if(!t) return;
    var d = t.dataset, now = selected();
    if('noemail' in d){ view.stage = d.noemail ? 0 : TODAY; setNoEmailVisible(d.noemail); refresh(); return; }
    if('today' in d) return open(TODAY);
    if(d.open) return open(Number(d.open));
    if(d.key){ view = Object.assign({}, view, { key: d.key, contactId: '', meetingDraft: null }); renderView(); var box = document.querySelector('.wk-detail'); if(box && window.innerWidth < 1000) box.scrollIntoView({ block: 'start' }); return; }
    if('fixall' in d) return fixAll();
    if('more' in d){ view.limit += PAGE_SIZE * 2; return renderView(); }
    if(!now) return;
    if(d.meetingResult) return canEdit() && finishMeeting(now.rec, d.meetingId, d.meetingResult);
    if(d.meetingDelete) return canEdit() && removeMeeting(now.rec, d.meetingDelete);
    if(d.contact){ view.contactId = d.contact; return renderView(); }
    if('find' in d) return runBusy(now.rec, function(){ return findContactsForInvestorRecord(now.rec.id); });
    if('write' in d) return writeLetter(now.rec);
    if('fix' in d) return canEdit() && repairLetter(now.rec);
    if('unfix' in d) return canEdit() && restoreLetter(now.rec);
    if(d.mark) return canEdit() && toggleMilestone(now.company, now.rec, d.mark);
    if('emailok' in d) return canEdit() && saveWorkRecord(now.rec, function(r){ r.unverifiedEmail = ''; logLeadActivity(r, 'email', 'Email tasdiqlandi'); }, 'Email tasdiqlandi');
    if('emailbad' in d) return canEdit() && saveWorkRecord(now.rec, function(r){ logLeadActivity(r, 'email', 'Noto\'g\'ri email o\'chirildi: ' + r.email); r.email = ''; r.unverifiedEmail = ''; }, 'Email o\'chirildi');
    if('approve' in d) return approveLetter(now.rec);
    if('send' in d) return sendLetter(now.rec);
    if('follow' in d) return writeReminder(now.rec);
    if('fsend' in d) return sendReminder(now.rec);
    if(d.answer) return sendAnswer(now.company, d.answer);
    if(d.answerai) return draftAnswer(now.company, d.answerai);
    if(d.translate) return translateReply(now.company, d.translate);
    if('later' in d) return openScheduleModal(now.rec.id);
    if('resend' in d) return openEmailModal(now.rec.id);
    if('reply' in d) return openCompanyReply(now.rec.email);
    if(d.set && canEdit()) return setWorkStatus(now.rec, d.set);
  }

  function onChange(e){
    var now = selected(), t = e.target;
    if(t.matches('[data-me]')){ t.blur(); setMyTeamMember(t.value); return refresh(); }
    if(!now || !t.closest('.wk-detail') || t.closest('[data-meeting]')) return;
    if(t.matches('[data-subject],[data-body]')) return saveDraft(now.rec);
    if(t.matches('[data-fsubject],[data-fbody]')) return saveReminderDraft(now.rec);
    if(!canEdit()) return renderView();
    if(t.matches('[data-replyat]')){ t.blur(); return saveReplyTime(now.rec, t.value); }
    if(t.matches('[data-owner]')){ t.blur(); return assignLeadOwner(now.rec.id, t.value); }
    if(t.matches('[data-status]')){ t.blur(); return setWorkStatus(now.rec, t.value); }
  }

  function onSubmit(e){
    var now = selected(), form = e.target;
    if(now && form.matches('[data-meeting]')){
      e.preventDefault();
      if(document.activeElement) document.activeElement.blur();
      var values = Object.fromEntries(new FormData(form));
      if(canEdit()) addMeeting(now.rec, values).then(function(isSaved){ if(isSaved){ view.meetingDraft = null; renderView(); } });
      return;
    }
    if(!now || !form.matches('[data-manual],[data-note]')) return;
    e.preventDefault();
    var input = form.querySelector('input'), value = input.value.trim();
    input.blur();
    if(form.matches('[data-manual]')) return saveManualEmail(now.rec, value);
    if(canEdit()) saveWorkRecord(now.rec, function(r){ logLeadActivity(r, 'note', value); }, 'Izoh saqlandi');
  }

  function onSearch(e){
    var meetingForm = e.target.closest('[data-meeting]');
    if(meetingForm) view.meetingDraft = Object.fromEntries(new FormData(meetingForm));
    if(e.target.id !== 'wkSearch') return;
    view.query = e.target.value; view.limit = PAGE_SIZE;
    var list = filteredCompanies();
    document.querySelector('.wk-items').innerHTML = listHtml(list);
  }

  byId('workHost').addEventListener('click', onClick);
  byId('workHost').addEventListener('change', onChange);
  byId('workHost').addEventListener('submit', onSubmit);
  byId('workHost').addEventListener('input', onSearch);

  byId('heroToday').addEventListener('click', openToday);

  window.scheduleWorkspace = schedule;
  window.renderWorkspace = function(){ renderView(); schedule(); };
  window.openWorkStage = open;
})();
