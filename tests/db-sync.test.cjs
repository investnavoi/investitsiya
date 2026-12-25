const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const MODULE = import(pathToFileURL(path.join(__dirname, '../assets/js/db-sync.js')).href);
const DAY = 86400000;
const START = 1.8e12;

/* Bitta server va xohlagancha brauzer. reads — Firebase hisoblaydigan o'qishlar soni */
function makeWorld() {
  const docs = new Map(), world = { clock: START, reads: 0, full: 0, isDown: false, isCountDown: false, waited: [], wakesAfter: 0, docs, hidden: new Set() };
  const stampOf = ms => ({ seconds: Math.floor(ms / 1000), nanoseconds: (ms % 1000) * 1e6 });
  const list = filter => { const found = [...docs].filter(([id, d]) => !world.hidden.has(id) && filter(d)).map(([id, d]) => ({ id, row: structuredClone(d.row), stamp: d.stamp, isPending: !!d.isPending })); world.reads += Math.max(1, found.length); return found; };
  const guard = () => { if (world.isDown) throw new Error('Quota exceeded'); };
  world.put = (id, row, isUnstamped) => { world.clock += 7; docs.set(id, { row: { id, ...row }, stamp: isUnstamped ? null : stampOf(world.clock) }); };
  world.server = {
    fetchAll: async () => { guard(); world.full++; return list(() => true); },
    fetchSince: async (col, s) => { guard(); return list(d => d.isPending || (d.stamp && (d.stamp.seconds > s.seconds || (d.stamp.seconds === s.seconds && d.stamp.nanoseconds > s.nanoseconds)))); },
    fetchCount: async () => { guard(); if (world.isCountDown) throw new Error('Quota exceeded'); world.reads += Math.max(1, Math.ceil(docs.size / 1000)); return [...docs].filter(([id, d]) => !world.hidden.has(id) && !d.isPending).length; }
  };
  return world;
}
function makeStore() {
  const saved = new Map();
  return { saved, read: async col => structuredClone(saved.get(col) || null), write: async (col, docs, meta, isReplace) => {
    const rows = new Map(isReplace ? [] : (saved.get(col) || { docs: [] }).docs.map(d => [d.id, d.row]));
    docs.forEach(d => rows.set(d.id, structuredClone(d.row)));
    saved.set(col, { docs: [...rows].map(([id, row]) => ({ id, row })), meta });
  } };
}
async function makeBrowser(world, store = makeStore()) {
  const { createSync } = await MODULE;
  const load = createSync({ server: world.server, store, now: () => world.clock, wait: async ms => { world.waited.push(ms); if (world.waited.length === world.wakesAfter) world.isDown = false; } });
  return { store, load, open: async isForced => { const before = world.reads, result = await load('c', isForced); return { ...result, cost: world.reads - before }; } };
}
const sorted = rows => rows.slice().sort((a, b) => a.id.localeCompare(b.id));
const truth = world => sorted([...world.docs.values()].map(d => d.row));

test('birinchi marta to\'liq, keyin faqat o\'zgargani o\'qiladi', async () => {
  const world = makeWorld(), browser = await makeBrowser(world);
  for (let i = 0; i < 5000; i++) world.put('k' + i, { v: 0 }, true);
  assert.equal((await browser.open()).cost, 5000);
  assert.ok((await browser.open()).cost <= 6);
  world.put('k7', { v: 1 });
  const next = await browser.open();
  assert.ok(next.cost <= 6);
  assert.deepEqual(sorted(next.rows), truth(world));
});

test('boshqa odam o\'chirgan va qo\'shgan yozuv ham bilinadi', async () => {
  const world = makeWorld(), browser = await makeBrowser(world);
  ['a', 'b', 'c'].forEach(id => world.put(id, {}));
  await browser.open();
  world.docs.delete('b');
  assert.deepEqual(sorted((await browser.open()).rows), truth(world));
  world.docs.delete('a'); world.put('d', {});
  assert.deepEqual(sorted((await browser.open()).rows), truth(world));
});

test('kechroq ko\'ringan, lekin vaqti oldinroq yozuv yo\'qolmaydi', async () => {
  const world = makeWorld(), browser = await makeBrowser(world);
  world.put('a', { v: 0 }); world.put('b', { v: 0 });
  await browser.open();
  const old = world.docs.get('a');
  world.put('a', { v: 1 }); const late = world.docs.get('a'); world.docs.set('a', old);
  world.put('b', { v: 1 });
  await browser.open();
  world.docs.set('a', late); world.clock += 3000;
  assert.deepEqual(sorted((await browser.open()).rows), truth(world));
});

