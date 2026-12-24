/* ═══════════════════════════════════════
   SAVDO: MINTAQA BO'YICHA EKSPORT VA IMPORT
   UN Comtrade bir so'rovda bir nechta davlatni to'liq bermaydi (javob 200 qatorda
   kesiladi), shuning uchun har davlat alohida so'raladi va shu yerda jamlanadi.
═══════════════════════════════════════ */
var TRADE_API_URL = 'https://navoiy-api-proxy.vercel.app/api/trade';
var TRADE_REGION_MAX_PAIRS = 90;
var TRADE_REGION_START_GAP_MS = 2200;   // Comtrade tez-tez so'rovni rad etadi
var TRADE_REGION_MAX_PARALLEL = 10;
var TRADE_REGION_MAX_ATTEMPTS = 4;
var TRADE_REGION_LIMIT_PAUSE_MS = 5000;
var TRADE_REGION_TIMEOUT_MS = 70000;
var TRADE_REGION_SAVE_BATCH = 5;         // sahifa yopilsa ham olingani saqlanib qolsin
var TRADE_API_ROW_LIMIT = 500;          // HS ro'yxati bilan so'ralganda bitta javobdagi eng ko'p qator
var _tradeRegion = null;                // joriy mintaqa qidiruvi
var _tradeRegionEmpty = {};             // manbada yo'qligi aniqlangan juftliklar (shu seans uchun)

// Ro'yxatsiz (AG2) so'rov 200 qatorda kesiladi va katta davlat summasi kam chiqadi — guruhlarni aniq yozamiz
var TRADE_HS_CHAPTERS = Array.from({ length: 99 }, function(_, i){ return String(i + 1).padStart(2, '0'); })
  .filter(function(code){ return code !== '77' && code !== '98'; });

function isTradeRegionSearch(){
  var exporters = getTradeSelection('country').length, importers = getTradeSelection('partner').length;
  return exporters > 1 || importers > 1 || (!exporters && importers > 0);
}

function isTradeRegionView(){ return !!_tradeRegion; }

function closeTradeRegion(){
  if(_tradeRegion) _tradeRegion.isStopped = true;
  _tradeRegion = null;
  var card = document.getElementById('tradeRegionCard');
  if(card) card.style.display = 'none';
}

function buildTradeRegionPairs(exporters, importers){
  if(!exporters.length) return importers.map(function(code){ return { reporter: code, partner: '', entity: code }; });
  if(!importers.length) return exporters.map(function(code){ return { reporter: code, partner: '', entity: code }; });
  // Bitta eksportyor va importyor mintaqa bo'lsa, jadval importyor davlatlar bo'yicha tuziladi
  var isByImporter = exporters.length === 1;
  return exporters.reduce(function(all, from){
    return all.concat(importers.filter(function(to){ return to !== from; }).map(function(to){
      return { reporter: from, partner: to, entity: isByImporter ? to : from };
    }));
  }, []);
}

async function loadTradeRegion(){
  var exporters = getTradeSelection('country'), importers = getTradeSelection('partner');
  var pairs = buildTradeRegionPairs(exporters, importers);
  if(!pairs.length){ toast('⚠️ Ikki xil davlat tanlang', 'error'); return; }
  if(pairs.length > TRADE_REGION_MAX_PAIRS){
    toast('⚠️ Juda ko\'p davlat: ' + pairs.length + ' ta juftlik chiqdi, eng ko\'pi ' + TRADE_REGION_MAX_PAIRS + ' ta. Bir tomonda mintaqa, ikkinchisida bitta davlat qoldiring.', 'error');
    return;
  }
  closeTradeRegion();
  var firstFlow = !exporters.length ? 'M' : (importers.length ? 'X' : document.getElementById('trade-flow').value);
  var names = [describeTradeSelection('country'), describeTradeSelection('partner')].filter(Boolean);
  var region = _tradeRegion = {
    title: names.join(' → '), pairs: pairs, flows: [firstFlow, firstFlow === 'X' ? 'M' : 'X'], view: firstFlow,
    year: document.getElementById('trade-year').value,
    hs: (document.getElementById('trade-hs-filter').value || '').replace(/[^\d,]/g, ''),
    results: {}, isLoading: true, isStopped: false, startedAt: Date.now(), savedCount: 0
  };
  ['tradeEmpty','tradeLoading','tradeKpis','tradeChartCard','tradeTableCard'].forEach(function(id){ document.getElementById(id).style.display = 'none'; });
  document.getElementById('tradeRegionCard').style.display = 'block';
  renderTradeRegion(region);
  try { await ensureCollectionLoaded('tradeSnapshots'); } catch(e){ console.warn('tradeSnapshots yuklanmadi:', e); }
  await runTradeRegion(region);
}

