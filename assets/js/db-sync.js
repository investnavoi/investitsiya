/* ═══════════════════════════════════════
   TEJAMKOR YUKLASH — sayt har ochilganda butun bazani emas, faqat o'zgargan yozuvlarni o'qiydi.
   Bazaning bepul limiti kuniga 50 000 o'qish, to'liq yuklash esa bir ochishda 6 300 taga yaqin edi.

   Qanday ishlaydi:
   - har saqlashda yozuvga server vaqti qo'yiladi (SYNC_FIELD, qo'yadigan joyi: firebase-init.js);
   - serverdan kelgan yozuvlar shu brauzerda turadi (IndexedDB), keyingi safar faqat undan yangilari so'raladi;
   - o'chirilgan yozuv sonidan bilinadi: serverdagi son mos kelmasa, o'sha ro'yxat to'liq o'qiladi.
   Nusxaga faqat server tasdiqlagan yozuv tushadi, shuning uchun u hech qachon bazadan "oldinda" bo'lmaydi.
═══════════════════════════════════════ */
export const SYNC_FIELD = '_syncedAt';
const FULL_SYNC_MS = 3 * 24 * 60 * 60 * 1000; // vaqt qo'yilmagan o'zgarish (konsol, eski sahifa) ham ko'rinsin
const OVERLAP_SEC = 60;   // bir paytda saqlangan yozuvlarning biri kechroq ko'rinishi mumkin
const MAX_ATTEMPTS = 2;   // o'qish orasida yangi yozuv qo'shilsa, son bir marta mos kelmaydi
const RETRY_MS = [1500, 4000]; // baza javob bermasa, xabar berishdan oldin yana urinib ko'riladi

function isLater(a, b){ return !b || a.seconds > b.seconds || (a.seconds === b.seconds && a.nanoseconds > b.nanoseconds); }

function lastStamp(docs, cursor){
  return docs.reduce((last, d) => (d.stamp && isLater(d.stamp, last) ? { seconds: d.stamp.seconds, nanoseconds: d.stamp.nanoseconds } : last), cursor);
}

/* Qayerdan boshlab so'raladi. Vaqt o'tib, kechikkanlari ham olingach, takror o'qilmaydi. */
function getStart(meta){
  if(!meta.cursor) return { seconds: 0, nanoseconds: 0 };
  return meta.isSettled ? meta.cursor : { seconds: meta.cursor.seconds - OVERLAP_SEC, nanoseconds: 0 };
}

function nextMeta(meta, docs, now){
  const cursor = lastStamp(docs, meta.cursor);
  if(!cursor) return meta;
  if(!meta.cursor || isLater(cursor, meta.cursor)) return { ...meta, cursor, cursorAt: now, isSettled: false };
  return { ...meta, isSettled: meta.isSettled || now - meta.cursorAt > OVERLAP_SEC * 1000 };
}

/* server: { fetchAll(col), fetchSince(col, start), fetchCount(col) }, hujjat: { id, row, stamp, isPending }
   store:  { read(col), write(col, docs, meta, isReplace) } */
