const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const LOG = [];
const ctx = vm.createContext({
  addEventListener() {}, setTimeout() {}, setInterval() {},
  LEAD_STATUSES: ['new', 'email_sent', 'replied', 'meeting', 'loi', 'contract', 'not_interested'], WORK_PIPELINE_BY_STATUS: { replied: 'replied' },
  hasWorkEmail: r => !!r.email, getWorkContactStage: r => r.pipelineStage === 'sent' ? 2 : 1, getLeadStatus: r => r.status || (r.emailSent ? 'email_sent' : 'new'), logLeadActivity: (r, action, detail) => LOG.push(detail)
});
ctx.window = ctx;
vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets/js/mail-replies.js'), 'utf8'), ctx);

const reply = extra => Object.assign({ id: '<1>', from: 'ceo@acme.com', fromName: 'Ann', subject: 'Re: Navoi', at: '2026-12-10T08:00:00.000Z', text: 'Yes', files: [], isAuto: false, isSpam: false }, extra);

test('javob aniq manzilga, bo\'lmasa shu kompaniya domeniga yoziladi', () => {
  const records = [
    { id: 'eski', email: 'info@acme.com', emailSent: true, emailSentDate: '2026-12-01' }, { id: 'aniq', email: 'CEO@acme.com ', emailSent: true, emailSentDate: '2026-12-01' },
    { id: 'yangi', email: 'sales@acme.com', emailSent: true, emailSentDate: '2026-12-05' }, { id: 'yozilmagan', email: 'boss@beta.com' }];
  assert.equal(ctx.findReplyRecord(reply(), records).id, 'aniq');
  assert.equal(ctx.findReplyRecord(reply({ from: 'hr@acme.com' }), records).id, 'yangi');
  assert.equal(ctx.findReplyRecord(reply({ from: 'boss@beta.com' }), records), null);
  // Saytdan tashqarida yozilgan, qo'lda belgilangan
  assert.equal(ctx.findReplyRecord(reply({ from: 'boss@beta.com' }), [{ id: 'qolda', email: 'boss@beta.com', pipelineStage: 'sent' }]).id, 'qolda');
});

test('birinchi xatdan oldin kelgan xat javob hisoblanmaydi, qayta yuborilgani xalaqit bermaydi', () => {
  const late = [{ id: 'a', email: 'ceo@acme.com', emailSent: true, emailSentDate: '2026-12-20' }];
  assert.equal(ctx.findReplyRecord(reply(), late), null);
  late[0].activityLog = [{ action: 'email_sent', at: '2026-12-01T05:00:00.000Z' }];
  assert.equal(ctx.findReplyRecord(reply(), late).id, 'a');
});

test('javob holatni oldinga suradi, lekin orqaga qaytarmaydi', () => {
  const rec = { emailSent: true };
  ctx.applyMailReply(rec, reply());
  assert.deepEqual([rec.status, rec.pipelineStage, rec.emailReplied, rec.replyReceivedAt], ['replied', 'replied', true, '2026-12-10T08:00:00.000Z']);
  ctx.applyMailReply(rec, reply({ id: '<2>', at: '2026-12-12T08:00:00.000Z' }));
  assert.equal(rec.replyReceivedAt, '2026-12-10T08:00:00.000Z');
  assert.equal(rec.mailReplies.length, 2);
  for (const status of ['meeting', 'contract', 'not_interested']) {
    const later = { emailSent: true, status };
    ctx.applyMailReply(later, reply());
    assert.equal(later.status, status);
  }
});

test('avtomatik javob faqat saqlanadi', () => {
  const rec = { emailSent: true };
  ctx.applyMailReply(rec, reply({ isAuto: true }));
  assert.equal(rec.emailReplied, undefined);
  assert.equal(rec.status, undefined);
  assert.equal(rec.mailReplies[0].isAuto, true);
});
