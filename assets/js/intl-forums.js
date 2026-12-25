/* ═══════════════════════════════════════
   XALQARO FORUMLAR TAQVIMI
   Ro'yxatni scripts/update-forums.cjs har kuni rasmiy saytlardan yig'adi (.github/workflows/update-forums.yml → "forums-data" shoxi).
   Sayt avval o'zidagi nusxani ko'rsatadi, keyin yangisi bo'lsa almashtiradi.
═══════════════════════════════════════ */
var FORUMS_LIVE_URL = 'https://raw.githubusercontent.com/investnavoi/investitsiya/forums-data/forums.json';
var FORUMS_BUNDLED_URL = 'assets/data/forums.json?v=1';
var FORUMS_TIMEOUT_MS = 8000;
var FORUMS_PAGE_SIZE = 25;
var FORUMS_MIN_COUNT = 50; // bundan kam bo'lsa, fayl buzilgan
var DAY_IN_MS = 86400000;

// Tadbirkorlarga mos forumni topish (products.js) va hisoblagichlar (render-pages.js) shu ikki ro'yxatni o'qiydi
var INTL_REGIONS = [{ key: 'uz' }, { key: 'abroad' }];
var INTL_FORUMS = { uz: [], abroad: [] };
var _forumCalendar = { updatedAt: '', forums: [] };
var _forumFilter = { year: '', month: 0, country: '', sector: '', query: '', shown: FORUMS_PAGE_SIZE };

