/* ═══════════════════════════════════════
   UCHRASHUVLAR — kompaniya yozuvida saqlanadi (rec.meetings), alohida
   kolleksiya kerak emas. Taqvim "Natijalar" ichida, belgilash esa
   kompaniya oynasida ham, taqvimda ham bor. Vaqt — Toshkent bo'yicha.
═══════════════════════════════════════ */
var MEETING_TYPES = ['Zoom', 'Ofisda', 'Telefon', 'Navoiyga tashrif'];
var MEETING_RESULTS = { interested: 'Qiziqdi', later: 'Keyinroq', rejected: 'Rad etdi', missed: 'Bo\'lmadi' };
var MONTH_NAMES = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];

function toDayKey(date){
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
}

function collectMeetings(companies){
  return companies.reduce(function(all, company){
    company.contacts.forEach(function(rec){
      (rec.meetings || []).forEach(function(meeting){ all.push({ meeting: meeting, company: company, rec: rec }); });
    });
    return all;
  }, []).sort(function(a, b){ return (a.meeting.date + a.meeting.time).localeCompare(b.meeting.date + b.meeting.time); });
}

/* Bugungi uchrashuvlar va o'tib ketgan, natijasi yozilmaganlari. Kompaniya bir marta chiqadi. */
function getMeetingTasks(companies, now){
  var today = toDayKey(now), used = [];
  return collectMeetings(companies).filter(function(item){
    if(item.meeting.result || item.meeting.date > today || used.indexOf(item.company) !== -1) return false;
    used.push(item.company);
    return true;
  }).map(function(item){
    return { group: 'meeting', company: item.company, contact: item.rec, note: item.meeting.date === today ? 'Bugun ' + item.meeting.time : 'Natijasi yo\'q' };
  });
}

/* Bir kun + bir vaqtda ikkita uchrashuv belgilanib qolmasin */
function findMeetingClash(companies, date, time){
  return collectMeetings(companies).filter(function(item){ return item.meeting.date === date && item.meeting.time === time && !item.meeting.result; })[0] || null;
}

function buildMonthGrid(year, month){
  var first = new Date(year, month, 1), start = 1 - (first.getDay() + 6) % 7;   // hafta dushanbadan
  var weeks = Math.ceil((new Date(year, month + 1, 0).getDate() + 1 - start) / 7);
  return Array.from({ length: weeks * 7 }, function(_, i){
    var day = new Date(year, month, start + i);
    return { key: toDayKey(day), day: day.getDate(), isOutside: day.getMonth() !== month };
  });
}

/* ── Saqlash ── */
function addMeeting(rec, values){
  if(!values.date || !values.time){ toast('Uchrashuv kuni va vaqtini tanlang', 'error'); return Promise.resolve(false); }
  var clash = findMeetingClash(buildWorkCompanies(), values.date, values.time);
  if(clash && !confirm('Bu vaqtda ' + clash.company.name + ' bilan uchrashuv bor. Baribir belgilansinmi?')) return Promise.resolve(false);
  var meeting = { id: 'm' + Date.now(), date: values.date, time: values.time, type: values.type, place: String(values.place || '').trim(), result: '', note: '', by: (getCurrentMember() || {}).id || '', createdAt: new Date().toISOString() };
  return saveWorkRecord(rec, function(r){
    r.meetings = (r.meetings || []).concat(meeting);
    if((WORK_STAGE_BY_STATUS[r.status] || 0) < 4){
      r.status = 'meeting'; r.pipelineStage = 'meeting'; r.statusSetAt = new Date().toISOString();
    }
    logLeadActivity(r, 'meeting', 'Uchrashuv belgilandi: ' + formatMeetingDay(meeting.date) + ', ' + meeting.time + ' (' + meeting.type + ')');
  }, 'Uchrashuv belgilandi');
}

function finishMeeting(rec, id, result){
  var note = prompt(MEETING_RESULTS[result] + '. Qisqa xulosa yozing (ixtiyoriy):', '');
  if(note === null) return Promise.resolve(false);
  return saveWorkRecord(rec, function(r){
    r.meetings = r.meetings.map(function(m){ return m.id === id ? Object.assign({}, m, { result: result, note: note.trim() }) : m; });
    if(result === 'rejected'){ r.status = 'not_interested'; r.pipelineStage = 'new'; r.statusSetAt = new Date().toISOString(); }
    logLeadActivity(r, 'meeting', 'Uchrashuv natijasi: ' + MEETING_RESULTS[result] + (note.trim() ? '. ' + note.trim() : ''));
  }, 'Natija saqlandi');
}