function tradeRegionKey(flow, pair){ return [flow, pair.reporter, pair.partner || 'world'].join('_'); }

function isTradeRegionFlowDone(region, flow){
  return region.pairs.every(function(pair){ return !!region.results[tradeRegionKey(flow, pair)]; });
}

/* Avval bazada saqlanganlari o'qiladi, qolgani uchun navbat tuziladi: tanlangan yo'nalish oldinda */
function buildTradeRegionQueue(region){
  var queue = [];
  region.flows.forEach(function(flow){
    region.pairs.forEach(function(pair){
      var key = tradeRegionKey(flow, pair), done = region.results[key];
      if(done && done.status !== 'error') return;
      var saved = readTradeRegionSaved(region, flow, pair);
      if(saved) region.results[key] = saved;
      else { delete region.results[key]; queue.push({ flow: flow, pair: pair, attempts: 0 }); }
    });
  });
  return queue;
}

/* So'rovlar oraliq bilan boshlanadi; limitga tushgani navbat oxiriga o'tadi va boshqalarni to'xtatmaydi */
async function runTradeRegion(region){
  region.isLoading = true; region.isStopped = false; region.isLimited = false; region.shownFlows = {};
  var queue = buildTradeRegionQueue(region), running = [], fresh = [], pauseUntil = 0;
  region.startedAt = Date.now(); region.savedCount = Object.keys(region.results).length;
  renderTradeRegion(region);
  showFinishedTradeRegionFlow(region);

  async function work(job){
    var result = await fetchTradeRegionPair(region, job.flow, job.pair);
    if(result.status === 'limit'){
      job.attempts++;
      pauseUntil = Date.now() + TRADE_REGION_LIMIT_PAUSE_MS;
      if(job.attempts < TRADE_REGION_MAX_ATTEMPTS && !region.isStopped){ queue.push(job); return; }
      region.isLimited = true;
      result = { status: 'error' };
    }
    region.results[tradeRegionKey(job.flow, job.pair)] = result;
    if(result.status === 'ok') fresh.push(buildTradeRegionSnapshot(region, job.flow, job.pair, result));
    if(fresh.length >= TRADE_REGION_SAVE_BATCH) saveTradeRegionSnapshots(fresh.splice(0));
    renderTradeRegion(region);
    showFinishedTradeRegionFlow(region);
  }

  while((queue.length || running.length) && !region.isStopped){
    var isReady = queue.length && running.length < TRADE_REGION_MAX_PARALLEL && Date.now() >= pauseUntil;
    if(isReady){
      var task = work(queue.shift());
      running.push(task);
      task.finally(function(t){ running = running.filter(function(r){ return r !== t; }); }.bind(null, task));
    }
    await new Promise(function(resolve){ setTimeout(resolve, isReady ? TRADE_REGION_START_GAP_MS : 250); });
  }
  if(fresh.length) await saveTradeRegionSnapshots(fresh);
  region.isLoading = false;
  renderTradeRegion(region);
  if(region === _tradeRegion && !region.shownFlows[region.view]) showTradeRegionProducts(region);
}

function showFinishedTradeRegionFlow(region){
  if(region !== _tradeRegion || region.shownFlows[region.view] || !isTradeRegionFlowDone(region, region.view)) return;
  region.shownFlows[region.view] = true;
  showTradeRegionProducts(region);
}

function tradeRegionSnapshotId(region, flow, pair){
  return buildTradeSnapshotId(pair.reporter, region.year, flow, 'r2', region.hs, pair.partner);
}

