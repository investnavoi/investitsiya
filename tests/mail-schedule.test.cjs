const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const job = require('../scripts/send-scheduled-emails.cjs');

const NOW = new Date('2026-12-25T05:00:00Z'); // Toshkentda juma, 10:00
const record = (plan, more) => ({ id: 'c1', email: 'ann@acme.com', kompaniya: 'Acme $& Co', rahbar: 'Ann', emailSchedule: { active: true, type: 'once', date: '2026-12-25', time: '09:30', subject: 'S', message: 'Dear {rahbar}, {kompaniya}', ...plan }, ...more });
const due = (plan, more) => job.getDueSlot(record(plan, more), NOW);

test('bir martalik xat vaqti kelganda va 48 soatgacha kechikkanda yuboriladi', () => {
  assert.equal(due(), '2026-12-25T09:30');
  assert.equal(due({ time: '10:01' }), '');
  assert.equal(due({ date: '24.12.2026', time: '11:00 PM' }), '2026-12-24T23:00');
  assert.equal(due({ date: '2026-12-22' }), '');
  assert.equal(due({ date: 'ertaga' }) + due({ active: false }) + due({}, { email: '' }) + due({}, { unverifiedEmail: 'ann@acme.com' }), '');
});

test('haftalik va oylik xat o\'z kunida bir marta ketadi', () => {
  assert.equal(due({ type: 'weekly', weekday: 5 }), '2026-12-25T09:30');
  assert.equal(due({ type: 'weekly', weekday: 4 }) + due({ type: 'monthly', day: 24 }) + due({ type: 'weekly', weekday: 5, lastSent: '2026-12-25' }), '');
  assert.equal(due({ type: 'monthly', day: 25 }), '2026-12-25T09:30');
});

function fakeDb(docs) {
  const ref = key => ({ id: key, get: async () => ({ exists: key in docs, data: () => docs[key] }), delete: async () => { delete docs[key]; },
    create: async data => { if (key in docs) throw Object.assign(new Error('bor'), { code: 6 }); docs[key] = data; } });
  return { collection: name => ({ doc: id => ref(name + '/' + id) }), getAll: (...refs) => Promise.all(refs.map(r => r.get())) };
}
async function send(response, plan, docs = {}, rec = record(plan)) {
  const updates = [], requests = [], realFetch = global.fetch;
  global.fetch = async (url, options) => { requests.push(JSON.parse(options.body)); if (response instanceof Error) throw response; return new Response(JSON.stringify(response.body), { status: response.status }); };
  try {
    const result = await job.sendOne({ db: fakeDb(docs), token: 't', rec, ref: { update: async u => updates.push(u) }, slot: '2026-12-25T09:30', now: NOW, syncedAt: 'server vaqti' });
    return { result, update: updates[0], request: requests[0], docs };
  } finally { global.fetch = realFetch; }
}
const OK = { status: 200, body: { ok: true, from: 'sh@investnavoi.uz' } };
const FILES = [{ name: 'a.pdf', ids: ['p0', 'p1'] }];

test('xat fayli bilan ketadi, reja yopiladi, fayllar o\'chadi va ikkinchi marta yuborilmaydi', async () => {
  const docs = { 'mailScheduleFiles/p0': { data: 'QUJD' }, 'mailScheduleFiles/p1': { data: 'RA==' } };
  const first = await send(OK, { files: FILES, by: 'm1' }, docs);
  assert.equal(first.result, 'sent');
  assert.deepEqual([first.request.text, first.request.files, first.request.token], ['Dear Ann, Acme $& Co', [{ name: 'a.pdf', base64: 'QUJDRA==' }], 't']);
  assert.deepEqual([first.update.status, first.update['emailSchedule.active'], first.update.activityLog[0].by, first.update.activityLog[0].action], ['email_sent', false, 'm1', 'email_sent']);
  assert.equal(first.update._syncedAt, 'server vaqti');
  assert.deepEqual(Object.keys(docs), ['mailScheduleClaims/c1_202612250930']);
  assert.equal((await send(OK, {}, docs)).result, 'skipped');
});

test('javob bergan kompaniya holati orqaga qaytmaydi, haftalik reja ochiq qoladi', () => {
  const update = job.buildSentUpdate(record({ type: 'weekly' }, { status: 'meeting' }), NOW, 'x');
  assert.equal('status' in update || 'emailSchedule.active' in update, false);
});

