/* AI Invest Lens — tahlil jarayoni: savdo raqamlari → AI hisobot → tekshirish → saqlash */
var LENS_WRITE_ATTEMPTS = 3;
var LENS_REPORT_TOKENS = 8192;
var LENS_PROMPT = 'Siz O\'zbekistonning Navoiy viloyati uchun ishlaydigan investitsiya tahlilchisisiz. Berilgan xomashyo bo\'yicha qisqa va tushunarli hisobotni O\'ZBEK TILIDA (lotin) yozing.\n\n' +
  'QOIDALAR:\n' +
  '1. Raqamlarni FAQAT berilgan UN Comtrade ma\'lumotidan oling va yonida yilini yozing. Raqamlarni o\'zingiz qo\'shmang, ko\'paytirmang, taxmin qilmang.\n' +
  '2. Zavod narxi, investitsiya summasi, foyda, ish o\'rni kabi ma\'lumotda yo\'q raqamlarni YOZMANG.\n' +
  '3. countriesWithoutReport ro\'yxatidagi davlatlar shu yil hisobot bermagan. Ularni "import qilmaydi" demang.\n' +
  '4. Jadval ishlatmang. 350–550 so\'z. Inglizcha so\'z va bo\'sh gap bo\'lmasin.\n' +
  '5. Summalarni ma\'lumotda qanday yozilgan bo\'lsa, xuddi shunday ko\'chiring.\n' +
  '6. Umumiy summa jahon bozori emas, faqat O\'zbekiston va 12 ta yaqin davlatning importi. "Jahon talabi" demang.\n\n' +
  'TUZILISHI (### sarlavhalar bilan):\n' +
  '### Qisqacha xulosa\n2–3 jumla: bu xomashyodan nima ishlab chiqarish mumkin va nega Navoiyga foydali.\n' +
  '### Bozor talabi\nEng katta 3–4 davlat va eng ko\'p olinadigan mahsulotlar, aniq raqamlar bilan. O\'zbekistonning o\'z importi alohida.\n' +
  '### Qaysi mahsulotdan boshlash kerak\n2–4 ta mahsulot, har biriga bir jumla sabab.\n' +
  '### Xavflar va tavsiya\n3–4 ta amaliy band.';

function setLensStep(index, text){
  _investAiPhase = index;
  _investAiStepText = text || '';
  renderInvestAiProgress(index, false);
}
function lensErrorText(error){
  var message = String((error && error.message) || '');
  if(/API kalit/.test(message) || error.isPlain) return message;
  return 'AI hozir javob bermadi. Bir necha daqiqadan keyin qayta urinib ko\'ring.';
}
function lensPlainError(message){
  return Object.assign(new Error(message), { isPlain: true });
}

/* Avval bepul Gemini; uning hech bir modeli javob bermasa, OpenAI */
async function askLensModel(messages, onText){
  try { return await callGeminiStream(messages, { temperature: 0.2, maxTokens: LENS_REPORT_TOKENS }, onText); }
  catch(e){
    if(!getOpenAIKey()) throw e;
    console.warn('[lens] Gemini javob bermadi, OpenAI yozadi:', e.message);
    return callOpenAIStream(messages, { maxTokens: LENS_REPORT_TOKENS }, onText);
  }
}
/* Model matnni yarim yo'lda to'xtatsa, qolgan joyidan davom ettiriladi */
async function writeLensReport(context, onText){
  var base = [{ role: 'system', content: LENS_PROMPT }, { role: 'user', content: 'UN Comtrade ma\'lumoti:\n' + lensPromptData(context) }];
  var text = '';
  for(var attempt = 0; attempt < LENS_WRITE_ATTEMPTS; attempt++){
    var written = text;
    var messages = !written ? base : base.concat([{ role: 'user', content: 'Hisobotning shu qismi yozilgan:\n"""' + written.slice(-1500) + '"""\nAynan to\'xtagan joyidan davom ettirib, qolgan bo\'limlarni tugating. Yozilganini takrorlamang.' }]);
    try {
      var reply = await askLensModel(messages, function(delta, full){ onText(written + full); });
      var piece = written ? _stripInvestAiOverlap(written, reply.content) : reply.content;
      text = written + piece;
      onText(text);
      if(reply.finishReason !== 'MAX_TOKENS' && _isInvestAiReportComplete(text)) return { text: text, isComplete: true };
      if(!piece.trim()) break;
    } catch(e){
      if(!written) throw e;
      break;
    }
  }
  if(!text.trim()) throw new Error('AI bo\'sh javob qaytardi');
  return { text: text, isComplete: false };
}
function finishLensReport(report, context, trade){
  var notes = ['*Manba: UN Comtrade, ' + context.mainYear + '-yil importi, ' + context.products.length + ' ta mahsulot, ' + TARGET_COUNTRIES.length + ' ta davlat.*'];
  var unsupported = findUnsupportedAmounts(report.text, context);
  if(unsupported.length) notes.push('⚠️ Bu summalar UN Comtrade ma\'lumotida topilmadi, ishlatishdan oldin tekshiring: ' + unsupported.join('; '));
  if(trade.failed.length) notes.push('⚠️ UN Comtrade bu kodlar bo\'yicha javob bermadi: ' + trade.failed.join(', '));
  if(!report.isComplete) notes.push('⚠️ Hisobot oxirigacha yozilmadi. Qayta tahlil qilib ko\'ring.');
  return report.text.trim() + '\n\n---\n\n' + notes.join('\n\n');
}

