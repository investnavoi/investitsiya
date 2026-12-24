const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ctx = vm.createContext({ console, URL, URLSearchParams, window: {} });
for (const f of ['data', 'finance', 'facts', 'compose', 'pptx']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets/js/deck-' + f + '.js'), 'utf8'), ctx);
const plain = v => JSON.parse(JSON.stringify(v));
const country = (code, years) => ({ reporterCode: String(code), products: Object.entries(years).flatMap(([period, value]) => [
  { period, value, weight: value / 2, tradeFlow: 'Import', partnerCode: 0, partner: 'World', desc: 'goods' }, { period, value: value * .4, weight: 1, tradeFlow: 'Import', partnerCode: 156, partner: 'China' }]) });
const history = [country(860, { 2021: 1e6, 2022: 2e6, 2023: 4e6, 2024: 2e6 }), country(398, { 2021: 14e6, 2022: 13e6, 2023: 13.4e6, 2024: 107e6 }), country(268, { 2021: 2e6, 2022: 3e6, 2023: 3.9e6, 2024: 3.8e6 })];
const trade = (recent = []) => ctx.buildTradeFacts({ history, recent, lastYear: 2025, description: 'goods' });

test('birdan sakragan yil chetlab o\'tiladi, oldingi ishonchli yil olinadi', () => {
  const t = trade();
  assert.equal(t.year, 2023);
  assert.deepEqual(plain(t.jumps), [{ year: 2024, name: 'Kazakhstan', value: 107e6, isUsed: false }]);
  assert.deepEqual(plain(t.region.map(r => r.name)), ['Kazakhstan', 'Uzbekistan', 'Georgia']);
  assert.equal(t.uz.price, 2000);
});
test('yangi yil to\'liq bo\'lsa, u olinadi; qayta-qayta kelgan qatorlar qo\'shib yuborilmaydi', () => {
  const t = trade([{ code: 860, value: 3e6, weight: 1e6 }, { code: 860, value: 1e6, weight: 1 }, { code: 398, value: 23e6, weight: 1 }, { code: 268, value: 4.8e6, weight: 1 }]);
  assert.equal(t.year, 2025);
  assert.equal(t.total, 30.8e6);
  assert.deepEqual(plain(t.trend.map(y => y.year)), [2021, 2022, 2023, 2025]);
  assert.deepEqual(plain(t.supplier), { year: 2024, name: 'China', share: 40 });
});
test('O\'zbekiston hisobot bermagan bo\'lsa, son o\'ylab topilmaydi', () => {
  assert.equal(ctx.buildTradeFacts({ history: [country(398, { 2023: 5e6 })], recent: [], lastYear: 2025 }), null);
});
test('eng yangi yil kelmasa, oldingi yil olinadi va eslab qolinmaydi; to\'liq javob esa ikkinchi marta so\'ralmaydi', async () => {
  const store = {}, now = new Date(2026, 11, 24);
  let isDown = true, calls = 0;
  Object.assign(ctx, { COMTRADE_PROXY: 'h', TRADE_API_URL: 't', localStorage: { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = v; } },
    requestTeaserJson: async url => { calls++; if (url[0] === 'h') return { countries: history }; if (isDown) throw new Error('band'); return { data: [860, 398, 268].map(c => ({ reporterCode: c, partnerCode: 0, primaryValue: 5e6, netWgt: 1e6 })) }; } });
  const late = await ctx.loadTradeFacts('681099', now);
  assert.deepEqual([late.year, late.missingYear, Object.keys(store).length], [2023, 2025, 0]);
  isDown = false;
  assert.equal((await ctx.loadTradeFacts('681099', now)).year, 2025);
  calls = 0;
  assert.equal((await ctx.loadTradeFacts('681099', now)).year, 2025);
  assert.equal(calls, 0);
});
test('sahifada yo\'q son tasdiqlanmaydi', () => {
  assert.equal(ctx.isBackedByPage(['4.73', '6.25'], ['The market was USD 4.73 billion and will reach USD 6.25 billion']), true);
  assert.equal(ctx.isBackedByPage(['4.73', '6.3'], ['The market was USD 4.73 billion and will reach USD 6.25 billion']), false);
  assert.equal(ctx.isBackedByPage(['1200'], ['capacity 1,200 tonnes']), true);
  assert.equal(ctx.isBackedByPage([], ['matn']), false);
});
test('AI matnidagi son olib tashlanadi, formula qoladi', () => {
  assert.equal(ctx.cleanTeaserText('Saves 30% of cost', 80), '');
  assert.equal(ctx.cleanTeaserText('Three million units', 80), '');
  assert.equal(ctx.cleanTeaserText('Made from CaCO3 powder', 80), 'Made from CaCO3 powder');
});
test('manbasiz bozor hajmi olinmaydi', () => {
  assert.equal(ctx.readMarket({ market: { size: 4.7, year: 2024, unit: 'billion', url: '' } }), null);
  assert.equal(ctx.readMarket({ market: null }), null);
  assert.equal(ctx.readMarket({ market: { size: 4.73, year: 2024, unit: 'billion', url: 'https://a.com/x' } }).size, '$4.73bn');
});
const inputs = { capex: '3,5', capacity: '60 000', price: '90', variable: '55', fixed: '0.8', ramp1: '60', ramp2: '80', unit: 'units' };
const sources = Object.fromEntries(Object.keys(inputs).map(k => [k, 'zavod taklifi']));
test('moliya: hammasi kiritilib, manbasi yozilgandagina hisoblanadi', () => {
  assert.equal(ctx.readFinanceInputs({}, {}).state, 'empty');
  assert.equal(ctx.readFinanceInputs(inputs, { ...sources, price: '' }).state, 'partial');
  const f = ctx.calculateTeaserFinance(ctx.readFinanceInputs(inputs, sources).numbers);
  assert.equal(f.revenue.toFixed(2), '5.40');
  assert.equal(f.ebitda.toFixed(2), '1.63');
  assert.equal((f.irr * 100).toFixed(1), '34.4');
  assert.equal(f.npv.toFixed(2), '4.45');
  assert.equal(ctx.calculateTeaserFinance({ ...f.inputs, capex: 500 }).payback, null);
});
const data = extra => ({ product: { name: 'A & B', hs: '681099', raw: 'Quartz', section: 'other' }, trade: trade(), world: null, market: null, rawFacts: [], text: { process: [], uses: [], why: [] }, finance: null, contact: {}, now: new Date(2026, 11, 24), ...extra });
test('ma\'lumot yo\'q joy bo\'sh qolmaydi, element olib tashlanadi', () => {
  const plan = ctx.composeTeaser(data());
  assert.ok(plan.slides[3].remove.includes(16));
  assert.match(plan.slides[4].texts[15][0], /^Quartz: .*to be confirmed/);
  assert.ok(plan.slides[4].remove.includes(17) && plan.slides[4].remove.includes(74));
  assert.ok(!JSON.stringify(plan).match(/undefined|NaN|IRR|G\u2018ozg/));
});
test('belgi va diagramma XML\'ga to\'g\'ri yoziladi', () => {
  const shape = '<p:sp><p:nvSpPr><p:cNvPr id="7" name="x"/></p:nvSpPr><p:txBody><a:t>eski</a:t></p:txBody></p:sp>';
  const slide = { texts: { 7: ['A & <B>'] }, remove: [], recolor: {}, source: '' };
  assert.match(ctx.fillSlideXml(shape, slide, 1), /<a:t>A &amp; &lt;B&gt;<\/a:t>/);
  assert.throws(() => ctx.fillSlideXml(shape, { ...slide, texts: { 99: ['x'] } }, 1), /99/);
  const ser = '<c:ser><c:tx>a</c:tx><c:cat>b</c:cat><c:val>c</c:val></c:ser><c:max val="1"/>';
  const out = ctx.fillChartXml(ser, { categories: ['X', 'Y'], series: [{ name: 'US$ K', values: [10, 20] }] });
  assert.match(out, /Sheet1!\$B\$1<.*<c:v>US\$ K<.*\$A\$2:\$A\$3.*\$B\$2:\$B\$3.*<c:max val="26"\/>/);
});
