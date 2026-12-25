/* ═══════════════════════════════════════
   NATIJALAR → TAHLIL: jamoa monitoringi, top yo'nalishlar, lavozimlar,
   qit'alar va javob kelgan vaqt. Hammasi kompaniya (guruh) bo'yicha sanaladi.
═══════════════════════════════════════ */
var RESULT_STATUSES = [
  { id: 'new', label: 'Yangi', color: '#5C689B' }, { id: 'email_sent', label: 'Xat yuborilgan', color: '#3B4DFF' }, { id: 'replied', label: 'Javob keldi', color: '#6C46E8' },
  { id: 'meeting', label: 'Uchrashuv', color: '#0B7FB5' }, { id: 'loi', label: 'Niyat xati (LOI)', color: '#B26A00' }, { id: 'contract', label: 'Shartnoma', color: '#0B7F56' }, { id: 'not_interested', label: 'Qiziqmadi', color: '#C6304A' }
];
/* Kelishuvdan keyingi natijalar — kompaniya oynasida belgilanadi */
var RESULT_MILESTONES = [
  { field: 'visitedNavoi', label: 'Navoiyga keldi' }, { field: 'companyOpened', label: 'Korxona ochildi' }, { field: 'landAllocated', label: 'Yer ajratildi' }
];
var TOP_DIRECTIONS = [
  { id: 'found', label: 'Eng ko\'p kompaniya topilgan', color: '#3B4DFF' }, { id: 'sent', label: 'Eng ko\'p xat yuborilgan', color: '#6C46E8' }, { id: 'replied', label: 'Eng ko\'p javob kelgan', color: '#B26A00' },
  { id: 'positive', label: 'Eng ko\'p ijobiy javob', color: '#0B7F56' }, { id: 'negative', label: 'Eng ko\'p salbiy javob', color: '#C6304A' }, { id: 'zoom', label: 'Eng ko\'p Zoom uchrashuvi', color: '#0B7FB5' },
  { id: 'visitedNavoi', label: 'Eng ko\'p tashrif', color: '#0F766E' }, { id: 'companyOpened', label: 'Eng ko\'p korxona ochilgan', color: '#0B7F56' }, { id: 'landAllocated', label: 'Eng ko\'p yer ajratilgan', color: '#B26A00' }
];
/* UTC farqi: davlat kodi (ISO). Bir nechta mintaqali davlatda asosiy ishbilarmon mintaqa */
var COUNTRY_UTC_OFFSETS = '-6:MX GT CR HN SV NI,-5:US CA CO PE EC PA CU JM,-4:CL BO PY VE DO,-3:BR AR UY,0:GB IE PT GH IS SN CI ML,1:DE FR IT ES NL BE AT CH SE NO DK PL CZ NG MA HU SK SI HR RS BA AL MK ME LU MT TN DZ AO CM CD,2:FI GR RO EG ZA IL BG UA EE LV LT CY LB JO LY ZM ZW MZ BW NA SD MD,3:RU TR SA QA KE BY KW BH IQ YE ET TZ UG SY,3.5:IR,4:AE GE AM AZ OM MU,4.5:AF,5:UZ KZ PK TJ TM MV,5.5:IN LK,5.75:NP,6:BD BT KG,6.5:MM,7:TH VN ID LA KH,8:CN MY SG PH BN MN,9:JP KR KP,10:AU,12:NZ FJ'.split(',').reduce(function(all, part){
  var pair = part.split(':');
  pair[1].split(' ').forEach(function(iso){ all[iso] = Number(pair[0]); });
  return all;
}, {});