test('server xatni olmagani aniq bo\'lsa qayta urinadi, noma\'lum bo\'lsa urinmaydi', async () => {
  const refused = await send({ status: 503, body: { ok: false, error: 'Parol yo\'q' } });
  assert.deepEqual([refused.result, Object.keys(refused.docs).length, refused.update['emailSchedule.lastError'], 'emailSchedule.active' in refused.update], ['failed', 0, 'Parol yo\'q', false]);
  const lost = await send(new Error('timeout'));
  assert.deepEqual([lost.result, Object.keys(lost.docs).length, lost.update['emailSchedule.active']], ['failed', 1, false]);
  assert.equal('activityLog' in (await send({ status: 503, body: { error: 'Parol yo\'q' } }, { lastError: 'Parol yo\'q' })).update, false);
});

test('fayli topilmagan xat faylsiz ketib qolmaydi', async () => {
  const lost = await send(OK, { files: FILES }, { 'mailScheduleFiles/p0': { data: 'QUJD' } });
  assert.equal(lost.request, undefined);
  assert.match(lost.update['emailSchedule.lastError'], /a\.pdf/);
});

function load(options = {}) {
  const docs = {}, lists = { 'sched:c1': options.files || [] }, cleared = [];
  const ctx = vm.createContext({ console, docs, lists, cleared, escHtml: s => String(s).replace(/</g, '&lt;'), dateToDisplay: s => s, getCurrentMember: () => ({ id: 'm1' }), mailFilesKey: r => 'rec:' + r.id,
    getMailFiles: k => lists[k] || [], clearMailFiles: k => cleared.push(k), fbGetDoc: async (c, id) => docs[id] || null, fbDelete: async (c, id) => { delete docs[id]; return true; },
    fbSave: async (c, r) => { if (options.fails && options.fails(c, r)) return false; if (c === 'mailScheduleFiles') docs[r.id] = r; return true; } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets/js/mail-schedule.js'), 'utf8'), ctx);
  return ctx;
}
const big = 'A'.repeat(2000000);

test('katta fayl bo\'laklab saqlanadi va o\'sha holda qaytadi, eski fayllar o\'chadi', async () => {
  const ctx = load({ files: [{ name: 'big.pptx', base64: big }] }), rec = { id: 'c1', emailSchedule: { files: [{ name: 'old', ids: ['old0'] }] } };
  ctx.docs.old0 = {};
  await ctx.storeSchedule(rec, { active: true, type: 'once' });
  assert.deepEqual([Object.keys(ctx.docs).length, rec.emailSchedule.files[0].ids.length, 'old0' in ctx.docs, rec.emailSchedule.by], [3, 3, false, 'm1']);
  assert.equal((await ctx.loadScheduleFiles(rec.emailSchedule.files))[0].base64, big);
  assert.deepEqual(Array.from(ctx.cleared), ['sched:c1', 'rec:c1']);
});

test('fayl yoki yozuv saqlanmasa, eski reja joyida qoladi va chala bo\'lak qolmaydi', async () => {
  const old = { active: true, files: [] };
  for (const fails of [(c, r) => /_1$/.test(r.id), c => c === 'investorCompanies']) {
    const ctx = load({ files: [{ name: 'big.pptx', base64: big }], fails }), rec = { id: 'c1', emailSchedule: old };
    await assert.rejects(ctx.storeSchedule(rec, { active: true }), /yozilmadi/);
    assert.equal(rec.emailSchedule, old);
    assert.equal(Object.keys(ctx.docs).length, 0);
  }
});

test('kartada reja vaqti va ketmagan sababi ko\'rinadi', () => {
  const ctx = load();
  assert.match(ctx.scheduleNoteHtml({ emailSchedule: { active: true, type: 'weekly', weekday: 1, time: '09:00', files: [{}] } }), /har dushanba 09:00.*1 ta fayl/);
  assert.match(ctx.scheduleNoteHtml({ emailSchedule: { active: false, lastError: '<b>' } }), /ketmadi.*&lt;b>/);
  assert.equal(ctx.scheduleNoteHtml({}), '');
});
