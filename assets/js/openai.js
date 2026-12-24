/* ═══════════════════════════════════════
   OPENAI WRAPPER — Chat Completions + Web Search
   Key loaded from window._apiKeys.openai (Firebase apiKeys collection)
   Replaces Gemini for chatbot + AI letter / analysis.
═══════════════════════════════════════ */

var OPENAI_API_URL = 'https://api.openai.com/v1/chat/completions';

var OPENAI_RESPONSES_URL = 'https://api.openai.com/v1/responses';

/* Modellar — FAQAT shu yerda almashtiriladi (2026-12-23 da tekshirilgan):
   - DEFAULT    gpt-6.1-terra → umumiy ishlar va zaxira
   - MINI       gpt-6-luna    → arzon, ommaviy ishlar (tarjima, tarkib)
   - SEARCH     gpt-6.1-terra → internet qidiruvi (Responses API, web_search)
   - REASONING  gpt-6.2-sol   → xat yozish va chuqur tahlil
   O'chirilish sanalari: https://developers.openai.com/api/docs/deprecations
*/
var OPENAI_MODEL_DEFAULT = 'gpt-6.1-terra';
var OPENAI_MODEL_MINI = 'gpt-6-luna';
var OPENAI_MODEL_SEARCH = 'gpt-6.1-terra';
var OPENAI_MODEL_REASONING = 'gpt-6.2-sol';

/* Fikrlash tokenlari ham limitga kiradi — javob kesilmasligi uchun ustiga zaxira qo'shiladi */
var OPENAI_REASONING_RESERVE = { low: 2000, medium: 8000, high: 16000 };

function _openAIEffort(opts){
  var effort = String(opts.reasoningEffort || 'low');
  return OPENAI_REASONING_RESERVE[effort] ? effort : 'low';
}
function _openAITokenLimit(opts, fallback){
  return Math.max(Number(opts.maxTokens) || fallback, 128) + OPENAI_REASONING_RESERVE[_openAIEffort(opts)];
}
function _openAIError(status, body){
  var msg = (body && body.error && body.error.message) || ('Status ' + status);
  if(status === 401) return new Error('OpenAI: API kalit noto\'g\'ri yoki bekor qilingan. Sozlamalardan yangilang.');
  if(status === 404) return new Error('OpenAI: model mavjud emas yoki o\'chirilgan. ' + msg);
  if(status === 429) return new Error('OpenAI: limit yoki balans tugagan. Biroz kutib qayta urining.');
  return new Error('OpenAI xato: ' + msg);
}
/* Responses API javobidan matnni yig'adi */
function _openAIResponseText(data){
  return ((data && data.output) || [])
    .filter(function(item){ return item.type === 'message'; })
    .map(function(item){ return (item.content || []).map(function(part){ return part.text || ''; }).join(''); })
    .join('\n').trim();
}

function getOpenAIKey(){
  return (window._apiKeys && window._apiKeys.openai) || '';
}

