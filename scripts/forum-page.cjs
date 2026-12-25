/* Forumning rasmiy sahifasidan sana va ro'yxatdan o'tish havolasini o'qish.
   Sana faqat sahifada yozilgan bo'lsa olinadi va o'sha joydan parcha (evidence) saqlanadi; topilmasa null, taxmin yo'q. */
const DAY_MS = 86400000;
const MAX_DAYS = 31;          // Canton fair kabi bosqichli ko'rgazmalar ham sig'adi
const NEAR_CHARS = 90;
const HORIZON_MS = 800 * DAY_MS; // ikki yildan uzoq sana odatda tadbirga tegishli emas

const MONTH_WORDS = [
  'jan|january|januar|janvier|enero|janeiro|gennaio|января|январь|янв|ocak|yanvar',
  'feb|february|februari|februar|février|fevrier|febrero|fevereiro|febbraio|февраля|февраль|фев|şubat|subat|fevral',
  'mar|march|märz|maerz|mars|marzo|março|marco|марта|март|mart',
  'apr|april|avril|abril|aprile|апреля|апрель|апр|nisan|aprel',
  'may|mai|mayo|maio|maggio|мая|май|mayıs|mayis',
  'jun|june|juni|juin|junio|junho|giugno|июня|июнь|haziran|iyun',
  'jul|july|juli|juillet|julio|julho|luglio|июля|июль|temmuz|iyul',
  'aug|august|août|aout|agosto|августа|август|авг|ağustos|agustos|avgust',
  'sep|sept|september|septembre|septiembre|setembro|settembre|сентября|сентябрь|сен|eylül|eylul|sentabr|sentyabr',
  'oct|october|okt|oktober|octobre|octubre|outubro|ottobre|октября|октябрь|окт|ekim|oktabr|oktyabr',
  'nov|november|novembre|noviembre|novembro|ноября|ноябрь|ноя|kasım|kasim|noyabr',
  'dec|december|dez|dezember|décembre|decembre|diciembre|dezembro|dicembre|декабря|декабрь|дек|aralık|aralik|dekabr'
];
const MONTHS = new Map(MONTH_WORDS.flatMap((words, i) => words.split('|').map((w) => [w, i + 1])));
const M = '(' + [...MONTHS.keys()].sort((a, b) => b.length - a.length).join('|') + ')\\.?';
const DASH = '\\s*(?:-|–|—|−|‑|~|•|→|\\||to|bis|au|al|a|until|through|thru|and|&|по|до|и|dan|ve|ile)\\s*';
const D = '(\\d{1,2})(?:st|nd|rd|th|er|\\.|º|-го)?', DE = '(?:\\s+(?:de|of|di))?', Y = ',?\\s*(?:of |de |del )?(20\\d\\d)';
const WEEKDAY = '(?:[\\p{L}]{2,12}\\.?,?\\s+)?';
const rx = (s) => new RegExp('(?<![\\p{L}\\d])' + s + '(?!\\d)', 'giu');
const day = (y, m, d) => (m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate() ? y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0') : null);
const month = (w) => MONTHS.get(w.toLowerCase());
/* [namuna, guruhlardan [boshi, oxiri] chiqaruvchi, og'irligi] — oraliq sana bitta kundan ishonchliroq */
const PATTERNS = [
  [rx(D + '\\s*' + DE + '\\s*' + M + Y + DASH + WEEKDAY + D + '\\s*' + DE + '\\s*' + M + Y), (g) => [day(+g[3], month(g[2]), +g[1]), day(+g[6], month(g[5]), +g[4])], 3],
  [rx(D + '\\s*' + DE + '\\s*' + M + DASH + WEEKDAY + D + '\\s*' + DE + '\\s*' + M + Y), (g) => [day(+g[5], month(g[2]), +g[1]), day(+g[5], month(g[4]), +g[3])], 3],
  [rx(M + '\\s*' + D + Y + DASH + WEEKDAY + M + '\\s*' + D + Y), (g) => [day(+g[3], month(g[1]), +g[2]), day(+g[6], month(g[4]), +g[5])], 3],
  [rx(M + '\\s*' + D + DASH + WEEKDAY + M + '\\s*' + D + Y), (g) => [day(+g[5], month(g[1]), +g[2]), day(+g[5], month(g[3]), +g[4])], 3],
  [rx(D + DASH + D + DASH + D + '\\s*' + DE + '\\s*' + M + Y), (g) => [day(+g[5], month(g[4]), +g[1]), day(+g[5], month(g[4]), +g[3])], 5], // "15 - 16 - 17 June 2027"
  [rx(D + DASH + WEEKDAY + D + '\\s*' + DE + '\\s*' + M + Y), (g) => [day(+g[4], month(g[3]), +g[1]), day(+g[4], month(g[3]), +g[2])], 3],
  [rx(M + '\\s*' + D + DASH + WEEKDAY + D + Y), (g) => [day(+g[4], month(g[1]), +g[2]), day(+g[4], month(g[1]), +g[3])], 3],
  [rx('(20\\d\\d)[,:]?\\s*' + M + '\\s*' + D + DASH + D), (g) => [day(+g[1], month(g[2]), +g[3]), day(+g[1], month(g[2]), +g[4])], 3],
  [rx('(20\\d\\d)[,:]?\\s*' + D + DASH + D + '\\s*' + M), (g) => [day(+g[1], month(g[4]), +g[2]), day(+g[1], month(g[4]), +g[3])], 3],
  // Faqat nuqta bilan: 04/05/2027 qaysi biri oy ekani davlatga qarab farq qiladi
  [rx('(\\d{1,2})\\.(\\d{1,2})\\.?' + DASH + '(\\d{1,2})\\.(\\d{1,2})\\.(20\\d\\d)'), (g) => [day(+g[5], +g[2], +g[1]), day(+g[5], +g[4], +g[3])], 3],
  [rx('(\\d{1,2})\\.?' + DASH + '(\\d{1,2})\\.\\s?(\\d{1,2})\\.\\s?(20\\d\\d)'), (g) => [day(+g[4], +g[3], +g[1]), day(+g[4], +g[3], +g[2])], 3],
  [rx('(20\\d\\d)\\s*年\\s*(\\d{1,2})\\s*月\\s*(\\d{1,2})\\s*日?\\s*(?:-|–|—|至|~|～)\\s*(?:(\\d{1,2})\\s*月)?\\s*(\\d{1,2})'), (g) => [day(+g[1], +g[2], +g[3]), day(+g[1], +(g[4] || g[2]), +g[5])], 3],
  [rx(D + '\\s*' + DE + '\\s*' + M + Y), (g) => [day(+g[3], month(g[2]), +g[1]), day(+g[3], month(g[2]), +g[1])], 1],
  [rx(M + '\\s*' + D + Y), (g) => [day(+g[3], month(g[1]), +g[2]), day(+g[3], month(g[1]), +g[2])], 1]
];
const NOT_EVENT = /deadline|early.?bird|until|submi|last date|closes|call for|updated|published|posted|©|copyright|privacy|newsletter|application|award|period|global launch|срок|дедлайн|опубликован|before|by the/i;
const NOT_EVENT_AFTER = /unavailable|closed|maintenance|deadline/i;
const CROWDED = 4; // sahifada shuncha har xil sana bo'lsa, u bitta tadbir sahifasi emas, taqvim

const ENTITIES = { amp: '&', nbsp: ' ', ndash: '–', mdash: '—', quot: '"', apos: '\'', '#39': '\'', '#8211': '–', '#8212': '—', '#160': ' ', '#038': '&', lt: '<', gt: '>' };
const decode = (s) => s.replace(/&(#?\w{2,8});/g, (all, name) => ENTITIES[name] ?? (/^#\d+$/.test(name) ? String.fromCodePoint(Number(name.slice(1))) : /^#x[\da-f]+$/i.test(name) ? String.fromCodePoint(parseInt(name.slice(2), 16)) : all));
function toText(html) {
  return decode(html.replace(/<(script|style|svg|noscript)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function readJsonLd(html, today) {
  const found = [];
  for (const block of html.matchAll(/<script[^>]*ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let data;
    try { data = JSON.parse(block[1].trim()); } catch { continue; }
    (function walk(node) {
      if (!node || typeof node !== 'object') return;
      const start = String(node.startDate || '').slice(0, 10), end = String(node.endDate || node.startDate || '').slice(0, 10);
      if (/Event|Exhibition|Festival/.test(String(node['@type'])) && /^20\d\d-\d\d-\d\d$/.test(start) && end >= today) {
        found.push({ start, end, name: decode(String(node.name || '')), venue: typeof node.location === 'object' && node.location ? decode(String(node.location.name || '')) : '' });
      }
      Object.values(node).forEach(walk);
    })(data);
  }
  return found;
}

/* Bitta tadbirli sahifada ko'p takrorlangan va tepada turgan oraliq — tadbir sanasi */
function findDates(html, today, name) {
  // "GreenTech Amsterdam: issiqxona" → "greentech amsterdam"
  const phrase = String(name || '').split(/[:(–,]/)[0].trim().toLowerCase();
  const text = toText(html), title = decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
  const metas = [...html.matchAll(/<meta[^>]+content=["']([^"']{8,400})["']/gi)].map((m) => decode(m[1])).join(' . ');
  const scores = new Map();
  [[title, 5], [metas, 4], [text, 1]].forEach(([source, boost]) => PATTERNS.forEach(([pattern, build, weight]) => {
    for (const match of source.matchAll(pattern)) {
      const [start, end] = build(match);
      if (!start || !end || end < start || end < today || Date.parse(start) - Date.parse(today) > HORIZON_MS || (Date.parse(end) - Date.parse(start)) / DAY_MS >= MAX_DAYS) continue;
      const before = source.slice(Math.max(0, match.index - 45), match.index);
      const after = source.slice(match.index + match[0].length, match.index + match[0].length + 70);
      if (NOT_EVENT.test(before) || NOT_EVENT_AFTER.test(after)) continue;
      const isNamed = phrase && source.slice(Math.max(0, match.index - NEAR_CHARS), match.index + match[0].length + 40).toLowerCase().includes(phrase);
      const key = start + '|' + end, old = scores.get(key) || { start, end, score: 0, evidence: '', isSure: false };
      old.isSure = old.isSure || isNamed || source !== text;
      old.score += weight * boost + (isNamed ? 6 : 0) + (source === text ? 2 * (1 - match.index / Math.max(text.length, 1)) : 0);
      if (!old.evidence) old.evidence = source.slice(Math.max(0, match.index - NEAR_CHARS), match.index + match[0].length + 30).trim();
      scores.set(key, old);
    }
  }));
  // "5-9 aprel" ichidagi "9 aprel" alohida sana emas
  const list = [...scores.values()], ranges = list.filter((x) => x.start !== x.end);
  const kept = list.filter((x) => x.start !== x.end || !ranges.some((r) => x.start >= r.start && x.end <= r.end));
  const isCalendar = new Set(kept.map((x) => x.start)).size >= CROWDED;
  return kept.filter((x) => !isCalendar || x.isSure).sort((a, b) => b.score - a.score || a.start.localeCompare(b.start));
}

const REGISTER_WORDS = [
  [/visitor[- ]?registration|register (?:now|here|to attend|to visit|your)|get (?:your )?(?:free )?(?:ticket|badge|pass)|buy tickets?|book (?:your )?(?:ticket|pass)|attendee registration|online registration|зарегистрироваться|регистрация (?:посетител|участник)|получить билет|ticket kaufen|inscr[ií]b|s'inscrire|badge visiteur|online bilet|ziyaretçi kay/i, 5],
  [/\bregist(?:er|ration|rieren)\b|\btickets?\b|регистрац|билет|\binscri|\bkayıt\b|\bbilet\b|registrati|biglietti|ro.yxatdan/i, 4],
  [/register (?:your )?interest|pre-?regist|apply|delegate|attend|become a visitor|стать (?:участник|посетител)|принять участие|报名|注册|登记/i, 3],
  [/exhibit|book (?:a )?stand|become an exhibitor|забронировать стенд|экспонент|\bvisit\b|посетить/i, 1]
];
const NOT_REGISTER = /newsletter|press|media|login|signin|privacy|terms|\/news\/|rules|award|speak|sponsor|contact|who-?attend|eligib|ministerial|exhibitor|aussteller|stand-?(?:reserv|regist)|book.?a.?stand|delegations?\b|lead-gen|grande-scene/i;
const SOCIAL = /facebook|instagram|linkedin|twitter|(?:^|\.)x\.com|youtube|t\.me|vk\.com|google\.|bit\.ly|\.pdf$/i;
function findRegisterLink(html, pageUrl, eventYear) {
  let best = null;
  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = decode((m[1].match(/href\s*=\s*["']([^"']+)["']/i) || [])[1] || '').trim(), label = toText(m[2] + ' ' + ((m[1].match(/(?:title|aria-label)=["']([^"']+)/i) || [])[1] || '')).slice(0, 120);
    if (!href || /^(#|mailto:|tel:|javascript:)/i.test(href)) continue;
    let url;
    try { url = new URL(href, pageUrl); } catch { continue; }
    const address = url.host + url.pathname + url.search, years = address.match(/20[12]\d/g) || [];
    // O'tgan yilgi ro'yxatdan o'tish sahifasi foyda bermaydi
    if (eventYear && years.length && !years.some((y) => Number(y) >= eventYear)) continue;
    if (!/^https?:$/.test(url.protocol) || SOCIAL.test(url.host + url.pathname) || NOT_REGISTER.test(url.pathname + url.search + ' ' + label)) continue;
    const inLabel = REGISTER_WORDS.find(([words]) => words.test(label)), inPath = /visit-the-exhibition|get-the-ticket/i.test(url.pathname) ? 4 : /regist|ticket|badge|anmeld|inscri|kayit/i.test(url.host + url.pathname) ? 2 : 0;
    // Boshqa saytdagi havola faqat yozuvi aniq "ro'yxatdan o'tish" bo'lsa olinadi ("The Register" gazetasi emas)
    if (url.host.split('.').slice(-2).join('.') !== new URL(pageUrl).host.split('.').slice(-2).join('.') && (!inLabel || inLabel[1] < 4)) continue;
    const score = (inLabel ? inLabel[1] : 0) + inPath;
    if (score >= 3 && (!best || score > best.score)) best = { url: url.href, score, kind: /interest|remind|inform|alert|notify|waiting|pre-?regist/i.test(address + ' ' + label) ? 'interest' : 'open' };
  }
  return best;
}
/* Sana bosh sahifada bo'lmasa, qaysi ichki sahifani ochish kerak */
function findInnerPages(html, pageUrl, limit) {
  const base = new URL(pageUrl), seen = new Set([base.href.replace(/[#?].*$/, '')]), list = [];
  for (const m of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let url;
    try { url = new URL(decode(m[1]), pageUrl); } catch { continue; }
    const clean = url.href.replace(/[#?].*$/, ''), hint = (url.pathname + ' ' + toText(m[2])).toLowerCase();
    if (url.host.replace(/^www\./, '') !== base.host.replace(/^www\./, '') || seen.has(clean) || /\.(pdf|jpg|png|zip|docx?)$/i.test(clean)) continue;
    const rank = /2027|2028/.test(hint) ? 3 : /general.?info|dates|opening.?hours|about|practical|facts|о выставке|general information|visit|when/.test(hint) ? 2 : /\/en\/?$|english/.test(hint) ? 1 : 0;
    if (rank) { seen.add(clean); list.push({ url: url.href, rank }); }
  }
  return list.sort((a, b) => b.rank - a.rank).slice(0, limit).map((x) => x.url);
}

const isNotEvent = (text) => NOT_EVENT.test(text);

module.exports = { isNotEvent, toText, readJsonLd, findDates, findRegisterLink, findInnerPages };
