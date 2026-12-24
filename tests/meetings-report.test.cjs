const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ctx = vm.createContext({ console, document: { getElementById: () => null } });
for (const f of ['workspace-data.js', 'letter-check.js', 'meetings.js', 'monthly-report.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets/js', f), 'utf8'), ctx);
const co = (name, rec, extra = {}) => ({ key: name, name, stage: 4, country: 'Italy', contacts: [{ id: name, ...rec }], ...extra });
const meet = (date, extra = {}) => ({ id: date, date, time: '10:00', type: 'Zoom', result: '', ...extra });

test('oy jadvali dushanbadan boshlanadi va oyni to\'liq qamraydi', () => {
  const grid = ctx.buildMonthGrid(2026, 11);
  assert.equal(grid.length % 7, 0);
  assert.equal(grid[0].key, '2026-11-30');
  assert.equal(grid.filter(d => !d.isOutside).length, 31);
  assert.equal(ctx.buildMonthGrid(2027, 1).length, 28);
});
test('bugungi va natijasi yozilmagan uchrashuv ishlar ro\'yxatiga chiqadi', () => {
  const list = [co('a', { meetings: [meet('2026-12-23')] }), co('b', { meetings: [meet('2026-12-20')] }), co('c', { meetings: [meet('2026-12-25')] }), co('d', { meetings: [meet('2026-12-20', { result: 'interested' })] })];
  assert.deepEqual(Array.from(ctx.getMeetingTasks(list, new Date(2026, 11, 23)), t => t.company.name + ':' + t.note), ['b:Natijasi yo\'q', 'a:Bugun 10:00']);
});
test('band vaqt topiladi', () => {
  const list = [co('a', { meetings: [meet('2026-12-23')] })];
  assert.equal(ctx.findMeetingClash(list, '2026-12-23', '10:00').company.name, 'a');
  assert.equal(ctx.findMeetingClash(list, '2026-12-23', '11:00'), null);
});
test('oylik hisobot: xat, eslatma, javob, uchrashuv, kelishuv', () => {
  const noon = d => new Date(d + 'T12:00:00').toISOString();
  const r = ctx.buildMonthlyReport([
    co('a', { createdAt: noon('2026-12-02'), emailSentDate: '2026-12-05', sentBy: 'ali', activityLog: [{ action: 'email_sent', at: noon('2026-12-05'), detail: '' }, { action: 'email_sent', at: noon('2026-12-15'), detail: '' }], followUps: [{ at: noon('2026-12-15') }] }),
    co('b', { createdAt: noon('2026-07-02'), emailSentDate: '2026-11-05', replyReceivedAt: noon('2026-12-06'), activityLog: [{ action: 'status', at: noon('2026-12-20'), detail: 'Holat: Shartnoma' }], meetings: [meet('2026-12-10', { result: 'interested' }), meet('2026-12-11', { result: 'missed' }), meet('2027-01-04')] }),
    co('c', { pipelineStage: 'sent' }, { stage: 2 })
  ], '2026-12');
  assert.deepEqual([r.added, r.sent, r.replies.length, r.held.length, r.planned.length, r.deals.length, r.undated], [1, 2, 1, 1, 1, 1, 1]);
  assert.equal(r.sentBy.ali, 2);
  assert.equal(r.countries.Italy, 1);
  assert.equal(ctx.shiftMonth('2026-12', 1), '2027-01');
});