/* "Turkey" ham, "Turkiya" ham bitta davlatga olib keladi. Qaytadi: { iso, name, region } yoki null */
function findResultCountry(country){
  if(!country) return null;
  if(/^t(ue|ü)rkiye$/i.test(country)) country = 'Turkey';
  var flag = getFinderCountryFlag(country), lower = country.toLowerCase();
  var match = TRADE_COUNTRIES.filter(function(t){ var gap = t.n.indexOf(' '); return t.n.slice(0, gap) === flag || t.n.slice(gap + 1).toLowerCase() === lower; })[0];
  if(!match) return null;
  var gap = match.n.indexOf(' ');
  var iso = Array.from(match.n.slice(0, gap)).map(function(ch){ return String.fromCharCode(ch.codePointAt(0) - 0x1F1E6 + 65); }).join('');
  var region = _tradeRegionToContinent(match.g);
  return { iso: iso, name: match.n.slice(gap + 1), region: /Amerika/.test(region) ? 'Amerika' : region };
}

/* Bazada davlatlar inglizcha turadi, ekranda o'zbekcha yoziladi: "Turkey" → "Turkiya" */
function uzCountryName(country){
  if(/^taiwan/i.test(country || '')) return 'Tayvan';
  var found = findResultCountry(country);
  return found ? found.name : country || '';
}

function getCompanyStatus(company){
  if(company.isRejected) return 'not_interested';
  if(company.stage < 4) return ['new', 'new', 'email_sent', 'replied'][company.stage];
  function has(status){ return company.contacts.some(function(r){ return r.status === status; }); }
  return has('contract') ? 'contract' : has('loi') ? 'loi' : 'meeting';
}

function hasHeldMeeting(company, type){
  return company.contacts.some(function(r){ return (r.meetings || []).some(function(m){ return m.type === type && m.result && m.result !== 'missed'; }); });
}

function hasMilestone(company, field){
  return company.contacts.some(function(r){ return !!r[field]; }) || (field === 'visitedNavoi' && hasHeldMeeting(company, 'Navoiyga tashrif'));
}

/* Javob bergan yoki rad etgan kompaniya qaysi yo'nalishlarda hisobga olinadi */
function getDirectionMarks(company){
  var isReplied = company.stage >= 3 || company.isRejected;
  return { found: true, sent: company.stage >= 2 || company.isRejected, replied: isReplied, positive: isReplied && !company.isRejected, negative: company.isRejected, zoom: hasHeldMeeting(company, 'Zoom'),
    visitedNavoi: hasMilestone(company, 'visitedNavoi'), companyOpened: hasMilestone(company, 'companyOpened'), landAllocated: hasMilestone(company, 'landAllocated') };
}

/* Qaytadi: { found: [{ name, count }], sent: [...], ... } — ko'pi oldinda */
function rankDirections(companies, readProduct){
  var counts = {};
  companies.forEach(function(c){
    var product = readProduct(c), marks = getDirectionMarks(c);
    if(!product) return;
    Object.keys(marks).filter(function(id){ return marks[id]; }).forEach(function(id){
      counts[id] = counts[id] || {};
      counts[id][product] = (counts[id][product] || 0) + 1;
    });
  });
  return TOP_DIRECTIONS.reduce(function(all, d){
    var map = counts[d.id] || {};
    all[d.id] = Object.keys(map).map(function(name){ return { name: name, count: map[name] }; }).sort(function(a, b){ return b.count - a.count || a.name.localeCompare(b.name); });
    return all;
  }, {});
}

function getPositionGroup(title){
  var t = String(title || '').toLowerCase().replace(/\./g, '');
  if(isWorkPlaceholder(t)) return 'Yozilmagan';
  if(/\bvp\b|\bvice\b/.test(t)) return 'Direktor';
  if(/\b(ceo|cfo|coo|cto|cmo|president|founder|cofounder|owner|chairman|chief|partner|kurucu|rahbar)\b|(managing|general|executive) (director|manager)|bosh direktor/.test(t)) return 'Rahbar';
  if(/director|direktor|direttore/.test(t)) return 'Direktor';
  if(/manager|\bmgr\b|\bhead\b|müdür|menejer|\blead\b/.test(t)) return 'Menejer';
  if(/specialist|engineer|analyst|coordinator|officer|executive|assistant|buyer|mutaxassis/.test(t)) return 'Mutaxassis';
  return 'Boshqa';
}

