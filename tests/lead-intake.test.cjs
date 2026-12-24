const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const load = (extra = {}) => {
  const ctx = vm.createContext({
    console: { ...console, warn() {} }, URL, DB: { investorCompanies: [] }, renderInvestorCompanies() {}, getInvestorCompanyGroupKey: r => r.kompaniya,
    apolloCompanyKey: n => n.toLowerCase().replace(/\b(ltd|inc|co)\b\.?/g, '').trim(), safeParseJSON: JSON.parse,
    GEMINI_MODELS: ['oddiy'], GEMINI_MODELS_NEWEST: ['yangi', 'oldingi'], callGeminiModel: async () => { throw new Error('band'); }, ...extra
  });
  for (const f of ['workspace-data.js', 'letter-check.js', 'lead-intake.js', 'lead-search.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets/js', f), 'utf8'), ctx);
  return ctx;
};
const plain = v => JSON.parse(JSON.stringify(v));
const now = new Date('2026-12-24T08:00:00Z');

test('fayl qatori tozalanadi: ustun nomi, email, havola', () => {
  const [lead] = load().parseLeadRows([{ 'Company Name': ' Acme ', Email: 'mailto:Ann@Acme.com', Website: 'acme.com', emailSource: 'javascript:alert(1)', phone: 'null' }, { company: '' }]);
  assert.equal(lead.company, 'Acme');
  assert.equal(lead.email, 'ann@acme.com');
  assert.equal(lead.website, 'https://acme.com/');
  assert.equal(lead.emailSource, '');
  assert.equal(lead.phone, '');
});
test('noto\'g\'ri fayl tushunarli xato beradi', () => {
  assert.throws(() => load().parseLeadRows({ foo: 1 }), /leads/);
  assert.throws(() => load().parseLeadRows([{ city: 'X' }]), /kompaniya nomi/);
  assert.throws(() => load().parseLeadRows(Array(201).fill({ company: 'A' })), /200/);
});
test('takror: bazada bor, yangi kontakt va fayl ichidagi takror', () => {
  const ctx = load(), db = [{ kompaniya: 'Acme Ltd', davlat: 'Turkiya', website: 'http://www.acme.com', email: 'Old@acme.com' }];
  const leads = ctx.parseLeadRows([{ company: 'Acme', website: 'acme.com', email: 'old@acme.com' }, { company: 'Acme', website: 'acme.com', email: 'new@acme.com' }, { company: 'Acme', website: 'acme.com' },
    { company: 'Acme', website: 'other.com', email: 'a@other.com' }, { company: 'Beta', email: 'b@beta.com' }, { company: 'Beta', email: 'b@beta.com' }]);
  const items = ctx.matchLeads(leads, db);
  assert.deepEqual(plain(items.map(i => i.state)), ['known', 'contact', 'known', 'new', 'new', 'known']);
  const rec = ctx.buildLeadRecord(items[1], 'Claude Code', true, now);
  assert.equal(rec.kompaniya, 'Acme Ltd');
  assert.equal(rec.davlat, 'Turkiya');
});
test('manbasiz email bloklanadi, email o\'zgarsa yoki tasdiqlansa ochiladi', () => {
  const ctx = load(), item = ctx.matchLeads(ctx.parseLeadRows([{ company: 'Acme', email: 'a@acme.com' }]), [])[0];
  const rec = ctx.buildLeadRecord(item, 'Gemini', false, now);
  assert.equal(ctx.canMailRecord(rec), false);
  assert.equal(ctx.canMailRecord({ ...rec, email: 'b@acme.com' }), true);
  assert.equal(ctx.canMailRecord({ ...rec, unverifiedEmail: '' }), true);
  assert.equal(ctx.canMailRecord(ctx.buildLeadRecord(item, 'Claude Code', true, now)), true);
  assert.equal(ctx.canMailRecord({ email: 'eski@yozuv.uz' }), true);
});
test('fayldagi xatga rasmiy imzo qo\'yiladi va u tekshiruvdan o\'tadi', () => {
  const ctx = load(), lead = ctx.parseLeadRows([{ company: 'Acme', contactName: 'Ann Lee', email: 'a@acme.com', letterSubject: 'Offer', letterBody: 'Dear Ann Lee,\nNavoi has granite.\n\nBest regards,\nClaude' }]);
  const rec = ctx.buildLeadRecord(ctx.matchLeads(lead, [])[0], 'Claude Code', true, now);
  assert.ok(rec.aiLetterData.body.endsWith(ctx.LETTER_SIGNATURE));
  assert.doesNotMatch(rec.aiLetterData.body, /Claude/);
  assert.deepEqual(plain(ctx.checkLetter(rec.aiLetterData, rec.rahbar)), []);
});
test('sayt tekshiruvi: faqat sahifada ko\'ringan email ishonchli', () => {
  const ctx = load(), lead = { company: 'Acme', website: 'https://acme.com/', email: 'ceo@acme.com' }, check = (isOpened, emails) => ctx.applyLeadCheck(lead, { isOpened, emails });
  assert.equal(check(true, ['ceo@acme.com']).isTrusted, true);
  assert.equal(check(true, ['info@acme.com']).lead.email, 'info@acme.com');
  assert.equal(check(true, ['privacy@acme.com', 'ali@acme.com', 'sales@acme.com']).lead.email, 'sales@acme.com');
  assert.equal(check(true, ['privacy@acme.com']).isTrusted, false);
  assert.equal(check(true, ['x@agency.com']).isTrusted, false);
  assert.equal(check(true, []).isTrusted, false);
  assert.equal(check(false, []).isDoubtful, true);
});
const searchCtx = answers => load({
  geminiText: d => d.text,
  callGemini: async body => {
    const prompt = body.contents[0].parts[0].text, tool = Object.keys((body.tools || [{}])[0])[0] || 'bilim';
    if (tool !== 'url_context') { if (answers[tool] instanceof Error) throw answers[tool]; return { candidates: [{}], text: JSON.stringify({ leads: answers[tool] }) }; }
    if (prompt.includes('limit.com')) throw new Error('limit');
    assert.doesNotMatch(prompt, /@/, 'AI ga kutilgan email aytilmaydi');
    const isFake = prompt.includes('fake.com');
    return { candidates: [{ urlContextMetadata: { urlMetadata: [{ urlRetrievalStatus: 'URL_RETRIEVAL_STATUS_' + (isFake ? 'ERROR' : 'SUCCESS') }] } }], text: prompt.includes('good.com') ? '{"emails":["I@good.com"]}' : '{"emails":[]}' };
  }
});
const query = { product: 'granite', country: 'Turkey', goal: 'buyer', count: 5 };
const lead = domain => ({ company: domain, website: domain, email: 'i@' + domain });

