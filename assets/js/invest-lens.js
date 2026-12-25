/* AI Invest Lens — Mahsulotlar sahifasidagi tahlil paneli: holatni ko'rsatish, saqlangan tahlil, ikkita Excel */

/* Panel har chizilganda shu yerda to'ldiriladi. Uch holat: tahlil ketyapti, saqlangan tahlil bor, hali tahlil yo'q */
function syncProductRawAiPanelState(section){
  if(!PRODUCT_AI_STATE.open || PRODUCT_AI_STATE.section !== normalizeProductSection(section)) return;
  var raw = getSelectedProductAiRaw(), output = document.getElementById('productRawAiOutput');
  if(!raw || !output) return;
  var index = findInvestAiHistoryIndexForRaw(raw), saved = index >= 0 ? getInvestAiHistory()[index] : null;
  var isRunning = _investAiBusy && String(_investAiActiveRawId) === String(raw.id);
  setInvestAiBusy(_investAiBusy);
  document.getElementById('productRawAiOutputCard').style.display = 'block';
  document.getElementById('productRawAiProgressCard').style.display = isRunning ? 'block' : 'none';
  document.getElementById('productRawAiExcelNotice').style.display = saved && !isRunning ? 'block' : 'none';
  document.getElementById('productRawAiHistoryBtn').disabled = !saved || isRunning;
  if(isRunning){
    renderInvestAiProgress(_investAiPhase, false);
    renderInvestAiMarkdownInto('productRawAiOutput', _investAiMarkdown);
    document.getElementById('productRawAiOutputMeta').textContent = '';
    return;
  }
  if(saved){
    renderInvestAiMarkdownInto('productRawAiOutput', saved.markdown);
    updateInvestAiOutputMetaInto('productRawAiOutputMeta', getRawDisplayName(raw), saved.savedAt);
    return;
  }
  output.innerHTML = '<p>Bu xomashyo hali tahlil qilinmagan. Yuqoridagi «Tahlil qilish» tugmasini bosing.</p>';
  document.getElementById('productRawAiOutputMeta').textContent = '';
}

function selectRawAiRecord(raw){
  var index = findInvestAiHistoryIndexForRaw(raw), saved = index >= 0 ? getInvestAiHistory()[index] : null;
  if(!saved) return null;
  _investAiCurrentMaterial = saved.material || getRawAnalysisMaterialName(raw);
  _investAiMarkdown = saved.markdown || '';
  _investAiActiveRawId = String(raw.id);
  var hasSameTrade = _investAiTradeContext && _investAiTradeContext.raw && String(_investAiTradeContext.raw.id) === String(raw.id);
  if(!hasSameTrade) _investAiTradeContext = null;
  return saved;
}

