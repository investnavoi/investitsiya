#!/usr/bin/env node
/* ═══════════════════════════════════════
   TARJIMASI YO'Q MATNLAR — npm run i18n
   Sayt kodidagi ekranda ko'rinadigan o'zbekcha matnlarni topadi va assets/i18n/ru.json, en.json da yo'qlarini chiqaradi.
   Tarjima shart bo'lmaganlari (brend, xorijiy nom): scripts/i18n-skip.json. "{0}" — o'zgaruvchi joy.
   acorn terser bilan birga o'rnatiladi (npm ci).
═══════════════════════════════════════ */
const fs = require('node:fs'), path = require('node:path'), acorn = require('acorn');
const ROOT = path.resolve(__dirname, '..'), HOLE = '\u0001', found = new Map();
const ATTRS=/\b(?:placeholder|title|aria-label|alt|label|data-label)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const ENT={'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&#39;':"'",'&nbsp;':' ','&middot;':'·','&times;':'×','&rarr;':'→','&larr;':'←','&mdash;':'—','&ndash;':'–'};
const clean=s=>s.replace(/&[a-z]+;|&#\d+;/g,m=>ENT[m]||m).replace(/\s+/g,' ').trim();
function add(text,where,kind){
  let t=clean(text);
  // chetdagi bo'sh joylar (o'zgaruvchi) va belgilar matnga kirmaydi
  t=t.replace(new RegExp('^['+HOLE+'\\s]*'+HOLE+'(\\s?)\\s*'),(m,sp)=>HOLE+sp).replace(new RegExp('\\s*?(\\s?)'+HOLE+'['+HOLE+'\\s]*$'),(m,sp)=>sp+HOLE).trim();
  const letters=t.replace(new RegExp(HOLE,'g'),'').match(/\p{L}/gu);
  if(!letters||letters.length<2||t.length>700) return;
  if(!found.has(t)) found.set(t,{where:new Set(),kind:new Set()});
  found.get(t).where.add(where);found.get(t).kind.add(kind);
}
function fromHtml(s,where,kind){
  let m;ATTRS.lastIndex=0;while((m=ATTRS.exec(s))) add(m[1]||m[2]||'',where,'attr');
  if(!/[<>]/.test(s)) return add(s,where,kind);
  const gt=s.indexOf('>'),lt=s.indexOf('<');
  if(gt!==-1&&(lt===-1||gt<lt)&&/["'=]|^\s*$/.test(s.slice(0,gt))) s=s.slice(gt+1);
  s=s.replace(/<(script|style|svg)[\s\S]*?<\/\1>/g,'<>').replace(/<!--[\s\S]*?-->/g,'<>').replace(/<[^<>]*$/,'<>');
  s.split(/<[^<>]*>/).forEach(x=>add(x,where,'html'));
}
for(const f of fs.readdirSync(path.join(ROOT,'assets/js')).filter(f=>f.endsWith('.js'))){
  const src=fs.readFileSync(path.join(ROOT,'assets/js',f),'utf8');
  const ast=acorn.parse(src,{ecmaVersion:'latest',sourceType:/^(firebase-init|firebase-auth|db-sync)/.test(f)?'module':'script',allowReturnOutsideFunction:true,allowAwaitOutsideFunction:true});
  const isStr=n=>n.type==='TemplateLiteral'||(n.type==='Literal'&&typeof n.value==='string')||(n.type==='BinaryExpression'&&n.operator==='+'&&(isStr(n.left)||isStr(n.right)));
  const done=new Set();
  function flat(n){ done.add(n);
    if(n.type==='Literal') return typeof n.value==='string'?n.value:String(n.value);
    if(n.type==='TemplateLiteral') return n.quasis.map((q,i)=>q.value.cooked+(i<n.expressions.length?(isStr(n.expressions[i])?flat(n.expressions[i]):HOLE):'')).join('');
    if(isStr(n)) return flat(n.left)+flat(n.right);
    return HOLE; }
  const visit=(n,parent,key,skip)=>{ if(!n||typeof n.type!=='string') return;
    if(n.type==='CallExpression'&&/^console\./.test(src.slice(n.callee.start,n.callee.end))) return;
    if(n.type==='ImportDeclaration') return;
    if(n.type==='Property'&&!n.computed){ visit(n.value,n,'value'); return; }
    if(n.type==='SwitchCase'){ n.consequent.forEach(c=>visit(c,n)); return; }
    if(n.type==='BinaryExpression'&&/^[!=]==?$/.test(n.operator)){ [n.left,n.right].forEach(c=>{ if(!isStr(c)) visit(c,n); }); return; }
    if(isStr(n)&&!done.has(n)){ const s=flat(n); const callee=parent&&parent.type==='CallExpression'?src.slice(parent.callee.start,parent.callee.end):''; 
      if(!/(querySelector|querySelectorAll|getElementById|addEventListener|getItem|setItem|removeItem|indexOf|split|replace|test|closest|matches|setAttribute|classList\.\w+|fetch|createElement|includes|startsWith|endsWith|join|fbSave|fbDelete|ensureCollectionLoaded|showPage|localeCompare)$/.test(callee)) fromHtml(s,f,callee||(parent&&parent.type)||''); 
      const kids=[];(function dig(x){ if(x.type==='TemplateLiteral') x.expressions.forEach(e=>isStr(e)?dig(e):kids.push(e)); else if(x.type==='BinaryExpression') [x.left,x.right].forEach(e=>isStr(e)?dig(e):kids.push(e)); })(n);
      kids.forEach(k=>visit(k,n)); return; }
    for(const k of Object.keys(n)){ const v=n[k]; if(Array.isArray(v)) v.forEach(c=>c&&visit(c,n,k)); else if(v&&typeof v.type==='string') visit(v,n,k); }
  };
  visit(ast,null);
}
fromHtml(fs.readFileSync(path.join(ROOT,'index.html'),'utf8').replace(/<script[\s\S]*?<\/script>/g,'<>'),'index.html','html');

/* ── O'zbekcha matnni kod va inglizchadan ajratish ── */
const EN=new Set('the and of for with is are to in on by from this that your our we you be as at or not no can will has have it an a their its which must only use return write'.split(' '));
const CORE=new Set(`va yoki bilan uchun ham yoq bor emas kerak mumkin agar lekin faqat barcha hamma har bir ikki uch yangi eski bugun kecha ertaga hozir keyin oldin avval xat xatlar javob kompaniya kompaniyalar investor investorlar davlat davlatlar mahsulot mahsulotlar xomashyo sana vaqt kun hafta oy yil soat daqiqa telefon manzil ism familiya lavozim holat holati sabab izoh natija natijalar uchrashuv forum tashrif loyiha korxona zavod bozor savdo eksport import narx soliq foiz jami yuborish yuborildi saqlash saqlandi tahrirlash qidirish qidiruv tanlang tanlash yuklash yuklandi yuklanmoqda bekor yopish ochish orqaga oldinga davom tugadi boshlash tayyor xato xatolik topilmadi topildi nomi turi soni hajmi miqdori manba manbasi tavsif matn matni sozlamalar chiqish kirish parol admin xodim xodimlar rahbar bolim viloyat navoiy ozbekiston qiziqmadi kelishuv shartnoma hujjat fayl rasm jadval royxat umumiy yillik oylik kunlik ortacha eng kop kam katta kichik yuqori past orta moslik ball reyting ustunlik xavf tavsiya tahlil hisobot prezentatsiya mavzu mavzusi kontakt aloqa eslatma muhim diqqat belgilash ochirish qoshish qoshildi ozgartirish yangilash yangilandi kiritish kiriting oxirgi birinchi keyingi oldingi kutilmoqda kutmoqda qoldi erta kech mana shu bu u siz biz men dushanba seshanba chorshanba payshanba juma shanba yakshanba yanvar fevral mart aprel may iyun iyul avgust sentabr oktabr noyabr dekabr germaniya xitoy rossiya turkiya hindiston eron fransiya italiya yaponiya koreya polsha ispaniya`.split(/\s+/));
const SUF=/(lar|larni|larga|larning|lari|ning|ingiz|imiz|dagi|gacha|moqda|digan|yapti|ildi|landi|ladi|adi|idi|sin|siz|mas|gan|ganda|ish|ishi|ishlar|chi|lik|ligi|lash|lang|ting|ring|ling|ydi|masdan|sangiz|sa|dan|cha|roq|dir)$/;
const norm=w=>w.toLowerCase().replace(/['ʻ’‘`´]/g,'');
function isUz(x){const t=x.t;
  if(/[\u0400-\u04FF\u3000-\u9fff\u0600-\u06ff]/.test(t)) return false;
  if(/[{};]\s*$|^\s*[.#][\w-]+|:\s*[\w#.%-]+;|https?:\/\/\S+$|^[\w./-]+\.(js|css|png|json)$|rgba?\(|\bpx\b|function\s*\(|=>|\bvar\(--/.test(t.replace(/\{\}/g,''))) return false;
  if(/^[a-z0-9]+([_-][a-z0-9]+)+$/i.test(t)||/^[a-z]+[A-Z]\w*$/.test(t)||/^_/.test(t)) return false;
  const words=(t.replace(/\{\}/g,' ').match(/[\p{L}'ʻ’‘`]+/gu)||[]).filter(w=>w.length>1);if(!words.length) return false;
  const en=words.filter(w=>EN.has(w.toLowerCase())).length;
  const apos=/[oOgG]['ʻ’‘`´][a-zA-Z]/.test(t);
  const uz=words.filter(w=>CORE.has(norm(w))||(w.length>4&&SUF.test(norm(w))&&!/(tion|ish$)/.test(w.toLowerCase().replace(/ish$/,m=>/^(english|publish|finish|polish|spanish|turkish|british|establish|furnish|danish|swedish|finnish|irish|scottish|jewish|kurdish|fish|rubbish|varnish)$/i.test(w)?'ish':''))) ).length;
  if(en>=2&&en>=uz) return false; if(apos) return true;
  return uz>0&&uz>=en&&uz/words.length>=.15;
}

const read = name => JSON.parse(fs.readFileSync(path.join(ROOT, name), 'utf8'));
const ru = read('assets/i18n/ru.json'), en = read('assets/i18n/en.json'), skip = new Set(read('scripts/i18n-skip.json'));
const missing = [...found].map(([text, info]) => { let i = 0; return { t: text.replace(new RegExp(HOLE, 'g'), '{}'), key: text.replace(new RegExp(HOLE, 'g'), () => '{' + (i++) + '}'), where: [...info.where] }; })
  .filter(isUz).filter(x => !skip.has(x.key) && !(x.key in ru && x.key in en));
missing.forEach(x => console.log(x.where[0] + ': ' + x.key));
console.log(missing.length ? '\nTarjimasi yo\'q: ' + missing.length + ' ta' : 'Hamma matnning tarjimasi bor');