function readTradeRegionSaved(region, flow, pair){
  var id = tradeRegionSnapshotId(region, flow, pair);
  if(_tradeRegionEmpty[id]) return { status: 'empty', rows: [], total: 0 };
  var snapshot = getTradeSnapshot(pair.reporter, region.year, flow, 'r2', region.hs, pair.partner);
  var rows = snapshot ? normalizeTradeRows(getTradeSnapshotRows(snapshot)) : [];
  return rows.length ? { status: 'ok', rows: rows, total: sumTradeRows(rows) } : null;
}

async function fetchTradeRegionPair(region, flow, pair){
  var codes = region.hs ? region.hs.split(',').filter(Boolean) : TRADE_HS_CHAPTERS;
  var answer = await requestTradeRows(region, flow, pair, codes);
  if(answer.status !== 'ok') return answer;
  var rows = normalizeTradeRows(answer.rows);
  if(rows.length) return { status: 'ok', rows: rows, total: sumTradeRows(rows) };
  _tradeRegionEmpty[tradeRegionSnapshotId(region, flow, pair)] = true;
  return { status: 'empty', rows: [], total: 0 };
}

/* Javob limitga yetsa u kesilgan bo'lishi mumkin — kodlarni ikkiga bo'lib qayta so'raymiz */
async function requestTradeRows(region, flow, pair, codes){
  var answer = await requestTradeRowsOnce(region, flow, pair, codes);
  if(answer.status !== 'ok' || codes.length < 2 || answer.rows.length < TRADE_API_ROW_LIMIT) return answer;
  var middle = Math.ceil(codes.length / 2);
  var first = await requestTradeRows(region, flow, pair, codes.slice(0, middle));
  if(first.status !== 'ok') return first;
  var second = await requestTradeRows(region, flow, pair, codes.slice(middle));
  return second.status === 'ok' ? { status: 'ok', rows: first.rows.concat(second.rows) } : second;
}

async function requestTradeRowsOnce(region, flow, pair, codes){
  var params = new URLSearchParams({ reporter: pair.reporter, year: region.year, flow: flow, level: '2', hs: codes.join(',') });
  if(pair.partner) params.set('partner', pair.partner);
  var key = window._apiKeys && window._apiKeys.comtrade;
  if(key) params.set('key', key);
  var controller = new AbortController();
  var timer = setTimeout(function(){ controller.abort(); }, TRADE_REGION_TIMEOUT_MS);
  try {
    var response = await fetch(TRADE_API_URL + '?' + params, { signal: controller.signal });
    if(response.status === 429 || response.status >= 500) return { status: 'limit' };
    var json = await response.json();
    if(json.quotaExceeded || /429|quota/i.test(json.error || '')) return { status: 'limit' };
    if(!response.ok || json.error) return { status: 'error' };
    return { status: 'ok', rows: (json.data || []).filter(function(r){
      return String(r.cmdCode || '').toUpperCase() !== 'TOTAL';
    }).map(function(r){
      return { hsCode: r.cmdCode, description: r.cmdDesc, value: r.primaryValue || r.fobvalue || r.cifvalue || 0, weight: r.netWgt || r.grossWgt || 0, partner2Code: r.partner2Code || 0 };
    }) };
  } catch(e){
    console.warn('Savdo so\'rovi bajarilmadi (' + pair.reporter + '):', e.message);
    return { status: 'limit' };
  } finally {
    clearTimeout(timer);
  }
}

function sumTradeRows(rows){ return rows.reduce(function(sum, r){ return sum + (Number(r.value) || 0); }, 0); }

function buildTradeRegionSnapshot(region, flow, pair, result){
  return {
    id: tradeRegionSnapshotId(region, flow, pair), version: TRADE_SNAPSHOT_VERSION,
    countryCode: pair.reporter, countryName: _getTradeCountryNameByCode(pair.reporter),
    partnerCode: pair.partner, partnerName: _getTradeCountryNameByCode(pair.partner),
    year: String(region.year), flow: flow, hsLevel: 'r2', hsFilter: region.hs, source: 'UN Comtrade',
    totalValue: result.total, isPartial: false, requestedLevel: '2', requestedCmdCode: region.hs || 'AG2',
    rowCount: result.rows.length, savedRowCount: result.rows.length, chunkCount: 0, updatedAt: new Date().toISOString(),
    data: result.rows.map(function(r){ return { h: r.hsCode || '', d: r.description || '', v: r.value, w: r.weight || 0 }; })
  };
}