test('qidiruv: o\'ylab topilgan, takror va bazadagi kompaniya chiqmaydi', async () => {
  const ctx = searchCtx({ bilim: [lead('fake.com'), lead('plain.com'), lead('limit.com'), lead('have.com')], google_search: [lead('good.com'), lead('plain.com'), lead('noemail.com')] });
  const { results, dropped } = await ctx.searchLeads(query, [{ kompaniya: 'Have', website: 'have.com', email: 'a@have.com', davlat: 'Turkey' }, { kompaniya: 'Eski', website: 'noemail.com', email: '' }, { kompaniya: 'Yaxshi', website: 'good.com', email: '' }], () => {});
  assert.deepEqual(plain(results.map(r => [r.lead.company, r.isTrusted])), [['good.com', true], ['plain.com', false]]);
  assert.equal(dropped, 2);
});
test('qidiruv: Google limiti tugasa ham ishlaydi, ikkalasi tugasa xato beradi', async () => {
  const one = await searchCtx({ bilim: [lead('good.com')], google_search: new Error('kvota') }).searchLeads(query, [], () => {});
  assert.equal(one.results.length, 1);
  await assert.rejects(searchCtx({ bilim: new Error('kvota'), google_search: new Error('kvota') }).searchLeads(query, [], () => {}), /kvota/);
});
test('begona katalog sahifasi tekshiruvga kirmaydi', () => {
  const pages = load().leadPages({ website: 'https://www.acme.com/', emailSource: 'https://katalog.com/acme' });
  assert.deepEqual(plain(pages), ['https://www.acme.com/', 'https://www.acme.com/contact', 'https://www.acme.com/contact-us']);
  assert.deepEqual(plain(load().leadPages({ website: '', emailSource: 'https://katalog.com/acme' })), []);
});
test('qidiruv: AI bo\'sh javob bersa, ro\'yxatsiz qayta so\'raydi', async () => {
  const ctx = load({ geminiText: d => d.text, callGemini: async b => {
    const p = b.contents[0].parts[0].text;
    if (p.includes('Open these pages')) return { candidates: [{ urlContextMetadata: { urlMetadata: [{ urlRetrievalStatus: 'URL_RETRIEVAL_STATUS_SUCCESS' }] } }], text: '{"emails":[]}' };
    return { candidates: [{}], text: JSON.stringify({ leads: p.includes('Skip these') ? [] : [lead('new.com')] }) };
  } });
  const { results } = await ctx.searchLeads(query, [{ kompaniya: 'Old', davlat: 'Turkey', website: 'old.com', email: 'a@old.com' }], () => {});
  assert.equal(results.length, 1);
});
test('eng yangi model oldin, band bo\'lsa keyingisi, hammasi band bo\'lsa oddiysi', async () => {
  const run = async busy => {
    const ctx = load({ geminiText: d => d.text, callGeminiModel: async m => { if (busy.includes(m)) throw new Error('band'); return { text: JSON.stringify({ leads: [lead(m + '.com')] }) }; },
      callGemini: async () => ({ candidates: [{}], text: JSON.stringify({ leads: [lead('oddiy.com')] }) }) });
    return (await ctx.askNewestModel('x')).model;
  };
  assert.equal(await run([]), 'yangi');
  assert.equal(await run(['yangi']), 'oldingi');
  assert.equal(await run(['yangi', 'oldingi']), 'oddiy');
});
test('band model ko\'pi bilan 3 marta so\'raladi, limit tugasa darrov to\'xtaydi', async () => {
  const run = async status => {
    let calls = 0;
    const ctx = vm.createContext({ window: { _apiKeys: { gemini: 'k' } }, AbortSignal, setTimeout: fn => fn(), fetch: async () => { calls++; return { ok: false, status, json: async () => ({ error: { message: 'xato' } }) }; } });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets/js/gemini.js'), 'utf8'), ctx);
    await assert.rejects(ctx.callGeminiModel('m', {}, 60000), /xato/);
    return calls;
  };
  assert.equal(await run(503), 3);
  assert.equal(await run(429), 1);
});
