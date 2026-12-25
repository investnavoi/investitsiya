/* ═══ GEMINI CONFIG (must be first) ═══ */
// API kalit Firebase'dan yuklanadi, agar yo'q bo'lsa fallback
var GEMINI_KEY = (window._apiKeys && window._apiKeys.gemini) || '';
// Modellar — FAQAT shu yerda almashtiriladi (2026-12-23 da tekshirilgan).
// O'chirilish sanalari: https://ai.google.dev/gemini-api/docs/deprecations
// GEMINI_MODELS — tez va arzon: tarjima, qidiruv, qisqa JSON javoblar.
const GEMINI_MODELS = ['gemini-3.5-flash-lite','gemini-4-hydrogen','gemini-3.8-flash','gemma-4-31b-it'];
// GEMINI_MODELS_QUALITY — uzun matnlar: AI tahlil va xat zaxirasi.
const GEMINI_MODELS_QUALITY = ['gemini-4-hydrogen','gemini-3.8-flash','gemini-3.5-flash-lite'];
// GEMINI_MODELS_SEARCH — google_search bilan. Kalitlarning bepul tarifida hozir faqat birinchisi qidira oladi.
const GEMINI_MODELS_SEARCH = ['gemini-2.5-flash-lite','gemini-3.5-flash-lite','gemini-3.8-flash'];
// GEMINI_MODELS_READ — url_context (sahifani ochib o'qish). Google qidiruvi modeli kuniga atigi 20 so'rov beradi, shuning uchun u oxirida.
const GEMINI_MODELS_READ = ['gemini-3.5-flash-lite','gemini-3.8-flash','gemini-2.5-flash-lite'];
// GEMINI_MODELS_NEWEST — bepul tarifdagi eng yangi modellar, yangisi oldinda (2026-12-24 da tekshirilgan). Lead qidiruvi shulardan boshlaydi.
// Yangi versiya chiqsa, nomini shu ro'yxat boshiga qo'shish kifoya: https://ai.google.dev/gemini-api/docs/changelog
const GEMINI_MODELS_NEWEST = ['gemini-helium','gemini-4-hydrogen'];
const GEMINI_TIMEOUT_MS = 45000;
// Yangi modellarda fikrlash tokenlari ham limitga kiradi — juda kichik limit javobni kesib qo'yadi
const GEMINI_MIN_OUTPUT_TOKENS = 2048;

function _withMinOutputTokens(body){
  var cfg = (body && body.generationConfig) || {};
  if(!cfg.maxOutputTokens || cfg.maxOutputTokens >= GEMINI_MIN_OUTPUT_TOKENS) return body;
  return Object.assign({}, body, { generationConfig: Object.assign({}, cfg, { maxOutputTokens: GEMINI_MIN_OUTPUT_TOKENS }) });
}
// Modelning ichki fikrlash qismlarini tashlab, faqat javob matnini qaytaradi
function _geminiPartsText(parts){
  return (parts || []).filter(function(p){ return p && !p.thought; }).map(function(p){ return p.text || ''; }).join('');
}