/* Kontaktlar lavozimi: { name, total, contacted, replied } — rankResults bilan bir xil ko'rinish */
function countPositions(companies){
  var order = ['Rahbar', 'Direktor', 'Menejer', 'Mutaxassis', 'Boshqa', 'Yozilmagan'];
  var groups = order.map(function(name){ return { name: name, total: 0, contacted: 0, replied: 0 }; });
  companies.forEach(function(c){
    var answered = c.stage >= 3 || c.isRejected ? c.main : null;
    c.contacts.forEach(function(r){
      var g = groups[order.indexOf(getPositionGroup(r.lavozim))];
      g.total++;
      if(r === answered) g.replied++;
      if(r.emailSent || r === answered) g.contacted++;
    });
  });
  return groups.filter(function(g){ return g.total; });
}

/* Javob kelgan soat, kompaniya davlatining vaqti bilan. Qaytadi: { hours: [24], known, unknown } */
function countReplyHours(companies){
  var result = { hours: Array(24).fill(0), known: 0, unknown: 0 };
  companies.forEach(function(c){
    var at = c.contacts.map(function(r){ return r.replyReceivedAt; }).filter(Boolean)[0], date = new Date(at || NaN), country = findResultCountry(c.country);
    if(!at || isNaN(date)) return;
    var offset = country ? COUNTRY_UTC_OFFSETS[country.iso] : undefined;
    if(offset === undefined){ result.unknown++; return; }
    result.hours[Math.floor((date.getUTCHours() + date.getUTCMinutes() / 60 + offset + 24) % 24)]++;
    result.known++;
  });
  return result;
}

/* Nomi bir xil, lekin bazada alohida turgan kompaniyalar. Davlati boshqa bo'lsa — boshqa kompaniya */
function findDuplicateCompanies(companies){
  var groups = {};
  companies.forEach(function(c){ var key = normalizeCompanyName(c.name); if(key) (groups[key] = groups[key] || []).push(c); });
  return Object.keys(groups).map(function(k){ return groups[k]; }).filter(function(g){
    var countries = g.map(function(c){ var found = findResultCountry(c.country); return found ? found.iso : ''; });
    return g.length > 1 && countries.some(function(iso, i){ return !iso || countries.indexOf(iso) !== i; });
  });
}

function buildTeamTable(companies, members, now){
  var today = toDayKey(now), all = countResults(companies, getResultPeriod('all', now)).people, todays = countResults(companies, { from: today, to: today }).people;
  return members.map(function(m){
    var own = companies.filter(function(c){ return getCompanyPerson(c) === m.id; });
    function status(id){ return own.filter(function(c){ return getCompanyStatus(c) === id; }).length; }
    return { name: m.name, role: m.roleLabel, values: [own.length, (all[m.id] || {}).sent || 0, (todays[m.id] || {}).sent || 0, status('replied'), status('meeting'), status('loi'), status('contract')] };
  });
}

