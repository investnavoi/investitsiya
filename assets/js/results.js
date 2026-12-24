/* ═══════════════════════════════════════
   NATIJALAR → UMUMIY. To'rt savolga javob beradi: hozir ahvol qanday,
   shu davrda nima qilindi, kimga e'tibor kerak, kim nima qildi.
   Ishlar bajarilgan kuni bo'yicha sanaladi (kompaniya qo'shilgan kuni bo'yicha emas).
═══════════════════════════════════════ */
var RESULT_PERIODS = [
  { id: 'week', label: 'Shu hafta', before: 'o\'tgan hafta' },
  { id: 'month', label: 'Shu oy', before: 'o\'tgan oy' },
  { id: 'year', label: 'Shu yil', before: 'o\'tgan yil' },
  { id: 'all', label: 'Hammasi', before: '' }
];
var RESULT_METRICS = [
  { id: 'added', label: 'yangi kompaniya' }, { id: 'sent', label: 'yuborilgan xat' }, { id: 'replies', label: 'javob' },
  { id: 'held', label: 'o\'tgan uchrashuv' }, { id: 'deals', label: 'kelishuv' }
];

/* Qaytadi: { from, to, before: { from, to } | null } — kun kalitlari, ikkala chegara ham kiradi */
function getResultPeriod(id, now){
  var y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  function range(a, b){ return { from: toDayKey(a), to: toDayKey(b) }; }
  if(id === 'week'){
    var monday = d - (now.getDay() + 6) % 7;
    return Object.assign(range(new Date(y, m, monday), new Date(y, m, monday + 6)), { before: range(new Date(y, m, monday - 7), new Date(y, m, monday - 1)) });
  }
  if(id === 'month') return Object.assign(range(new Date(y, m, 1), new Date(y, m + 1, 0)), { before: range(new Date(y, m - 1, 1), new Date(y, m, 0)) });
  if(id === 'year') return Object.assign(range(new Date(y, 0, 1), new Date(y, 11, 31)), { before: range(new Date(y - 1, 0, 1), new Date(y - 1, 11, 31)) });
  return { from: '0000-01-01', to: '9999-12-31', before: null };
}

/* Qaytadi: { added, sent, replies, held, deals, people: { xodimId: { sent, replies, held, deals } } }.
   Xat yuborgan odamga, qolgan natija kompaniyaning mas'uliga yoziladi. */
function countResults(companies, range){
  function isIn(day){ return day >= range.from && day <= range.to; }
  var total = { added: 0, sent: 0, replies: 0, held: 0, deals: 0, people: {} };
  function add(metric, person, count){
    if(!count) return;
    total[metric] += count;
    if(metric === 'added') return;
    total.people[person] = Object.assign({ sent: 0, replies: 0, held: 0, deals: 0 }, total.people[person]);
    total.people[person][metric] += count;
  }
  companies.forEach(function(c){
    function has(read){ return c.contacts.some(function(r){ return read(r).some(isIn); }) ? 1 : 0; }
    var first = c.contacts.map(function(r){ return toLocalDay(r.createdAt || r.sana); }).filter(Boolean).sort()[0];
    add('added', '', first && isIn(first) ? 1 : 0);
    c.contacts.forEach(function(r){ add('sent', r.sentBy || '', getSentDays(r).filter(isIn).length); });
    add('replies', c.owner, has(getReplyDays));
    add('deals', c.owner, has(getDealDays));
  });
  collectMeetings(companies).forEach(function(i){
    if(isIn(i.meeting.date) && i.meeting.result && i.meeting.result !== 'missed') add('held', i.company.owner || i.meeting.by || '', 1);
  });
  return total;
}

