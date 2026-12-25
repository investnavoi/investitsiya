/* ═══════════════════════════════════════
   FORUMLARNI YANGILASH — GitHub Actions ishga tushiradi (.github/workflows/update-forums.yml).
   scripts/forum-sources.txt dagi har forumning rasmiy saytini ochadi, kelgusi sana va ro'yxatdan o'tish havolasini o'qiydi.
   Sayt ochilmasa, avvalgi natija saqlanadi; sana topilmasa "e'lon qilinmagan" bo'lib qoladi.
   Ishlatish: node scripts/update-forums.cjs <natija.json> [avvalgi.json]
═══════════════════════════════════════ */
const fs = require('node:fs'), path = require('node:path');
const { isNotEvent, readJsonLd, findDates, findRegisterLink, findInnerPages } = require('./forum-page.cjs');

const SOURCES = path.join(__dirname, 'forum-sources.txt'), CHECKED = path.join(__dirname, 'forum-checked.txt');
const USER_AGENT = 'Mozilla/5.0 (compatible; NavoiForumCalendar/1.0)';
const PAGE_MS = 12000, PARALLEL = 28, INNER_PAGES = 4, MAX_HTML = 3e6, MIN_KEPT_SHARE = 0.7;
const FIELDS = ['id', 'name', 'country', 'city', 'sector', 'url', 'about', 'register'];
const NO_LINK = 'yoq'; // sahifadagi havola tadbirga tegishli emas

function parseSources(text) {
  return text.split(/\r?\n/).filter((line) => line.trim() && line[0] !== '#').map((line) => {
    const cells = line.split('|').map((cell) => cell.trim());
    if (cells.length < FIELDS.length - 1 || cells.length > FIELDS.length || !/^https?:\/\//.test(cells[5])) throw new Error('forum-sources.txt: ' + line.slice(0, 60));
    return Object.fromEntries(FIELDS.map((field, i) => [field, !cells[i] || cells[i] === '-' ? '' : cells[i]]));
  });
}

function parseChecked(text) {
  return new Map(text.split(/\r?\n/).filter((line) => line.trim() && line[0] !== '#').map((line) => {
    const [id, start, end, sourceUrl, mark] = line.split('|').map((cell) => cell.trim());
    if (!/^20\d\d-\d\d-\d\d$/.test(start) || !(end >= start) || !/^https?:/.test(sourceUrl)) throw new Error('forum-checked.txt: ' + line.slice(0, 60));
    return [id, { start, end, sourceUrl, isFixed: mark === 'aniq' }];
  }));
}

async function openPage(url) {
  const resp = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'text/html', 'Accept-Language': 'en,ru;q=0.6' }, signal: AbortSignal.timeout(PAGE_MS), redirect: 'follow' });
  if (!resp.ok) throw new Error('HTTP ' + resp.status);
  return { html: (await resp.text()).slice(0, MAX_HTML), url: resp.url };
}

/* Sahifa yo'q yoki bunday sayt yo'q. 403 o'lik emas: sayt dasturni o'tkazmaydi, odamga ochiladi */
async function isDeadLink(url) {
  try {
    const resp = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(PAGE_MS) });
    if (resp.body) resp.body.cancel().catch(() => {});
    return resp.status === 404 || resp.status === 410;
  } catch (e) { return Boolean(e.cause && e.cause.code === 'ENOTFOUND'); }
}
function dropLink(record) { return { ...record, registerUrl: '', registerKind: '' }; }

function readDate(page, today, name) {
  const structured = readJsonLd(page.html, today).sort((a, b) => a.start.localeCompare(b.start))[0];
  const written = findDates(page.html, today, name)[0];
  if (structured && (!written || written.start === structured.start || written.start === written.end)) return { ...structured, evidence: 'schema.org: ' + structured.name };
  return written ? { start: written.start, end: written.end, venue: structured && structured.start === written.start ? structured.venue : '', evidence: written.evidence } : null;
}

async function readForum(source, today) {
  const home = await openPage(source.url);
  let date = readDate(home, today, source.name), from = home;
  const year = () => Number((date ? date.start : today).slice(0, 4));
  let register = findRegisterLink(home.html, home.url, year());
  if (!date || !register) {
    const inner = await Promise.all(findInnerPages(home.html, home.url, INNER_PAGES).map((url) => openPage(url).catch(() => null)));
    for (const page of inner.filter(Boolean)) {
      const found = date ? null : readDate(page, today, source.name);
      if (found) { date = found; from = page; }
      register = register || findRegisterLink(page.html, page.url, year());
    }
  }
  return { date, from: from.url, register };
}

