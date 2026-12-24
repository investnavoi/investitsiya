/* ═══════════════════════════════════════
   LEAD QABUL QILISH — Claude Code fayli yoki Gemini topgan kompaniyalarni
   tekshiradi, bazadagisi bilan solishtiradi va saqlaydi.
   Manbasi yo'q email "tekshirilmagan" bo'ladi: odam tasdiqlamaguncha unga xat ketmaydi.
═══════════════════════════════════════ */
var LEAD_FILE_LIMIT = 200;
var LEAD_FILE_MAX_BYTES = 5 * 1024 * 1024;
var LEAD_FIELDS = {
  company: ['company', 'company name', 'organization', 'kompaniya'],
  country: ['country', 'davlat'],
  city: ['city', 'shahar'],
  website: ['website', 'company website', 'site', 'domain', 'sayt'],
  product: ['product', 'industry', 'soha', 'mahsulot'],
  contactName: ['contactname', 'contact name', 'full name', 'name', 'rahbar'],
  contactTitle: ['contacttitle', 'contact title', 'job title', 'title', 'position', 'lavozim'],
  email: ['email', 'email address', 'work email', 'business email'],
  emailSource: ['emailsource', 'email source', 'source', 'source url', 'manba'],
  phone: ['phone', 'phone number', 'telefon'],
  linkedin: ['linkedin', 'linkedin url'],
  reason: ['reason', 'why', 'sabab', 'izoh'],
  letterSubject: ['lettersubject', 'letter subject', 'subject', 'mavzu'],
  letterBody: ['letterbody', 'letter body', 'letter', 'xat'],
  letterLang: ['letterlang', 'letter language', 'til']
};
var LEAD_EMAIL = /^[\w.+-]+@[\w-]+(?:\.[\w-]+)+$/;

function cleanLeadUrl(value){
  var text = String(value || '').trim();
  if(!text || /\s/.test(text)) return '';
  try {
    var url = new URL(/^https?:\/\//i.test(text) ? text : 'https://' + text);
    return /^https?:$/.test(url.protocol) && url.hostname.indexOf('.') > 0 ? url.href : '';
  } catch(e){ return ''; }
}

function leadDomain(value){
  var url = cleanLeadUrl(value);
  return url ? new URL(url).hostname.replace(/^www\./, '').toLowerCase() : '';
}

/* Har xil nomdagi ustunlarni bitta ko'rinishga keltiradi */
function normalizeLead(row){
  var source = Object.keys(row || {}).reduce(function(all, key){ all[key.toLowerCase().trim()] = row[key]; return all; }, {});
  var lead = Object.keys(LEAD_FIELDS).reduce(function(all, field){
    var name = LEAD_FIELDS[field].filter(function(n){ return source[n] !== undefined && source[n] !== null && String(source[n]).trim(); })[0];
    var text = name ? String(source[name]).trim() : '';
    all[field] = /^(null|undefined|n\/a|unknown|none|-)$/i.test(text) ? '' : text.slice(0, field === 'letterBody' ? 12000 : 500);
    return all;
  }, {});
  var email = lead.email.replace(/^mailto:/i, '').toLowerCase();
  return Object.assign(lead, {
    email: LEAD_EMAIL.test(email) ? email : '',
    website: cleanLeadUrl(lead.website),
    emailSource: cleanLeadUrl(lead.emailSource),
    linkedin: cleanLeadUrl(lead.linkedin)
  });
}

function parseLeadRows(data){
  var rows = Array.isArray(data) ? data : (data && Array.isArray(data.leads) ? data.leads : null);
  if(!rows) throw new Error('Faylda "leads" ro\'yxati topilmadi');
  var leads = rows.map(normalizeLead).filter(function(lead){ return lead.company; });
  if(!leads.length) throw new Error('Faylda kompaniya nomi bor qator topilmadi');
  if(leads.length > LEAD_FILE_LIMIT) throw new Error('Bir faylda ko\'pi bilan ' + LEAD_FILE_LIMIT + ' ta kompaniya bo\'lsin (hozir ' + leads.length + ' ta)');
  return leads;
}

async function readLeadFile(file){
  if(file.size > LEAD_FILE_MAX_BYTES) throw new Error('Fayl 5 MB dan katta');
  var ext = file.name.split('.').pop().toLowerCase();
  if(ext === 'json'){
    var data;
    try { data = JSON.parse((await file.text()).replace(/^\uFEFF/, '')); }
    catch(e){ throw new Error('JSON fayl buzilgan, Claude Code\'dan qayta so\'rang'); }
    return parseLeadRows(data);
  }
  if(['csv', 'xlsx', 'xls'].indexOf(ext) === -1) throw new Error('Faqat JSON, CSV yoki Excel fayl yuklang');
  var book = ext === 'csv' ? XLSX.read((await file.text()).replace(/^\uFEFF/, ''), { type: 'string', raw: true }) : XLSX.read(await file.arrayBuffer(), { type: 'array' });
  return parseLeadRows(XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], { defval: '' }));
}

