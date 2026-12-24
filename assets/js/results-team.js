/* ═══════════════════════════════════════
   NATIJALAR → XODIMLAR DARAXTI: jami → xodim → xat → javob → natija.
   Har shox yig'indisi o'zidan oldingisiga teng: kompaniya bitta joyda sanaladi.
═══════════════════════════════════════ */
var TEAM_TREE_NODES = {
  mailed: { label: 'Xat yuborilgan', icon: 'mail' }, unmailed: { label: 'Hali yozilmagan', icon: 'pen' },
  replied: { label: 'Javob berdi', icon: 'chat' }, waiting: { label: 'Javob kutilmoqda', icon: 'clock' },
  fresh: { label: 'Uchrashuvga chaqiring', icon: 'bell' }, meeting: { label: 'Uchrashuvda', icon: 'video' },
  deal: { label: 'Kelishuv', icon: 'deal' }, rejected: { label: 'Qiziqmadi', icon: 'no' }
};

/* Mas'uli bo'lmasa, xat yuborgan xodimniki hisoblanadi */
function getCompanyPerson(company){
  return company.owner || company.contacts.map(function(r){ return r.sentBy; }).filter(Boolean)[0] || '';
}

function splitTeamCompanies(companies){
  function pick(test){ return companies.filter(test); }
  function isDeal(c){ return c.contacts.some(function(r){ return r.status === 'loi' || r.status === 'contract'; }); }
  var live = pick(function(c){ return !c.isRejected; });
  var parts = {
    all: companies, rejected: pick(function(c){ return c.isRejected; }),
    unmailed: live.filter(function(c){ return c.stage < 2; }), waiting: live.filter(function(c){ return c.stage === 2; }), fresh: live.filter(function(c){ return c.stage === 3; }),
    meeting: live.filter(function(c){ return c.stage === 4 && !isDeal(c); }), deal: live.filter(function(c){ return c.stage === 4 && isDeal(c); })
  };
  parts.replied = parts.fresh.concat(parts.meeting, parts.deal, parts.rejected);
  parts.mailed = parts.waiting.concat(parts.replied);
  return parts;
}

/* Qaytadi: [{ id, name, parts }] — ishi ko'pi oldinda, "biriktirilmagan" oxirida */
function buildTeamTree(companies, members){
  var known = members.map(function(m){ return m.id; });
  var people = members.map(function(m){
    return { id: m.id, name: m.name, parts: splitTeamCompanies(companies.filter(function(c){ return getCompanyPerson(c) === m.id; })) };
  }).sort(function(a, b){ return b.parts.mailed.length - a.parts.mailed.length || b.parts.all.length - a.parts.all.length; });
  var rest = companies.filter(function(c){ return known.indexOf(getCompanyPerson(c)) === -1; });
  return rest.length ? people.concat({ id: '', name: 'Xodim biriktirilmagan', parts: splitTeamCompanies(rest) }) : people;
}

/* 252 dan 1 tasi "0%", 251 tasi "100%" bo'lib ko'rinmasin */
function formatShare(value, base){
  if(!value || !base) return '0%';
  var percent = Math.round(value / base * 100);
  return percent === 0 ? '<1%' : percent === 100 && value < base ? '>99%' : percent + '%';
}

