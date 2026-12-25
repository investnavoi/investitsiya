/* ═══════════════════════════════════════
   VAQTI BELGILANGAN XAT FAYLLARI — xatni keyinroq server yuboradi, shuning uchun fayllar bazada kutadi.
   Bitta hujjatga 1 MB sig'adi, katta fayl bo'laklarga bo'linadi. Xat ketgach, fayllar o'chiriladi
   (scripts/send-scheduled-emails.cjs). Kompaniya yozuvida faqat ro'yxati turadi: emailSchedule.files.
═══════════════════════════════════════ */
var SCHEDULE_FILES = 'mailScheduleFiles';
var SCHEDULE_PART_CHARS = 900000;

function scheduleFilesKey(rec){ return 'sched:' + rec.id; }

function splitScheduleFile(rec, file, stamp, index){
  var parts = file.base64.match(new RegExp('.{1,' + SCHEDULE_PART_CHARS + '}', 'g')) || [];
  return parts.map(function(data, i){ return { id: rec.id + '_' + stamp + '_' + index + '_' + i, recId: String(rec.id), name: file.name, data: data }; });
}

/* Fayllarni yozadi va emailSchedule.files ro'yxatini qaytaradi. Bittasi yozilmasa ham xato otadi. */
async function saveScheduleFiles(rec, files){
  var stamp = Date.now(), list = [];
  for(var i = 0; i < files.length; i++){
    var parts = splitScheduleFile(rec, files[i], stamp, i);
    list = list.concat({ name: files[i].name, ids: parts.map(function(p){ return p.id; }) });
    for(var j = 0; j < parts.length; j++){
      if(await fbSave(SCHEDULE_FILES, parts[j])) continue;
      await removeScheduleFiles(list);
      throw new Error('"' + files[i].name + '" bazaga yozilmadi');
    }
  }
  return list;
}

async function loadScheduleFiles(list){
  return Promise.all((list || []).map(async function(file){
    var parts = await Promise.all(file.ids.map(function(id){ return fbGetDoc(SCHEDULE_FILES, id); }));
    if(parts.some(function(p){ return !p; })) throw new Error('"' + file.name + '" bazadan ochilmadi, qaytadan qo\'shing');
    return { name: file.name, base64: parts.map(function(p){ return p.data; }).join('') };
  }));
}

function removeScheduleFiles(list){
  return Promise.all((list || []).reduce(function(ids, f){ return ids.concat(f.ids); }, []).map(function(id){ return fbDelete(SCHEDULE_FILES, id); }));
}

/* Oyna ochilganda: rejaning o'z fayllari, bo'lmasa xatga hozirgina qo'shilganlari */
async function fillScheduleFiles(rec){
  var key = scheduleFilesKey(rec), plan = rec.emailSchedule || {}, host = document.getElementById('schedFiles'), button = document.getElementById('schedSaveBtn');
  setMailFiles(key, plan.active && (plan.files || []).length ? [] : getMailFiles(mailFilesKey(rec)));
  host.innerHTML = mailFilesHtml(key);
  if(!plan.active || !(plan.files || []).length) return;
  button.disabled = true;
  try { setMailFiles(key, await loadScheduleFiles(plan.files)); }
  catch(e){ console.error('[reja]', e); toast('Oldin qo\'shilgan fayl ochilmadi: ' + e.message, 'error'); }
  finally { button.disabled = false; }
}

function isPastDay(isoDay){ return isoDay < toDayKey(new Date()); }

/* Yangi reja: avval fayllar, keyin yozuv. Yozuv saqlanmasa, eski reja va uning fayllari joyida qoladi. */
async function storeSchedule(rec, plan){
  var key = scheduleFilesKey(rec), before = rec.emailSchedule, me = getCurrentMember();
  var files = await saveScheduleFiles(rec, plan.active ? getMailFiles(key) : []);
  rec.emailSchedule = Object.assign({}, plan, { files: files, by: me ? me.id : '' });
  if(!(await fbSave('investorCompanies', rec))){
    rec.emailSchedule = before;
    await removeScheduleFiles(files);
    throw new Error('reja bazaga yozilmadi');
  }
  await removeScheduleFiles((before || {}).files);
  clearMailFiles(key); clearMailFiles(mailFilesKey(rec));
}

/* Kartadagi eslatma: xat qachon ketadi yoki nega ketmadi */
function scheduleNoteHtml(rec){
  var plan = rec.emailSchedule || {}, time = plan.time || '', files = (plan.files || []).length;
  var days = ['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'];
  var when = plan.type === 'monthly' ? 'har oyning ' + plan.day + '-kuni ' + time : plan.type === 'weekly' ? 'har ' + days[plan.weekday] + ' ' + time : dateToDisplay(plan.date || '') + ' ' + time;
  return (plan.active ? '<p>📅 Yuborish vaqti belgilangan: <b>' + escHtml(when) + '</b>' + (files ? ', ' + files + ' ta fayl bilan' : '') + '</p>' : '') +
    (plan.lastError ? '<div class="wk-warn"><b>Vaqti belgilangan xat ketmadi</b><p>' + escHtml(plan.lastError) + '</p></div>' : '');
}
