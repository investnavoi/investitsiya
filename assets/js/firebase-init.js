import { initializeApp } from "https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js";
import {
  initializeFirestore, persistentLocalCache, persistentSingleTabManager,
  collection, doc, setDoc, getDoc, getDocs, getDocsFromServer, getCountFromServer, query, where, Timestamp, serverTimestamp, deleteDoc, writeBatch, FieldPath
} from "https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js";
import { createSync, createBrowserStore, SYNC_FIELD } from "./db-sync.js?v=2";

const firebaseConfig = {
  apiKey: "AIzaSyBSsZMH6jJCw6dsX479PWusBU9lxTyoVuM",
  authDomain: "invest-nav-7bc47.firebaseapp.com",
  projectId: "invest-nav-7bc47",
  storageBucket: "invest-nav-7bc47.firebasestorage.app",
  messagingSenderId: "1027461291187",
  appId: "1:1027461291187:web:d6f8c0bf1e162b214024c6",
  measurementId: "G-B3XEBVJCV3"
};

const fbApp = initializeApp(firebaseConfig);
window.fbApp = fbApp;
// Firestore + IndexedDB persistent cache — 10x tezroq, offline ishlaydi.
// Single-tab manager ishlatamiz: multi-tab manager Firebase v11'da
// "INTERNAL ASSERTION FAILED: Unexpected state" xatosini keltirib chiqaradi
// (bir nechta tab o'rtasida IndexedDB lease koordinatsiyasi bug'i).
let db;
try {
  db = initializeFirestore(fbApp, {
    localCache: persistentLocalCache({ tabManager: persistentSingleTabManager(undefined) })
  });
  console.log('🚀 Firestore IndexedDB persistent cache yoqildi (single-tab)');
} catch(e){
  // Fallback to default (memory cache)
  console.warn('Persistent cache fail, using memory:', e.message);
  const { getFirestore } = await import("https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js");
  db = getFirestore(fbApp);
}

// Collections: investors, local, zoom, forums, investorCompanies
// Critical — load immediately (small, needed for first paint)
const COLLECTIONS_CRITICAL = ['investors','local','zoom','forums','investorCompanies','entrepreneurs','rawMaterials','products','investAiHistory','crmActivities'];
// On-demand only — load WHEN user navigates to that page (huge: importSnapshots=512, tradeSnapshotChunks=80)
const COLLECTIONS_LAZY = ['tradeData','tradeSnapshots','tradeSnapshotChunks','importSnapshots','taFirmSnapshots','embassyLetters'];
const COLLECTIONS = COLLECTIONS_CRITICAL.concat(COLLECTIONS_LAZY);
window.COLLECTIONS = COLLECTIONS;
window.COLLECTIONS_LAZY = COLLECTIONS_LAZY;

/* ═══ YOZISH NATIJASI ═══
   Barcha yozuvlar shu yerdan o'tadi: true — saqlandi (yoki internet yo'qligi uchun
   navbatda), false — baza rad etdi va foydalanuvchiga xabar ko'rsatildi. */
const WRITE_TIMEOUT_MS = 8000;
const SAVE_NOTICE_INTERVAL_MS = 6000;
const BATCH_LIMIT = 400;
const _lastSaveNotice = {};

function _saveNotice(kind, message, type){
  const now = Date.now();
  if(now - (_lastSaveNotice[kind] || 0) < SAVE_NOTICE_INTERVAL_MS) return;
  _lastSaveNotice[kind] = now;
  if(typeof toast === 'function') toast(message, type);
}

function _saveErrorText(e){
  const code = String((e && e.code) || '');
  const msg = String((e && e.message) || '');
  if(code === 'permission-denied' || msg.includes('insufficient permissions')){
    return '❌ Bazaga saqlanmadi: sizda bu amal uchun ruxsat yo\'q. Admin hisobi bilan kiring.';
  }
  if(code === 'resource-exhausted') return '❌ Bazaga saqlanmadi: Firebase limiti tugagan.';
  if(code === 'invalid-argument') return '❌ Bazaga saqlanmadi: yozuv juda katta yoki noto\'g\'ri (rasm/fayl hajmini kichraytiring).';
  return '❌ Bazaga saqlanmadi. Internetni tekshirib, qayta urinib ko\'ring.';
}