/* Davlat yoki mahsulot bo'yicha: kompaniyasi ko'pi oldinda, noma'lumi oxirida */
function rankResults(companies, read){
  var groups = {};
  companies.forEach(function(c){
    var known = read(c), name = known || 'Ko\'rsatilmagan', g = groups[name] = groups[name] || { name: name, isKnown: !!known, total: 0, contacted: 0, replied: 0 };
    g.total++;
    if(c.stage >= 2) g.contacted++;
    if(c.stage >= 3) g.replied++;
  });
  return Object.keys(groups).map(function(k){ return groups[k]; })
    .sort(function(a, b){ return b.isKnown - a.isKnown || b.total - a.total || b.replied - a.replied || a.name.localeCompare(b.name); });
}

function getRecentActivity(companies, limit){
  return companies.reduce(function(all, c){
    c.contacts.forEach(function(r){ (r.activityLog || []).forEach(function(a){ if(a.at) all.push({ at: a.at, by: a.by, text: a.detail || a.action, company: c }); }); });
    return all;
  }, []).sort(function(a, b){ return b.at.localeCompare(a.at); }).slice(0, limit);
}

/* Holati bor-u, qaysi kuni bo'lgani yozilmagan kompaniyalar — davr hisobiga kirmaydi */
function countUndated(companies){
  return companies.filter(function(c){
    return c.stage >= 2 && !c.contacts.some(function(r){ return getSentDays(r).length || getReplyDays(r).length || getDealDays(r).length || (r.meetings || []).length; });
  }).length;
}

