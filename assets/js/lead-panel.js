/* ═══════════════════════════════════════
   YANGI LEAD TOPISH oynasi (Qidiruv sahifasi): Gemini qidiruvi va Claude Code
   fayli bitta ro'yxatga tushadi, odam tanlaganlari bazaga saqlanadi.
═══════════════════════════════════════ */
(function(){
  'use strict';
  var COUNTRIES = ['Turkey', 'China', 'India', 'South Korea', 'Germany', 'Italy', 'Spain', 'Poland', 'Kazakhstan', 'Russia', 'Azerbaijan', 'Georgia', 'United Arab Emirates', 'Saudi Arabia', 'Qatar', 'Egypt', 'Pakistan', 'Iran', 'Japan', 'Vietnam', 'Indonesia', 'Malaysia', 'France', 'United Kingdom', 'Netherlands', 'Belgium', 'Czechia', 'Hungary', 'United States', 'Canada', 'Brazil', 'Australia'];
  var STATE_LABELS = { 'new': 'Yangi', contact: 'Bazada bor, yangi kontakt', known: 'Bazada bor' };
  var view = { rows: [], origin: '', busy: '', message: '' };
  var host = document.getElementById('leadPanel');

  function esc(value){ return escHtml(String(value == null ? '' : value)).replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
  function part(name){ return host.querySelector('[data-' + name + ']'); }
  function records(){ return DB.investorCompanies || []; }

  function formHtml(){
    return '<h2>Yangi lead topish</h2><form data-form>' +
      '<label>Mahsulot<input name="product" required maxlength="120" list="leadProducts" placeholder="Masalan, granite slabs" autocomplete="off"></label>' +
      '<label>Davlat<input name="country" required maxlength="60" list="leadCountries" placeholder="Masalan, Turkey" autocomplete="off"></label>' +
      '<label>Kim kerak<select name="goal"><option value="investor">Investor (ishlab chiqaruvchi)</option><option value="buyer">Xaridor (importyor)</option></select></label>' +
      '<label>Nechta<select name="count"><option>5</option><option>10</option></select></label>' +
      '<button type="submit" class="wk-go" data-search>Sayt o\'zi qidirsin</button></form>' +
      '<datalist id="leadProducts"></datalist><datalist id="leadCountries">' + COUNTRIES.map(function(c){ return '<option value="' + c + '">'; }).join('') + '</datalist>' +
      '<div class="ld-claude"><p><b>Muhim leadlar uchun Claude Code</b>Topshiriqni nusxalab Claude Code\'ga bering, u tayyorlagan leads.json faylni shu yerga yuklang. Xatlari ham birga keladi.</p>' +
      '<button type="button" class="wk-alt" data-copy>Topshiriqni nusxalash</button><button type="button" class="wk-alt" data-pick>Faylni yuklash</button>' +
      '<input type="file" accept=".json,.csv,.xlsx,.xls" data-file hidden></div>' +
      '<p class="ld-status" data-status role="status"></p><div data-results></div>';
  }

  function rowHtml(row, i){
    var lead = row.item.lead, isKnown = row.item.state === 'known';
    var letterErrors = row.record.aiLetterData ? checkLetter(row.record.aiLetterData, lead.contactName).filter(function(x){ return x.level === 'error'; }).length : 0;
    return '<li class="ld-row"><input type="checkbox" data-row="' + i + '" aria-label="' + esc(lead.company) + '"' + (row.isChosen ? ' checked' : '') + (isKnown ? ' disabled' : '') + '>' +
      '<div><b>' + esc(lead.company) + '</b><small>' + esc([lead.country, lead.city, lead.product].filter(Boolean).join(', ')) + '</small>' +
        (lead.website ? '<a href="' + esc(lead.website) + '" target="_blank" rel="noopener noreferrer">' + esc(leadDomain(lead.website)) + '</a>' : '') + (lead.reason ? '<p>' + esc(lead.reason) + '</p>' : '') + '</div>' +
      '<div>' + (lead.contactName ? '<b>' + esc(lead.contactName) + '</b><small>' + esc(lead.contactTitle) + '</small>' : '') + '<span>' + (esc(lead.email) || 'Email yo\'q') + '</span>' +
        (row.record.aiLetterData ? '<small>' + (letterErrors ? 'Xati bor, tuzatish kerak' : 'Xati tayyor') + '</small>' : '') + '</div>' +
      '<div><i class="ld-tag is-' + row.item.state + '">' + STATE_LABELS[row.item.state] + '</i>' +
        (lead.email ? '<i class="ld-tag is-' + (row.isTrusted ? 'ok' : 'warn') + '">' + (row.isTrusted ? 'Email manbasi bor' : 'Email tekshirilmagan') + '</i>' : '') + (row.note ? '<small>' + esc(row.note) + '</small>' : '') + '</div></li>';
  }

  function render(){
    var chosen = view.rows.filter(function(r){ return r.isChosen; }).length;
    part('status').textContent = view.message;
    ['search', 'pick'].forEach(function(name){ part(name).disabled = !!view.busy; });
    part('results').innerHTML = view.rows.length ? '<ul class="ld-list">' + view.rows.map(rowHtml).join('') + '</ul>' +
      '<div class="wk-bar"><button type="button" class="wk-go" data-save' + (chosen && !view.busy ? '' : ' disabled') + '>' + chosen + ' tasini bazaga saqlash</button><button type="button" class="wk-alt" data-clear' + (view.busy ? ' disabled' : '') + '>Ro\'yxatni tozalash</button></div>' : '';
  }

  function update(changes){ view = Object.assign({}, view, changes); render(); }

  /* results: [{ lead, isTrusted, note, isDoubtful }] */
  function showLeads(results, origin){
    var now = new Date(), items = matchLeads(results.map(function(r){ return r.lead; }), records());
    var rows = items.map(function(item, i){
      return { item: item, isTrusted: results[i].isTrusted, note: results[i].note || '', record: buildLeadRecord(item, origin, results[i].isTrusted, now),
        isChosen: item.state !== 'known' && !results[i].isDoubtful };
    });
    var fresh = rows.filter(function(r){ return r.item.state !== 'known'; }).length;
    update({ rows: rows, origin: origin, message: rows.length + ' ta kompaniya, ' + fresh + ' tasi yangi. Keraklilarini belgilab saqlang.' });
  }

  function readQuery(){
    var form = Object.fromEntries(new FormData(part('form')));
    return { product: form.product.trim(), country: form.country.trim(), goal: form.goal, count: Number(form.count) };
  }

  async function run(name, work){
    if(view.busy) return;
    if(!isAdmin){ toast('Bu amal uchun admin sifatida kiring', 'error'); return; }
    update({ busy: name });
    try { await work(); }
    catch(e){ console.error('[lead]', e); update({ message: 'Bajarilmadi: ' + (e.message || 'noma\'lum xato') }); }
    finally { update({ busy: '' }); }
  }

  function search(){
    var query = readQuery();
    if(!query.product || !query.country) return;
    return run('search', async function(){
      update({ rows: [] });
      var found = await searchLeads(query, records(), function(text){ update({ message: text }); });
      if(!found.results.length) return update({ message: 'Yangi kompaniya topilmadi. Mahsulot nomini inglizcha yoki kengroq yozib ko\'ring.' });
      showLeads(found.results, 'Gemini');
      if(found.dropped) update({ message: view.message + ' Sayti ochilmagan yoki tekshirib bo\'lmagan ' + found.dropped + ' tasi olib tashlandi.' });
      if(found.model) update({ message: view.message + ' Qidirgan: ' + found.model.replace(/-/g, ' ').replace(/\b[a-z]/g, function(c){ return c.toUpperCase(); }) + (GEMINI_MODELS_NEWEST.indexOf(found.model) === -1 ? ' (yangi versiya band yoki bugungi limiti tugagan, keyinroq urinsangiz natija yaxshiroq bo\'ladi)' : '') + '.' });
    });
  }

  function loadFile(input){
    var file = input.files[0];
    input.value = '';
    if(!file) return;
    return run('file', async function(){
      var leads = await readLeadFile(file);
      // Fayldagi emailga manba sahifasi ko'rsatilgan bo'lsa ishonamiz
      showLeads(leads.map(function(lead){ return { lead: lead, isTrusted: !!(lead.email && lead.emailSource) }; }), 'Claude Code');
    });
  }

  async function copyTask(){
    var query = readQuery(), country = query.country.toLowerCase();
    var names = country ? records().filter(function(r){ return hasWorkEmail(r) && String(r.davlat || r.country || '').toLowerCase().indexOf(country) !== -1; })
      .map(function(r){ return r.kompaniya; }).filter(function(n, i, all){ return n && all.indexOf(n) === i; }).slice(0, 100) : [];
    try { await navigator.clipboard.writeText(buildClaudeTask(query, names)); toast('Topshiriq nusxalandi. Claude Code\'ga qo\'ying.'); }
    catch(e){ toast('Nusxalab bo\'lmadi: ' + e.message, 'error'); }
  }

  function save(){
    var chosen = view.rows.filter(function(r){ return r.isChosen; });
    return run('save', async function(){
      var saved = await saveLeads(chosen.map(function(r){ return r.record; }), function(done, total){ part('status').textContent = 'Saqlanmoqda: ' + done + ' / ' + total; });
      var left = view.rows.filter(function(r){ return chosen.indexOf(r) >= saved.length || chosen.indexOf(r) === -1; });
      renderInvestorCompanies();
      update({ rows: saved.length === chosen.length ? [] : left, message: saved.length + ' ta kompaniya saqlandi, "Investorlar bazasi"da ko\'rinadi.' + (saved.length < chosen.length ? ' ' + (chosen.length - saved.length) + ' tasi saqlanmadi, qayta urinib ko\'ring.' : '') });
    });
  }

  function fillProducts(){
    var names = (DB.rawMaterials || []).concat(DB.products || []).map(function(p){ return p.name_en || p.name_uz; });
    document.getElementById('leadProducts').innerHTML = names.filter(function(n, i){ return n && names.indexOf(n) === i; }).slice(0, 400).map(function(n){ return '<option value="' + esc(n) + '">'; }).join('');
  }

  host.innerHTML = formHtml();
  host.addEventListener('submit', function(e){ e.preventDefault(); search(); });
  host.addEventListener('focusin', function(e){ if(e.target.name === 'product') fillProducts(); });
  host.addEventListener('change', function(e){
    if(e.target.matches('[data-file]')) return loadFile(e.target);
    if(!e.target.matches('[data-row]')) return;
    var index = Number(e.target.dataset.row);
    update({ rows: view.rows.map(function(r, i){ return i === index ? Object.assign({}, r, { isChosen: e.target.checked }) : r; }) });
    host.querySelector('[data-row="' + index + '"]').focus();
  });
  host.addEventListener('click', function(e){
    var button = e.target.closest('button');
    if(!button) return;
    if('copy' in button.dataset) return copyTask();
    if('pick' in button.dataset) return part('file').click();
    if('save' in button.dataset) return save();
    if('clear' in button.dataset) return update({ rows: [], message: '' });
  });
})();