async function saveTradeRegionSnapshots(snapshots){
  snapshots.forEach(function(s){ upsertDbRecord('tradeSnapshots', s); });
  if(window._currentUser && typeof fbSaveMany === 'function') await fbSaveMany('tradeSnapshots', snapshots);
}

/* ── Jamlash ── */
function summarizeTradeRegion(region){
  var entities = {};
  region.pairs.forEach(function(pair){
    var item = entities[pair.entity] = entities[pair.entity] || { code: pair.entity, X: 0, M: 0, state: { X: {}, M: {} } };
    ['X','M'].forEach(function(flow){
      var result = region.results[tradeRegionKey(flow, pair)], status = result ? result.status : 'wait';
      item.state[flow][status] = true;
      if(status === 'ok') item[flow] += result.total;
    });
  });
  return Object.keys(entities).map(function(code){ return entities[code]; })
    .sort(function(a, b){ return (b.X + b.M) - (a.X + a.M); });
}

function mergeTradeRegionProducts(region, flow){
  var merged = {};
  region.pairs.forEach(function(pair){
    var result = region.results[tradeRegionKey(flow, pair)];
    if(!result || result.status !== 'ok') return;
    result.rows.forEach(function(r){
      var old = merged[r.hsCode] || { hsCode: r.hsCode, description: r.description, value: 0, weight: 0, partner: 'World', year: region.year, flow: flow };
      merged[r.hsCode] = Object.assign({}, old, { value: old.value + r.value, weight: old.weight + (r.weight || 0) });
    });
  });
  return Object.keys(merged).map(function(code){ return merged[code]; }).sort(function(a, b){ return b.value - a.value; });
}

/* ── Ko'rsatish ── */
function tradeRegionCell(item, flow, isLoading){
  var state = item.state[flow];
  if(state.ok) return formatTradeMoney(item[flow]) + (state.error || state.wait ? '*' : '');
  if(state.wait) return '<span class="tr-muted">' + (isLoading ? 'Yuklanmoqda' : 'So\'ralmadi') + '</span>';
  if(state.error) return '<span class="tr-bad">Olinmadi</span>';
  return '<span class="tr-muted">Ma\'lumot yo\'q</span>';
}

function formatTradeBalance(value){ return (value < 0 ? '−' : '+') + formatTradeMoney(Math.abs(value)); }

function renderTradeRegion(region){
  if(region !== _tradeRegion) return;
  var items = summarizeTradeRegion(region), all = region.pairs.length * 2;
  var results = Object.keys(region.results).map(function(k){ return region.results[k]; });
  var failed = results.filter(function(r){ return r.status === 'error'; }).length;
  var totals = items.reduce(function(t, i){ return { X: t.X + i.X, M: t.M + i.M }; }, { X: 0, M: 0 });
  document.getElementById('tradeRegionTitle').textContent = region.title + ', ' + region.year + '-yil';
  document.getElementById('tradeRegionBar').style.width = (results.length / all * 100) + '%';
  document.getElementById('tradeRegionProgress').style.display = region.isLoading ? '' : 'none';
  document.getElementById('tradeRegionNote').textContent = tradeRegionNote(region, results, all, failed);
  document.getElementById('tradeRegionStop').style.display = region.isLoading ? '' : 'none';
  document.getElementById('tradeRegionRetry').style.display = !region.isLoading && results.length - failed < all ? '' : 'none';
  document.querySelectorAll('#tradeRegionViews button').forEach(function(b){
    b.setAttribute('aria-pressed', String(b.getAttribute('data-flow') === region.view));
  });
  document.getElementById('tradeRegionBody').innerHTML = items.map(function(item, i){
    var hasBoth = item.state.X.ok && item.state.M.ok;
    return '<tr><td>' + (i + 1) + '</td><td><b>' + escHtml(_getTradeCountryNameByCode(item.code)) + '</b></td><td>' + tradeRegionCell(item, 'X', region.isLoading) +
      '</td><td>' + tradeRegionCell(item, 'M', region.isLoading) + '</td><td>' + (hasBoth ? formatTradeBalance(item.X - item.M) : '<span class="tr-muted">—</span>') + '</td></tr>';
  }).join('');
  document.getElementById('tradeRegionTotal').innerHTML = '<tr><td></td><td>Jami</td><td>' + formatTradeMoney(totals.X) + '</td><td>' + formatTradeMoney(totals.M) + '</td><td>' +
    (totals.X && totals.M ? formatTradeBalance(totals.X - totals.M) : '—') + '</td></tr>';
}

