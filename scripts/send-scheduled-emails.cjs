/* ═══════════════════════════════════════
   VAQTI BELGILANGAN XATLAR — GitHub Actions ishga tushiradi (.github/workflows/scheduled-email.yml).
   Xatni saytdagi kabi o'z pochta serverimiz yuboradi (navoiy-api-proxy: api/mail.js), pochta paroli bu yerda kerak emas:
   server admin tokenini so'raydi, skript uni Firebase xizmat kaliti bilan saytning mavjud admini nomiga oladi.
   Jurnal hammaga ochiq, shuning uchun unga kompaniya nomi va email yozilmaydi.
   CHECK_ONLY=true — faqat ulanishni tekshiradi, xat yubormaydi.
═══════════════════════════════════════ */
const fs = require('node:fs');
const path = require('node:path');

const MAIL_API = 'https://navoiy-api-proxy.vercel.app/api/mail';
const SENDER_NAME = 'Navoiy Investitsiya Bo\'limi';
const COMPANIES = 'investorCompanies';
const FILES = 'mailScheduleFiles';   // saytda assets/js/mail-schedule.js yozadi
const CLAIMS = 'mailScheduleClaims'; // yuborilgan xatlar belgisi
const HOUR_MS = 3600000;
const TASHKENT_OFFSET_MS = 5 * HOUR_MS;
const LATE_LIMIT_MS = 48 * HOUR_MS;  // GitHub kechiksa ham bir martalik xat yo'qolmasin
const MAIL_TIMEOUT_MS = 60000;
const MAX_LOG = 50;
const STATUSES = ['new', 'email_sent', 'replied', 'meeting', 'loi', 'contract', 'not_interested']; // assets/js/team.js bilan bir xil
const SURE_FAILURES = [400, 401, 403, 503]; // server xatni olmagani aniq, keyin qayta urinsa bo'ladi

function toIsoDate(value) {
  const text = String(value || '').trim(), parts = text.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  return parts ? parts[3] + '-' + parts[2] + '-' + parts[1] : /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : '';
}

function toTime(value) {
  const parts = String(value || '').trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!parts) return '00:00';
  const half = (parts[3] || '').toUpperCase();
  const hours = half ? (Number(parts[1]) % 12) + (half === 'PM' ? 12 : 0) : Number(parts[1]);
  return String(hours).padStart(2, '0') + ':' + parts[2];
}

/* Hozir yuborilishi kerak bo'lsa "2026-12-25T09:30" (Toshkent), aks holda '' */
function getDueSlot(rec, now) {
  const plan = rec.emailSchedule;
  if (!plan || !plan.active || !String(rec.email || '').trim()) return '';
  // Saytda tasdiqlanmagan email (assets/js/workspace-data.js: isEmailUnverified)
  if (rec.unverifiedEmail && rec.unverifiedEmail === String(rec.email).trim().toLowerCase()) return '';
  const local = new Date(now.getTime() + TASHKENT_OFFSET_MS), today = local.toISOString().slice(0, 10);
  const isToday = plan.type === 'monthly' ? Number(plan.day) === local.getUTCDate() : plan.type === 'weekly' && Number(plan.weekday) === local.getUTCDay();
  const day = plan.type === 'once' ? toIsoDate(plan.date) : isToday ? today : '';
  if (!day || (plan.type !== 'once' && plan.lastSent === today)) return '';
  const slot = day + 'T' + toTime(plan.time), late = local.getTime() - Date.parse(slot + ':00Z');
  return late >= 0 && late <= LATE_LIMIT_MS ? slot : '';
}

function buildRequest(rec, files) {
  const plan = rec.emailSchedule;
  const fill = (text) => String(text || '').replace(/\{kompaniya\}/g, () => rec.kompaniya || '').replace(/\{rahbar\}/g, () => rec.rahbar || '');
  return { to: String(rec.email).trim(), toName: rec.rahbar || '', fromName: SENDER_NAME, subject: fill(plan.subject), text: fill(plan.message), files };
}

function logEntry(rec, now, action, detail) { return { at: now.toISOString(), by: rec.emailSchedule.by || 'unknown', action, detail }; }

function buildSentUpdate(rec, now, mailbox) {
  const files = (rec.emailSchedule.files || []).map((f) => f.name), at = now.toISOString();
  const isAhead = STATUSES.indexOf(rec.status) >= STATUSES.indexOf('email_sent');
  return Object.assign({
    emailSent: true, emailSentDate: at.slice(0, 10), emailSentAt: at, sentByMailbox: mailbox, lastActivityAt: at, updatedAt: at,
    activityLog: (rec.activityLog || []).concat(logEntry(rec, now, 'email_sent', 'Vaqti belgilangan xat yuborildi (' + mailbox + ')' + (files.length ? ', ilova: ' + files.join(', ') : ''))).slice(-MAX_LOG),
    'emailSchedule.lastSent': new Date(now.getTime() + TASHKENT_OFFSET_MS).toISOString().slice(0, 10), 'emailSchedule.lastError': ''
  }, isAhead ? {} : { status: 'email_sent' }, rec.emailSchedule.type === 'once' ? { 'emailSchedule.active': false } : {});
}

/* Xat ketgan-ketmagani noma'lum bo'lsa, qayta yuborilmaydi: bir martalik reja to'xtaydi va sababi kartada ko'rinadi */
function buildFailedUpdate(rec, now, error) {
  const isRepeated = rec.emailSchedule.lastError === error.message;
  return Object.assign({ 'emailSchedule.lastError': error.message },
    isRepeated ? {} : { activityLog: (rec.activityLog || []).concat(logEntry(rec, now, 'email_failed', 'Vaqti belgilangan xat ketmadi: ' + error.message)).slice(-MAX_LOG) },
    !error.canRetry && rec.emailSchedule.type === 'once' ? { 'emailSchedule.active': false } : {});
}