async function _commitWrite(label, write, isSilentError){
  const done = Promise.resolve().then(write).then(() => 'ok').catch(e => {
    if(isSilentError && isSilentError(e)){
      console.warn(label + ' (jim):', e && e.message);
    } else {
      console.error(label + ' error:', e);
      _saveNotice('error', _saveErrorText(e), 'error');
    }
    return 'failed';
  });
  let timer;
  const timeout = new Promise(resolve => { timer = setTimeout(() => resolve('queued'), WRITE_TIMEOUT_MS); });
  const result = await Promise.race([done, timeout]);
  clearTimeout(timer);
  if(result === 'queued'){
    _saveNotice('queued', '⏳ Internet sekin yoki uzilgan. Yozuv navbatda — ulanish tiklanguncha sahifani yopmang.', 'info');
  }
  return result !== 'failed';
}

// Load API keys from separate doc
async function loadApiKeys(){
  // 1. Always load from localStorage first (instant, works offline/file://)
  try {
    const local = localStorage.getItem('_apiKeys');
    if(local){
      window._apiKeys = JSON.parse(local);
      console.log('🔑 API kalitlar localStorage dan yuklandi');
    }
  } catch(e){}
  // 2. Then try Firebase (overwrites with latest)
  try {
    const snap = await getDocs(collection(db, 'apiKeys'));
    snap.forEach(d => {
      const data = d.data();
      window._apiKeys = Object.assign(window._apiKeys || {}, data);
    });
    if(window._apiKeys){
      localStorage.setItem('_apiKeys', JSON.stringify(window._apiKeys));
      console.log('🔑 API kalitlar Firebase dan yuklandi');
    }
  } catch(e){ console.log('API keys Firebase load error (using localStorage):', e); }
}

window.saveApiKey = async function(keyName, keyValue){
  if(!window._apiKeys) window._apiKeys = {};
  window._apiKeys[keyName] = keyValue;
  // 1. Always save to localStorage (instant, works everywhere)
  try { localStorage.setItem('_apiKeys', JSON.stringify(window._apiKeys)); } catch(e){}
  // 2. Then sync to Firebase
  return _commitWrite('saveApiKey('+keyName+')', () =>
    setDoc(doc(db, 'apiKeys', 'keys'), {[keyName]: keyValue}, {merge: true}));
};
var saveApiKey = window.saveApiKey;

async function loadAllApiKeys(){
  // localStorage fallback
  try {
    const local = localStorage.getItem('_apiKeys');
    if(local) window._apiKeys = JSON.parse(local);
  } catch(e){}
  try {
    const snap = await getDocs(collection(db, 'apiKeys'));
    if(!window._apiKeys) window._apiKeys = {};
    snap.forEach(d => {
      Object.assign(window._apiKeys, d.data());
    });
    if(window._apiKeys) localStorage.setItem('_apiKeys', JSON.stringify(window._apiKeys));
  } catch(e){}
}

// Settings save/load via Firebase
async function fbSaveSettings(settings){
  const data = settings || {};
  const fields = Object.keys(data);
  if(!fields.length) return true;
  // mergeFields: berilgan maydonlar to'liq almashadi, bazadagi boshqa maydonlar o'chmaydi
  // (sozlamalar yuklanmay qolgan sessiya qolganlarini o'chirib yubormasin).
  return _commitWrite('fbSaveSettings', () =>
    setDoc(doc(db, 'settings', 'main'), data, { mergeFields: fields.map(k => new FieldPath(k)) }));
}
window.fbSaveSettings = fbSaveSettings;

async function fbLoadSettings(){
  try {
    const snap = await getDocs(collection(db, 'settings'));
    snap.forEach(d => { DB.settings = d.data(); });
  } catch(e){}
}
window.fbLoadSettings = fbLoadSettings;

