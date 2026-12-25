const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = f => fs.readFileSync(path.join(__dirname, '../assets/js', f), 'utf8');
const TARGETS = [['UZ', 'O\'zbekiston', 'Uzbekistan'], ['KZ', 'Qozog\'iston', 'Kazakhstan'], ['RU', 'Rossiya', 'Russia']].map(([code, name, name_en]) => ({ code, name, name_en }));
const plain = v => JSON.parse(JSON.stringify(v));
const country = (c, y, st = 'ok') => ({ c, n: c, y, st, v: 0 });
const all = value => ({ 2021: value, 2022: value, 2023: value, 2024: value });

function load(files, extra = {}) {
  const ctx = vm.createContext({ console: { log() {}, warn() {}, error() {} }, AbortSignal, AbortController, TextDecoder, setTimeout, clearTimeout, Date, URL, COMTRADE_PROXY: 'https://x/api', window: {}, TARGET_COUNTRIES: TARGETS, DB: { importSnapshots: [] }, ...extra });
  files.forEach(f => vm.runInContext(read(f), ctx));
  return ctx;
}
const trade = { codes: ['2523', '252310', '680223'], failed: [], byHs: {
  2523: [country('UZ', { 2023: 10, 2024: 20 }), country('KZ', { 2023: 100, 2024: 200 }), country('RU', { 2021: 900 })],
  252310: [country('UZ', { 2023: 5, 2024: 5 }), country('KZ', { 2024: 50 }), country('RU', {}, 'error')],
  680223: [country('UZ', { 2024: 1 }), country('KZ', { 2024: 2 }), country('RU', {})] } };