function loadProductRawAiHistory(){
  var raw = getSelectedProductAiRaw();
  if(!raw || findInvestAiHistoryIndexForRaw(raw) < 0){ toast('⚠️ Bu xomashyo uchun saqlangan tahlil yo\'q','error'); return; }
  if(!_investAiBusy) selectRawAiRecord(raw);
  syncProductRawAiPanelState(PRODUCT_ACTIVE_SECTION);
  document.getElementById('productRawAiOutputCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function openProductRawAiPage(){
  var raw = getSelectedProductAiRaw();
  if(!raw){ toast('⚠️ Avval xomashyoni tanlang','error'); return; }
  showPage('materialai');
  if(_investAiBusy) return;
  var index = findInvestAiHistoryIndexForRaw(raw);
  document.getElementById('materialAiInput').value = getRawAnalysisMaterialName(raw);
  _investAiActiveRawId = String(raw.id);
  if(index >= 0){ loadInvestAiHistory(index); return; }
  ['materialAiOutputCard','materialAiProgressCard','materialAiExcelNotice'].forEach(function(id){ document.getElementById(id).style.display = 'none'; });
}

function analyzeSelectedProductRaw(){
  var raw = getSelectedProductAiRaw();
  if(!raw){ toast('⚠️ Avval xomashyoni tanlang','error'); return; }
  if(_investAiBusy) return;
  fillInvestAiMaterial(getRawAnalysisMaterialName(raw));
  _investAiDirectRawId = String(raw.id);
  analyzeInvestmentMaterial();
}

/* Paneldagi "Excel yuklab olish": aynan ekrandagi xomashyoning tahlili chiqadi */
async function exportProductRawAiWorkbook(){
  var raw = getSelectedProductAiRaw();
  if(_investAiBusy){ toast('⏳ Tahlil tugashini kuting','info'); return; }
  if(!raw || !selectRawAiRecord(raw)){ toast('⚠️ Avval tahlil qiling','error'); return; }
  await exportInvestAiWorkbook();
}

function setLensNotice(notice, text){
  clearTimeout(notice._toastTimer);
  notice.textContent = text;
}
function styleLensSheet(sheet, table){
  var headerRow = table.name === 'Xulosa' ? table.rows.findIndex(function(row){ return row[0] === '#'; }) : 0;
  Object.keys(sheet).forEach(function(address){
    if(address[0] === '!') return;
    var cell = sheet[address], position = XLSX.utils.decode_cell(address), isHeader = position.r === headerRow || (table.name === 'Xulosa' && position.r === 0);
    if(cell.t === 'n' && cell.v >= 10000) cell.z = '#,##0';
    cell.s = isHeader
      ? { font: { bold: true, color: { rgb: position.r === headerRow ? 'FFFFFF' : '1E2A78' }, sz: position.r === headerRow ? 11 : 15 }, fill: position.r === headerRow ? { fgColor: { rgb: '3B4DFF' } } : undefined, alignment: { vertical: 'center', wrapText: position.r === headerRow } }
      : { font: { bold: table.rows[position.r][1] && /^JAMI/.test(table.rows[position.r][1]) }, alignment: { vertical: 'top', wrapText: typeof cell.v === 'string' } };
  });
  return sheet;
}

/* "Excel hisobot": AI'siz, faqat UN Comtrade raqamlari */
async function exportRawMaterialReport(section, rawId){
  if(typeof XLSX === 'undefined'){ toast('⚠️ Excel moduli yuklanmadi. Sahifani yangilang.','error'); return; }
  var raw = (DB.rawMaterials || []).find(function(item){ return String(item.id) === String(rawId); });
  var products = (DB.products || []).filter(function(item){ return String(item.raw_id) === String(rawId); });
  if(!raw || !products.length){ toast('⚠️ Bu xomashyoda mahsulot yo\'q','error'); return; }
  if(!products.some(lensHsCode)){ toast('⚠️ Mahsulotlarga HS kod yozilmagan. Kodsiz import raqami topilmaydi.','error'); return; }
  var button = document.getElementById('productRawAiReportBtn'), notice = toastLoading('📊 UN Comtrade raqamlari olinmoqda...');
  if(button) button.disabled = true;
  try {
    var trade = await collectLensTrade(products, function(done, total){ setLensNotice(notice, '📊 UN Comtrade raqamlari olinmoqda: ' + done + '/' + total); });
    if(trade.failed.length === trade.codes.length) throw new Error('UN Comtrade javob bermadi. Birozdan keyin qayta urinib ko\'ring.');
    var book = XLSX.utils.book_new();
    buildLensSheets(raw, products, trade, { section: getProductSectionLabel(section), date: new Date().toLocaleDateString('ru-RU') }).forEach(function(table){
      var sheet = styleLensSheet(XLSX.utils.aoa_to_sheet(table.rows), table);
      sheet['!cols'] = table.widths.map(function(width){ return { wch: width }; });
      XLSX.utils.book_append_sheet(book, sheet, table.name);
    });
    var name = (raw.name_uz || raw.name_en || 'xomashyo').replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 40);
    XLSX.writeFile(book, 'Import-' + name + '-' + pickLensYear(trade) + '.xlsx');
    toastDone(notice, trade.failed.length ? '⚠️ Excel yuklandi, lekin ' + trade.failed.length + ' ta kod bo\'yicha javob kelmadi' : '✅ Excel yuklandi', trade.failed.length ? 'info' : 'success');
  } catch(e){
    console.error('[lens] excel:', e);
    toastDone(notice, '⚠️ Excel tayyorlanmadi: ' + (e.message || 'noma\'lum xato'), 'error');
  } finally {
    if(button) button.disabled = false;
  }
}