/* ────────────────────────────────────────
   Asosiy chaqiruv. messages = [{role,content}, ...]
   opts:
     model            — model nomi (default OPENAI_MODEL_DEFAULT)
     maxTokens        — javob uzunligi (default 2048), fikrlash zaxirasi alohida qo'shiladi
     jsonMode         — true bo'lsa JSON qaytaradi (webSearch bilan birga ishlamaydi)
     webSearch        — true bo'lsa internetdan qidiradi (Responses API)
     reasoningEffort  — 'low'|'medium'|'high' (default low)
     timeoutMs        — fetch timeout (default: 90s, search 120s)
   Yangi modellar temperature'ni qabul qilmaydi — berilsa ham yuborilmaydi.
   Return: {content, raw, model} — content = assistant matni
──────────────────────────────────────── */
async function callOpenAI(messages, opts){
  opts = opts || {};
  var key = getOpenAIKey();
  if(!key) throw new Error('OpenAI API kalit yo\'q. ⚙️ Sozlamalar sahifasidan kiriting.');

  var useSearch = !!opts.webSearch;
  var model = opts.model || (useSearch ? OPENAI_MODEL_SEARCH : OPENAI_MODEL_DEFAULT);
  var effort = _openAIEffort(opts);
  var body = useSearch
    ? {
        model: model,
        input: messages,
        tools: [{ type: 'web_search' }],
        reasoning: { effort: effort },
        max_output_tokens: _openAITokenLimit(opts, 2048),
        store: false
      }
    : Object.assign({
        model: model,
        messages: messages,
        reasoning_effort: effort,
        max_completion_tokens: _openAITokenLimit(opts, 2048)
      }, opts.jsonMode ? { response_format: { type: 'json_object' } } : {});

  var ctrl = new AbortController();
  var defaultTimeout = useSearch ? 120000 : 90000;
  var to = setTimeout(function(){ ctrl.abort(); }, Number(opts.timeoutMs) || defaultTimeout);
  var resp;
  try {
    resp = await fetch(useSearch ? OPENAI_RESPONSES_URL : OPENAI_API_URL, {
      method: 'POST',
      headers: { 'Content-Type':'application/json', 'Authorization':'Bearer ' + key },
      body: JSON.stringify(body),
      signal: ctrl.signal
    });
  } catch(e){
    clearTimeout(to);
    if(e && e.name === 'AbortError') throw new Error('OpenAI so\'rovi vaqtdan oshdi (timeout)');
    throw e;
  }
  clearTimeout(to);

  if(!resp.ok){
    throw _openAIError(resp.status, await resp.json().catch(function(){ return {}; }));
  }

  var data = await resp.json();
  var content = useSearch ? _openAIResponseText(data) : ((((data.choices || [])[0] || {}).message || {}).content || '');
  return { content: String(content || ''), raw: data, model: model };
}