export function createSync({ server, store, now = Date.now, wait = ms => new Promise(done => setTimeout(done, ms)) }){
  async function readSaved(col){
    try { return await store.read(col); }
    catch(e){ console.warn('[baza nusxasi] ' + col + ' o\'qilmadi:', e && e.message); return null; }
  }

  // Nusxa yozilmasa ham ma'lumot to'g'ri: keyingi safar qaytadan o'qiladi
  async function keep(col, docs, meta, isReplace){
    try { await store.write(col, docs.filter(d => !d.isPending).map(d => ({ id: d.id, row: d.row })), meta, isReplace); }
    catch(e){ console.warn('[baza nusxasi] ' + col + ' yozilmadi:', e && e.message); }
  }

  /* Sanash alohida cheklovga ega: kunlik limit tugasa rad etiladi, oddiy o'qish esa ishlayveradi.
     Son noma'lum bo'lsa, o'zgarishlar baribir olinadi; o'chirilganlar keyingi muvaffaqiyatli sanashda bilinadi. */
  async function countOrNull(col){
    try { return await server.fetchCount(col); }
    catch(e){ console.info('[baza] ' + col + ' sanalmadi:', e && e.message); return null; }
  }

  async function withRetry(work){
    for(let i = 0; ; i++){
      try { return await work(); }
      catch(e){
        if(i >= RETRY_MS.length || (e && e.code === 'permission-denied')) throw e;
        await wait(RETRY_MS[i]);
      }
    }
  }

  async function loadChanges(col, saved){
    for(let i = 0; i < MAX_ATTEMPTS; i++){
      const [docs, count] = await Promise.all([server.fetchSince(col, getStart(saved.meta)), countOrNull(col)]);
      const confirmed = new Map(saved.docs.map(d => [d.id, d.row]));
      docs.filter(d => !d.isPending).forEach(d => confirmed.set(d.id, d.row));
      if(count !== null && confirmed.size !== count) continue;
      await keep(col, docs, nextMeta(saved.meta, docs, now()), false);
      docs.filter(d => d.isPending).forEach(d => confirmed.set(d.id, d.row));
      return { rows: Array.from(confirmed.values()), read: docs.length };
    }
    return null;
  }

  async function loadAll(col){
    const docs = await server.fetchAll(col), at = now();
    // Bo'sh javob nusxani o'chirmaydi: bu vaqtinchalik xato bo'lishi mumkin (firebase-init.js dagi himoya bilan bir xil)
    if(docs.length) await keep(col, docs, nextMeta({ cursor: null, fullAt: at }, docs, at), true);
    return { rows: docs.map(d => d.row), read: docs.length };
  }

  /* { rows, read, isStale }: isStale — baza javob bermadi, oxirgi nusxa ko'rsatilyapti */
  return async function load(col, isForced){
    const saved = await readSaved(col), hasSaved = !!saved && saved.docs.length > 0;
    try {
      return await withRetry(async () => {
        const changes = hasSaved && !isForced && now() - saved.meta.fullAt < FULL_SYNC_MS ? await loadChanges(col, saved) : null;
        return changes || await loadAll(col);
      });
    } catch(e){
      if(!hasSaved) throw e;
      console.warn('[baza] ' + col + ' yangilanmadi:', e && e.message);
      return { rows: saved.docs.map(d => d.row), read: 0, isStale: true };
    }
  };
}

/* ─── Brauzerdagi nusxa ─── */
const DB_NAME = 'navoi-baza';
const ROWS = 'rows';
const META = 'meta';

function rangeOf(col){ return IDBKeyRange.bound([col], [col, []]); }

function openStore(){
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(ROWS, { keyPath: ['col', 'id'] });
      request.result.createObjectStore(META, { keyPath: 'col' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function createBrowserStore(){
  let opened = null;
  function open(){
    if(!opened) opened = openStore().catch(e => { opened = null; throw e; });
    return opened;
  }
  // Yozuvlar va belgi bitta amalda yoziladi: chala nusxa qolmaydi
  async function run(mode, work){
    const db = await open();
    return new Promise((resolve, reject) => {
      const action = db.transaction([ROWS, META], mode), result = work(action.objectStore(ROWS), action.objectStore(META));
      action.oncomplete = () => resolve(result);
      action.onerror = action.onabort = () => reject(action.error || new Error('brauzer xotirasi yozmadi'));
    });
  }
  return {
    async read(col){
      const { rows, meta } = await run('readonly', (rowStore, metaStore) => ({ rows: rowStore.getAll(rangeOf(col)), meta: metaStore.get(col) }));
      return meta.result ? { docs: rows.result.map(r => ({ id: r.id, row: r.row })), meta: meta.result.meta } : null;
    },
    write(col, docs, meta, isReplace){
      return run('readwrite', (rowStore, metaStore) => {
        if(isReplace) rowStore.delete(rangeOf(col));
        docs.forEach(d => rowStore.put({ col, id: d.id, row: d.row }));
        metaStore.put({ col, meta });
      });
    },
    remove(col, id){ return run('readwrite', rowStore => { rowStore.delete([col, String(id)]); }); },
    clear(col){ return run('readwrite', (rowStore, metaStore) => { rowStore.delete(rangeOf(col)); metaStore.delete(col); }); }
  };
}