function tradeRegionNote(region, results, all, failed){
  if(region.isLoading){
    // Haqiqiy tezlikdan hisoblaymiz; hali o'lchov kam bo'lsa boshlanish oralig'idan
    var asked = results.length - region.savedCount, spent = Date.now() - region.startedAt;
    var perRequest = asked >= 5 ? spent / asked : TRADE_REGION_START_GAP_MS * 1.6;
    var left = Math.ceil((all - results.length) * perRequest / 60000);
    return results.length + ' / ' + all + ' so\'rov bajarildi, taxminan ' + Math.max(1, left) + ' daqiqa qoldi. Olingani saqlanadi, keyingi safar darrov ochiladi.';
  }
  var empty = results.filter(function(r){ return r.status === 'empty'; }).length, notes = [];
  if(failed || results.length < all) notes.push((all - results.length + failed) + ' ta so\'rov bajarilmadi, jami to\'liq emas.' + (region.isLimited ? ' UN Comtrade limiti tugagan bo\'lishi mumkin, keyinroq "Qolganini yuklash"ni bosing.' : ''));
  if(empty) notes.push(empty + ' ta holatda davlat bu yil uchun UN Comtrade\'ga hisobot bermagan, ular jamiga kirmagan.');
  notes.push('Mahsulotlar 2-raqamli HS guruhlarida' + (region.hs ? ', HS filtr: ' + region.hs : '') + '. Manba: UN Comtrade.');
  return notes.join(' ');
}

function showTradeRegionProducts(region){
  _tradeData = mergeTradeRegionProducts(region, region.view);
  _tradeSource = 'UN Comtrade';
  _tradeMeta = { totalValue: null, isPartial: false, hsFilter: region.hs, requestedLevel: '2' };
  document.getElementById('trade-flow').value = region.view;
  _tradeTariffData = []; _tradeTariffMeta = {};
  if(_tradeViewMode === 'uzexport') _tradeViewMode = 'market';
  if(!_tradeData.length){
    ['tradeKpis','tradeChartCard','tradeTableCard'].forEach(function(id){ document.getElementById(id).style.display = 'none'; });
    return;
  }
  renderTradeResults(region.title, region.view === 'M' ? 'Import' : 'Eksport', region.year, region.hs);
}

function setTradeRegionView(flow){
  if(!_tradeRegion) return;
  _tradeRegion.view = flow;
  renderTradeRegion(_tradeRegion);
  showTradeRegionProducts(_tradeRegion);
}

function stopTradeRegion(){ if(_tradeRegion) _tradeRegion.isStopped = true; }
function retryTradeRegion(){ if(_tradeRegion && !_tradeRegion.isLoading) runTradeRegion(_tradeRegion); }

function exportTradeRegionCSV(){
  if(!_tradeRegion) return;
  var lines = summarizeTradeRegion(_tradeRegion).map(function(i){
    return ['"' + _getTradeCountryNameByCode(i.code).replace(/"/g, '""') + '"', i.state.X.ok ? Math.round(i.X) : '', i.state.M.ok ? Math.round(i.M) : ''].join(',');
  });
  var blob = new Blob(['\ufeffDavlat,Eksport (USD),Import (USD)\n' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  var link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'mintaqa_savdo_' + _tradeRegion.year + '.csv';
  link.click();
  URL.revokeObjectURL(link.href);
}
