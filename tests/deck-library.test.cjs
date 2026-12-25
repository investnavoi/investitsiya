const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const wait = () => new Promise(done => setTimeout(done, 10));
const deck = (name, at = '2026-12-25T10:00:00Z') => ({ name, at, blob: new Blob(['pptx']) });

function load(decks) {
  const handlers = {}, notes = [], host = { dataset: { mailfiles: 'rec:1' }, innerHTML: '' };
  class FileReader { readAsDataURL(file) { file.arrayBuffer().then(b => { this.result = 'data:;base64,' + Buffer.from(b).toString('base64'); this.onload(); }); } }
  const ctx = vm.createContext({ window: {}, File, FileReader, console: { error() {} }, notes, host, escHtml: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'), toast: t => notes.push(t),
    document: { addEventListener: (name, h) => { handlers[name] = h; }, querySelectorAll: () => [host] } });
  ['deck-library', 'mail-files'].forEach(f => vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets/js/' + f + '.js'), 'utf8'), ctx));
  ctx.listDecks = async () => { if (decks instanceof Error) throw decks; return decks; };
  ctx.click = async dataset => { handlers.click({ stopPropagation() {}, target: { closest: s => (s === 'button' ? { dataset } : host) } }); await wait(); };
  ctx.names = () => Array.from(ctx.window.getMailFiles('rec:1'), f => f.name);
  return ctx;
}

test('bitta tayyor prezentatsiya bir bosishda biriktiriladi, ikkinchi marta qo\'shilmaydi', async () => {
  const ctx = load([deck('Marble.pptx')]);
  await ctx.click({ mfdeck: '' });
  assert.deepEqual(ctx.names(), ['Marble.pptx']);
  assert.equal(ctx.window.getMailFiles('rec:1')[0].base64, Buffer.from('pptx').toString('base64'));
  await ctx.click({ mfdeck: '' });
  assert.equal(ctx.names().length, 1);
  assert.match(ctx.notes[0], /allaqachon/);
});

test('bir nechta bo\'lsa, ro\'yxat ochiladi va tanlangani biriktiriladi', async () => {
  const ctx = load([deck('Marble <1>.pptx'), deck('Glass.pptx')]);
  await ctx.click({ mfdeck: '' });
  assert.equal(ctx.names().length, 0);
  assert.match(ctx.host.innerHTML, /Marble &lt;1>.*Glass/s);
  await ctx.click({ mfpick: '1' });
  assert.deepEqual(ctx.names(), ['Glass.pptx']);
  assert.doesNotMatch(ctx.host.innerHTML, /mf-decks/);
});

test('tayyor prezentatsiya bo\'lmasa yoki xotira ochilmasa, nima qilish aytiladi', async () => {
  const empty = load([]);
  await empty.click({ mfdeck: '' });
  assert.match(empty.host.innerHTML, /Hali tayyor prezentatsiya yo'q/);
  await empty.click({ mfdeck: '' });
  assert.doesNotMatch(empty.host.innerHTML, /mf-decks/);
  const broken = load(new Error('yopiq'));
  await broken.click({ mfdeck: '' });
  assert.match(broken.notes[0], /ochilmadi: yopiq/);
});

test('faqat oxirgi 10 ta prezentatsiya saqlanadi, yangisi birinchi turadi', async () => {
  const ctx = vm.createContext({}), saved = {};
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets/js/deck-library.js'), 'utf8'), ctx);
  ctx.useDeckStore = async (mode, work) => work({ put: d => { saved[d.name] = d; }, delete: n => { delete saved[n]; }, getAll: () => Object.values(saved) });
  for (let i = 0; i < 10; i++) saved['old' + i] = deck('old' + i, '2026-12-0' + i + 'T00:00:00Z');
  await ctx.saveDeck('new', new Blob(['x']));
  assert.equal(Object.keys(saved).length, 10);
  assert.equal('old0' in saved, false);
  assert.equal((await ctx.listDecks())[0].name, 'new');
});