test('ko\'p yozuv birdan saqlansa, keyingi ochishlarda ular qayta-qayta o\'qilmaydi', async () => {
  const world = makeWorld(), browser = await makeBrowser(world);
  for (let i = 0; i < 400; i++) world.put('k' + i, {});
  await browser.open(); world.clock += 90000;
  await browser.open();
  assert.ok((await browser.open()).cost <= 3);
});

test('baza javob bermasa, oxirgi nusxa ko\'rsatiladi; nusxa bo\'lmasa xato beriladi', async () => {
  const world = makeWorld(), browser = await makeBrowser(world);
  world.put('a', { v: 1 }); await browser.open();
  world.isDown = true;
  const stale = await browser.open();
  assert.deepEqual([stale.isStale, stale.rows[0].v], [true, 1]);
  await assert.rejects((await makeBrowser(world)).open(), /Quota/);
});

test('sanash rad etilsa ham yangi ma\'lumot keladi, o\'chirilgani keyin bilinadi', async () => {
  const world = makeWorld(), browser = await makeBrowser(world);
  world.put('a', { v: 0 }); world.put('b', { v: 0 }); await browser.open();
  world.isCountDown = true;
  world.put('a', { v: 1 }); world.docs.delete('b');
  const next = await browser.open();
  assert.deepEqual([next.isStale, next.rows.find(r => r.id === 'a').v, world.waited.length], [undefined, 1, 0]);
  world.isCountDown = false;
  assert.deepEqual((await browser.open()).rows, truth(world));
});

test('qisqa uzilishda o\'zi qayta urinadi, xabar chiqmaydi', async () => {
  const world = makeWorld(), browser = await makeBrowser(world);
  world.put('a', { v: 0 }); await browser.open();
  world.put('a', { v: 1 }); world.isDown = true; world.wakesAfter = 2;
  const next = await browser.open();
  assert.deepEqual([next.isStale, next.rows[0].v, world.waited.length], [undefined, 1, 2]);
});

test('hali serverga yetmagan yozuv ko\'rinadi, lekin nusxaga tushmaydi', async () => {
  const world = makeWorld(), browser = await makeBrowser(world);
  world.put('a', { v: 0 }); await browser.open();
  world.docs.set('n', { row: { id: 'n' }, stamp: null, isPending: true });
  assert.equal((await browser.open()).rows.length, 2);
  assert.equal(browser.store.saved.get('c').docs.length, 1);
  world.docs.delete('n');
  assert.deepEqual((await browser.open()).rows, truth(world));
});

test('vaqti qo\'yilmagan o\'zgarish 3 kunda, majburiy yangilashda esa darhol ko\'rinadi', async () => {
  const world = makeWorld(), one = await makeBrowser(world), two = await makeBrowser(world);
  world.put('a', { v: 0 }); await one.open(); await two.open();
  world.put('a', { v: 1 }, true);
  assert.equal((await one.open()).rows[0].v, 0);
  assert.equal((await one.open(true)).rows[0].v, 1);
  world.clock += 3 * DAY + 1;
  assert.equal((await two.open()).rows[0].v, 1);
});

test('bo\'sh javob nusxani o\'chirmaydi, xotira ishlamasa ham ma\'lumot keladi', async () => {
  const world = makeWorld(), browser = await makeBrowser(world);
  world.put('a', {}); await browser.open();
  world.hidden.add('a');
  await browser.open();
  assert.equal(browser.store.saved.get('c').docs.length, 1);
  world.hidden.clear();
  const broken = await makeBrowser(world, { read: async () => { throw new Error('yopiq'); }, write: async () => { throw new Error('yopiq'); } });
  assert.equal((await broken.open()).rows.length, 1);
});

test('tasodifiy 3000 amaldan keyin har bir brauzer baza bilan bir xil', async () => {
  let seed = 42;
  const random = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const world = makeWorld(), browsers = [await makeBrowser(world), await makeBrowser(world), await makeBrowser(world)];
  for (let i = 0; i < 40; i++) world.put('k' + i, { v: i }, true);
  for (let step = 0; step < 3000; step++) {
    const id = 'k' + random(60), action = random(10);
    if (action < 6) world.put(id, { v: step });
    else if (action === 6) world.docs.delete(id);
    else if (action === 7) world.clock += random(200000);
    else assert.deepEqual(sorted((await browsers[random(3)].open()).rows), truth(world), step + '-amal');
  }
});