function removeMeeting(rec, id){
  if(!confirm('Uchrashuv o\'chirilsinmi?')) return Promise.resolve(false);
  return saveWorkRecord(rec, function(r){
    r.meetings = r.meetings.filter(function(m){ return m.id !== id; });
    logLeadActivity(r, 'meeting', 'Uchrashuv bekor qilindi');
  }, 'Uchrashuv o\'chirildi');
}

/* ── Ko'rinish ── */
function escMeeting(value){ return escHtml(String(value == null ? '' : value)).replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }

function formatMeetingDay(key){
  var parts = key.split('-');
  return Number(parts[2]) + '-' + MONTH_NAMES[Number(parts[1]) - 1].toLowerCase();
}

function meetingFieldsHtml(draft){
  draft = draft || {};
  return '<label>Kuni<input type="date" name="date" required value="' + escMeeting(draft.date) + '"></label>' +
    '<label>Vaqti<input type="time" name="time" required value="' + escMeeting(draft.time || '15:00') + '"></label>' +
    '<label>Turi<select name="type">' + MEETING_TYPES.map(function(t){ return '<option' + (draft.type === t ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select></label>' +
    '<label class="mt-wide">Havola yoki joyi<input name="place" value="' + escMeeting(draft.place) + '" placeholder="Zoom havolasi yoki manzil"></label>';
}

function meetingPlaceHtml(place){
  if(!place) return '';
  return /^https?:\/\//i.test(place) ? '<a href="' + escMeeting(place) + '" target="_blank" rel="noopener">Havolani ochish</a>' : escMeeting(place);
}

function meetingBoxHtml(rec, draft){
  var today = toDayKey(new Date());
  var rows = (rec.meetings || []).slice().sort(function(a, b){ return b.date.localeCompare(a.date); }).map(function(m){
    var actions = m.result ? '<b>' + MEETING_RESULTS[m.result] + '</b>' + (m.note ? '<small>' + escMeeting(m.note) + '</small>' : '')
      : (m.date <= today ? Object.keys(MEETING_RESULTS).map(function(k){ return '<button type="button" class="wk-alt" data-meeting-id="' + escMeeting(m.id) + '" data-meeting-result="' + k + '">' + MEETING_RESULTS[k] + '</button>'; }).join('') : '') +
        '<button type="button" class="wk-link" data-meeting-delete="' + escMeeting(m.id) + '">Bekor qilish</button>';
    return '<li><div><b>' + formatMeetingDay(m.date) + ', ' + escMeeting(m.time) + '</b><span>' + escMeeting(m.type) + ' ' + meetingPlaceHtml(m.place) + '</span></div><div class="wk-bar">' + actions + '</div></li>';
  }).join('');
  return '<div class="wk-box"><h2>Uchrashuv</h2>' + (rows ? '<ul class="mt-rows">' + rows + '</ul>' : '') +
    '<form class="mt-form" data-meeting>' + meetingFieldsHtml(draft) + '<button type="submit" class="wk-go">Belgilash</button></form></div>';
}

/* Natijalar sahifasidan ish oynasiga o'tish: bosqich ro'yxati yoki aniq kompaniya */
function openWorkFrom(stage, key){
  showPage('investor');
  openWorkStage(stage, { key: key || '' });
  document.getElementById('workHost').scrollIntoView({ block: 'start' });
}

/* ── Taqvim (Natijalar → Uchrashuvlar) ── */
(function(){
  'use strict';
  var host = document.getElementById('crm-sec-meetings');
  if(!host) return;
  var now = new Date(), shown = { year: now.getFullYear(), month: now.getMonth() }, picked = toDayKey(now), companies = [];

  function rowHtml(item){
    var m = item.meeting;
    return '<li><button type="button" data-company="' + escMeeting(item.company.key) + '"><b>' + escMeeting(item.company.name) + '</b><span>' + formatMeetingDay(m.date) + ', ' + escMeeting(m.time) + ', ' + escMeeting(m.type) + '</span>' +
      (m.result ? '<i>' + MEETING_RESULTS[m.result] + '</i>' : '') + '</button></li>';
  }

  function listHtml(title, items, empty){
    if(!items.length && !empty) return '';
    return '<h3>' + title + '</h3>' + (items.length ? '<ul>' + items.map(rowHtml).join('') + '</ul>' : '<p>' + empty + '</p>');
  }

  function render(){
    companies = buildWorkCompanies();
    var all = collectMeetings(companies), today = toDayKey(new Date());
    var overdue = all.filter(function(i){ return i.meeting.date < today && !i.meeting.result; });
    var next = all.filter(function(i){ return i.meeting.date >= today && !i.meeting.result; }).slice(0, 8);
    host.innerHTML = '<div class="mt-page"><section class="mt-cal"><header><h2>' + MONTH_NAMES[shown.month] + ' ' + shown.year + '</h2>' +
      '<button type="button" data-step="-1" aria-label="Oldingi oy">←</button><button type="button" data-step="0">Bugun</button><button type="button" data-step="1" aria-label="Keyingi oy">→</button></header>' +
      '<div class="mt-grid"><b>Du</b><b>Se</b><b>Cho</b><b>Pa</b><b>Ju</b><b>Sha</b><b>Ya</b>' + buildMonthGrid(shown.year, shown.month).map(function(d){
        var items = all.filter(function(i){ return i.meeting.date === d.key; });
        return '<button type="button" data-day="' + d.key + '" aria-pressed="' + (picked === d.key) + '" class="' + (d.isOutside ? 'is-out ' : '') + (d.key === today ? 'is-today' : '') + '"><em>' + d.day + '</em>' +
          items.slice(0, 2).map(function(i){ return '<span class="' + (i.meeting.result ? 'is-done' : '') + '">' + escMeeting(i.meeting.time + ' ' + i.company.name) + '</span>'; }).join('') + (items.length > 2 ? '<small>+' + (items.length - 2) + '</small>' : '') + '</button>';
      }).join('') + '</div></section><aside class="mt-side">' +
      listHtml(formatMeetingDay(picked), all.filter(function(i){ return i.meeting.date === picked; }), 'Bu kunda uchrashuv yo\'q.') +
      '<form class="mt-form" data-new><label class="mt-wide">Kompaniya<input name="company" list="mtCompanies" required autocomplete="off" placeholder="Nomini yozing"></label><datalist id="mtCompanies"></datalist>' +
      meetingFieldsHtml({ date: picked }) + '<button type="submit" class="wk-go">Uchrashuv belgilash</button></form>' +
      listHtml('Natijasi yozilmagan', overdue) + listHtml('Yaqin uchrashuvlar', next) + '</aside></div>';
  }

  function openCompany(key){
    var company = companies.filter(function(c){ return c.key === key; })[0];
    if(company) openWorkFrom(company.stage, key);
  }

  host.addEventListener('click', function(e){
    var t = e.target.closest('button'); if(!t) return;
    if(t.dataset.company) return openCompany(t.dataset.company);
    if(t.dataset.day){ picked = t.dataset.day; return render(); }
    if(t.dataset.step === undefined) return;
    var target = Number(t.dataset.step) ? new Date(shown.year, shown.month + Number(t.dataset.step), 1) : new Date();
    shown = { year: target.getFullYear(), month: target.getMonth() };
    if(t.dataset.step === '0') picked = toDayKey(target);
    render();
  });

  host.addEventListener('input', function(e){
    if(e.target.name !== 'company') return;
    var q = e.target.value.trim().toLowerCase();
    // Oldin javob berganlar; ro'yxat uzun bo'lib ketmasin
    var found = q.length < 2 ? [] : companies.filter(function(c){ return c.name.toLowerCase().indexOf(q) !== -1; }).sort(function(a, b){ return b.stage - a.stage; }).slice(0, 20);
    document.getElementById('mtCompanies').innerHTML = found.map(function(c){ return '<option value="' + escMeeting(c.name) + '">' + escMeeting(c.country) + '</option>'; }).join('');
  });

  host.addEventListener('submit', async function(e){
    e.preventDefault();
    if(!isAdmin){ toast('Bu amal uchun admin sifatida kiring', 'error'); return; }
    var values = Object.fromEntries(new FormData(e.target)), name = values.company.trim().toLowerCase();
    var company = companies.filter(function(c){ return c.name.toLowerCase() === name; }).sort(function(a, b){ return b.stage - a.stage; })[0];
    if(!company){ toast('Bunday kompaniya bazada yo\'q. Ro\'yxatdan tanlang.', 'error'); return; }
    if(await addMeeting(company.main, values)){ picked = values.date; render(); }
  });

  window.renderMeetings = render;
})();