async function callMailServer(body, token) {
  let response;
  try {
    response = await fetch(MAIL_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, token }), signal: AbortSignal.timeout(MAIL_TIMEOUT_MS) });
  } catch (e) {
    throw new Error('Serverdan javob kelmadi. Xat ketgan bo\'lishi mumkin, pochtadagi "Yuborilganlar"ni tekshiring');
  }
  const result = await response.json().catch(() => ({}));
  if (response.ok && result.ok) return result;
  throw Object.assign(new Error(result.error || 'Server xatosi (' + response.status + ')'), { canRetry: SURE_FAILURES.includes(response.status) });
}

function readWebApiKey() {
  const source = fs.readFileSync(path.join(__dirname, '../assets/js/firebase-init.js'), 'utf8');
  return source.match(/apiKey:\s*["']([^"']+)["']/)[1];
}

async function getAdminToken(auth) {
  const { users } = await auth.listUsers(1000);
  const admin = users.find((u) => !u.disabled && u.customClaims && u.customClaims.admin === true);
  if (!admin) throw new Error('Firebase\'da admin foydalanuvchi topilmadi');
  const response = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=' + readWebApiKey(), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20000),
    body: JSON.stringify({ token: await auth.createCustomToken(admin.uid), returnSecureToken: true })
  });
  const result = await response.json();
  if (!result.idToken) throw new Error('Firebase tokeni olinmadi: ' + ((result.error && result.error.message) || response.status));
  return result.idToken;
}

async function loadFiles(db, plan) {
  return Promise.all((plan.files || []).map(async (file) => {
    const parts = await db.getAll(...file.ids.map((id) => db.collection(FILES).doc(id)));
    if (parts.some((part) => !part.exists)) throw Object.assign(new Error('Biriktirilgan fayl bazadan topilmadi, qaytadan qo\'shing: ' + file.name), { canRetry: true });
    return { name: file.name, base64: parts.map((part) => part.data().data).join('') };
  }));
}

/* Belgi bor bo'lsa, xat allaqachon olingan. Sayt eski yozuvni qayta saqlab yuborsa ham xat takrorlanmaydi. */
async function claim(ref) {
  try { await ref.create({ at: new Date().toISOString() }); return true; }
  catch (e) { if (e.code === 6) return false; throw e; }
}

/* syncedAt — sayt o'zgargan yozuvni shu vaqtdan biladi (assets/js/db-sync.js: SYNC_FIELD) */
async function sendOne({ db, token, rec, ref, slot, now, syncedAt }) {
  const mark = db.collection(CLAIMS).doc(rec.id + '_' + slot.replace(/\D/g, ''));
  if (!(await claim(mark))) return 'skipped';
  let result;
  try {
    result = await callMailServer(buildRequest(rec, await loadFiles(db, rec.emailSchedule)), token);
  } catch (e) {
    if (e.canRetry) await mark.delete();
    await ref.update({ ...buildFailedUpdate(rec, now, e), _syncedAt: syncedAt });
    return 'failed';
  }
  await ref.update({ ...buildSentUpdate(rec, now, result.from), _syncedAt: syncedAt });
  if (rec.emailSchedule.type === 'once') await Promise.all((rec.emailSchedule.files || []).flatMap((f) => f.ids).map((id) => db.collection(FILES).doc(id).delete()));
  return 'sent';
}

async function main() {
  const admin = require('firebase-admin');
  admin.initializeApp({ credential: admin.credential.cert({
    projectId: process.env.FIREBASE_PROJECT_ID, clientEmail: process.env.FIREBASE_CLIENT_EMAIL, privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n')
  }) });
  if (process.env.CHECK_ONLY === 'true') {
    await callMailServer({ action: 'check' }, await getAdminToken(admin.auth()));
    console.log('Tekshiruv: pochta serveri tayyor, xat yuborilmadi.');
    return;
  }
  const db = admin.firestore(), now = new Date();
  // Faqat rejasi borlar o'qiladi: hamma kompaniyani o'qish bazaning kunlik limitini tugatardi
  const planned = await db.collection(COMPANIES).where('emailSchedule.active', '==', true).get();
  const due = planned.docs.map((doc) => ({ ref: doc.ref, rec: Object.assign({}, doc.data(), { id: doc.id }) }))
    .map((item) => Object.assign(item, { slot: getDueSlot(item.rec, now) })).filter((item) => item.slot);
  console.log('Faol reja: ' + planned.size + ' ta, hozir yuboriladigani: ' + due.length + ' ta');
  if (!due.length) return;
  const token = await getAdminToken(admin.auth()), count = { sent: 0, failed: 0, skipped: 0 };
  for (const item of due) count[await sendOne({ db, token, now, syncedAt: admin.firestore.FieldValue.serverTimestamp(), ...item })]++;
  console.log('Yuborildi: ' + count.sent + ', ketmadi: ' + count.failed + ', avval yuborilgan: ' + count.skipped);
  if (count.failed) process.exitCode = 1;
}

module.exports = { getDueSlot, buildRequest, buildSentUpdate, buildFailedUpdate, sendOne };
if (require.main === module) main().catch((e) => { console.error('Kritik xato:', e.message); process.exitCode = 1; });