/* "Tashkent, Uzbekistan" — bino emas, shahar va davlat; ular alohida ko'rsatiladi */
const ENGLISH_COUNTRIES = new Intl.DisplayNames(['en'], { type: 'region' });
function isPlaceOnly(venue, country) {
  const parts = String(venue || '').split(',').map((part) => part.trim());
  return parts.length === 2 && parts[1] === ENGLISH_COUNTRIES.of(country);
}
/* Tartib: rasmiy sahifadagi sana → avval topilgan sana → qo'lda tekshirilgan sana → "e'lon qilinmagan" */
function buildRecord(source, result, before, checked, now) {
  const today = now.slice(0, 10), { register: fixed, ...info } = source;
  // Avval adashib olingan sana (taqdimot, ariza muddati) sahifada endi topilmasa, saqlanib qolmaydi
  if (!result.error && before && isNotEvent(before.evidence || '')) before = null;
  const kept = (checked && checked.isFixed ? [checked, before] : [before, checked]).find((x) => x && x.end >= today) || {};
  const isFixed = checked && checked.isFixed && checked.end >= today;
  const found = result.date && !isFixed ? { start: result.date.start, end: result.date.end, venue: isPlaceOnly(result.date.venue, source.country) ? '' : result.date.venue || '', sourceUrl: result.from, evidence: result.date.evidence.slice(0, 260), checkedAt: now }
    : { start: kept.start || '', end: kept.end || '', venue: kept.venue || '', sourceUrl: kept.sourceUrl || source.url, evidence: kept.evidence || '', checkedAt: (result.error && kept.checkedAt) || now };
  const link = fixed === NO_LINK ? null : fixed ? { url: fixed, kind: 'open' } : result.register || (kept.registerUrl ? { url: kept.registerUrl, kind: kept.registerKind } : null);
  return { ...info, ...found, registerUrl: link ? link.url : '', registerKind: link ? link.kind : '', ...(result.error ? { failed: result.error } : {}) };
}

async function updateForums(sources, before, checked, now) {
  const queue = sources.map((source, i) => [source, i]), out = [];
  const read = (source) => readForum(source, now.slice(0, 10));
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    while (queue.length) {
      const [source, i] = queue.shift();
      const result = await read(source).catch((e) => /HTTP 4/.test(e.message) ? Promise.reject(e) : read(source)).catch((e) => ({ error: String((e.cause && e.cause.code) || e.message).slice(0, 80) }));
      const record = buildRecord(source, result, before.get(source.id), checked.get(source.id), now);
      out[i] = record.registerUrl && await isDeadLink(record.registerUrl) ? dropLink(record) : record;
    }
  }));
  return out;
}

async function main() {
  const [target, previous] = process.argv.slice(2);
  if (!target) throw new Error('Natija fayli ko\'rsatilmagan');
  const old = previous && fs.existsSync(previous) ? JSON.parse(fs.readFileSync(previous, 'utf8')).forums : [];
  const only = process.env.FORUM_IDS ? process.env.FORUM_IDS.split(',') : null; // sinov uchun: bir nechtasini tekshirish
  const sources = parseSources(fs.readFileSync(SOURCES, 'utf8')).filter((s) => !only || only.includes(s.id));
  const now = new Date().toISOString(), forums = await updateForums(sources, new Map(old.map((f) => [f.id, f])), parseChecked(fs.readFileSync(CHECKED, 'utf8')), now);
  // Internet uzilsa yoki kod buzilsa, yaxshi ro'yxat ustiga chala ro'yxat yozilmaydi
  const today = now.slice(0, 10), before = old.filter((f) => f.start && f.end >= today).length;
  const dated = forums.filter((f) => f.start).length, failed = forums.filter((f) => f.failed);
  if (!only && dated < before * MIN_KEPT_SHARE) throw new Error('Sanali forumlar ' + before + ' tadan ' + dated + ' taga tushib ketdi, natija saqlanmadi');
  fs.writeFileSync(target, JSON.stringify({ updatedAt: now, forums }, null, 1) + '\n');
  console.log('Forumlar: ' + forums.length + ', sanasi bor: ' + dated + ', ro\'yxatdan o\'tish havolasi bor: ' + forums.filter((f) => f.start && f.registerUrl).length + ', sayti ochilmadi: ' + failed.length);
  failed.forEach((f) => console.log('  ' + f.id + ': ' + f.failed));
}

module.exports = { parseSources, parseChecked, buildRecord, readDate, readForum };
if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });
