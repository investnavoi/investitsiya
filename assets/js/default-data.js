/* ═══════════════════════════════════════
   DEFAULT DATA (Firebase bo'sh bo\'lsa ishlatiladi)
   ─────────────────────────────────────────
   MUHIM: investors / zoom / forums uchun DEMO/soxta yozuvlar OLIB TASHLANDI.
   Bu kolleksiyalar endi bo'sh boshlanadi — real ma'lumot faqat Firestore'dan
   yoki admin qo'lda kiritishidan keladi. Soxta yozuvlar Firestore'ga seeding
   qilinishi ham to'xtatildi (getDefaultDB ham bo'sh qaytaradi).
═══════════════════════════════════════ */
function getDefaultDB(){
  return {
    investors: [],
    local: [],
    zoom: [],
    forums: [],
    investorCompanies: [],
    entrepreneurs: [],
  };
}

const DB = {
  investors: [],
  local: [],
  zoom: [],
  forums: [],
  investorCompanies: [],
  finderResults: [],
  investAiHistory: [],
};
// `const` global window'ga tushmaydi — team.js va import-analysis.js window.DB ni o'qiydi.
window.DB = DB;