async function loadLensTrade(material, raw){
  setLensStep(1, '');
  _investAiDirectRawId = String(raw.id);
  var tradeContext = await collectInvestAiTradeContext(material, function(done, total){ setLensStep(1, done + ' / ' + total); });
  var trade = tradeContext.trade;
  if(!tradeContext.matchedProducts.length) throw lensPlainError('Bu xomashyoga hali mahsulot qo\'shilmagan. Avval mahsulot qo\'shing.');
  if(!trade.codes.length) throw lensPlainError('Mahsulotlarga HS kod yozilmagan. Kodsiz import raqami topilmaydi.');
  if(trade.failed.length === trade.codes.length) throw lensPlainError('UN Comtrade javob bermadi. Birozdan keyin qayta urinib ko\'ring.');
  if(!lensCountryTotals(trade, pickLensYear(trade))[0].usd) throw lensPlainError('UN Comtrade\'da bu mahsulot kodlari bo\'yicha import raqami yo\'q.');
  return tradeContext;
}

async function analyzeInvestmentMaterial(){
  if(_investAiBusy) return;
  var material = document.getElementById('materialAiInput').value.trim();
  if(!material){ toast(investAiT('toastPick'), 'error'); return; }
  var directId = _investAiDirectRawId;
  var raw = (DB.rawMaterials || []).find(function(item){ return directId && String(item.id) === directId; }) || investAiFindRawMaterial(material);
  _investAiDirectRawId = '';
  if(!raw){ toast('⚠️ Bu xomashyo bazada yo\'q. Ro\'yxatdagi xomashyolardan birini tanlang.', 'error'); return; }

  _investAiCurrentMaterial = material;
  _investAiActiveRawId = String(raw.id);
  _investAiMarkdown = '';
  _investAiTradeContext = null;
  setInvestAiBusy(true);
  setLensStep(0, '');
  document.getElementById('materialAiOutputCard').style.display = 'block';
  document.getElementById('materialAiExcelNotice').style.display = 'none';
  document.getElementById('materialAiOutputMeta').textContent = '';
  renderInvestAiMarkdown('');
  syncProductRawAiPanelState(PRODUCT_ACTIVE_SECTION);
  var failure = '';
  try {
    var tradeContext = await loadLensTrade(material, raw), context = buildLensAiContext(tradeContext);
    _investAiTradeContext = tradeContext;
    setLensStep(2, '');
    var report = await writeLensReport(context, function(text){
      if(_investAiPhase !== 3) setLensStep(3, '');
      _investAiMarkdown = text;
      renderInvestAiMarkdown(text);
    });
    _investAiMarkdown = finishLensReport(report, context, tradeContext.trade);
    renderInvestAiMarkdown(_investAiMarkdown);
    renderInvestAiProgress(3, true);
    updateInvestAiOutputMeta(material, new Date().toISOString());
    document.getElementById('materialAiExcelNotice').style.display = 'block';
    saveInvestAiHistory(material, _investAiMarkdown, _investAiTradeContext);
    renderInvestAiHistory();
    toast(investAiT('toastReady'));
  } catch(e){
    console.error('[lens] tahlil:', e);
    failure = lensErrorText(e);
    _investAiMarkdown = '';
    toast('⚠️ ' + failure, 'error');
  }
  setInvestAiBusy(false);
  syncProductRawAiPanelState(PRODUCT_ACTIVE_SECTION);
  if(!failure) return;
  document.getElementById('materialAiProgressCard').style.display = 'none';
  renderInvestAiMarkdown('### Tahlil bajarilmadi\n\n' + failure);
}
