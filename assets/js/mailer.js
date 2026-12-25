/* ═══════════════════════════════════════
   XAT YUBORISH — Spacemail pochtasidan, o'z serverimiz orqali (navoiy-api-proxy: api/mail.js).
   Pochta paroli faqat serverda turadi. Server xatni faqat admin nomidan qabul qiladi.
═══════════════════════════════════════ */
var MAIL_API = 'https://navoiy-api-proxy.vercel.app/api/mail';
var MAIL_SENDER_NAME = 'Navoiy Investitsiya Bo\'limi';
var MAIL_DEFAULT_SUBJECT = 'Investment cooperation with Navoi Region, Uzbekistan';
var MAIL_TIMEOUT_MS = 45000;
var MAIL_STOP_STATUSES = [401, 403, 503]; // keyingi xatlar ham ketmaydi: kirish yoki pochta paroli muammosi

function mailError(text, isFatal){
  var error = new Error(text);
  error.isFatal = !!isFatal;
  return error;
}

/* mail: { to, toName, subject, text, fromName, files: [{ name, base64 }] }. Xat ketmasa xato otadi. */
async function sendMail(mail){
  var user = window._fbAuth && window._fbAuth.currentUser;
  if(!user) throw mailError('Saytga kirilmagan', true);
  var token = await user.getIdToken(), response;
  try {
    response = await fetch(MAIL_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({ fromName: MAIL_SENDER_NAME }, mail, { token: token, subject: String(mail.subject || '').trim() || MAIL_DEFAULT_SUBJECT })),
      signal: AbortSignal.timeout(MAIL_TIMEOUT_MS)
    });
  } catch(e){
    throw mailError('Serverdan javob kelmadi. Xat ketgan bo\'lishi mumkin, avval pochtadagi "Yuborilganlar"ni tekshiring');
  }
  var result = await response.json().catch(function(){ return {}; });
  if(response.ok && result.ok) return result;
  throw mailError(result.error || 'Xat yuborilmadi (' + response.status + ')', MAIL_STOP_STATUSES.indexOf(response.status) !== -1);
}
