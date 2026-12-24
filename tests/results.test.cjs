const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ctx = vm.createContext({ console, document: { getElementById: () => null } });
for (const f of ['workspace-data.js', 'letter-check.js', 'meetings.js', 'monthly-report.js', 'results.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets/js', f), 'utf8'), ctx);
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