/* ═══════════════════════════════════════
   Generic single-doc helpers
   Kichik vidjetlar (masalan Ijro Intizomi) uchun bitta hujjatni
   Firestore'ga saqlash / o'qish. Har doim best-effort — xato bo'lsa
   localStorage fallback ishlaydi, sayt qulamaydi.
═══════════════════════════════════════ */
window.fbSetDoc = async function(col, id, data){
  return _commitWrite('fbSetDoc('+col+'/'+id+')', () =>
    setDoc(doc(db, col, String(id)), data, { merge: true }));
};
window.fbGetDoc = async function(col, id){
  try {
    const snap = await getDoc(doc(db, col, String(id)));
    return snap.exists() ? snap.data() : null;
  } catch(e){
    console.warn('fbGetDoc('+col+'/'+id+') error:', e && e.message);
    return null;
  }
};

/* ═══════════════════════════════════════
   Per-user cross-device settings sync
   Stored in users/{uid} — theme, language, Gmail config, prefs.
═══════════════════════════════════════ */
const USER_SETTINGS_KEYS = [
  'theme',
  '_lang',
  '_gmailClientId',
  '_myEmail',
  '_gmailUserEmail',
  '_pollSecs'
];

function _currentUid(){
  try {
    return (window._currentUser && window._currentUser.uid)
      || localStorage.getItem('_auth_uid') || '';
  } catch(e){ return ''; }
}

function _readSyncedLocal(){
  var out = {};
  for(var i=0;i<USER_SETTINGS_KEYS.length;i++){
    var k = USER_SETTINGS_KEYS[i];
    try {
      var v = localStorage.getItem(k);
      if(v !== null && v !== undefined) out[k] = v;
    } catch(e){}
  }
  return out;
}

var _syncUserSettingsTimer = null;
window.syncUserSettings = function(immediate){
  var uid = _currentUid();
  if(!uid) return;
  if(_syncUserSettingsTimer) clearTimeout(_syncUserSettingsTimer);
  var run = async function(){
    try {
      var payload = _readSyncedLocal();
      payload.updatedAt = new Date().toISOString();
      await setDoc(doc(db, 'users', uid), payload, { merge: true });
    } catch(e){ console.warn('syncUserSettings failed:', e && e.message); }
  };
  if(immediate) run(); else _syncUserSettingsTimer = setTimeout(run, 1500);
};

window.loadUserSettings = async function(){
  var uid = _currentUid();
  if(!uid) return;
  try {
    var snap = await getDoc(doc(db, 'users', uid));
    if(!snap.exists()) return;
    var data = snap.data() || {};
    var changed = 0;
    for(var i=0;i<USER_SETTINGS_KEYS.length;i++){
      var k = USER_SETTINGS_KEYS[i];
      if(data[k] !== undefined && data[k] !== null){
        try {
          var cur = localStorage.getItem(k);
          var val = String(data[k]);
          if(cur !== val){
            // Use raw setter to avoid triggering sync-back loop
            Storage.prototype._origSetItem
              ? Storage.prototype._origSetItem.call(localStorage, k, val)
              : localStorage.setItem(k, val);
            changed++;
          }
        } catch(e){}
      }
    }
    if(changed > 0){
      console.log('☁️ '+changed+' ta sozlama Firebase\'dan tiklandi');
      try {
        if(typeof applyTheme === 'function') applyTheme();
        const lang = localStorage.getItem('_lang');
        if(['uz','ru','en'].includes(lang) && lang !== window.currentLang) setLang(lang);
      } catch(e){}
    }
  } catch(e){ console.warn('loadUserSettings failed:', e && e.message); }
};

/* Auto-sync: intercept localStorage.setItem for whitelisted keys only */
(function _instrumentLocalStorage(){
  try {
    if(Storage.prototype._origSetItem) return; // already instrumented
    var orig = Storage.prototype.setItem;
    Storage.prototype._origSetItem = orig;
    Storage.prototype.setItem = function(key, value){
      orig.apply(this, arguments);
      if(USER_SETTINGS_KEYS.indexOf(String(key)) !== -1){
        try { window.syncUserSettings && window.syncUserSettings(); } catch(e){}
      }
    };
  } catch(e){ /* silent */ }
})();

