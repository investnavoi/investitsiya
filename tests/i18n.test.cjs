const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
function makeTranslator(dictionary) {
  const ctx = vm.createContext({ window: { confirm() {}, alert() {}, prompt() {} }, localStorage: { removeItem() {} }, WeakMap });
  vm.runInContext(read('assets/js/i18n.js'), ctx);
  return ctx.createTranslator(dictionary);
}

test('aniq matn, o\'zgaruvchi joyli matn va ichidagi matn tarjima qilinadi', () => {
  const tr = makeTranslator({ 'Yangi': 'Новый', '{0} ta xat': 'Писем: {0}', '{0} dan {1} gacha': 'до {1} от {0}', 'Holat: {0}': 'Статус: {0}', '{0} ta': '{0} шт.' });
  assert.equal(tr('  Yangi\n '), 'Новый');
  assert.equal(tr('127 ta xat'), 'Писем: 127');
  assert.equal(tr('5 dan 9 gacha'), 'до 9 от 5');
  assert.equal(tr('Holat: Yangi'), 'Статус: Новый');
  assert.equal(tr('1 200 ta'), '1 200 шт.');
});

test('kompaniya nomi va notanish matn o\'zgarmaydi', () => {
  const tr = makeTranslator({ '{0} ta': '{0} шт.', 'Yangi': 'Новый' });
  ['Marmi Verona', 'Acme ta', '123', '—', ''].forEach(t => assert.equal(tr(t), null));
});

test('belgi va vergulli ro\'yxat ichidagi ma\'lum so\'zlar tarjima qilinadi', () => {
  const tr = makeTranslator({ 'Italiya': 'Италия', 'Batafsil': 'Подробнее', 'Granit, xom': 'Гранит необработанный' });
  assert.equal(tr('▸ Batafsil:'), '▸ Подробнее:');
  assert.equal(tr('Italiya, Marble slabs'), 'Италия, Marble slabs');
  assert.equal(tr('Italiya, Granite, Crude - Granit, xom'), 'Италия, Granite, Crude - Гранит необработанный');
});

test('ikki gap alohida tarjima qilinadi, bittasi notanish bo\'lsa, umumiy qolip olinadi', () => {
  const tr = makeTranslator({ 'Xat yo\'q.': 'Писем нет.', 'Tayyor: {0} ta.': 'Готово: {0}.', '{0} Tayyor: {1} ta.': 'Готово: {1}. {0}' });
  assert.equal(tr('Xat yo\'q. Tayyor: 7 ta.'), 'Писем нет. Готово: 7.');
  assert.equal(tr('Acme. Tayyor: 7 ta.'), 'Готово: 7. Acme.');
});

test('eng aniq qolip tanlanadi', () => {
  const tr = makeTranslator({ '{0} ta xat': 'A{0}', '{0} ta xat yuborildi': 'B{0}' });
  assert.equal(tr('3 ta xat yuborildi'), 'B3');
});

for (const lang of ['ru', 'en']) {
  const dictionary = JSON.parse(read('assets/i18n/' + lang + '.json'));
  test(lang + ' lug\'ati: o\'zgaruvchi joylar mos, bo\'sh yoki HTML tarjima yo\'q', () => {
    const holes = s => (s.match(/\{\d+\}/g) || []).sort().join();
    for (const [source, target] of Object.entries(dictionary)) {
      assert.ok(target.trim(), source);
      assert.equal(holes(target), holes(source), source);
      assert.doesNotMatch(target, /<[a-z/]/i, source);
    }
  });
  test(lang + ' lug\'atida asosiy matnlar bor', () => {
    const tr = makeTranslator(dictionary);
    ['Bugungi ishlar', 'Xat yuborish kerak', 'Javob kutilmoqda', 'Tasdiqlash va keyingisi', 'Navbatda 3 ta xat', 'Investor javoblari', 'Germaniya', 'Kunlik chegara:', 'Butun bazadan qidirish'].forEach(t => assert.ok(tr(t), t));
  });
}
