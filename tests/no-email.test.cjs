const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('emaili yo\'qlar yashiriladi, lekin bazada qoladi', () => {
  const recent = new Date(Date.now() - 5 * 86400000).toISOString();
  const all = [
    { id: 'bor', k: 'a', email: 'x@y.uz' }, { id: 'hamkasbi', k: 'a', email: '' }, { id: 'nuqta', k: 'b', email: '.' }, { id: 'eski', k: 'c', createdAt: '2026-01-01' },
    { id: 'yangi', k: 'd', createdAt: recent }, { id: 'javob', k: 'e', pipelineStage: 'replied' }
  ];
  const ctx = vm.createContext({ DB: { investorCompanies: all }, getInvestorCompanyGroupKey: r => r.k, renderInvestorCompanies() {} });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets/js/workspace-data.js'), 'utf8'), ctx);
  assert.deepEqual(Array.from(ctx.getActiveInvestorRecords(), r => r.id), ['bor', 'hamkasbi', 'yangi', 'javob']);
  assert.equal(all.length, 6);
  ctx.setNoEmailVisible(true);
  assert.equal(ctx.getActiveInvestorRecords().length, 6);
});