function todayIso(){ var now = new Date(); return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
function isWebUrl(url){ return /^https?:\/\//i.test(String(url || '')); }

function getUpcomingForums(forums, today){
  return forums.filter(function(forum){ return forum.start && forum.end >= today; }).sort(function(a, b){ return a.start.localeCompare(b.start) || a.name.localeCompare(b.name); });
}
/* iyun va iyul uch harfda bir xil ko'rinadi */
function shortForumMonth(index){
  var names = getForumMonths(), short = names[index].slice(0, 3);
  return names.some(function(name, other){ return other !== index && name.slice(0, 3) === short; }) ? names[index].slice(0, 4) : short;
}
/* except — shu filtr hisobga olinmaydi: tugmalardagi son "bosilsa nechta chiqadi" degani */
function filterForums(forums, filter, except){
  var query = String(filter.query || '').trim().toLowerCase();
  return forums.filter(function(forum){
    return (except === 'year' || !filter.year || forum.start.slice(0, 4) === filter.year) &&
      (except === 'month' || except === 'year' || !filter.month || (Number(forum.start.slice(5, 7)) <= filter.month && Number(forum.end.slice(5, 7)) >= filter.month)) &&
      (except === 'country' || !filter.country || forum.country === filter.country) &&
      (except === 'sector' || !filter.sector || forum.sector === filter.sector) &&
      (!query || [forum.name, forum.city, forumCountryName(forum.country), forum.about, forum.venue].join(' ').toLowerCase().includes(query));
  });
}
function countForums(forums, keyOf){
  return forums.reduce(function(counts, forum){ var key = keyOf(forum); counts[key] = (counts[key] || 0) + 1; return counts; }, {});
}
function pickForumYear(forums){
  var counts = countForums(forums, function(forum){ return forum.start.slice(0, 4); });
  return Object.keys(counts).sort(function(a, b){ return counts[b] - counts[a]; })[0] || '';
}
function forumCountdown(forum, today){
  var days = Math.round((Date.parse(forum.start) - Date.parse(today)) / DAY_IN_MS);
  return days > 0 ? days + ' kundan keyin' : (days === 0 ? 'Bugun boshlanadi' : 'Hozir bo\'lyapti');
}

async function readForumFile(url){
  var resp = await fetch(url, { signal: AbortSignal.timeout(FORUMS_TIMEOUT_MS) });
  if(!resp.ok) throw new Error('HTTP ' + resp.status);
  var data = await resp.json();
  if(!Array.isArray(data.forums) || data.forums.length < FORUMS_MIN_COUNT) throw new Error('ro\'yxat to\'liq emas');
  return data;
}
function useForumFile(data){
  if(data.updatedAt <= _forumCalendar.updatedAt) return;
  _forumCalendar = data;
  var upcoming = getUpcomingForums(data.forums, todayIso());
  _forumFilter.year = pickForumYear(upcoming);
  ['uz','abroad'].forEach(function(key){
    INTL_FORUMS[key] = upcoming.filter(function(forum){ return (forum.country === 'UZ') === (key === 'uz'); }).map(function(forum){
      return { nom: forum.name, sana: forum.start, focus: [forum.about, FORUM_SECTORS[forum.sector]].join(' ') };
    });
  });
  renderIntlForums();
  if(typeof renderForums === 'function' && window.DB && DB.forums) renderForums();
}
async function loadForumCalendar(){
  await Promise.all([FORUMS_BUNDLED_URL, FORUMS_LIVE_URL].map(function(url){
    return readForumFile(url).then(useForumFile).catch(function(e){ console.warn('[forumlar] ' + url.slice(0, 40) + ':', e.message); });
  }));
  if(!_forumCalendar.forums.length) document.getElementById('intl-forums-grid').innerHTML = '<div class="fc-none">Ro\'yxat yuklanmadi. Internetni tekshirib, sahifani yangilang.</div>';
}

function forumCardHtml(forum, today){
  var esc = escapeHtmlText, from = forum.start.split('-').map(Number), month = getForumMonths()[from[1] - 1];
  var place = [forum.city, forumCountryName(forum.country)].filter(Boolean);
  var register = isWebUrl(forum.registerUrl) ? '<a class="btn btn-blue btn-sm" href="' + esc(forum.registerUrl) + '" target="_blank" rel="noopener noreferrer">' + (forum.registerKind === 'interest' ? '🔔 Ro\'yxat ochilsa xabar olish' : '📝 Ro\'yxatdan o\'tish') + '</a>' : '';
  return '<article class="fc-row" data-sector="' + esc(forum.sector) + '">' +
    '<div class="fc-date"><b>' + from[2] + '</b><span>' + esc(month) + '</span><small>' + from[0] + '</small></div>' +
    '<div class="fc-main"><h3>' + esc(forum.name) + '</h3>' +
      '<p class="fc-facts"><span>📅 ' + esc(formatForumDates(forum.start, forum.end)) + '</span><span class="fc-place">' + forumFlag(forum.country) + ' ' + place.map(function(part){ return '<i>' + esc(part) + '</i>'; }).join(', ') + '</span>' + (forum.venue ? '<span>🏛 ' + esc(forum.venue) + '</span>' : '') + '</p>' +
      '<p class="fc-about">' + esc(forum.about) + '</p>' +
      '<div class="fc-links">' + register + '<a class="btn btn-ghost btn-sm" href="' + esc(forum.url) + '" target="_blank" rel="noopener noreferrer">🌐 Rasmiy sayt</a>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-forum-ics="' + esc(forum.id) + '">📆 Taqvimga qo\'shish</button>' +
        (register ? '' : '<span class="fc-note">Ro\'yxatdan o\'tish havolasi topilmadi, rasmiy saytdan qarang</span>') + '</div></div>' +
    '<div class="fc-side"><span class="fc-sector">' + esc(FORUM_SECTORS[forum.sector] || forum.sector) + '</span><span class="fc-left">' + forumCountdown(forum, today) + '</span>' +
      (isWebUrl(forum.sourceUrl) ? '<a href="' + esc(forum.sourceUrl) + '" target="_blank" rel="noopener noreferrer" title="' + esc(forum.evidence || '') + '">Sana manbasi</a>' : '') + '</div>' +
  '</article>';
}
function renderForumFilters(upcoming){
  var filter = _forumFilter, esc = escapeHtmlText, button = function(attr, value, label, count, isOn){
    return '<button type="button" ' + attr + '="' + value + '" aria-pressed="' + isOn + '"' + (count ? '' : ' disabled') + '>' + label + (count === null ? '' : ' <b>' + count + '</b>') + '</button>';
  };
  var years = countForums(filterForums(upcoming, filter, 'year'), function(forum){ return forum.start.slice(0, 4); });
  document.getElementById('forumYears').innerHTML = Object.keys(countForums(upcoming, function(forum){ return forum.start.slice(0, 4); })).sort().map(function(year){ return button('data-forum-year', year, year, years[year] || 0, year === filter.year); }).join('');
  var inMonths = filterForums(upcoming, filter, 'month');
  document.getElementById('forumMonths').innerHTML = button('data-forum-month', 0, 'Butun yil', inMonths.length, !filter.month) + getForumMonths().map(function(name, index){
    return button('data-forum-month', index + 1, shortForumMonth(index), filterForums(inMonths, { month: index + 1 }).length, filter.month === index + 1);
  }).join('');
  var bySector = countForums(filterForums(upcoming, filter, 'sector'), function(forum){ return forum.sector; });
  document.getElementById('forumSector').innerHTML = '<option value="">Barcha sohalar</option>' + Object.keys(FORUM_SECTORS).filter(function(key){ return bySector[key] || key === filter.sector; }).map(function(key){
    return '<option value="' + key + '"' + (key === filter.sector ? ' selected' : '') + '>' + esc(FORUM_SECTORS[key]) + ' (' + (bySector[key] || 0) + ')</option>';
  }).join('');
  var inCountries = filterForums(upcoming, filter, 'country'), counts = countForums(inCountries, function(forum){ return forum.country; });
  if(filter.country && !counts[filter.country]) counts[filter.country] = 0;
  var codes = Object.keys(counts).sort(function(a, b){ return (b === 'UZ') - (a === 'UZ') || counts[b] - counts[a] || forumCountryName(a).localeCompare(forumCountryName(b)); });
  document.getElementById('intl-region-tabs').innerHTML = [''].concat(codes).map(function(code){
    return '<button type="button" class="intl-region-btn' + (code === filter.country ? ' active' : '') + '" data-forum-country="' + code + '"><span class="region-flag">' + (code ? forumFlag(code) : '🌍') + '</span><span>' + (code ? esc(forumCountryName(code)) : 'Barcha davlatlar') + '</span><span class="region-count">' + (code ? counts[code] : inCountries.length) + '</span></button>';
  }).join('');
}
function renderUndatedForums(){
  var esc = escapeHtmlText, filter = _forumFilter, list = _forumCalendar.forums.filter(function(forum){ return !forum.start && (!filter.country || forum.country === filter.country) && (!filter.sector || forum.sector === filter.sector); });
  var box = document.getElementById('forumUndated');
  box.hidden = !list.length;
  box.innerHTML = '<summary>Sanasi hali e\'lon qilinmagan: ' + list.length + '</summary><p>Rasmiy saytida kelgusi sana yozilmagan yoki sayti ochilmadi. E\'lon qilinsa, ro\'yxatga o\'zi qo\'shiladi.</p><div>' + list.map(function(forum){
    return '<a href="' + esc(forum.url) + '" target="_blank" rel="noopener noreferrer">' + forumFlag(forum.country) + ' ' + esc(forum.name) + '</a>';
  }).join('') + '</div>';
}
function renderIntlForums(){
  var grid = document.getElementById('intl-forums-grid');
  if(!grid || !_forumCalendar.forums.length) return;
  var today = todayIso(), upcoming = getUpcomingForums(_forumCalendar.forums, today), list = filterForums(upcoming, _forumFilter), shown = list.slice(0, _forumFilter.shown);
  renderForumFilters(upcoming);
  renderUndatedForums();
  document.getElementById('intl-total-count').innerHTML = '<span>Topildi: ' + list.length + '</span> · <span>Yangilandi: ' + new Date(_forumCalendar.updatedAt).toLocaleDateString('ru-RU') + '</span>';
  grid.innerHTML = shown.map(function(forum){ return forumCardHtml(forum, today); }).join('') +
    (list.length > shown.length ? '<button type="button" class="btn btn-ghost fc-more" data-forum-more>Yana ko\'rsatish: ' + (list.length - shown.length) + '</button>' : '') +
    (list.length ? '' : '<div class="fc-none">Bu tanlov bo\'yicha tadbir yo\'q. <button type="button" class="btn btn-ghost btn-sm" data-forum-reset>Filtrni tozalash</button></div>');
}
function setForumFilter(change){
  Object.assign(_forumFilter, { shown: FORUMS_PAGE_SIZE }, change);
  renderIntlForums();
}

/* Kalendar fayli: Google, Outlook va telefon taqvimi ochadi */
function buildForumIcs(forum){
  var plain = function(text){ return String(text || '').replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, ' '); };
  var nextDay = new Date(Date.parse(forum.end) + DAY_IN_MS).toISOString().slice(0, 10);
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Navoi Invest//Forumlar//UZ','BEGIN:VEVENT','UID:' + forum.id + '-' + forum.start + '@investnavoi',
    'DTSTAMP:' + new Date().toISOString().replace(/[-:]|\.\d+/g, ''), 'DTSTART;VALUE=DATE:' + forum.start.replace(/-/g, ''), 'DTEND;VALUE=DATE:' + nextDay.replace(/-/g, ''),
    'SUMMARY:' + plain(forum.name), 'LOCATION:' + plain([forum.venue, forum.city, forumCountryName(forum.country)].filter(Boolean).join(', ')), 'DESCRIPTION:' + plain(forum.about + ' ' + (forum.registerUrl || forum.url)), 'URL:' + forum.url, 'END:VEVENT','END:VCALENDAR'].join('\r\n');
}
function downloadForumIcs(id){
  var forum = _forumCalendar.forums.find(function(item){ return item.id === id; }), link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([buildForumIcs(forum)], { type: 'text/calendar' }));
  link.download = id + '-' + forum.start + '.ics';
  link.click();
  setTimeout(function(){ URL.revokeObjectURL(link.href); }, 1000);
}

document.addEventListener('click', function(e){
  var target = e.target.closest('[data-forum-year],[data-forum-month],[data-forum-country],[data-forum-more],[data-forum-reset],[data-forum-ics]');
  if(!target) return;
  var data = target.dataset;
  if('forumYear' in data) setForumFilter({ year: data.forumYear, month: 0 });
  else if('forumMonth' in data) setForumFilter({ month: Number(data.forumMonth) });
  else if('forumCountry' in data) setForumFilter({ country: data.forumCountry });
  else if('forumMore' in data) setForumFilter({ shown: _forumFilter.shown + FORUMS_PAGE_SIZE });
  else if('forumReset' in data){ document.getElementById('forumSearch').value = ''; setForumFilter({ month: 0, country: '', sector: '', query: '' }); }
  else downloadForumIcs(data.forumIcs);
});
document.addEventListener('input', function(e){ if(e.target.id === 'forumSearch') setForumFilter({ query: e.target.value }); });
document.addEventListener('change', function(e){ if(e.target.id === 'forumSector') setForumFilter({ sector: e.target.value }); });
document.addEventListener('DOMContentLoaded', loadForumCalendar);