/* Streaming variant — onChunk(text) har bir token kelganda chaqiriladi.
   Chatbot uchun real-time javob ko'rsatish.
*/
async function callOpenAIStream(messages, opts, onChunk){
  opts = opts || {};
  var key = getOpenAIKey();
  if(!key) throw new Error('OpenAI API kalit yo\'q. ⚙️ Sozlamalar sahifasidan kiriting.');

  var model = opts.model || OPENAI_MODEL_DEFAULT;
  var body = {
    model: model,
    messages: messages,
    reasoning_effort: _openAIEffort(opts),
    max_completion_tokens: _openAITokenLimit(opts, 1024),
    stream: true
  };

  // AbortController — umumiy va idle (chunklar orasidagi) timeout uchun.
  // Stream stalled bo'lsa (yangi token kelmasa) abadiy osilib qolmaslik kerak.
  var ctrl = new AbortController();
  var OVERALL_MS = Number(opts.timeoutMs) || 180000; // 3 daqiqa umumiy
  var IDLE_MS = Number(opts.idleTimeoutMs) || 45000;  // 45s yangi chunk kelmasa
  var overallTimer = setTimeout(function(){ try { ctrl.abort(); } catch(_e){} }, OVERALL_MS);
  var idleTimer = null;
  function resetIdle(){
    if(idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(function(){ try { ctrl.abort(); } catch(_e){} }, IDLE_MS);
  }

  var resp;
  try {
    resp = await fetch(OPENAI_API_URL, {
      method: 'POST',
      headers: { 'Content-Type':'application/json', 'Authorization':'Bearer ' + key },
      body: JSON.stringify(body),
      signal: ctrl.signal
    });
  } catch(e){
    clearTimeout(overallTimer); if(idleTimer) clearTimeout(idleTimer);
    if(e && e.name === 'AbortError') throw new Error('OpenAI so\'rovi vaqtdan oshdi (timeout)');
    throw e;
  }
  if(!resp.ok){
    clearTimeout(overallTimer); if(idleTimer) clearTimeout(idleTimer);
    throw _openAIError(resp.status, await resp.json().catch(function(){ return {}; }));
  }

  var reader = resp.body.getReader();
  var decoder = new TextDecoder();
  var full = '';
  var buf = '';
  resetIdle();
  try {
    while(true){
      var chunk = await reader.read();
      if(chunk.done) break;
      resetIdle();
      buf += decoder.decode(chunk.value, { stream: true });
      var lines = buf.split('\n');
      buf = lines.pop();
      for(var i = 0; i < lines.length; i++){
        var line = lines[i].trim();
        if(!line.startsWith('data:')) continue;
        var dataStr = line.slice(5).trim();
        if(!dataStr || dataStr === '[DONE]') continue;
        try {
          var payload = JSON.parse(dataStr);
          var delta = (((payload.choices || [])[0] || {}).delta || {}).content || '';
          if(delta){
            full += delta;
            if(typeof onChunk === 'function') onChunk(delta, full);
          }
        } catch(e){ /* malformed chunk — skip */ }
      }
    }
  } catch(e){
    // Stream o'rtada uzilsa — agar matn yig'ilgan bo'lsa, uni qaytaramiz (foydalanuvchi
    // qisman tahlilni ko'radi); aks holda xato tashlaymiz.
    if(e && e.name === 'AbortError'){
      if(full && full.trim().length > 50){ console.warn('[callOpenAIStream] stream timeout — qisman natija qaytarildi'); }
      else { clearTimeout(overallTimer); if(idleTimer) clearTimeout(idleTimer); throw new Error('OpenAI stream vaqtdan oshdi (timeout)'); }
    } else { clearTimeout(overallTimer); if(idleTimer) clearTimeout(idleTimer); throw e; }
  }
  clearTimeout(overallTimer); if(idleTimer) clearTimeout(idleTimer);
  return { content: full, model: model };
}

/* Sanity check on load — log key health silently */
async function testOpenAIKey(){
  var key = getOpenAIKey();
  if(!key){ return false; }
  try {
    var r = await fetch('https://api.openai.com/v1/models', {
      headers: { 'Authorization':'Bearer ' + key }
    });
    if(r.ok){ console.log('✅ OpenAI API kaliti ishlayapti'); return true; }
    if(r.status === 401){ console.error('❌ OpenAI: kalit yaroqsiz'); return false; }
    console.warn('OpenAI test status:', r.status);
    return false;
  } catch(e){ console.warn('OpenAI test error:', e && e.message); return false; }
}

/* JSON javobni xavfsiz tarzda parse qilish (search modeldan keluvchi shovqin tahliliga ham mos) */
function safeParseOpenAIJson(raw){
  if(!raw) throw new Error('Bo\'sh javob');
  var text = String(raw).replace(/```json\s*/gi,'').replace(/```\s*/g,'').trim();
  try { return JSON.parse(text); } catch(e){}
  /* JSON boshini topish */
  var start = -1;
  for(var i = 0; i < text.length; i++){
    if(text[i] === '{' || text[i] === '['){ start = i; break; }
  }
  if(start < 0) throw new Error('JSON topilmadi');
  var sub = text.slice(start);
  /* Oxiri tamomlanmagan bo'lsa qavslarni yopib parse qilamiz */
  var stack = [];
  var inStr = false;
  var esc = false;
  for(var j = 0; j < sub.length; j++){
    var ch = sub[j];
    if(esc){ esc = false; continue; }
    if(ch === '\\'){ esc = true; continue; }
    if(ch === '"'){ inStr = !inStr; continue; }
    if(inStr) continue;
    if(ch === '{') stack.push('}');
    else if(ch === '[') stack.push(']');
    else if(ch === '}' || ch === ']') stack.pop();
  }
  var fixed = sub.replace(/,\s*$/, '');
  while(stack.length > 0) fixed += stack.pop();
  return JSON.parse(fixed);
}

/* Sahifa ochilganda kalitni tekshiramiz — _apiKeys loadlangandan keyin */
window.addEventListener('load', function(){
  setTimeout(function(){ try { testOpenAIKey(); } catch(e){} }, 2000);
});

/* Global eksport */
window.callOpenAI = callOpenAI;
window.callOpenAIStream = callOpenAIStream;
window.getOpenAIKey = getOpenAIKey;
window.safeParseOpenAIJson = safeParseOpenAIJson;
window.OPENAI_MODEL_DEFAULT = OPENAI_MODEL_DEFAULT;
window.OPENAI_MODEL_SEARCH = OPENAI_MODEL_SEARCH;
window.OPENAI_MODEL_MINI = OPENAI_MODEL_MINI;
window.OPENAI_MODEL_REASONING = OPENAI_MODEL_REASONING;
