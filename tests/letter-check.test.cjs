const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const load = (extra = {}) => {
  const ctx = vm.createContext({ console, CORPORATE_INCOME_TAX_RATES: { Spain: { value: 25 }, Hungary: { value: 9 } }, ...extra });
  for (const f of ['workspace-data.js', 'letter-check.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets/js', f), 'utf8'), ctx);
  return ctx;
};
const SIGN = '\n\nYours sincerely,\n' + load().LETTER_SIGNATURE;
const letter = (text, extra = {}) => ({ lang: 'en', subject: 'Offer', body: 'Dear Ann Lee,\n' + text + SIGN, ...extra });
const ids = (l, name = 'Ann Lee') => Array.from(load().checkLetter(l, name), i => i.id);

test('to\'g\'ri xatda xato topilmaydi', () => {
  assert.deepEqual(ids(letter('Industrial output is 31.8% of GDP. The FEZ offers a 3-year profit tax holiday. Corporate income tax rate is 15% versus 25% in Spain.')), []);
});
test('soliq xatosi: of GDP, tax burden va 12%', () => {
  for (const t of ['The tax burden is 40% lower (12% vs. 20.5% of GDP).', 'Taxes are 12.0% vs 25.8% of GDP.', 'Corporate income tax is 12%.']) assert.deepEqual(ids(letter(t)), ['tax'], t);
});
test('QQS 12% xato emas', () => assert.deepEqual(ids(letter('The tax on turnover (VAT) is 12%.')), []));
test('begona aloqa, o\'zbekcha nom, belgilar o\'zi tuzatiladi', () => {
  const bad = { lang: 'en', subject: '**Offer** Xitoy', body: '[Date: October 26, 2024]\nDear Ann Lee,\nMarkets: Rossiya, Qirg\'iziston, O’zbekiston.\n\nYours sincerely,\n[email: investment@navoi.gov.uz]\n[tel: +998 79 221 22 22]' };
  assert.deepEqual(ids(bad), ['uzbek', 'signature', 'markdown', 'date']);
  const fixed = load().autoFixLetter(bad);
  assert.deepEqual(ids(fixed), []);
  assert.equal(fixed.subject, 'Offer China');
  assert.match(fixed.body, /^Dear Ann Lee,\nMarkets: Russia, Kyrgyzstan, Uzbekistan\./);
  assert.ok(fixed.body.endsWith('Uzbekistan.' + SIGN));
});
test('boshqa rahbar nomidan yozilgan xat siznikiga o\'tadi', () => {
  for (const end of ['Warm regards,\nE. I. Gafforov\nDeputy Khokim of Navoi Region', 'Yours sincerely,\nE. I. Gafforov\ninfo@navoi.uz · +998 79 229 62 23']) {
    const old = { lang: 'en', subject: 'Offer', body: 'Dear Ann Lee,\nI write in my capacity as Head of the Department of Investment of Navoi Region. Call +998 79 221 22 22.\n\n' + end };
    assert.deepEqual(ids(old), ['signature', 'contact', 'signer']);
    const fixed = load().autoFixLetter(old);
    assert.deepEqual(ids(fixed), []);
    assert.match(fixed.body, /I write on behalf of the Department of Investment of Navoi Region\. Call \+998 88 890 1110\./);
    assert.doesNotMatch(fixed.body, /Gafforov|Khokim|navoi\.uz ·/);
    assert.equal(load().autoFixLetter(fixed).body, fixed.body);
  }
});
test('to\'ldirilmagan joy va boshqa odamga salom', () => {
  assert.deepEqual(ids(letter('See [Surname].')), ['blank']);
  assert.deepEqual(ids(letter('Hi.'), 'Müller Hans'), ['greeting']);
  assert.deepEqual(ids({ ...letter('Hi.'), body: 'Dear Mr. Muller,\nHi.' + SIGN }, 'Hans Müller'), []);
});
test('qisqa familiya xato emas, yashirilgan ism tuzatiladi', () => {
  assert.deepEqual(ids({ ...letter(''), body: 'Dear Mr. Wu,\nHi.' + SIGN }, 'Vincent Wu'), []);
  const masked = { ...letter(''), body: 'Dear Mr. Pa***y,\nHi.' + SIGN };
  assert.deepEqual(ids(masked, 'Ashok Pa***y'), ['masked']);
  assert.match(load().autoFixLetter(masked).body, /^Dear Sir or Madam,\nHi\./);
});
test('AI o\'ylab topgan raqam qabul qilinmaydi, asl matn saqlanadi', async () => {
  const src = letter('The tax burden is 52% lower (12% vs 25% of GDP).', { analysis: { country: { display: 'Spain' } } });
  const good = load({ callOpenAI: async () => ({ content: letter('Corporate income tax rate is 15% versus 25% in Spain, 40% lower.').body }) });
  const out = await good.fixLetter({ aiLetterData: src, rahbar: 'Ann Lee' });
  assert.equal(good.checkLetter(out, 'Ann Lee').length, 0);
  assert.equal(out.original.body, src.body);
  const bad = load({ callOpenAI: async () => ({ content: letter('Corporate income tax rate is 15%, saving $77,000 every year for you.').body }) });
  await assert.rejects(() => bad.fixLetter({ aiLetterData: src, rahbar: 'Ann Lee' }), /yangi raqam/);
});
test('solig\'i past davlat bilan taqqoslanmaydi', () => {
  assert.equal(load().getCountryTax({ analysis: { country: { display: 'Hungary' } } }), null);
});
