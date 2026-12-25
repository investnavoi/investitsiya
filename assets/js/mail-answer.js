/* ═══════════════════════════════════════
   INVESTORGA JAVOB — kompaniya kartasining o'zida yoziladi va suhbat davomi bo'lib ketadi.
   Yuborilgan javob ham mailReplies ichida saqlanadi (isMine), shuning uchun kartada butun suhbat ko'rinadi.
   Yozib tugatilmagan matn shu brauzerda turadi.
═══════════════════════════════════════ */
var ANSWER_DRAFT_KEY = '_answerDraft:';

function escAttr(value){ return escHtml(String(value == null ? '' : value)).replace(/"/g, '&quot;'); }

function getAnswerTemplate(message){
  var name = String(message.name || '').trim();
  return 'Dear ' + (name && name.indexOf('@') === -1 ? name : 'Sir or Madam') + ',\n\n\n\nBest regards,\n' + LETTER_SIGNATURE;
}

/* Investor nimaga javob ekanini ko'rsin: uning xati pastda takrorlanadi */
function buildAnswer(message, text){
  var day = new Date(message.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  var quoted = String(message.text || '').split('\n').map(function(l){ return '> ' + l; }).join('\n');
  return {
    to: message.from, toName: message.name || '',
    subject: /^\s*(re|ответ)\s*:/i.test(message.subject || '') ? message.subject.trim() : 'Re: ' + String(message.subject || '').trim(),
    text: text.trim() + '\n\nOn ' + day + ', ' + (message.name || message.from) + ' <' + message.from + '> wrote:\n' + quoted,
    inReplyTo: message.id, references: message.references || []
  };
}

/* Javob oynasi eng oxirgi investor xatiga qo'yiladi */
function findOpenMessage(messages){ return messages.find(function(m){ return !m.isMine && !m.isAuto; }) || null; }

function answerFilesKey(message){ return 'answer:' + message.id; }

function answerFormHtml(message, isAnswered, isBusy){
  var draft = localStorage.getItem(ANSWER_DRAFT_KEY + message.id);
  var text = draft || getAnswerTemplate(message), isSending = isBusy && !_mailAiTask;
  var form = '<div class="wk-mail">' + answerAiHtml(message, isBusy) + answerMeaningHtml(message, text) + '<textarea rows="12" data-answertext="' + escAttr(message.id) + '" aria-label="Investorga javob">' + escHtml(text) + '</textarea>' + mailFilesHtml(answerFilesKey(message)) +
    '<div class="wk-bar"><button type="button" class="wk-go" data-answer="' + escAttr(message.id) + '"' + (isBusy ? ' disabled' : '') + '>' + (isSending ? 'Yuborilmoqda...' : 'Javobni yuborish') + '</button><span>' + escHtml(message.from) + '</span></div></div>';
  return isAnswered ? '<details' + (draft ? ' open' : '') + '><summary>Yana yozish</summary>' + form + '</details>' : form;
}

async function sendInvestorAnswer(rec, message, text){
  if(!text.trim() || text.trim() === getAnswerTemplate(message).trim()) throw new Error('avval javob matnini yozing');
  var answer = buildAnswer(message, text), files = getMailFiles(answerFilesKey(message));
  var result = await sendMail(Object.assign({}, answer, { files: files }));
  localStorage.removeItem(ANSWER_DRAFT_KEY + message.id);
  clearAnswerAi(message.id);
  clearMailFiles(answerFilesKey(message));
  var sentAt = new Date().toISOString(), names = files.map(function(f){ return f.name; });
  var isSaved = await saveWorkRecord(rec, function(r){
    r.mailReplies = (r.mailReplies || []).concat({ id: result.id || 'mine:' + sentAt, at: sentAt, from: result.from, to: message.from, isMine: true, subject: answer.subject, text: text.trim(), files: names }).slice(-MAX_STORED_REPLIES);
    logLeadActivity(r, 'answer', 'Investorga javob yuborildi' + (names.length ? ', ilova: ' + names.join(', ') : ''));
  }, '✅ Javob yuborildi!');
  if(!isSaved) toast('Javob yuborildi, lekin bazaga yozilmadi', 'error');
}

document.addEventListener('input', function(e){
  var id = e.target.dataset && e.target.dataset.answertext;
  if(id) localStorage.setItem(ANSWER_DRAFT_KEY + id, e.target.value);
});