function getGeminiKey(){
  if(window._apiKeys && window._apiKeys.gemini) return window._apiKeys.gemini;
  return GEMINI_KEY;
}
function getGeminiKey2(){
  return (window._apiKeys && window._apiKeys.gemini2) || '';
}
// Get all available keys (primary first, then fallback)
function getAllGeminiKeys(){
  var keys = [];
  var k1 = getGeminiKey();
  var k2 = getGeminiKey2();
  if(k1) keys.push(k1);
  if(k2 && k2 !== k1) keys.push(k2);
  return keys;
}
function geminiUrl(model, key){
  return 'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent?key=' + (key || getGeminiKey());
}
async function callGemini(body, _retryCount, _keyIdx){
  var retryCount = _retryCount || 0;
  var keyIdx = _keyIdx || 0;
  var maxRetries = 2;
  var keys = getAllGeminiKeys();
  if(!keys.length) throw new Error('Gemini API kalit yo\'q. ⚙️ Sozlamalar sahifasidan kiriting.');
  var key = keys[keyIdx];
  if(!key) throw new Error('Gemini API kalit yo\'q.');

  // Tools (google_search) bo'lsa Gemma'ni o'tkazib yuboramiz — Gemma tools'ni qo'llamaydi
  var hasTools = body && Array.isArray(body.tools) && body.tools.length > 0;
  var isReading = hasTools && body.tools.some(function(tool){ return !!tool.url_context; });
  var models = isReading ? GEMINI_MODELS_READ : hasTools ? GEMINI_MODELS_SEARCH : GEMINI_MODELS;
  for(var m=0; m<models.length; m++){
    try {
      var modelName = models[m];
      // Gemma modellar JSON mode'ni qo'llab-quvvatlamaydi — clone qilib responseMimeType ni olib tashlaymiz
      var bodyToSend = _withMinOutputTokens(body);
      if(modelName.indexOf('gemma') !== -1 && body && body.generationConfig && (body.generationConfig.responseMimeType || body.generationConfig.responseSchema)){
        bodyToSend = JSON.parse(JSON.stringify(body));
        delete bodyToSend.generationConfig.responseMimeType;
        delete bodyToSend.generationConfig.responseSchema;
      }
      var resp = await fetch(geminiUrl(modelName, key),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(bodyToSend),signal:AbortSignal.timeout(GEMINI_TIMEOUT_MS)});
      if(resp.ok){
        var data = await resp.json();
        if(data.candidates && data.candidates[0]) return data;
      }
      // Read error body once
      var errBody = await resp.json().catch(function(){return {};});
      var errMsg = errBody.error?.message || ('Status: '+resp.status);
      
      // 429 = rate limit / quota
      if(resp.status === 429){
        var isQuota = errMsg.indexOf('quota') !== -1 || errMsg.indexOf('Quota') !== -1;
        // Kvota har bir modelga alohida — avval keyingi modelni sinaymiz
        if(isQuota && m + 1 < models.length){ console.warn('Gemini '+modelName+' kvotasi tugadi → keyingi model'); continue; }
        // Try next API key if quota exhausted
        if(isQuota && keyIdx + 1 < keys.length){
          console.warn('Gemini key #'+(keyIdx+1)+' kvota tugadi → key #'+(keyIdx+2)+' ga o\'tilmoqda');
          toast('🔄 Asosiy kalit kvota tugadi — zaxira kalit ishlatilmoqda','info');
          return callGemini(body, 0, keyIdx + 1);
        }
        if(isQuota){
          throw new Error('Barcha Gemini kalitlar kvota tugadi. Sozlamalardan yangi kalit qo\'shing yoki ertaga qayta urining.');
        }
        // Rate limit (not quota) — short retry
        if(retryCount < maxRetries){
          var waitMatch = errMsg.match(/retry in (\d+)/i);
          var waitSec = waitMatch ? parseInt(waitMatch[1])+3 : 20;
          toast('⏳ Gemini limit — '+waitSec+'s kutilmoqda... ('+(retryCount+1)+'/'+maxRetries+')','info');
          await new Promise(function(r){setTimeout(r, waitSec*1000);});
          return callGemini(body, retryCount+1, keyIdx);
        }
      }
      console.log('Gemini '+models[m]+' xato:', errMsg);
    } catch(e){ console.log('Gemini '+models[m]+' fetch error:',e); }
  }
  throw new Error('Gemini API xato. 15 soniya kutib qayta urinib ko\'ring.');
}

// Streaming variant — barcha GEMINI_MODELS ni navbat bilan sinaydi, ishlaganida
// real-time matn oqimini onChunk(textDelta, full) orqali qaytaradi.
// messages = [{role:'system'|'user', content:'...'}] (OpenAI uslubida — moslashuvchanlik uchun)
// Model shu vaqtda javobni boshlamasa, keyingisiga o'tamiz va uni bir muddat chetlab turamiz.
// Aks holda javob bermayotgan modelni daqiqalab kutib, tahlil qotib qolardi.
const GEMINI_FIRST_REPLY_MS = 15000;
const GEMINI_STREAM_IDLE_MS = 30000;
const GEMINI_SLOW_PAUSE_MS = 10 * 60 * 1000;
const _geminiSlowUntil = {};

