const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const MESSAGE = { id: '<2@acme.com>', from: 'ann@acme.com', name: 'Ann Berg', subject: 'Re: Navoi', at: '2026-12-24T09:30:00.000Z', text: 'Yes\nWhen?', references: ['<1@investnavoi.uz>'] };

function load(sendMail) {
  const store = {}, notes = [];
  const ctx = vm.createContext({
    document: { addEventListener() {} }, LETTER_SIGNATURE: 'Shakhzod', MAX_STORED_REPLIES: 10, escHtml: s => s, sendMail, notes, store,
    localStorage: { getItem: k => store[k] || null, setItem(k, v) { store[k] = v; }, removeItem(k) { delete store[k]; } },
    getMailFiles: () => [{ name: 'a.pdf', base64: 'QQ==' }], clearMailFiles: k => notes.push('clear ' + k), mailFilesHtml: () => '',
    saveWorkRecord: async (rec, change) => { change(rec); return true; }, logLeadActivity: (r, a, d) => notes.push(d), toast: t => notes.push(t)
  });
  ['mail-answer', 'mail-assist'].forEach(f => vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets/js/' + f + '.js'), 'utf8'), ctx));
  return ctx;
}

test('javob suhbat davomi bo\'lib, investor xati takrori bilan tayyorlanadi', () => {
  const ctx = load();
  const answer = ctx.buildAnswer(MESSAGE, 'Monday works.\n');
  assert.deepEqual([answer.to, answer.subject, answer.inReplyTo, answer.references[0]], ['ann@acme.com', 'Re: Navoi', '<2@acme.com>', '<1@investnavoi.uz>']);
  assert.match(answer.text, /^Monday works\.\n\nOn 24 December 2026, Ann Berg <ann@acme\.com> wrote:\n> Yes\n> When\?$/);
  assert.equal(ctx.buildAnswer({ ...MESSAGE, subject: 'Hello' }, 'x').subject, 'Re: Hello');
});

test('javob oynasi oxirgi haqiqiy investor xatiga qo\'yiladi', () => {
  const ctx = load();
  assert.equal(ctx.findOpenMessage([{ id: 1, isMine: true }, { id: 2, isAuto: true }, { id: 3 }, { id: 4 }]).id, 3);
  assert.equal(ctx.findOpenMessage([{ id: 1, isMine: true }]), null);
});

test('yuborilgan javob suhbatga qo\'shiladi', async () => {
  let sent = null;
  const ctx = load(async mail => { sent = mail; return { id: '<3@investnavoi.uz>', from: 'sh@investnavoi.uz' }; });
  const rec = { mailReplies: [MESSAGE] };
  ctx.store['_answerDraft:<2@acme.com>'] = 'Monday';
  await ctx.sendInvestorAnswer(rec, MESSAGE, 'Monday');
  assert.equal(sent.files.length, 1);
  assert.deepEqual([rec.mailReplies[1].isMine, rec.mailReplies[1].id, rec.mailReplies[1].text, rec.mailReplies[1].files[0]], [true, '<3@investnavoi.uz>', 'Monday', 'a.pdf']);
  assert.equal(Object.keys(ctx.store).length, 0);
});

test('bo\'sh yoki o\'zgartirilmagan matn yuborilmaydi, xatoda qoralama qoladi', async () => {
  const ctx = load(async () => { throw new Error('server'); });
  const rec = { mailReplies: [MESSAGE] };
  await assert.rejects(ctx.sendInvestorAnswer(rec, MESSAGE, ' '), /matnini yozing/);
  await assert.rejects(ctx.sendInvestorAnswer(rec, MESSAGE, ctx.getAnswerTemplate(MESSAGE)), /matnini yozing/);
  ctx.store['_answerDraft:<2@acme.com>'] = 'Monday';
  await assert.rejects(ctx.sendInvestorAnswer(rec, MESSAGE, 'Monday'), /server/);
  assert.equal(rec.mailReplies.length, 1);
  assert.equal(ctx.store['_answerDraft:<2@acme.com>'], 'Monday');
});
