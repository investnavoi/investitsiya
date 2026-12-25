const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { findDates, findRegisterLink, readJsonLd } = require('../scripts/forum-page.cjs');
const { parseSources, parseChecked, buildRecord } = require('../scripts/update-forums.cjs');

const ROOT = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const TODAY = '2026-12-25', NOW = TODAY + 'T05:00:00.000Z';
const plain = v => JSON.parse(JSON.stringify(v));
const dates = (html, name) => findDates('<p>' + html + '</p>', TODAY, name).map(d => d.start + '..' + d.end);
const first = (html, name) => dates(html, name)[0];

test('sana turli til va yozuvlarda o\'qiladi', () => {
  const april = '2027-04-05..2027-04-09';
  ['5 – 9 April 2027', 'April 5-9, 2027', '05.–09.04.2027', 'с 5 по 9 апреля 2027', '5 al 9 de abril de 2027', 'Monday 5 to Friday 9 April 2027', '5 &#x2013; 9 April 2027', '2027年4月5日-9日'].forEach(text => assert.equal(first(text), april, text));
  assert.equal(first('Feb. 28 – March 3, 2027'), '2027-02-28..2027-03-03');
  assert.equal(first('14.–17. 9. 2027'), '2027-09-14..2027-09-17');
});
test('tadbirga tegishli bo\'lmagan sana olinmaydi', () => {
  ['Application deadline: 5 April 2027', 'Service is limited from 18 December 2026 to 11 January 2027. Some functions will be unavailable', '5–9 April 2026', 'extended to December 31, 2032', '04/05/2027'].forEach(text => assert.deepEqual(dates(text), [], text));
});
test('taqvim sahifasida qo\'shni tadbir sanasi emas, nomi yozilgani olinadi', () => {
  const calendar = 'STYL 12–14 February 2027. ' + 'x '.repeat(60) + 'KABO 1–3 March 2027. ' + 'x '.repeat(60) + 'OPTA 5–7 May 2027. ' + 'x '.repeat(60) + 'IDET 2–4 June 2027. ';
  assert.deepEqual(dates(calendar, 'MSV Brno'), []);
  assert.deepEqual(dates(calendar + 'x '.repeat(60) + 'MSV Brno 14–17 September 2027', 'MSV Brno: sanoat'), ['2027-09-14..2027-09-17']);
});
test('schema.org dagi tadbir sanasi va joyi o\'qiladi', () => {
  const html = '<script type="application/ld+json">{"@type":"Event","name":"TIIF","startDate":"2027-06-15","endDate":"2027-06-17","location":{"name":"CAEx"}}</script>';
  assert.deepEqual(readJsonLd(html, TODAY), [{ start: '2027-06-15', end: '2027-06-17', name: 'TIIF', venue: 'CAEx' }]);
});
test('ro\'yxatdan o\'tish havolasi: stend, eski yil va begona saytniki olinmaydi', () => {
  const link = a => findRegisterLink(a, 'https://expo.com/en', 2027);
  assert.equal(link('<a href="/tickets">Buy tickets</a><a href="/stand-registration">Exhibitor registration</a>').url, 'https://expo.com/tickets');
  assert.equal(link('<a href="https://reg.com/expo2026">Register now</a>'), null);
  assert.equal(link('<a href="https://www.theregister.com">The news</a>'), null);
  assert.equal(link('<a href="/register-interest">Register your interest</a>').kind, 'interest');
});
test('sayt ochilmasa avvalgi sana qoladi, hech qayerda bo\'lmasa bo\'sh qoladi', () => {
  const source = { id: 'a', name: 'A', url: 'https://a.com', register: '' }, before = { start: '2027-03-01', end: '2027-03-02', sourceUrl: 'https://a.com/x', registerUrl: 'https://a.com/r', registerKind: 'open', checkedAt: '2026-12-01' };
  const kept = buildRecord(source, { error: 'HTTP 403' }, before, undefined, NOW);
  assert.deepEqual([kept.start, kept.registerUrl, kept.checkedAt, kept.failed], ['2027-03-01', 'https://a.com/r', '2026-12-01', 'HTTP 403']);
  assert.equal(buildRecord(source, { error: 'HTTP 403' }, { ...before, end: '2026-03-02' }, undefined, NOW).start, '');
  assert.equal(buildRecord(source, { date: null }, { ...before, evidence: 'SIEW 2027 Global Launch Date 28 Jan 2027' }, undefined, NOW).start, '');
  assert.equal(buildRecord(source, { date: null }, before, undefined, NOW).start, '2027-03-01');
  assert.equal(buildRecord(source, { date: null }, undefined, { start: '2027-05-01', end: '2027-05-02', sourceUrl: 'https://a.com' }, NOW).start, '2027-05-01');
});
test('manbalar ro\'yxati to\'g\'ri: takror yo\'q, davlat va soha nomi bor', () => {
  const sources = parseSources(read('scripts/forum-sources.txt')), checked = parseChecked(read('scripts/forum-checked.txt')), ids = new Set(sources.map(s => s.id));
  const ctx = vm.createContext({}); vm.runInContext(read('assets/js/forum-labels.js'), ctx);
  assert.equal(ids.size, sources.length);
  assert.deepEqual([...checked.keys()].filter(id => !ids.has(id)), []);
  assert.deepEqual(sources.filter(s => !ctx.FORUM_COUNTRIES[s.country] || !ctx.FORUM_SECTORS[s.sector]).map(s => s.id), []);
});

function page() {
  const ctx = vm.createContext({ console, document: { addEventListener() {}, getElementById: () => null }, window: {}, Date, Intl, AbortSignal, currentLang: 'uz' });
  ['forum-labels', 'intl-forums'].forEach(f => vm.runInContext(read('assets/js/' + f + '.js'), ctx));
  return ctx;
}
const forum = (id, start, end, country = 'DE', sector = 'build') => ({ id, name: id, start, end, country, sector, city: '', about: '', venue: '', url: 'https://a.com' });
test('o\'tib ketgan va sanasiz tadbir ko\'rinmaydi, filtrlar birga ishlaydi', () => {
  const ctx = page(), all = [forum('old', '2026-01-01', '2026-01-02'), forum('none', '', ''), forum('b', '2027-03-30', '2027-04-02'), forum('a', '2027-03-01', '2027-03-02', 'UZ', 'mining')];
  const list = ctx.getUpcomingForums(all, TODAY), ids = f => plain(ctx.filterForums(list, f).map(x => x.id));
  assert.deepEqual(plain(list.map(x => x.id)), ['a', 'b']);
  assert.deepEqual(ids({ month: 4 }), ['b']);
  assert.deepEqual(ids({ country: 'UZ', sector: 'build' }), []);
  assert.deepEqual(ids({ query: 'germ' }), ['b']);
});
test('sana yozuvi, qolgan kun va kalendar fayli to\'g\'ri', () => {
  const ctx = page();
  assert.equal(ctx.formatForumDates('2027-08-31', '2027-09-03'), '31 avgust – 3 sentyabr 2027');
  assert.equal(ctx.formatForumDates('2027-06-15', '2027-06-17'), '15–17 iyun 2027');
  assert.equal(ctx.forumCountdown(forum('a', '2027-01-04', '2027-01-05'), TODAY), '10 kundan keyin');
  assert.deepEqual([5, 6, 7].map(i => ctx.shortForumMonth(i)), ['iyun', 'iyul', 'avg']);
  assert.match(ctx.buildForumIcs(forum('a', '2027-01-04', '2027-01-05')), /DTSTART;VALUE=DATE:20270104\r\nDTEND;VALUE=DATE:20270106/);
});
