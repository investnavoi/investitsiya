const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const MESSAGE = { id: '<2@acme.com>', from: 'ann@acme.com', name: 'Ann Berg', subject: 'Re: Navoi', at: '2026-12-24T09:30:00.000Z', text: 'Can we meet? Send the reserves data.' };

function load(answer) {
  const store = {}, calls = [], handlers = [];
  const ctx = vm.createContext({
    document: { addEventListener: (n, h) => handlers.push(h), querySelector: () => ctx.box }, box: null, window: { addEventListener() {} }, console: { error() {} }, store, calls, handlers,
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem(k, v) { store[k] = String(v); }, removeItem(k) { delete store[k]; } },
    escHtml: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'), mailFilesHtml: () => '', confirm: () => { calls.push('confirm'); return false; }, MAX_STORED_REPLIES: 10, OPENAI_MODEL_MINI: 'mini',
    isSaved: true, saveWorkRecord: async (rec, change) => { change(rec); return ctx.isSaved; }, DB: { investorCompanies: [] }
  });
  ['letter-check', 'openai', 'mail-answer', 'mail-assist'].forEach(f => vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets/js/' + f + '.js'), 'utf8'), ctx));
  ctx.OPENAI_MODEL_MINI = 'mini';
  ctx.callOpenAI = async (messages, options) => { calls.push({ messages, options }); return { content: typeof answer === 'string' ? answer : JSON.stringify(answer) }; };
  return ctx;
}

test('tarjima shu xatning yonida saqlanadi, boshqa xatlar o\'zgarmaydi', async () => {
  const ctx = load({ lang: 'EN', uz: ' Uchrashsak bo\'ladimi? ' }), rec = { mailReplies: [{ id: 'x', text: 'a' }, MESSAGE] };
  await ctx.translateInvestorReply(rec, MESSAGE);
  assert.deepEqual([rec.mailReplies[1].uz, rec.mailReplies[1].lang, rec.mailReplies[0].uz], ['Uchrashsak bo\'ladimi?', 'en', undefined]);
  assert.equal(MESSAGE.uz, undefined);
  assert.equal(ctx.calls[0].options.model, 'mini');
});

test('bo\'sh yoki o\'qib bo\'lmaydigan tarjima xato beradi, o\'zbekcha xat tarjima qilinmaydi', async () => {
  await assert.rejects(load({ lang: 'en', uz: '' }).translateMail(MESSAGE), /tarjima qaytarmadi/);
  await assert.rejects(load('salom').translateMail(MESSAGE));
  assert.equal((await load({ lang: 'uz', uz: '' }).translateMail(MESSAGE)).lang, 'uz');
});

test('bitta tarjima bo\'lmasa, qolganlari davom etadi', async () => {
  const ctx = load({ lang: 'en', uz: 'Tarjima' });
  ctx.DB.investorCompanies = [{ mailReplies: [{ id: 'a', text: '' }] }, { mailReplies: [{ id: 'b', text: 'Hi' }] }];
  await ctx.translateNewReplies(['a', 'yo\'q', 'b']);
  assert.equal(ctx.DB.investorCompanies[1].mailReplies[0].uz, 'Tarjima');
});

test('tarjima ko\'rinishi xavfsiz, o\'z xatimiz va o\'zbekcha xatda chiqmaydi', () => {
  const ctx = load();
  assert.match(ctx.translationHtml({ ...MESSAGE, uz: '<img src=x>' }), /&lt;img/);
  assert.match(ctx.translationHtml(MESSAGE), /data-translate="&lt;2@acme/);
  assert.equal(ctx.translationHtml({ ...MESSAGE, isMine: true }) + ctx.translationHtml({ ...MESSAGE, lang: 'uz', uz: '' }), '');
});

test('qoralama bizning imzo bilan tayyorlanadi, yozishmada yo\'q son ogohlantiriladi', async () => {
  const ctx = load({ lang: 'en', body: 'Dear Ann,\n\nMonday at 10:00 works. We have 36 deposits.\n\nBest regards,\nSomeone Else', uz: 'Dushanba 10:00 mos.', todo: ['Zaxira ma\'lumotini toping', 5] });
  ctx.store['_answerNote:' + MESSAGE.id] = 'dushanba soat 10 ga roziman';
  await ctx.draftInvestorAnswer({ mailReplies: [MESSAGE] }, MESSAGE);
  const text = ctx.store['_answerDraft:' + MESSAGE.id], ai = JSON.parse(ctx.store['_answerAi:' + MESSAGE.id]);
  assert.ok(text.endsWith('Best regards,\n' + ctx.LETTER_SIGNATURE) && !text.includes('Someone Else'));
  assert.equal(ai.todo.length, 2);
  assert.match(ai.todo[1], /tekshiring: 36$/);
  assert.equal(JSON.parse(ctx.calls[0].messages[1].content).officerNote, 'dushanba soat 10 ga roziman');
});

test('soat yozilishi notanish son hisoblanmaydi', () => {
  const ctx = load();
  assert.equal(ctx.findUnknownNumbers({ text: '15:00, 1.200 t' }, 'saat 15.00, 15 and 9:30').join(), '9,30');
});

test('AI\'ga faqat shu xatgacha bo\'lgan yozishma beriladi, avtomatik javoblarsiz', () => {
  const ctx = load();
  const material = ctx.buildAnswerMaterial({ kompaniya: 'Acme', aiLetterData: { body: 'Dear Ann,\nHello\n\nBest regards,\nX' }, mailReplies: [
    { at: '2026-12-20', text: 'ooo', isAuto: true }, { at: '2026-12-21', text: 'ours', isMine: true }, MESSAGE, { at: '2026-12-25', text: 'later' }] }, MESSAGE, '');
  assert.equal(material.conversation.map(m => m.from).join(), 'our office,investor');
  assert.equal(material.ourFirstLetter, 'Dear Ann,\nHello');
});

test('odam yozgan matn so\'ramasdan almashtirilmaydi', () => {
  const ctx = load();
  assert.equal(ctx.canReplaceAnswer(MESSAGE, ctx.getAnswerTemplate(MESSAGE)), true);
  ctx.store['_answerAi:' + MESSAGE.id] = JSON.stringify({ text: 'AI matni', uz: 'x', todo: [] });
  assert.equal(ctx.canReplaceAnswer(MESSAGE, 'AI matni'), true);
  assert.equal(ctx.calls.length, 0);
  assert.equal(ctx.canReplaceAnswer(MESSAGE, 'O\'zim yozdim'), false);
  assert.equal(ctx.calls[0], 'confirm');
});

test('javob matni o\'zgarsa, eskirgan o\'zbekchasi yashiriladi', () => {
  const ctx = load();
  ctx.store['_answerAi:' + MESSAGE.id] = JSON.stringify({ text: 'AI', uz: 'ma\'nosi', todo: [] });
  assert.doesNotMatch(ctx.answerMeaningHtml(MESSAGE, 'AI'), /hidden/);
  assert.match(ctx.answerMeaningHtml(MESSAGE, 'AI!'), /data-answeruz hidden/);
  ctx.box = { hidden: false };
  ctx.handlers.forEach(h => h({ target: { dataset: { answertext: MESSAGE.id }, value: 'AI!' } }));
  assert.equal(ctx.box.hidden, true);
});