var ResultAnalytics = (function(){
  'use strict';
  var TOP_LIMIT = 3, isDuplicatesOpen = false;

  function num(value){ return Number(value).toLocaleString('ru-RU'); }

  function teamHtml(companies){
    var now = new Date(), rows = buildTeamTable(companies, TEAM_MEMBERS, now), today = toDayKey(now), duplicates = findDuplicateCompanies(companies);
    var sentToday = countResults(companies, { from: today, to: today }).sent;
    var mailed = companies.filter(function(c){ return getDirectionMarks(c).sent; }).length, replied = companies.filter(function(c){ return getDirectionMarks(c).replied; }).length;
    var free = companies.filter(function(c){ return !getCompanyPerson(c); }).length;
    return '<section class="rs-card" id="teamMonitor"><header><h2>Jamoa monitoringi</h2><div class="ra-chips"><span>Bugun: ' + num(sentToday) + ' xat</span><span>Javob: ' + formatShare(replied, mailed) + '</span>' + (free ? '<span class="is-warn">Mas\'ulsiz: ' + num(free) + '</span>' : '') +
      (duplicates.length ? '<button type="button" class="is-bad" data-duplicates aria-expanded="' + isDuplicatesOpen + '">Dublikat: ' + duplicates.length + '</button>' : '') + '</div></header>' +
      '<div class="ra-status">' + RESULT_STATUSES.map(function(s){
        return '<div style="--c:' + s.color + '"><b>' + num(companies.filter(function(c){ return getCompanyStatus(c) === s.id; }).length) + '</b><span>' + s.label + '</span></div>';
      }).join('') + '</div>' + (isDuplicatesOpen ? duplicatesHtml(duplicates) : '') +
      '<div class="ra-scroll"><table class="ra-table"><thead><tr><th>Xodim</th><th>Kompaniyasi</th><th>Yuborgan xati</th><th>Bugungi xati</th><th>Javob</th><th>Uchrashuv</th><th>Niyat xati (LOI)</th><th>Shartnoma</th></tr></thead><tbody>' + rows.map(function(r){
        return '<tr><th scope="row">' + escMeeting(r.name) + '<small>' + escMeeting(r.role) + '</small></th>' + r.values.map(function(v){ return '<td' + (v ? '' : ' class="is-zero"') + '>' + num(v) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table></div></section>';
  }

  function duplicatesHtml(groups){
    return '<div class="tt-list"><h3>Nomi bir xil kompaniyalar</h3><div>' + groups.slice(0, 20).map(function(g){
      return g.map(function(c){ return '<button type="button" data-company="' + escMeeting(c.key) + '">' + escMeeting(c.name) + (c.country ? ', ' + escMeeting(countryLabel(c.country)) : '') + '</button>'; }).join('');
    }).join('') + '</div></div>';
  }

  function countryLabel(country){ return uzCountryName(country); }

  function topHtml(companies, readProduct){
    var ranks = rankDirections(companies, readProduct);
    return '<section class="rs-card"><h2>Top yo\'nalishlar</h2><div class="ra-top">' + TOP_DIRECTIONS.map(function(d){
      return '<div style="--c:' + d.color + '"><h3>' + d.label + '</h3>' + (ranks[d.id].length ? '<ol>' + ranks[d.id].slice(0, TOP_LIMIT).map(function(i){ return '<li><span>' + escMeeting(i.name) + '</span><b>' + num(i.count) + '</b></li>'; }).join('') + '</ol>' : '<p>Hali yo\'q</p>') + '</div>';
    }).join('') + '</div></section>';
  }

  function hoursHtml(companies){
    var data = countReplyHours(companies), max = Math.max.apply(null, data.hours), peak = data.hours.indexOf(max);
    var body = data.known ? '<div class="ra-hours" role="img" aria-label="Javoblar soatlar bo\'yicha, eng ko\'pi soat ' + peak + ' da">' + data.hours.map(function(v, h){
        return '<div><b>' + (v || '') + '</b><i style="height:' + (v / max * 100) + '%"></i><span>' + String(h).padStart(2, '0') + '</span></div>';
      }).join('') + '</div><p class="rs-note">' + num(data.known) + ' ta javob bo\'yicha. Eng ko\'p javob keladigan vaqt: ' + String(peak).padStart(2, '0') + ':00.' + (data.unknown ? ' ' + num(data.unknown) + ' tasining davlati noma\'lum.' : '') + '</p>'
      : '<p class="rs-note">Hali javob vaqti yozilmagan. Kompaniyani ochib, "Javob kelgan vaqti"ni kiriting. Spacemail\'ga kelgan javoblarning vaqti o\'zi yoziladi.</p>';
    return '<section class="rs-card"><h2>Javob kelgan vaqt <small>kompaniya davlati vaqti bilan</small></h2>' + body + '</section>';
  }

  function toggleDuplicates(){ isDuplicatesOpen = !isDuplicatesOpen; }

  return { teamHtml: teamHtml, topHtml: topHtml, hoursHtml: hoursHtml, toggleDuplicates: toggleDuplicates };
})();