/* Bazadagi shu kompaniya yozuvlari: sayti yoki nomi bir xil */
function findKnownRecords(lead, records){
  var domain = leadDomain(lead.website), name = apolloCompanyKey(lead.company);
  return records.filter(function(rec){
    var other = leadDomain(rec.website);
    // Nomi o'xshash, lekin sayti boshqa bo'lsa — bu boshqa kompaniya
    return domain && other ? other === domain : !!name && apolloCompanyKey(rec.kompaniya || '') === name;
  });
}

/* Qaytadi: [{ lead, state:'new'|'contact'|'known', known }] — bir fayldagi takrorlar ham 'known' */
function matchLeads(leads, records){
  var seen = Object.create(null);
  return leads.map(function(lead){
    var known = findKnownRecords(lead, records);
    var isEmailTaken = !!lead.email && (seen[lead.email] || records.some(function(rec){ return String(rec.email || '').toLowerCase() === lead.email; }));
    var nameKey = 'n:' + (leadDomain(lead.website) || lead.company.toLowerCase()), isRepeated = !lead.email && seen[nameKey];
    seen[nameKey] = true;
    if(lead.email) seen[lead.email] = true;
    var state = isEmailTaken || isRepeated || (known.length && !lead.email) ? 'known' : known.length ? 'contact' : 'new';
    return { lead: lead, state: state, known: known };
  });
}

/* isTrusted: email manbasi tasdiqlangan */
function buildLeadRecord(item, origin, isTrusted, now){
  var lead = item.lead, old = item.known[0], iso = now.toISOString();
  var rec = {
    // Eski kompaniyaga yangi kontakt qo'shilsa, nomi va davlati bir xil bo'lsin — bitta guruhda chiqadi
    kompaniya: old ? old.kompaniya : lead.company, davlat: old ? (old.davlat || old.country || '') : lead.country, shahar: old ? (old.shahar || old.city || '') : lead.city,
    website: old && old.website ? old.website : lead.website, soha: (old && old.soha) || lead.product,
    rahbar: lead.contactName, lavozim: lead.contactTitle, email: lead.email, telefon: lead.phone, linkedin: lead.linkedin,
    status: 'new', holat: 'Yangi', manba: origin, leadReason: lead.reason, emailSource: lead.emailSource,
    unverifiedEmail: lead.email && !isTrusted ? lead.email : '',
    sana: iso.slice(0, 10), createdAt: iso, emailSent: false
  };
  if(!lead.letterBody) return rec;
  var letter = autoFixLetter({ lang: /^(uz|ru)$/i.test(lead.letterLang) ? lead.letterLang.toLowerCase() : 'en', subject: lead.letterSubject, body: lead.letterBody });
  return Object.assign(rec, { aiLetterData: Object.assign(letter, { generatedAt: iso }) });
}

/* Qaytadi: saqlangan yozuvlar. Baza rad etsa to'xtaydi (xatoni fbSave ko'rsatadi). */
async function saveLeads(records, onProgress){
  var saved = [];
  for(var i = 0; i < records.length; i++){
    var rec = Object.assign({ id: nextId(DB.investorCompanies) }, records[i]);
    if(!(await saveNewRecord('investorCompanies', rec))) break;
    saved.push(rec);
    if(onProgress) onProgress(saved.length, records.length);
  }
  return saved;
}
