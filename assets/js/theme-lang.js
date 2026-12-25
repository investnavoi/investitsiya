/* ═══════════════════════════════════════
   THEME & LANG
═══════════════════════════════════════ */

function toggleTheme(){
  isDark=!isDark;
  document.documentElement.setAttribute('data-bs-theme',isDark?'dark':'light');
  document.documentElement.setAttribute('data-theme',isDark?'dark':'light');
  const tog=document.getElementById('themeToggle');
  if(tog) tog.classList.toggle('dark',isDark);
  localStorage.setItem('theme',isDark?'dark':'light');
}
/* Tilni almashtiradi. Matnlar tayyor lug'atdan olinadi (i18n.js) */
async function setLang(l){
  const before = currentLang;
  currentLang = l;
  showLangLabel(l);
  try { await applyLanguage(l); }
  catch(e){
    console.error('[til]', e);
    currentLang = before; showLangLabel(before);
    toast('Til almashmadi: ' + e.message, 'error');
    return;
  }
  if(currentLang !== l) return;
  localStorage.setItem('_lang', l);
  applyTranslations();
  renderAll();
  renderOverview();
}
function showLangLabel(l){ document.getElementById('currentLangLabel').textContent = l === 'en' ? 'ENG' : l.toUpperCase(); }