async function callGeminiStream(messages, opts, onChunk){
  opts = opts || {};
  var keys = getAllGeminiKeys();
  if(!keys.length) throw new Error('Gemini API kalit yo\'q. ⚙️ Sozlamalar sahifasidan kiriting.');

  // system + user contentlarni Gemini formatiga aylantiramiz
  var systemText = '';
  var userParts = [];
  (messages || []).forEach(function(m){
    if(!m) return;
    if(m.role === 'system'){ systemText += (systemText ? '\n\n' : '') + String(m.content || ''); }
    else { userParts.push(String(m.content || '')); }
  });
  var body = {
    contents: [{ role: 'user', parts: [{ text: userParts.join('\n\n') }] }],
    generationConfig: {
      temperature: Number.isFinite(Number(opts.temperature)) ? Number(opts.temperature) : 0.7,
      maxOutputTokens: Math.min(Math.max(Number(opts.maxTokens) || 4096, 256), 8192)
    }
  };
  // System instruction (Gemma uni qo'llamaydi — pastda olib tashlanadi)
  if(systemText) body.systemInstruction = { parts: [{ text: systemText }] };

  var lastErr = null;
  for(var ki = 0; ki < keys.length; ki++){
    var key = keys[ki];
    for(var m = 0; m < GEMINI_MODELS_QUALITY.length; m++){
      var modelName = GEMINI_MODELS_QUALITY[m];
      if(Date.now() < (_geminiSlowUntil[modelName] || 0)){ lastErr = lastErr || new Error(modelName + ' javob bermadi'); continue; }
      // Gemma modellar systemInstruction'ni qo'llamaydi — clone qilib system'ni user'ga qo'shamiz
      var bodyToSend = body;
      if(modelName.indexOf('gemma') !== -1){
        bodyToSend = JSON.parse(JSON.stringify(body));
        if(bodyToSend.systemInstruction){
          var sysT = (bodyToSend.systemInstruction.parts && bodyToSend.systemInstruction.parts[0] && bodyToSend.systemInstruction.parts[0].text) || '';
          delete bodyToSend.systemInstruction;
          if(sysT && bodyToSend.contents && bodyToSend.contents[0]){
            bodyToSend.contents[0].parts[0].text = sysT + '\n\n' + bodyToSend.contents[0].parts[0].text;
          }
        }
      }
      // Idle/overall timeout — stream osilib qolmasin
      var ctrl = new AbortController();
      var overallTimer = setTimeout(function(){ try{ctrl.abort();}catch(_e){} }, Number(opts.timeoutMs) || 180000);
      var idleTimer = null;
      var resetIdle = function(waitMs){ if(idleTimer) clearTimeout(idleTimer); idleTimer = setTimeout(function(){ try{ctrl.abort();}catch(_e){} }, waitMs || GEMINI_STREAM_IDLE_MS); };
      resetIdle(GEMINI_FIRST_REPLY_MS);;
      try {
        var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + modelName + ':streamGenerateContent?alt=sse&key=' + encodeURIComponent(key);
        var resp = await fetch(url, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(bodyToSend), signal: ctrl.signal });
        if(!resp.ok){
          var errTxt = await resp.text().catch(function(){return '';});
          lastErr = new Error(modelName + ' → ' + resp.status + ': ' + errTxt.slice(0,150));
          console.log('[callGeminiStream] '+modelName+' status '+resp.status);
          clearTimeout(overallTimer); if(idleTimer) clearTimeout(idleTimer);
          continue; // keyingi modelni sinaymiz
        }
        var reader = resp.body.getReader();
        var decoder = new TextDecoder();
        var full = '';
        var buf = '';
        var finishReason = '';
        resetIdle();
        while(true){
          var chunk = await reader.read();
          if(chunk.done) break;
          resetIdle();
          buf += decoder.decode(chunk.value, { stream: true });
          var lines = buf.split('\n');
          buf = lines.pop();
          for(var li = 0; li < lines.length; li++){
            var line = lines[li].trim();
            if(!line.startsWith('data:')) continue;
            var dataStr = line.slice(5).trim();
            if(!dataStr) continue;
            try {
              var payload = JSON.parse(dataStr);
              var cand0 = (payload.candidates || [])[0] || {};
              var parts = ((cand0.content || {}).parts) || [];
              var delta = _geminiPartsText(parts);
              if(cand0.finishReason) finishReason = String(cand0.finishReason);
              if(delta){ full += delta; if(typeof onChunk === 'function') onChunk(delta, full); }
            } catch(_pe){ /* malformed chunk — skip */ }
          }
        }
        clearTimeout(overallTimer); if(idleTimer) clearTimeout(idleTimer);
        if(full && full.trim()){
          console.log('[callGeminiStream] OK model: '+modelName+' (key #'+(ki+1)+') finishReason='+(finishReason||'?'));
          return { content: full, model: modelName, finishReason: finishReason };
        }
        // bo'sh javob — keyingi modelni sinaymiz
        lastErr = new Error(modelName + ' bo\'sh javob qaytardi');
      } catch(e){
        clearTimeout(overallTimer); if(idleTimer) clearTimeout(idleTimer);
        // Abort bo'lib qisman matn yig'ilgan bo'lsa — uni qaytaramiz
        if(e && e.name === 'AbortError'){
          _geminiSlowUntil[modelName] = Date.now() + GEMINI_SLOW_PAUSE_MS;
          lastErr = new Error(modelName + ' javob bermadi');
          console.log('[callGeminiStream] '+modelName+' timeout');
        } else {
          lastErr = e;
          console.log('[callGeminiStream] '+modelName+' xato:', e && e.message);
        }
        continue;
      }
    }
  }
  throw new Error('Barcha Gemini modellari ishlamadi: ' + (lastErr && lastErr.message ? lastErr.message : 'noma\'lum xato'));
}

