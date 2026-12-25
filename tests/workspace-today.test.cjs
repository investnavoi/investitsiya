const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const NOW = new Date(2026, 11, 23, 15, 0);
const load = (extra = {}) => {
  const context = vm.createContext({ console, document: { getElementById: () => null }, ...extra });
  for (const file of ['workspace-data.js', 'letter-check.js', 'meetings.js', 'workspace-today.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets/js', file), 'utf8'), context);
  }
  return context;
};
const company = (key, stage, contact = {}, extra = {}) => {
  const rec = { id: key, email: key + '@example.test', ...contact };
  return { key, name: key, stage, score: 0, owner: '', isRejected: false, isLetterReady: false, contacts: [rec], main: rec, ...extra };
};
const sent = (date, extra = {}) => ({ emailSent: true, emailSentDate: date, ...extra });
const run = (companies, member = '') => Array.from(load().buildTodayTasks(companies, NOW, member), t => t.group + ':' + t.company.key);

test('tartib: javoblar, jim qolganlar, tayyor xatlar', () => {
  const list = [company('c', 1, {}, { isLetterReady: true }), company('b', 2, sent('2026-12-10')), company('a', 3)];
  assert.deepEqual(run(list), ['reply:a', 'followup:b', 'send:c']);
});
test('5 kun to\'lmaguncha eslatma chiqmaydi', () => {
  assert.deepEqual(run([company('x', 2, sent('2026-12-19')), company('y', 2, sent('2026-12-18'))]), ['followup:y']);
});
test('ikki eslatmadan keyin boshqa so\'ralmaydi, sanasi yo\'q xat ham', () => {
  assert.deepEqual(run([company('x', 2, sent('2026-12-01', { followUpCount: 2 })), company('y', 2, sent(''))]), []);
});
test('kompaniyaning boshqa kontaktiga yaqinda yozilgan bo\'lsa eslatilmaydi', () => {
  const c = company('x', 2, sent('2026-12-01'));
  c.contacts.push({ id: 2, email: 'b@example.test', ...sent('2026-12-22') });
  assert.deepEqual(run([c]), []);
});
test('boshqa xodimning va u band qilgan kompaniya chiqmaydi', () => {
  const list = [company('mine', 3, {}, { owner: 'ali' }), company('free', 3), company('other', 3, {}, { owner: 'vali' }), company('held', 3, { reservedBy: 'vali' })];
  assert.deepEqual(run(list, 'ali'), ['reply:mine', 'reply:free']);
});
test('kunlik xatlar soni bugun yuborilganiga qarab kamayadi', () => {
  const ready = Array.from({ length: 25 }, (_, i) => company('r' + i, 1, {}, { isLetterReady: true }));
  assert.equal(run(ready).length, 20);
  assert.equal(run([...ready, company('s', 2, sent('2026-12-23'))]).length, 19);
});
test('rejalashtirilgan xat va rad etgan kompaniya chiqmaydi', () => {
  assert.deepEqual(run([company('p', 1, { emailSchedule: { active: true } }, { isLetterReady: true }), company('n', 3, {}, { isRejected: true })]), []);
});
test('eslatma: rasmiy imzo qo\'yiladi, AI imzosi tashlanadi', async () => {
  let prompt = '';
  const ctx = load({ callOpenAI: async m => { prompt = m[1].content; return { content: 'Dear Ann,\nshort note.\n\nBest regards,\n[Name]' }; } });
  const out = await ctx.writeFollowUp({ kompaniya: 'X', aiLetterData: { subject: 'Hello', body: 'Dear Ann,\nlong text\n\nYours sincerely,\nE. Boss\ninfo@navoi.uz' } });
  assert.equal(out.subject, 'Re: Hello');
  assert.equal(out.body, 'Dear Ann,\nshort note.\n\nYours sincerely,\n' + ctx.LETTER_SIGNATURE);
  assert.ok(!prompt.includes('E. Boss'));
});
