const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const NOW = 1.8e12, MIN = 60000;
const record = (id, more) => ({ id, kompaniya: 'Co ' + id, email: id + '@x.com', rahbar: 'Ann', aiLetterData: { subject: 'S' + id, body: 'B' + id }, ...more });

function load(records, options = {}) {
  const store = {}, files = {}, sent = [], marked = [], notes = [];
  const ctx = vm.createContext({
    document: { addEventListener() {} }, window: { addEventListener() {} }, navigator: {}, setInterval() {}, console: { warn() {}, error() {} }, isAdmin: true, sent, marked, notes, files, picked: {},
    localStorage: { getItem: k => store[k] || null, setItem(k, v) { store[k] = v; } }, DB: { investorCompanies: records },
    escHtml: s => String(s).replace(/</g, '&lt;'), escAttr: s => String(s), toast: t => notes.push(t), renderInvestorCompanies() {}, isEmailUnverified: r => !!r.unverified,
    mailFilesKey: r => String(r.id), getMailFiles: k => ctx.picked[k] || [], clearMailFiles: k => { delete ctx.picked[k]; },
    useBrowserStore: async (db, name, key, mode, work) => work({ put: f => { files[f.id] = f; }, get: id => files[id], delete: id => { delete files[id]; } }),
    fbGetDoc: async (c, id) => (options.fresh ? options.fresh(id) : null),
    sendMail: async mail => { if (options.fails) throw options.fails; sent.push(mail); return { from: 'sh@investnavoi.uz' }; },
    markMailSent: (id, from, f) => { marked.push([id, f.length]); const r = records.find(x => x.id === id); r.emailSent = true; }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets/js/mail-queue.js'), 'utf8'), ctx);
  return ctx;
}
async function approve(ctx, ...ids) { for (const id of ids) await ctx.addToQueue(ctx.DB.investorCompanies.find(r => r.id === id), NOW); }
/* Har 5 soniyada bir marta tekshiradigan soat: har xat ketgan vaqt qaytadi */
async function runFor(ctx, minutes, start = NOW) {
  const times = [];
  for (let t = start; t <= start + minutes * MIN; t += 5000) { const before = ctx.sent.length; await ctx.runQueue(t); if (ctx.sent.length > before) times.push((t - start) / MIN); }
  return times;
}
const errors = ctx => Array.from(ctx.readQueue().items, i => i.error || '');

test('tasdiqlangan xatlar tartib bilan, 2-4 daqiqa oraliqda bir martadan ketadi', async () => {
  const ctx = load(['a', 'b', 'c'].map(id => record(id)));
  await approve(ctx, 'a', 'b', 'c');
  const times = await runFor(ctx, 30);
  assert.deepEqual(Array.from(ctx.sent, m => m.to), ['a@x.com', 'b@x.com', 'c@x.com']);
  assert.equal(times[0], 1);
  assert.ok(times.slice(1).every((t, i) => t - times[i] >= 2 && t - times[i] <= 4.1));
  assert.equal(ctx.readQueue().items.length, 0);
  assert.equal(ctx.marked.length, 3);
});

test('navbatdan olingan yoki to\'xtatilgan xat ketmaydi', async () => {
  const ctx = load(['a', 'b'].map(id => record(id)));
  await approve(ctx, 'a', 'b');
  await ctx.removeFromQueue('a');
  ctx.pauseQueue('');
  assert.equal((await runFor(ctx, 9)).length, 0);
  ctx.resumeQueue(NOW + 9 * MIN);
  await runFor(ctx, 5, NOW + 9 * MIN);
  assert.deepEqual(Array.from(ctx.sent, m => m.to), ['b@x.com']);
});

test('tasdiqlangandan keyin o\'zgargan xat ketmaydi va sababi aytiladi', async () => {
  const cases = [
    [r => { r.aiLetterData = { subject: 'Sa', body: 'boshqa' }; }, /matni/], [r => { r.email = 'yangi@x.com'; }, /Email/], [r => { r.unverified = true; }, /Email/],
    [r => { r.emailSent = true; }, /allaqachon/], [r => { r.status = 'not_interested'; }, /Qiziqmadi/]
  ];
  for (const [change, reason] of cases) {
    const ctx = load([record('a')]);
    await approve(ctx, 'a');
    change(ctx.DB.investorCompanies[0]);
    await runFor(ctx, 3);
    assert.equal(ctx.sent.length, 0);
    assert.match(errors(ctx)[0], reason);
  }
  const other = load([record('a')], { fresh: () => ({ emailSent: true }) });
  await approve(other, 'a'); await runFor(other, 3);
  assert.match(errors(other)[0], /allaqachon/);
});

test('fayl xat bilan ketadi; fayl yo\'qolgan bo\'lsa, xat faylsiz ketmaydi', async () => {
  const ctx = load([record('a'), record('b')]);
  ctx.picked = { a: [{ name: 'x.pptx', base64: 'QQ==' }], b: [{ name: 'y.pptx', base64: 'QQ==' }] };
  await approve(ctx, 'a', 'b');
  assert.equal(Object.keys(ctx.picked).length, 0);
  delete ctx.files.b;
  await runFor(ctx, 10);
  assert.deepEqual([ctx.sent.length, ctx.sent[0].files[0].name, ctx.marked[0][1]], [1, 'x.pptx', 1]);
  assert.match(errors(ctx)[0], /fayl topilmadi/);
  assert.equal('a' in ctx.files, false);
});

test('noma\'lum xatodan keyin xat qayta yuborilmaydi, parol xatosida navbat to\'xtaydi', async () => {
  const lost = load([record('a')], { fails: new Error('javob kelmadi') });
  await approve(lost, 'a'); await runFor(lost, 9);
  assert.deepEqual([errors(lost)[0], lost.readQueue().isPaused], ['javob kelmadi', false]);
  const fatal = load([record('a')], { fails: Object.assign(new Error('parol'), { isFatal: true }) });
  await approve(fatal, 'a'); await runFor(fatal, 9);
  assert.deepEqual([errors(fatal)[0], fatal.readQueue().isPaused, fatal.readQueue().reason], ['', true, 'parol']);
});

test('sayt uzoq yopiq tursa, xatlar o\'zi ketib qolmaydi', async () => {
  const ctx = load([record('a')]);
  await approve(ctx, 'a');
  await runFor(ctx, 5, NOW + 60 * MIN);
  assert.deepEqual([ctx.sent.length, ctx.readQueue().isPaused], [0, true]);
  ctx.updateQueueItem('a', { isSending: true });
  ctx.closeBrokenItems();
  assert.match(errors(ctx)[0], /Yuborilganlar/);
});

test('navbat ko\'rinishi xavfsiz va holatini aytadi', async () => {
  const ctx = load([record('a', { kompaniya: '<b>Co' }), record('b')]);
  assert.equal(ctx.queueHtml(), '');
  await approve(ctx, 'a');
  assert.match(ctx.queueHtml(), /Navbatda 1 ta xat.*&lt;b>Co/s);
  assert.match(ctx.queuedLetterHtml(ctx.DB.investorCompanies[0]), /navbatda/);
  assert.equal(ctx.queuedLetterHtml(ctx.DB.investorCompanies[1]), '');
});