function getLocalCollectionBackup(colName){
  try {
    var raw = localStorage.getItem('_backup_'+colName);
    if(!raw) return [];
    var parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch(e){
    return [];
  }
}
window.getLocalCollectionBackup = getLocalCollectionBackup;

function setLocalCollectionBackup(colName, rows){
  try {
    localStorage.setItem('_backup_'+colName, JSON.stringify(Array.isArray(rows) ? rows : []));
  } catch(e){}
}
window.setLocalCollectionBackup = setLocalCollectionBackup;

// Load all data from Firestore and replace DB — OPTIMIZED: parallel + cache
function _sortRows(rows){
  rows.sort((a,b)=>{
    const av = Number(a.id);
    const bv = Number(b.id);
    if(!Number.isNaN(av) && !Number.isNaN(bv)) return av-bv;
    return String(a.id||'').localeCompare(String(b.id||''));
  });
  return rows;
}

function _loadCacheAndRenderFast(){
  var cached = false;
  for(const col of COLLECTIONS){
    var local = getLocalCollectionBackup(col);
    if(local.length){
      DB[col] = local;
      cached = true;
      // Lazy kolleksiyalar bu yerda "yuklangan" deb belgilanmaydi: aks holda shu qurilma
      // doim eski nusxani ko'radi. Critical'lar baribir pastda Firebase'dan yangilanadi.
      if(!COLLECTIONS_LAZY.includes(col)) window._lazyLoaded[col] = true;
    }
  }
  // finderResults Firestore kolleksiyasi emas (finder sessiyada hosil qiladi) —
  // faqat local backup'dan tiklaymiz, shunda CRM dashboard reload'dan keyin ham
  // finder leadlarini ko'radi va son 0 bo'lib qolmaydi.
  try {
    var _finderBackup = getLocalCollectionBackup('finderResults');
    if(_finderBackup.length) DB.finderResults = _finderBackup;
  } catch(e){}
  if(cached){
    console.log('⚡ Keshdan tezkor render');
    renderAll();
    renderOverview();
    if(typeof applyTranslations==='function') applyTranslations();
  }
  return cached;
}

/* ═══ TEJAMKOR YUKLASH (db-sync.js) ═══
   Server vaqti faqat bazada turadi: DB'dagi yozuvlarga tushmaydi, eksport va formalarda ko'rinmaydi. */
function _readDocs(snap){
  return snap.docs.map(d => {
    const { [SYNC_FIELD]: stamp, ...row } = d.data();
    if(row.id === undefined || row.id === null || String(row.id).trim() === '') row.id = d.id;
    return { id: d.id, row, stamp: stamp instanceof Timestamp ? stamp : null, isPending: d.metadata.hasPendingWrites };
  });
}
const _savedCopy = createBrowserStore();
const _syncCollection = createSync({ store: _savedCopy, server: {
  fetchAll: async col => _readDocs(await getDocsFromServer(collection(db, col))),
  fetchSince: async (col, start) => _readDocs(await getDocsFromServer(query(collection(db, col), where(SYNC_FIELD, '>', new Timestamp(start.seconds, start.nanoseconds))))),
  fetchCount: async col => (await getCountFromServer(collection(db, col))).data().count
} });
function _withStamp(record){ return { ...record, [SYNC_FIELD]: serverTimestamp() }; }
function _dropSavedCopy(work){ return work.catch(e => console.warn('[baza nusxasi] tozalanmadi:', e && e.message)); }

let _readCount = 0, _isForcedLoad = false;
// Load a single collection from Firestore + return rows
async function _loadOneCollection(col){
  const { rows, read, isStale } = await _syncCollection(col, _isForcedLoad);
  _readCount += read;
  if(isStale) _saveNotice('stale', '⏳ Baza bilan aloqa yo\'q, oxirgi saqlangan ma\'lumot ko\'rsatilyapti. Internetni tekshirib, sahifani yangilang.', 'info');
  return _sortRows(rows);
}

// Apply loaded rows to DB + cache + handle backup fallback
function _applyCollectionToDb(col, rows){
  // ═══ DATA-LOSS GUARD (barcha kolleksiyalar uchun) ═══
  // Firebase bo'sh javob qaytarsa (tranzient xato, qoida muammosi yoki tarmoq),
  // lekin bizda to'la local backup bo'lsa — ma'lumotni O'CHIRMAYMIZ, backup'dan
  // tiklaymiz. Ilgari bu himoya faqat entrepreneurs + investorCompanies uchun edi;
  // endi investors/zoom/forums va boshqalar ham himoyalangan.
  // Qasddan tozalash (fbDeleteCollection/fbSaveCollection) backup'ni ham yangilaydi,
  // shuning uchun bu guard faqat TASODIFIY bo'shlikda ishga tushadi.
  if(rows.length === 0){
    var _guardBackup = getLocalCollectionBackup(col);
    if(_guardBackup.length){
      rows.push.apply(rows, _guardBackup);
      console.log('♻️ '+col+' local backupdan tiklandi (data-loss guard):', _guardBackup.length);
    }
  }
  DB[col] = rows;
  if(rows.length) setLocalCollectionBackup(col, rows);
  return DB[col].length;
}

// Lazy-load a single collection on demand (called by page handlers)
window._lazyLoaded = window._lazyLoaded || {};
window.ensureCollectionLoaded = async function(col){
  if(window._lazyLoaded[col]) return DB[col];
  window._lazyLoaded[col] = true;
  try {
    const t0 = Date.now();
    const rows = await _loadOneCollection(col);
    _applyCollectionToDb(col, rows);
    console.log(`📦 Lazy load: ${col} — ${DB[col].length} ta (${Date.now()-t0}ms)`);
    return DB[col];
  } catch(e){
    // embassyLetters uchun permission xatosi bo'lsa jim — Firestore qoidalari hali deploy qilinmagan
    var msg = String((e && e.message) || e || '');
    if(col === 'embassyLetters' && msg.indexOf('insufficient permissions') !== -1){
      console.warn('embassyLetters Firestore qoidalari deploy qilinmagan — local-only ishlaydi');
    } else {
      console.error('Lazy load error ('+col+'):', e);
    }
    window._lazyLoaded[col] = false; // allow retry
    return DB[col] || [];
  }
};

// Cache freshness — if cache was synced recently, skip Firebase fetch entirely
const FB_CACHE_FRESH_MS = 5 * 60 * 1000; // 5 minutes
function _getCacheTimestamp(){
  try { return parseInt(localStorage.getItem('_fbCacheTs') || '0', 10) || 0; } catch(e){ return 0; }
}
function _setCacheTimestamp(){
  try { localStorage.setItem('_fbCacheTs', String(Date.now())); } catch(e){}
}
function _isCacheFresh(){
  return (Date.now() - _getCacheTimestamp()) < FB_CACHE_FRESH_MS;
}

async function loadFromFirestore(){
  try {
    const loadEl = document.getElementById('fb-loading');
    if(loadEl) loadEl.style.display = 'flex';

    // 1. Show cached data INSTANTLY (instant first paint)
    var hadCache = _loadCacheAndRenderFast();
    if(hadCache && loadEl) loadEl.style.display = 'none';

    // 2. Har safar Firebase'dan so'raladi, lekin faqat o'zgargan yozuvlar (db-sync.js).
    //    So'ramasdan keshning o'zini ko'rsatish mumkin emas: hamkasblar har xil son ko'rib qoladi.
    const t0 = Date.now();
    const critPromises = COLLECTIONS_CRITICAL.map(col =>
      _loadOneCollection(col)
        .then(rows => ({ col, rows }))
        .catch(err => {
          console.warn('Firebase load failed for ' + col + ':', err && err.message);
          return { col, rows: null };
        })
    );
    const [critResults] = await Promise.all([
      Promise.all(critPromises),
      loadApiKeys(),
      fbLoadSettings()
    ]);

    let totalDocs = 0;
    for(const { col, rows } of critResults){
      // Firebase fetch fail bo'lsa cache'dagi ma'lumot saqlanadi
      if(rows === null){
        if(Array.isArray(DB[col]) && DB[col].length){
          totalDocs += DB[col].length;
        }
        window._lazyLoaded[col] = true;
        continue;
      }
      // Firebase javob qaytarsa — DB'ni Firebase ma'lumoti bilan to'liq yangilaymiz
      // (haqiqat manbai = Firebase, cache faqat fallback)
      totalDocs += _applyCollectionToDb(col, rows);
      window._lazyLoaded[col] = true;
    }
    window._firestoreLoaded = true;

    if(loadEl) loadEl.style.display = 'none';
    // Firebase yangilanishi bo'yicha render — rAF bilan keyingi framega surish.
    // Bu birinchi cache render'i bilan bir frameda blokirovka qilmaydi
    // (kesh + Firebase bir vaqtda renderAll() chaqirganda 2x freeze chiqardi).
    // Ma'lumotlar xavfsiz — DB allaqachon to'liq yangilangan, faqat render keyinga suriladi.
    requestAnimationFrame(function(){
      renderAll();
      renderOverview();
      if(typeof applyTranslations==='function') applyTranslations();
    });
    console.log(`✅ Firebase yangilandi: ${totalDocs} ta yozuv, bazadan o'qildi: ${_readCount} (${Date.now()-t0}ms)`);

    // 3. Heavy collections (tradeData, tradeSnapshots, importSnapshots) load ON DEMAND only
    //    when user navigates to that page (via showPage → ensureCollectionLoaded).
    _setCacheTimestamp();
  } catch(e){
    console.error('Firebase load error:', e);
    const loadEl = document.getElementById('fb-loading');
    if(loadEl) loadEl.style.display = 'none';
    renderAll();
    renderOverview();
    if(typeof applyTranslations==='function') applyTranslations();
  }
}

// Manual refresh — force Firebase reload regardless of cache
window.forceRefreshFromFirebase = async function(){
  try { localStorage.removeItem('_fbCacheTs'); } catch(e){}
  window._lazyLoaded = {};
  _isForcedLoad = true;
  try { await loadFromFirestore(); } finally { _isForcedLoad = false; }
};
window.loadFromFirestore = loadFromFirestore;

// Save single record to Firestore
const BACKUP_ON_SAVE = ['entrepreneurs','investorCompanies'];
window.fbSave = async function(colName, record){
  // embassyLetters: qoidalar hali deploy qilinmagan bo'lsa jim — lokal ishlaydi
  const isSilentError = e => colName === 'embassyLetters'
    && String((e && e.message) || e || '').includes('insufficient permissions');
  const isSaved = await _commitWrite('fbSave('+colName+')', () => {
    const id = record && record.id;
    if(id === undefined || id === null || String(id).trim() === '') throw new Error('Yozuvda id yo\'q');
    return setDoc(doc(db, colName, String(id)), _withStamp(record));
  }, isSilentError);
  if(BACKUP_ON_SAVE.includes(colName) && Array.isArray(DB[colName])){
    setLocalCollectionBackup(colName, DB[colName]);
  }
  return isSaved;
};

// Bir nechta yozuvni qo'shadi/yangilaydi — kolleksiyadagi boshqa yozuvlarga tegmaydi
window.fbSaveMany = async function(colName, records){
  for(let i = 0; i < records.length; i += BATCH_LIMIT){
    const chunk = records.slice(i, i + BATCH_LIMIT);
    const isSaved = await _commitWrite('fbSaveMany('+colName+')', () => {
      const batch = writeBatch(db);
      chunk.forEach(r => batch.set(doc(db, colName, String(r.id)), _withStamp(r)));
      return batch.commit();
    });
    if(!isSaved) return false;
  }
  return true;
};

// Delete single record
window.fbDelete = async function(colName, id){
  const isDeleted = await _commitWrite('fbDelete('+colName+')', () => deleteDoc(doc(db, colName, String(id))));
  if(!isDeleted) return false;
  await _dropSavedCopy(_savedCopy.remove(colName, id));
  // Keep localStorage backup in sync so page refresh doesn't resurrect deleted rows
  const list = Array.isArray(DB[colName]) ? DB[colName] : [];
  setLocalCollectionBackup(colName, list.filter(item => String(item && item.id) !== String(id)));
  return true;
};

// Save entire collection (for bulk import / clearAll)
window.fbSaveCollection = async function(colName, records){
  const isSaved = await _commitWrite('fbSaveCollection('+colName+')', async () => {
    // Delete all existing, then add new records
    const snap = await getDocs(collection(db, colName));
    const batch = writeBatch(db);
    snap.forEach(d => batch.delete(d.ref));
    records.forEach(r => batch.set(doc(db, colName, String(r.id)), _withStamp(r)));
    await batch.commit();
  });
  if(isSaved) await _dropSavedCopy(_savedCopy.clear(colName));
  // Data-loss guard bilan mos: qasddan yozilgan to'plamni backup'ga ham yozamiz
  if(isSaved) setLocalCollectionBackup(colName, Array.isArray(records) ? records : []);
  return isSaved;
};

// Delete entire collection from Firebase
window.fbDeleteCollection = async function(colName){
  const isDeleted = await _commitWrite('fbDeleteCollection('+colName+')', async () => {
    const snap = await getDocs(collection(db, colName));
    if(snap.empty) return;
    const batch = writeBatch(db);
    snap.forEach(d => batch.delete(d.ref));
    await batch.commit();
    console.log('🗑 Firebase: '+colName+' — '+snap.size+' ta yozuv o\'chirildi');
  });
  // Qasddan tozalash — backup'ni ham bo'shatamiz, aks holda data-loss guard
  // keyingi reload'da o'chirilgan yozuvlarni qaytadan tiriltiradi.
  if(isDeleted){ setLocalCollectionBackup(colName, []); await _dropSavedCopy(_savedCopy.clear(colName)); }
  return isDeleted;
};

// Auth state ni kutish — sayt faqat login qilganlar uchun ochiq, shuning uchun
// Firestore so'rovlari auth tugaguncha kutadi. publicRead → isAuthed bo'ldi —
// anonim so'rov endi permission-denied qaytaradi.
window._fbLoadStarted = false;
function _kickoffFirstFirestoreLoad(){
  if(window._fbLoadStarted) return;
  if(!window._currentUser) return; // hali login qilinmagan
  window._fbLoadStarted = true;
  try{
    var urlParams = new URLSearchParams(window.location.search);
    var pageFromUrl = urlParams.get('page');
    if(pageFromUrl && typeof showPage==='function'){
      showPage(pageFromUrl);
    } else if(typeof showPage==='function'){
      showPage(HOME_PAGE);
    }
  }catch(e){ if(typeof showPage==='function') showPage(HOME_PAGE); }
  loadFromFirestore();
}

// Sahifa fayllari navbat bilan ishga tushadi, bu modul esa ulardan oldin. Hammasi tayyor bo'lmasdan boshlansa,
// "... is not defined" xatosi bilan yuklanish to'xtab qolardi. DOMContentLoaded barcha defer fayllardan keyin keladi.
let _isPageReady = document.readyState === 'complete';
document.addEventListener('DOMContentLoaded', () => { _isPageReady = true; });

// Wait for DB to be defined, then prepare UI and arm auth listener
function waitForDB(){
  // Til moduli ham kutiladi: usiz ma'lumot yuklanishi boshlanmay qolardi
  if(_isPageReady && typeof DB !== 'undefined' && typeof renderAll === 'function' && typeof applyLanguage === 'function' && typeof showLangLabel === 'function'){
    // Restore saved language (auth talab qilinmaydi — UI qoladi)
    const savedLang = localStorage.getItem('_lang');
    if(savedLang && ['uz','ru','en'].includes(savedLang)){
      window.currentLang = savedLang;
      showLangLabel(savedLang);
      applyLanguage(savedLang).catch(e => { console.error('[til]', e); window.currentLang = 'uz'; showLangLabel('uz'); });
    }
    // Agar auth allaqachon hal qilingan bo'lsa (refresh holatida), darrov ishga tushir
    _kickoffFirstFirestoreLoad();
    // Aks holda auth qachon o'rnatilsa, polling orqali aniqlaymiz
    var pollAuth = setInterval(function(){
      if(window._currentUser){
        clearInterval(pollAuth);
        _kickoffFirstFirestoreLoad();
      }
    }, 200);
    // 5 daqiqa ichida auth bo'lmasa, polling to'xtaydi (login qilmagan visitor)
    setTimeout(function(){ clearInterval(pollAuth); }, 5 * 60 * 1000);
  } else {
    setTimeout(waitForDB, 100);
  }
}
waitForDB();
