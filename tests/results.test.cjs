const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ctx = vm.createContext({
  console, document: { getElementById: () => null }, normalizeCompanyName: n => n.toLowerCase().replace(/\b(ltd|inc)\b/g, '').trim(),
  getFinderCountryFlag: n => ({ Turkey: '🇹🇷', India: '🇮🇳', 'United States': '🇺🇸' }[n] || '🏳️'), _tradeRegionToContinent: g => g,
  TRADE_COUNTRIES: [{ c: '792', n: '🇹🇷 Turkiya', g: 'Osiyo' }, { c: '699', n: '🇮🇳 Hindiston', g: 'Osiyo' }, { c: '842', n: '🇺🇸 AQSh', g: 'Shimoliy Amerika' }]
});
for (const f of ['workspace-data.js', 'letter-check.js', 'meetings.js', 'monthly-report.js', 'results-team.js', 'results-analytics.js', 'results.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets/js', f), 'utf8'), ctx);
const plain = v => JSON.parse(JSON.stringify(v));
const co = (name, rec, extra = {}) => ({ key: name, name, stage: 2, owner: '', contacts: [{ id: name, ...rec }], ...extra });
const thursday = new Date(2026, 11, 24);

test('davr chegaralari: hafta dushanbadan, oy va yil boshidan', () => {
  assert.deepEqual(plain(ctx.getResultPeriod('week', thursday)), { from: '2026-12-21', to: '2026-12-27', before: { from: '2026-12-14', to: '2026-12-20' } });
  assert.deepEqual(plain(ctx.getResultPeriod('month', new Date(2026, 0, 31))), { from: '2026-01-01', to: '2026-01-31', before: { from: '2025-12-01', to: '2025-12-31' } });
  assert.equal(ctx.getResultPeriod('week', new Date(2026, 11, 27)).from, '2026-12-21');
  assert.equal(ctx.getResultPeriod('all', thursday).before, null);
});
test('xat yuborilgan kuni bo\'yicha sanaladi, kompaniya qo\'shilgan kuni bo\'yicha emas', () => {
  const list = [co('eski', { createdAt: '2026-04-10', emailSentDate: '2026-12-22', sentBy: 'shahzod' }), co('yangi', { createdAt: '2026-12-23' }, { stage: 1 })];
  const now = ctx.countResults(list, ctx.getResultPeriod('month', thursday));
  assert.equal(now.sent, 1);
  assert.equal(now.added, 1);
  assert.equal(now.people.shahzod.sent, 1);
});
test('javob va kelishuv mas\'ulga, bo\'lmagan uchrashuv hech kimga yozilmaydi', () => {
  const log = detail => [{ at: '2026-12-22T08:00:00Z', action: 'status', detail }];
  const list = [
    co('a', { activityLog: log('Holat: Javob keldi'), meetings: [{ date: '2026-12-23', time: '10:00', result: 'interested', by: 'suhrob' }] }, { owner: 'azizbek' }),
    co('b', { activityLog: log('Holat: Shartnoma'), meetings: [{ date: '2026-12-23', time: '11:00', result: 'missed' }] })
  ];
  const now = ctx.countResults(list, ctx.getResultPeriod('week', thursday));
  assert.deepEqual(plain(now.people), { azizbek: { sent: 0, replies: 1, held: 1, deals: 0 }, '': { sent: 0, replies: 0, held: 0, deals: 1 } });
});
test('davlatlar: kompaniyasi ko\'pi oldinda; so\'nggi ishlar yangisidan', () => {
  const list = [co('a', {}, { stage: 1, country: 'X' }), co('b', {}, { stage: 1, country: 'X' }), co('c', { activityLog: [{ at: '2026-01-02', detail: 'eski' }, { at: '2026-05-02', detail: 'yangi' }] }, { stage: 3, country: 'Y' }), co('d', {}, { stage: 1, country: '' })];
  assert.deepEqual(plain(ctx.rankResults(list, c => c.country).map(g => [g.name, g.total, g.replied])), [['X', 2, 0], ['Y', 1, 1], ['Ko\'rsatilmagan', 1, 0]]);
  assert.deepEqual(plain(ctx.getRecentActivity(list, 1).map(a => a.text)), ['yangi']);
});
test('xodimlar daraxti: har shox yig\'indisi oldingisiga teng', () => {
  const st = (stage, owner, status, extra = {}) => co('k' + Math.random(), { status }, { stage, owner, ...extra });
  const list = [st(1, 'a'), st(2, 'a'), st(3, 'a'), st(4, 'a', 'meeting'), st(4, 'a', 'loi'), st(1, 'a', 'not_interested', { isRejected: true }), co('x', { sentBy: 'b' }, { stage: 2 }), st(1, ''), st(2, 'ketgan')];
  const tree = ctx.buildTeamTree(list, [{ id: 'b', name: 'B' }, { id: 'a', name: 'A' }, { id: 'c', name: 'C' }]);
  assert.deepEqual(plain(tree.map(p => [p.id, p.parts.all.length])), [['a', 6], ['b', 1], ['c', 0], ['', 2]]);
  for (const { parts: p } of tree) {
    assert.equal(p.mailed.length + p.unmailed.length, p.all.length);
    assert.equal(p.replied.length + p.waiting.length, p.mailed.length);
    assert.equal(p.fresh.length + p.meeting.length + p.deal.length + p.rejected.length, p.replied.length);
  }
  assert.deepEqual(plain([tree[0].parts.replied.length, tree[0].parts.deal.length]), [4, 1]);
});
test('ulush: juda kichik va deyarli to\'liq foiz yaxlitlanib yo\'qolmaydi', () => {
  assert.deepEqual([[0, 5], [1, 252], [251, 252], [5, 5], [1, 3], [1, 0]].map(a => ctx.formatShare(...a)), ['0%', '<1%', '>99%', '100%', '33%', '0%']);
});
test('davlat: inglizcha ham, o\'zbekcha ham bitta nomga keladi', () => {
  assert.deepEqual(plain([ctx.findResultCountry('Turkey'), ctx.findResultCountry('turkiya')]), Array(2).fill({ iso: 'TR', name: 'Turkiya', region: 'Osiyo' }));
  assert.equal(ctx.findResultCountry('United States').region, 'Amerika');
  assert.equal(ctx.findResultCountry('Atlantida'), null);
});
test('lavozim guruhlari: vice president rahbar emas', () => {
  const cases = { 'Vice President of Sales': 'Direktor', 'C.E.O.': 'Rahbar', 'Founder & Managing Director': 'Rahbar', 'Sales Director': 'Direktor', 'Sales Mgr.': 'Menejer', 'Export Manager': 'Menejer', Engineer: 'Mutaxassis', Sales: 'Boshqa', '': 'Yozilmagan' };
  for (const [title, group] of Object.entries(cases)) assert.equal(ctx.getPositionGroup(title), group, title);
});
test('javob soati kompaniya davlati vaqtida', () => {
  const c = (country, at) => co(country, { replyReceivedAt: at }, { country, stage: 3 });
  const data = ctx.countReplyHours([c('India', '2026-12-23T04:40:00Z'), c('United States', '2026-12-23T03:00:00Z'), c('Atlantida', '2026-12-23T03:00:00Z'), co('yoq', {}, { stage: 3 })]);
  assert.deepEqual([data.hours[10], data.hours[22], data.known, data.unknown], [1, 1, 2, 1]);
});
test('top yo\'nalishlar va belgilar', () => {
  const list = [co('a', { companyOpened: 'x', status: 'loi' }, { stage: 4, p: 'Granit' }), co('b', { meetings: [{ date: '2026-12-01', type: 'Navoiyga tashrif', result: 'interested' }] }, { stage: 4, p: 'Granit' }), co('c', {}, { stage: 1, p: 'Tuz' }), co('d', {}, { stage: 1, p: 'Tuz', isRejected: true })];
  const top = plain(ctx.rankDirections(list, c => c.p));
  assert.deepEqual([top.companyOpened, top.visitedNavoi, top.negative, top.landAllocated], [[{ name: 'Granit', count: 1 }], [{ name: 'Granit', count: 1 }], [{ name: 'Tuz', count: 1 }], []]);
  assert.deepEqual(plain(list.map(ctx.getCompanyStatus)), ['loi', 'meeting', 'new', 'not_interested']);
});
test('dublikat: nomi bir xil va davlati bir xil yoki noma\'lum', () => {
  const count = (...countries) => ctx.findDuplicateCompanies(countries.map((country, i) => co(i ? 'Acme' : 'Acme Ltd', {}, { country }))).length;
  assert.deepEqual([count('Turkey', 'Turkiya'), count('Turkey', ''), count('Turkey', 'India')], [1, 1, 0]);
});