var TeamTree = (function(){
  'use strict';
  var LIST_LIMIT = 30;
  var ICONS = {
    home: 'M3 10l9-7 9 7v10a1 1 0 01-1 1H4a1 1 0 01-1-1zM9 21v-7h6v7', user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',
    mail: 'M3 5h18v14H3zM3 6l9 7 9-7', pen: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', chat: 'M21 12a8 8 0 01-8 8H4l2-3a8 8 0 1115-5z', clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2',
    bell: 'M6 9a6 6 0 0112 0c0 6 2 7 2 7H4s2-1 2-7zM10 20h4', video: 'M3 6h12v12H3zM15 10l6-4v12l-6-4', deal: 'M4 8h16v12H4zM9 8V5h6v3M9 14l2 2 4-4', no: 'M12 21a9 9 0 100-18 9 9 0 000 18zM6 6l12 12'
  };
  var tree = [], total = [], picked = '';

  function nodeHtml(key, icon, value, label, share, extra){
    return '<button type="button" class="tt-node is-' + icon + (value ? '' : ' is-empty') + '" data-node="' + key + '" aria-pressed="' + (key === picked) + '"' + (value ? '' : ' disabled') + '>' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + ICONS[icon] + '"/></svg>' +
      '<span><b>' + Number(value).toLocaleString('ru-RU') + (share === null ? '' : ' <i>' + escMeeting(share) + '</i>') + '</b>' + escMeeting(label) + (extra ? '<small>' + escMeeting(extra) + '</small>' : '') + '</span></button>';
  }

  function branchHtml(person, id, parent, children){
    var value = person.parts[id].length, base = person.parts[parent].length, meta = TEAM_TREE_NODES[id];
    return '<li>' + nodeHtml(person.id + '|' + id, meta.icon, value, meta.label, formatShare(value, base)) + (children && value ? '<ul>' + children + '</ul>' : '') + '</li>';
  }

  /* Nol bo'lgan shox ochilmaydi: daraxt ish ko'paygani sari o'sadi */
  function personHtml(person, note){
    var count = person.parts.all.length;
    var ends = ['fresh', 'meeting', 'deal', 'rejected'].map(function(id){ return branchHtml(person, id, 'replied'); }).join('');
    var chain = '<ul>' + branchHtml(person, 'mailed', 'all', branchHtml(person, 'replied', 'mailed', ends) + branchHtml(person, 'waiting', 'mailed')) + branchHtml(person, 'unmailed', 'all') + '</ul>';
    return '<li>' + nodeHtml(person.id + '|all', 'user', count, person.name, formatShare(count, total.length), note) + (count ? chain : '') + '</li>';
  }

  /* Hali kompaniyasi yo'q xodimlar bitta katakda — daraxt uzayib ketmasin */
  function idleHtml(){
    var idle = tree.filter(function(p){ return !p.parts.all.length; });
    if(!idle.length) return '';
    return '<li><div class="tt-idle"><b>Hali kompaniyasi yo\'q</b>' + idle.map(function(p){ return '<span>' + escMeeting(p.name) + '</span>'; }).join('') + '</div></li>';
  }

  function listHtml(){
    var parts = picked.split('|'), person = tree.filter(function(p){ return p.id === parts[0]; })[0];
    var items = !picked || !person ? [] : person.parts[parts[1]];
    if(!items.length) return '';
    var title = person.name + (parts[1] === 'all' ? '' : ': ' + TEAM_TREE_NODES[parts[1]].label.toLowerCase());
    return '<div class="tt-list"><h3>' + escMeeting(title) + ' <b>' + items.length + '</b></h3><div>' + items.slice(0, LIST_LIMIT).map(function(c){
      return '<button type="button" data-company="' + escMeeting(c.key) + '">' + escMeeting(c.name) + '</button>';
    }).join('') + '</div>' + (items.length > LIST_LIMIT ? '<p class="rs-note">Yana ' + (items.length - LIST_LIMIT) + ' ta "Investorlar bazasi"da.</p>' : '') + '</div>';
  }

  /* sentBy: { xodimId: shu davrda yuborgan xatlari } */
  function html(companies, sentBy, periodLabel){
    total = companies;
    tree = buildTeamTree(companies, TEAM_MEMBERS);
    return '<section class="rs-card" id="teamTree"><h2>Xodimlar bo\'yicha natija</h2><p class="rs-note tt-help">Hozirgi holat. Katakni bossangiz, ichidagi kompaniyalar chiqadi.</p><div class="tt-scroll"><div class="tt"><div class="tt-root">' +
      nodeHtml('root', 'home', companies.length, 'Jami kompaniya', null).replace('data-node="root"', 'tabindex="-1"') + '</div><ul>' + tree.filter(function(p){ return p.parts.all.length; }).map(function(p){
        return personHtml(p, p.id ? periodLabel.toLowerCase() + ' ' + (sentBy[p.id] || 0) + ' ta xat' : '');
      }).join('') + idleHtml() + '</ul></div></div><div data-list aria-live="polite">' + listHtml() + '</div></section>';
  }

  function pick(key){
    picked = picked === key ? '' : key;
    var host = document.getElementById('teamTree');
    host.querySelectorAll('[data-node]').forEach(function(n){ n.setAttribute('aria-pressed', String(n.dataset.node === picked)); });
    host.querySelector('[data-list]').innerHTML = listHtml();
    var list = host.querySelector('.tt-list');
    if(list) list.scrollIntoView({ block: 'nearest' });
  }

  return { html: html, pick: pick };
})();
