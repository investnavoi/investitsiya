/* ═══════════════════════════════════════
   TAYYOR PREZENTATSIYALAR — yuklab olingan har bir prezentatsiya shu brauzerda ham saqlanadi (IndexedDB),
   shunda xat oynasidan bir bosishda biriktiriladi. Bir mahsulotning yangisi eskisining o'rniga yoziladi.
═══════════════════════════════════════ */
var DECK_DB_NAME = 'navoi-decks';
var DECK_STORE = 'decks';
var MAX_SAVED_DECKS = 10;

function sortDecks(decks){ return decks.slice().sort(function(a, b){ return b.at.localeCompare(a.at); }); }

function openDeckDb(){
  return new Promise(function(resolve, reject){
    var request = indexedDB.open(DECK_DB_NAME, 1);
    request.onupgradeneeded = function(){ request.result.createObjectStore(DECK_STORE, { keyPath: 'name' }); };
    request.onsuccess = function(){ resolve(request.result); };
    request.onerror = function(){ reject(request.error); };
  });
}

/* work(store) so'rov qaytarsa, natijasi beriladi; hammasi diskka yozilgach tugaydi */
async function useDeckStore(mode, work){
  var db = await openDeckDb();
  try {
    return await new Promise(function(resolve, reject){
      var action = db.transaction(DECK_STORE, mode), request = work(action.objectStore(DECK_STORE));
      action.oncomplete = function(){ resolve(request && request.result); };
      action.onerror = action.onabort = function(){ reject(action.error || new Error('brauzer xotirasi yozmadi')); };
    });
  } finally { db.close(); }
}

/* Qaytadi: [{ name, at, blob }], yangisi birinchi */
async function listDecks(){ return sortDecks(await useDeckStore('readonly', function(store){ return store.getAll(); })); }

async function saveDeck(name, blob){
  await useDeckStore('readwrite', function(store){ store.put({ name: name, at: new Date().toISOString(), blob: blob }); });
  var old = (await listDecks()).slice(MAX_SAVED_DECKS);
  if(old.length) await useDeckStore('readwrite', function(store){ old.forEach(function(deck){ store.delete(deck.name); }); });
}