test('ro\'yxatda O\'zbekiston bor: uni 12 davlatli ro\'yxat bosib qo\'ymaydi', () => {
  assert.match(read('import-analysis.js'), /TARGET_COUNTRIES = \[\s*\{code:'UZ'/);
  assert.doesNotMatch(read('products.js'), /TARGET_COUNTRIES = \[/);
});
test('jami bitta yil bo\'yicha, 2523 ichidagi 252310 ikki marta qo\'shilmaydi', () => {
  const ctx = load(['invest-lens-data.js']);
  assert.equal(ctx.pickLensYear(trade), '2024');
  assert.deepEqual(plain(ctx.lensCountryTotals(trade, '2024').map(c => [c.code, c.usd])), [['KZ', 202], ['UZ', 21], ['RU', 0]]);
});
test('ko\'p davlat hali hisobot bermagan yil asosiy yil bo\'lmaydi', () => {
  const ctx = load(['invest-lens-data.js']);
  const late = { codes: ['1'], failed: [], byHs: { 1: [country('UZ', all(5)), country('KZ', { 2023: 7 }), country('RU', { 2023: 9 })] } };
  assert.equal(ctx.pickLensYear(late), '2023');
});
test('Excel: javob kelmagan joy va hisobot yo\'q joy nol yoki taxmin bo\'lib chiqmaydi', () => {
  const ctx = load(['invest-lens-data.js']);
  const products = [{ name_uz: 'Klinker', hs_code: '252310' }, { name_uz: 'Kodsiz' }];
  const sheets = plain(ctx.buildLensSheets({ name_uz: 'Ohaktosh' }, products, trade, { section: 'Noruda', date: '25.12.2026' }));
  assert.deepEqual(sheets[1].rows[1], [1, 'Klinker', '252310', 5, 50, 'javob olinmadi', 55]);
  assert.deepEqual(sheets[1].rows[2], [2, 'Kodsiz', 'kod yo\'q', '—', '—', '—', '—']);
  assert.deepEqual(sheets[3].rows.find(r => r[2] === 'Qozog\'iston'), ['252310', 'Klinker', 'Qozog\'iston', '—', '—', '—', 50]);
});
test('saqlangan javob faqat to\'liq, xatosiz va jami import bo\'lsa ishlatiladi', () => {
  const ctx = load(['invest-lens-data.js']);
  const full = [country('UZ', all(1)), country('KZ', all(1)), country('RU', {}, 'no_data')];
  const snap = (id, countries, updatedAt = '2026-01-01') => ({ id, hsCode: '252310', source: 'UN Comtrade (real)', countries, updatedAt });
  const good = snap('importv7_exporters_comtrade_exact_v3_world_p1', full);
  const bad = [snap('importv7_importers_comtrade_exact_v3_world_p1', full), snap('importv7_exporters_comtrade_exact_v3_src_t1_p1', full), snap('importv7_exporters_c_world_a', full.slice(1)), snap('importv7_exporters_c_world_b', full.slice(1).concat(country('UZ', {}, 'error')))];
  assert.equal(ctx.pickLensSnapshot(bad, '252310'), null);
  assert.equal(ctx.pickLensSnapshot(bad.concat(good), '252310'), good);
});
test('javob bermagan davlat qayta so\'raladi, yana bermasa xato bo\'lib qoladi', async () => {
  const urls = [], rows = [{ code: 'UZ', status: 'ok', import_usd: 732773, year_imports: { 2024: 62287 } }, { code: 'KZ', status: 'rate_limited' }, { code: 'RU', status: 'error' }];
  const ctx = load(['invest-lens-data.js'], { fetch: async url => { urls.push(url); return { ok: true, json: async () => ({ countries: urls.length === 1 ? rows : [{ code: 'KZ', status: 'ok', year_imports: { 2024: 8 } }] }) }; } });
  const list = plain(await ctx.fetchLensCountries('252310'));
  assert.equal(urls.length, 2);
  assert.match(urls[0], /flow=M/);
  assert.doesNotMatch(urls[0], /partner/);
  assert.match(urls[1], /countries=Kazakhstan\|Russia$/);
  assert.deepEqual(list.map(c => [c.c, c.y['2024'], c.st]), [['UZ', 62287, 'ok'], ['KZ', 8, 'ok'], ['RU', 0, 'error']]);
});
test('hisobotdagi manbada yo\'q dollar summasi topiladi, bori o\'tkaziladi', () => {
  const ctx = load(['invest-lens-data.js']);
  const text = 'Qozog\'iston $12,3 mln, O\'zbekiston 62 287 dollar, Rossiya $1.5 mlrd import qildi. Zavodga $40 mln kerak. 2024-yil, 16 ta mahsulot.';
  assert.deepEqual(plain(ctx.findUnsupportedAmounts(text, { a: 12345678, b: [62287], c: { d: 1.48e9 } })), ['$40 mln']);
});
test('model javobni boshlamasa, keyingisiga o\'tiladi va keyin u qayta kutilmaydi', async () => {
  const asked = [];
  const body = () => ({ getReader() { let sent = false; return { read: async () => sent ? { done: true } : (sent = true, { done: false, value: new TextEncoder().encode('data: {"candidates":[{"content":{"parts":[{"text":"tayyor"}]},"finishReason":"STOP"}]}\n') }) }; } });
  const ctx = load(['gemini.js'], { window: { _apiKeys: { gemini: 'k' } }, setTimeout: (fn, ms) => setTimeout(fn, ms / 1000), fetch: (url, opts) => {
    const model = url.match(/models\/([^:]+)/)[1]; asked.push(model);
    if (model === 'gemini-3.5-flash-lite') return Promise.resolve({ ok: true, body: body() });
    return new Promise((_, reject) => opts.signal.addEventListener('abort', () => reject(Object.assign(new Error('abort'), { name: 'AbortError' }))));
  } });
  assert.equal((await ctx.callGeminiStream([{ role: 'user', content: 'x' }], {})).content, 'tayyor');
  assert.equal(asked.length, 3);
  await ctx.callGeminiStream([{ role: 'user', content: 'x' }], {});
  assert.deepEqual(asked.slice(3), ['gemini-3.5-flash-lite']);
});
test('tahlil: birinchi javob chala bo\'lsa davom ettiriladi, Gemini jim bo\'lsa OpenAI yozadi', async () => {
  const src = read('import-analysis.js').replace(/\r/g, ''), pick = n => src.match(new RegExp('function ' + n + '\\([\\s\\S]*?\\n\\}'))[0];
  const half = '### Qisqacha xulosa\n' + 'a'.repeat(900), end = '\n### Xavflar va tavsiya\nEhtiyot bo\'ling.';
  let turn = 0;
  const ctx = load(['invest-lens-data.js', 'invest-lens-run.js'], { getOpenAIKey: () => 'k', callGeminiStream: async () => { throw new Error('jim'); }, callOpenAIStream: async () => ({ content: turn++ ? end : half }) });
  vm.runInContext(pick('_isInvestAiReportComplete') + pick('_stripInvestAiOverlap'), ctx);
  const report = plain(await ctx.writeLensReport({}, () => {}));
  assert.deepEqual(report, { text: half + end, isComplete: true });
  assert.equal(turn, 2);
});
test('Excel ustuni bitta yil: eski yil raqami va 50 tadan keyingi tahlillar yo\'qolmaydi', () => {
  const src = read('import-analysis.js');
  const body = src.slice(src.indexOf('function investAiBuildWorkbookContext'), src.indexOf('function investAiWorkbookStyles'));
  assert.doesNotMatch(body, /_investAiLatestYearVal/);
  assert.doesNotMatch(src, /DB\.investAiHistory = window\.DB\.investAiHistory\.slice/);
});
test('AI\'ga O\'zbekistonning yillik jami tayyor beriladi, hisobot bermagan davlatlar alohida aytiladi', () => {
  const ctx = load(['invest-lens-data.js']);
  const facts = plain(ctx.buildLensAiContext({ rawMaterial: 'x', trade, analyzedProducts: [{ productName: 'Klinker', hsCode: '252310' }] }));
  assert.deepEqual(facts.uzbekistanTotalUsdByYear, { 2021: 0, 2022: 0, 2023: 10, 2024: 21 });
  assert.deepEqual(facts.countriesWithoutReport, ['Rossiya']);
  assert.equal(facts.thirteenCountriesTotalUsd, 223);
  assert.equal(ctx.lensPromptData({ a: 2183557.97, b: 0, c: '2024', d: 80500, e: 62 }), '{"a":"$2,2 mln","b":"raqam yo\'q","c":"2024","d":"$80,5 ming","e":"$62"}');
});
