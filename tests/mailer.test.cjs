const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function load(fetchStub, user = { getIdToken: async () => 'tok' }) {
  const ctx = vm.createContext({ fetch: fetchStub, AbortSignal, _fbAuth: { currentUser: user } });
  ctx.window = ctx;
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets/js/mailer.js'), 'utf8'), ctx);
  return ctx;
}
const reply = (status, body) => async () => ({ ok: status < 400, status, json: async () => body });
const MAIL = { to: 'a@b.com', subject: '', text: 'Salom' };

test('xat token va mavzu bilan serverga ketadi', async () => {
  let sent = null;
  const ctx = load(async (url, options) => { sent = JSON.parse(options.body); return reply(200, { ok: true, from: 'm@x.uz' })(); });
  assert.equal((await ctx.sendMail(MAIL)).from, 'm@x.uz');
  assert.equal(sent.token, 'tok');
  assert.equal(sent.subject, ctx.MAIL_DEFAULT_SUBJECT);
  assert.equal(sent.fromName, ctx.MAIL_SENDER_NAME);
});

test('server rad etsa xat yuborildi deb hisoblanmaydi', async () => {
  await assert.rejects(load(reply(400, { ok: false, error: 'Email manzil noto\'g\'ri' })).sendMail(MAIL), e => /noto'g'ri/.test(e.message) && !e.isFatal);
  await assert.rejects(load(reply(200, {})).sendMail(MAIL));
  await assert.rejects(load(reply(503, { ok: false, error: 'parol' })).sendMail(MAIL), e => e.isFatal);
});

test('aloqa uzilsa "Yuborilganlar"ni tekshirish aytiladi', async () => {
  await assert.rejects(load(async () => { throw new TypeError('Failed to fetch'); }).sendMail(MAIL), /Yuborilganlar/);
});

test('saytga kirilmagan bo\'lsa xat ketmaydi', async () => {
  await assert.rejects(load(reply(200, { ok: true }), null).sendMail(MAIL), e => e.isFatal);
});
