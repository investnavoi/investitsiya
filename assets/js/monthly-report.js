/* ═══════════════════════════════════════
   OYLIK HISOBOT — rahbariyat uchun bir bet (Natijalar → Hisobotlar).
   Raqamlar yozuvlardagi sanalardan olinadi; sanasi yo'q ish hisobga
   kirmaydi va bu haqda hisobot ostida ochiq yoziladi.
═══════════════════════════════════════ */
function toLocalDay(value){
  if(!value) return '';
  if(/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  var date = new Date(value);
  return isNaN(date) ? '' : toDayKey(date);
}

function getLogDays(rec, action, pattern){
  return (rec.activityLog || []).filter(function(a){ return a.action === action && (!pattern || pattern.test(a.detail)); }).map(function(a){ return toLocalDay(a.at); });
}

function uniqueDays(days){ return days.filter(function(d, i){ return d && days.indexOf(d) === i; }); }

function getSentDays(rec){
  return uniqueDays([toLocalDay(rec.emailSentDate)].concat((rec.followUps || []).map(function(f){ return toLocalDay(f.at); }), getLogDays(rec, 'email_sent')));
}

function getReplyDays(rec){
  return uniqueDays([toLocalDay(rec.replyReceivedAt || rec.replyDate)].concat(getLogDays(rec, 'status', /Javob keldi/)));
}

function getDealDays(rec){ return uniqueDays(getLogDays(rec, 'status', /: (LOI|Niyat xati|Shartnoma)/)); }

function shiftMonth(month, step){
  var parts = month.split('-');
  return toDayKey(new Date(Number(parts[0]), Number(parts[1]) - 1 + step, 1)).slice(0, 7);
}

function buildMonthlyReport(companies, month){
  function inMonth(day){ return day.slice(0, 7) === month; }
  function count(read){ return companies.filter(function(c){ return c.contacts.some(function(r){ return read(r).some(inMonth); }); }); }
  var sentBy = {}, sent = 0;
  companies.forEach(function(c){ c.contacts.forEach(function(r){
    var n = getSentDays(r).filter(inMonth).length;
    sent += n;
    if(n) sentBy[r.sentBy || ''] = (sentBy[r.sentBy || ''] || 0) + n;
  }); });
  var added = companies.filter(function(c){
    var first = c.contacts.map(function(r){ return toLocalDay(r.createdAt || r.sana); }).filter(Boolean).sort()[0];
    return first && inMonth(first);
  });
  var replies = count(getReplyDays), deals = count(getDealDays);
  var meetings = collectMeetings(companies);
  var held = meetings.filter(function(i){ return inMonth(i.meeting.date) && i.meeting.result && i.meeting.result !== 'missed'; });
  var next = shiftMonth(month, 1);
  return {
    month: month, added: added.length, sent: sent, replies: replies, deals: deals, held: held, sentBy: sentBy,
    planned: meetings.filter(function(i){ return !i.meeting.result && (inMonth(i.meeting.date) || i.meeting.date.slice(0, 7) === next); }),
    countries: added.reduce(function(all, c){ if(c.country) all[c.country] = (all[c.country] || 0) + 1; return all; }, {}),
    undated: companies.filter(function(c){
      return c.stage >= 2 && !c.contacts.some(function(r){ return getSentDays(r).length || getReplyDays(r).length || getDealDays(r).length || (r.meetings || []).length; });
    }).length
  };
}

(function(){
  'use strict';
  var host = document.getElementById('monthlyReport');
  if(!host) return;
  var month = toDayKey(new Date()).slice(0, 7);
  // Ekranda ham, chop etishda ham bir xil qog'oz
  var PAPER_CSS = '.mr{box-sizing:border-box;max-width:794px;margin:0 auto;padding:44px 48px;background:#fff;color:#1B2559;font:15px/1.5 "Golos Text","Segoe UI",Arial,sans-serif}.mr *{box-sizing:border-box}' +
    '.mr h1{margin:0;font-size:30px;line-height:1.15;font-weight:700;letter-spacing:-.02em;color:#1B2559}.mr header p{margin:8px 0 26px;color:#4A5480}' +
    '.mr-nums{display:grid;grid-template-columns:repeat(5,1fr);margin:0 0 26px;border-top:3px solid #3B4DFF;border-bottom:1px solid #D9DEF5}.mr-nums div{padding:16px 10px 14px 0}.mr-nums b{display:block;font-size:32px;line-height:1.1;font-variant-numeric:tabular-nums}.mr-nums span{display:block;margin-top:4px}.mr-nums small{color:#4A5480;font-size:13px}' +
    '.mr-cols{display:grid;grid-template-columns:1fr 1fr;gap:24px 36px}.mr h2{margin:0 0 8px;font-size:17px;font-weight:700;color:#1B2559}.mr ul{margin:0;padding:0;list-style:none}.mr li{display:flex;justify-content:space-between;gap:14px;padding:6px 0;border-bottom:1px solid #E8EBFA}.mr li span{color:#4A5480;text-align:right}.mr p{margin:0;color:#4A5480}.mr footer{margin-top:28px;font-size:13px;color:#4A5480}' +
    '@media(max-width:640px){.mr{padding:26px 20px}.mr-nums{grid-template-columns:1fr 1fr}.mr-cols{grid-template-columns:1fr}}';

  function name(key){ var p = key.split('-'); return MONTH_NAMES[Number(p[1]) - 1] + ' ' + p[0]; }

  function rows(items, empty){
    return items.length ? '<ul>' + items.map(function(i){ return '<li><b>' + escMeeting(i[0]) + '</b><span>' + escMeeting(i[1]) + '</span></li>'; }).join('') + '</ul>' : '<p>' + empty + '</p>';
  }

  /* Uzun ro'yxat bir betdan chiqib ketmasin */
  function top(items, limit){ return items.length > limit ? items.slice(0, limit).concat([['va yana ' + (items.length - limit) + ' ta', '']]) : items; }

  function byCount(map, label){
    return Object.keys(map).sort(function(a, b){ return map[b] - map[a]; }).map(function(k){ return [label(k), map[k] + ' ta']; });
  }

  function paperHtml(){
    var companies = buildWorkCompanies(), now = buildMonthlyReport(companies, month), before = buildMonthlyReport(companies, shiftMonth(month, -1));
    function num(label, value, old){
      return '<div><b>' + value.toLocaleString('ru-RU') + '</b><span>' + label + '</span><small>o\'tgan oy ' + old.toLocaleString('ru-RU') + '</small></div>';
    }
    function meetingRow(i){ return [i.company.name, formatMeetingDay(i.meeting.date) + (i.meeting.result ? ', ' + MEETING_RESULTS[i.meeting.result].toLowerCase() : ', ' + i.meeting.time)]; }
    return '<article class="mr"><header><h1>Investorlar bilan ishlash: ' + name(month) + '</h1><p>Navoiy viloyati investitsiyalar, sanoat va savdo bo\'limi</p></header><section class="mr-nums">' +
      num('yangi kompaniya', now.added, before.added) + num('yuborilgan xat', now.sent, before.sent) + num('javob', now.replies.length, before.replies.length) + num('uchrashuv', now.held.length, before.held.length) + num('kelishuv', now.deals.length, before.deals.length) + '</section><div class="mr-cols">' +
      '<section><h2>Javob berganlar</h2>' + rows(top(now.replies.map(function(c){ return [c.name, c.country]; }), 6), 'Bu oyda javob qayd etilmagan.') + '</section>' +
      '<section><h2>Kelishuvlar</h2>' + rows(top(now.deals.map(function(c){ return [c.name, c.country]; }), 6), 'Bu oyda kelishuv qayd etilmagan.') + '</section>' +
      '<section><h2>O\'tgan uchrashuvlar</h2>' + rows(top(now.held.map(meetingRow), 6), 'Bu oyda uchrashuv qayd etilmagan.') + '</section>' +
      '<section><h2>Rejadagi uchrashuvlar</h2>' + rows(top(now.planned.map(meetingRow), 6), 'Belgilangan uchrashuv yo\'q.') + '</section>' +
      '<section><h2>Yangi kompaniyalar davlati</h2>' + rows(top(byCount(now.countries, String), 6), 'Yangi kompaniya qo\'shilmagan yoki davlati yozilmagan.') + '</section>' +
      '<section><h2>Xat yuborganlar</h2>' + rows(top(byCount(now.sentBy, function(k){ return k ? memberName(k) : 'Xodim ko\'rsatilmagan'; }), 6), 'Bu oyda xat yuborilmagan.') + '</section></div>' +
      '<footer>Baza holati: ' + new Date().toLocaleDateString('ru-RU') + '.' + (now.undated ? ' ' + now.undated + ' ta kompaniyada xat yoki javob sanasi yozilmagan, ular hisobga kirmagan.' : '') + '</footer></article>';
  }

  function render(){
    var options = '', current = toDayKey(new Date()).slice(0, 7);
    for(var i = 0; i < 12; i++){ var key = shiftMonth(current, -i); options += '<option value="' + key + '"' + (key === month ? ' selected' : '') + '>' + name(key) + '</option>'; }
    host.innerHTML = '<style>' + PAPER_CSS + '</style><div class="mr-bar"><h2>Oylik hisobot</h2><select aria-label="Oy">' + options + '</select><button type="button" class="wk-go">Chop etish yoki PDF</button></div>' + paperHtml();
  }

  function print(){
    var frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;';
    frame.srcdoc = '<!DOCTYPE html><html lang="uz"><head><meta charset="utf-8"><title>Oylik hisobot ' + name(month) + '</title><style>@page{size:A4;margin:0}body{margin:0}' + PAPER_CSS + '</style></head><body>' + paperHtml() + '</body></html>';
    frame.onload = function(){
      frame.contentWindow.onafterprint = function(){ frame.remove(); };
      frame.contentWindow.focus(); frame.contentWindow.print();
    };
    document.body.appendChild(frame);
  }

  host.addEventListener('change', function(e){ if(e.target.matches('select')){ month = e.target.value; render(); } });
  host.addEventListener('click', function(e){ if(e.target.closest('button')) print(); });
  window.renderMonthlyReport = render;
})();