(function(){
  'use strict';
  var host = document.getElementById('crm-sec-dashboard');
  if(!host) return;
  var LIST_LIMIT = 6, period = 'month', companies = [];
  var STEPS = [
    { stage: 1, label: 'Xat yuborish kerak', hint: 'emaili bor, hali yozilmagan' }, { stage: 2, label: 'Javob kutilmoqda', hint: 'xat yuborilgan' },
    { stage: 3, label: 'Javob berdi', hint: 'uchrashuvga chaqiring' }, { stage: 4, label: 'Kelishuv', hint: 'uchrashuv va shartnoma' }
  ];

  function num(value){ return Number(value).toLocaleString('ru-RU'); }

  function nowHtml(){
    var active = companies.filter(function(c){ return !c.isRejected; }), rejected = companies.length - active.length;
    var noEmail = active.filter(function(c){ return c.stage === 0; }).length;
    var notes = [noEmail ? num(noEmail) + ' tasida email yo\'q' : '', rejected ? num(rejected) + ' tasi qiziqmadi' : ''].filter(Boolean);
    return '<section class="rs-card"><h2>Hozir ' + num(companies.length) + ' ta kompaniya qaysi bosqichda</h2><ol class="rs-steps">' + STEPS.map(function(s){
      return '<li><button type="button" data-stage="' + s.stage + '"><b>' + num(active.filter(function(c){ return c.stage === s.stage; }).length) + '</b><span>' + s.label + '</span><small>' + s.hint + '</small></button></li>';
    }).join('') + '</ol>' + (notes.length ? '<p class="rs-note">Yana ' + notes.join(', ') + '.</p>' : '') + '</section>';
  }

  function periodHtml(now, before){
    var meta = RESULT_PERIODS.filter(function(p){ return p.id === period; })[0];
    var ready = companies.filter(function(c){ return c.stage === 1 && c.isLetterReady && !c.isRejected; }).length, undated = countUndated(companies);
    return '<section class="rs-card"><header><h2>Nima qilindi</h2><div class="rs-periods" role="group" aria-label="Davr">' + RESULT_PERIODS.map(function(p){
      return '<button type="button" data-period="' + p.id + '" aria-pressed="' + (p.id === period) + '">' + p.label + '</button>';
    }).join('') + '</div></header><div class="rs-nums">' + RESULT_METRICS.map(function(m){
      return '<div><b' + (now[m.id] ? '' : ' class="is-zero"') + '>' + num(now[m.id]) + '</b><span>' + m.label + '</span>' + (before ? '<small>' + meta.before + ' ' + num(before[m.id]) + '</small>' : '') + '</div>';
    }).join('') + '</div>' +
      (!now.sent && ready ? '<div class="rs-hint"><p>' + (period === 'all' ? 'Yuborilgan sanasi yozilgan xat yo\'q. ' : meta.label + ' hali xat yuborilmagan. ') + num(ready) + ' ta kompaniyaga xat tayyor turibdi.' + '</p><button type="button" class="wk-go" data-stage="today">Bugungi ishlarni ochish</button></div>' : '') +
      (undated ? '<p class="rs-note">' + num(undated) + ' ta kompaniyada xat yoki javob kuni yozilmagan, ular bu hisobga kirmagan.</p>' : '') + '</section>';
  }

  function attentionHtml(){
    var today = toDayKey(new Date()), tasks = buildTodayTasks(companies, new Date(), '').filter(function(t){ return t.group !== 'send'; });
    var coming = collectMeetings(companies).filter(function(i){ return !i.meeting.result && i.meeting.date > today; })
      .map(function(i){ return { company: i.company, title: 'Uchrashuv', note: formatMeetingDay(i.meeting.date) + ', ' + i.meeting.time }; });
    var titles = { meeting: 'Uchrashuv', reply: 'Javob berdi', followup: 'Jim qoldi' };
    var rows = tasks.map(function(t){ return { company: t.company, title: titles[t.group], note: t.group === 'reply' ? '' : t.note }; }).concat(coming);
    return '<section class="rs-card"><h2>Kimga e\'tibor kerak</h2>' + (rows.length ? '<ul class="rs-list">' + rows.slice(0, LIST_LIMIT).map(function(r){
      return '<li><button type="button" data-company="' + escMeeting(r.company.key) + '"><b>' + escMeeting(r.company.name) + '</b><span>' + escMeeting(countryName(r.company)) + '</span><i>' + r.title + (r.note ? ', ' + escMeeting(r.note) : '') + '</i></button></li>';
    }).join('') + '</ul>' + (rows.length > LIST_LIMIT ? '<p class="rs-note">Yana ' + (rows.length - LIST_LIMIT) + ' ta "Bugungi ishlar"da.</p>' : '') : '<p class="rs-note">Hozir javob kutayotgan yoki jim qolgan kompaniya yo\'q.</p>') + '</section>';
  }

  function teamHtml(now){
    var owned = companies.reduce(function(all, c){ all[c.owner] = (all[c.owner] || 0) + 1; return all; }, {});
    var rows = TEAM_MEMBERS.map(function(m){ return { id: m.id, name: m.name }; }).map(function(m){
      return Object.assign(m, { owned: owned[m.id] || 0 }, now.people[m.id] || { sent: 0, replies: 0, held: 0, deals: 0 });
    });
    function isBusy(r){ return r.owned || r.sent || r.replies || r.held || r.deals; }
    var busy = rows.filter(isBusy).sort(function(a, b){ return b.deals - a.deals || b.replies - a.replies || b.sent - a.sent || b.owned - a.owned; }), idle = rows.filter(function(r){ return !isBusy(r); });
    var other = Object.assign({ name: 'Xodimi yozilmagan', owned: owned[''] || 0, isOther: true }, now.people[''] || { sent: 0, replies: 0, held: 0, deals: 0 });
    return '<section class="rs-card"><h2>Kim nima qildi</h2><div class="rs-scroll"><table class="rs-table"><thead><tr><th>Xodim</th><th>Kompaniyasi</th><th>Xat</th><th>Javob</th><th>Uchrashuv</th><th>Kelishuv</th></tr></thead><tbody>' +
      busy.concat(isBusy(other) ? other : []).map(function(r){
        return '<tr' + (r.isOther ? ' class="is-other"' : '') + '><th scope="row">' + escMeeting(r.name) + '</th>' + [r.owned, r.sent, r.replies, r.held, r.deals].map(function(v){ return '<td' + (v ? '' : ' class="is-zero"') + '>' + num(v) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>' + (idle.length ? '<p class="rs-note">Hali natijasi yo\'q: ' + escMeeting(idle.map(function(r){ return r.name; }).join(', ')) + '.</p>' : '') + '</section>';
  }

  function rankHtml(title, items){
    var top = items.slice(0, LIST_LIMIT), max = Math.max.apply(null, top.map(function(i){ return i.total; }).concat(1));
    return '<section class="rs-card"><h2>' + title + '</h2><ul class="rs-rank">' + top.map(function(i){
      return '<li><div><b>' + escMeeting(i.name) + '</b><span>' + num(i.total) + ' ta</span></div><div class="rs-bar"><i style="width:' + Math.max(2, i.total / max * 100) + '%"></i></div><small>' +
        (i.contacted ? num(i.contacted) + ' tasiga yozilgan, ' + num(i.replied) + ' tasi javob bergan' : 'hali yozilmagan') + '</small></li>';
    }).join('') + '</ul>' + (items.length > LIST_LIMIT ? '<p class="rs-note">Yana ' + (items.length - LIST_LIMIT) + ' ta.</p>' : '') + '</section>';
  }

  function activityHtml(){
    var items = getRecentActivity(companies, LIST_LIMIT);
    return '<section class="rs-card"><h2>So\'nggi ishlar</h2>' + (items.length ? '<ul class="rs-list">' + items.map(function(a){
      var who = TEAM_MEMBERS.filter(function(m){ return m.id === a.by; })[0];
      return '<li><button type="button" data-company="' + escMeeting(a.company.key) + '"><b>' + escMeeting(a.company.name) + '</b><span>' + escMeeting(a.text) + '</span><i>' + (who ? escMeeting(who.name) + ', ' : '') + formatMeetingDay(toLocalDay(a.at)) + '</i></button></li>';
    }).join('') + '</ul>' : '<p class="rs-note">Hali ish qayd etilmagan.</p>') + '</section>';
  }

  /* "Granite, Crude - Granit, xom" → o'zbekcha qismi */
  function productName(c){ var parts = c.product.split(' - '); return (parts[1] || parts[0]).trim(); }
  /* Bazada "Turkey" ham, "Turkiya" ham bor — bayrog'i orqali o'zbekcha nomga keltiramiz */
  function countryName(c){
    if(!c.country) return '';
    var prefix = getFinderCountryFlag(c.country) + ' ', match = TRADE_COUNTRIES.filter(function(t){ return t.n.indexOf(prefix) === 0; })[0];
    return match ? match.n.slice(prefix.length) : c.country;
  }

  function render(){
    companies = buildWorkCompanies();
    if(!companies.length){ host.innerHTML = '<section class="rs-card"><h2>Yuklanmoqda...</h2><p class="rs-note">Kompaniyalar bazadan o\'qilyapti.</p></section>'; return; }
    var range = getResultPeriod(period, new Date()), now = countResults(companies, range), before = range.before ? countResults(companies, range.before) : null;
    host.innerHTML = '<div class="rs">' + nowHtml() + periodHtml(now, before) + '<div class="rs-two">' + attentionHtml() + teamHtml(now) + '</div><div class="rs-three">' +
      rankHtml('Davlatlar', rankResults(companies, countryName)) + rankHtml('Mahsulotlar', rankResults(companies, productName)) + activityHtml() + '</div></div>';
  }

  host.addEventListener('click', function(e){
    var button = e.target.closest('button');
    if(!button) return;
    if(button.dataset.period){
      period = button.dataset.period; render();
      return host.querySelector('[data-period="' + period + '"]').focus();
    }
    if(button.dataset.stage) return openWorkFrom(button.dataset.stage === 'today' ? 'today' : Number(button.dataset.stage));
    var company = companies.filter(function(c){ return c.key === button.dataset.company; })[0];
    if(company) openWorkFrom(company.stage, company.key);
  });

  window.renderResults = render;
})();
