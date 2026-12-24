/* ═══════════════════════════════════════
   PREZENTATSIYA: MOLIYAVIY HISOB
   Sonlarni odam kiritadi va har biriga manba yozadi. Bittasi yetishmasa, hisob chiqmaydi:
   prezentatsiyada uning o'rniga savdo bazasi sonlari turadi.
═══════════════════════════════════════ */
var TEASER_YEARS = 10, TEASER_DISCOUNT = .12, TEASER_MAX_IRR = 10;
var TEASER_INPUTS = [
  { id: 'capex', label: 'Investitsiya, mln $', max: 5000 },
  { id: 'capacity', label: 'Yillik hajm (to\'liq quvvatda)', max: 1e12 },
  { id: 'price', label: 'Bir birlik narxi, $', max: 1e9 },
  { id: 'variable', label: 'O\'zgaruvchan xarajat, tushumning %', max: 100, isZeroOk: true },
  { id: 'fixed', label: 'Doimiy xarajat, yiliga mln $', max: 5000, isZeroOk: true },
  { id: 'ramp1', label: '1-yil quvvati, %', max: 100 },
  { id: 'ramp2', label: '2-yil quvvati, %', max: 100 }
];

function parseTeaserNumber(text){
  var clean = String(text == null ? '' : text).replace(/[\s\u00a0]/g, '').replace(',', '.');
  return /^\d+(\.\d+)?$/.test(clean) ? Number(clean) : NaN;
}

/* values, sources: { id: matn }. Qaytadi: { state: 'empty' | 'partial' | 'ready', problems, numbers } */
function readFinanceInputs(values, sources){
  if(!TEASER_INPUTS.some(function(f){ return String(values[f.id] || '').trim(); })) return { state: 'empty', problems: [], numbers: null };
  var numbers = {}, problems = [];
  TEASER_INPUTS.forEach(function(f){
    var n = parseTeaserNumber(values[f.id]);
    if(isNaN(n) || n > f.max || (n === 0 && !f.isZeroOk)) problems.push(f.label + ': son to\'g\'ri kiritilmagan');
    else if(!String(sources[f.id] || '').trim()) problems.push(f.label + ': manbasi yozilmagan');
    numbers[f.id] = n;
  });
  if(!String(values.unit || '').trim()) problems.push('O\'lchov birligi yozilmagan (masalan, t yoki m²)');
  return { state: problems.length ? 'partial' : 'ready', problems: problems, numbers: problems.length ? null : Object.assign(numbers, { unit: String(values.unit).trim() }) };
}

function presentValue(flows, rate){ return flows.reduce(function(sum, flow, i){ return sum + flow / Math.pow(1 + rate, i + 1); }, 0); }

/* Puli 10 yilda qaytmasa, null */
function findIrr(capex, flows){
  if(presentValue(flows, 0) <= capex) return null;
  var low = 0, high = TEASER_MAX_IRR;
  if(presentValue(flows, high) > capex) return null;
  for(var i = 0; i < 80; i++){ var mid = (low + high) / 2; if(presentValue(flows, mid) > capex) low = mid; else high = mid; }
  return low;
}

function findPayback(capex, flows){
  var left = capex;
  for(var i = 0; i < flows.length; i++){
    if(flows[i] > 0 && flows[i] >= left) return i + left / flows[i];
    left -= flows[i];
  }
  return null;
}

/* Hammasi mln dollarda, soliqdan oldin, oxiridagi qoldiq qiymat qo'shilmaydi */
function calculateTeaserFinance(n){
  var full = n.capacity * n.price / 1e6, years = [];
  for(var i = 0; i < TEASER_YEARS; i++){
    var revenue = full * (i === 0 ? n.ramp1 / 100 : i === 1 ? n.ramp2 / 100 : 1);
    years.push({ revenue: revenue, ebitda: revenue * (1 - n.variable / 100) - n.fixed });
  }
  var flows = years.map(function(y){ return y.ebitda; });
  return { inputs: n, revenue: full, ebitda: years[TEASER_YEARS - 1].ebitda, years: years, npv: presentValue(flows, TEASER_DISCOUNT) - n.capex, irr: findIrr(n.capex, flows), payback: findPayback(n.capex, flows) };
}

/* Namunadagi 4-slayd: soliq imtiyozi muddati investitsiya hajmiga bog'liq */
function taxHolidayYears(capex){ return capex >= 15 ? 10 : capex >= 5 ? 5 : capex >= 3 ? 3 : 0; }