/* Bitta aniq modeldan so'raydi, boshqasiga o'tmaydi. Model band bo'lsa (503), qayta urinadi.
   Yangi modellarda bepul limit kuniga 20 so'rov, urinishlar ham hisobga kiradi — shuning uchun soni cheklangan. */
const GEMINI_BUSY_RETRY_MS = 4000;
const GEMINI_BUSY_ATTEMPTS = 3;
async function callGeminiModel(model, body, timeoutMs){
  var key = getGeminiKey(), deadline = Date.now() + timeoutMs;
  if(!key) throw new Error('Gemini API kalit yo\'q. Sozlamalar sahifasidan kiriting.');
  for(var attempt = 1; ; attempt++){
    var resp = await fetch(geminiUrl(model, key), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())) });
    var data = await resp.json().catch(function(){ return {}; });
    if(resp.ok && data.candidates && data.candidates[0]) return data;
    if(resp.status !== 503 || attempt >= GEMINI_BUSY_ATTEMPTS || Date.now() + GEMINI_BUSY_RETRY_MS >= deadline) throw new Error(model + ': ' + ((data.error && data.error.message) || 'javob yo\'q (' + resp.status + ')'));
    await new Promise(function(done){ setTimeout(done, GEMINI_BUSY_RETRY_MS); });
  }
}

// Safe JSON parser — handles Gemini's messy responses
function safeParseJSON(raw){
  if(!raw) throw new Error('Bo\'sh javob');
  var text = raw.replace(/```json\s*/gi,'').replace(/```\s*/g,'').trim();
  
  // 1. Direct parse
  try { return JSON.parse(text); } catch(e){}
  
  // 2. Find JSON start
  var start = -1;
  for(var i=0;i<text.length;i++){
    if(text[i]==='{' || text[i]==='['){start=i;break;}
  }
  if(start<0) throw new Error('JSON topilmadi javobda');
  var sub = text.slice(start);
  
  // 3. Try direct
  try { return JSON.parse(sub); } catch(e){}
  
  // 4. Fix truncated: count brackets and close them properly
  var stack = [];
  var inStr = false;
  var esc = false;
  var lastValidPos = 0;
  
  for(var i=0;i<sub.length;i++){
    var ch = sub[i];
    if(esc){ esc=false; continue; }
    if(ch==='\\'){ esc=true; continue; }
    if(ch==='"'){ inStr=!inStr; continue; }
    if(inStr) continue;
    if(ch==='{') stack.push('}');
    else if(ch==='[') stack.push(']');
    else if(ch==='}' || ch===']'){
      if(stack.length>0) stack.pop();
      if(stack.length===0){ lastValidPos=i; break; }
    }
  }
  
  // Try up to last valid closing position
  if(lastValidPos>0){
    try { return JSON.parse(sub.slice(0,lastValidPos+1)); } catch(e){}
  }
  
  // 5. Brute force close all open brackets
  var fixed = sub.replace(/,\s*$/, '');
  // Remove incomplete last key-value pair
  fixed = fixed.replace(/,\s*"[^"]*"\s*:\s*"?[^"{}[\]]*$/, '');
  fixed = fixed.replace(/,\s*$/, '');
  // Close all open brackets
  var s2 = [];
  var inStr2 = false; var esc2 = false;
  for(var i=0;i<fixed.length;i++){
    var ch = fixed[i];
    if(esc2){ esc2=false; continue; }
    if(ch==='\\'){ esc2=true; continue; }
    if(ch==='"'){ inStr2=!inStr2; continue; }
    if(inStr2) continue;
    if(ch==='{') s2.push('}');
    else if(ch==='[') s2.push(']');
    else if(ch==='}' || ch===']') s2.pop();
  }
  while(s2.length>0) fixed += s2.pop();
  try { return JSON.parse(fixed); } catch(e){}
  
  // 6. Last resort — find any complete JSON object
  var re = /\{[^{}]*\}/g;
  var match;
  while((match=re.exec(sub))!==null){
    try { return JSON.parse(match[0]); } catch(e){}
  }
  
  throw new Error('JSON parse xato. Gemini javobini qayta urinib ko\'ring.');
}

function geminiText(data){
  if(data && data.candidates && data.candidates[0] && data.candidates[0].content)
    return _geminiPartsText(data.candidates[0].content.parts);
  return '';
}
