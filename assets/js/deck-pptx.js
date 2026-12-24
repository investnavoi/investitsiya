/* ═══════════════════════════════════════
   PREZENTATSIYA: PowerPoint faylini to'ldirish.
   Namuna dizayni o'zgarmaydi: faqat yozuvlar, diagramma sonlari va muqova rasmi almashadi.
═══════════════════════════════════════ */
/* Fayl nomlarida "teaser" so'zi yo'q: reklama bloklovchilar uni reklama deb to'sib qo'yadi */
var TEASER_TEMPLATE = 'assets/templates/deck-en.pptx?v=1';
var TEASER_MARBLE_PHOTO = 'assets/templates/deck-cover-marble.jpg';
var TEASER_SHAPE = /<p:(sp|cxnSp|pic|graphicFrame)>[\s\S]*?<\/p:\1>/g;
var TEASER_SOURCE_POS = { 2: [480000, 6330000], 3: [480000, 6330000], 4: [480000, 6480000] };
var TEASER_PHOTO = { width: 1086, height: 1620 };

var PLAIN_ZIP = { createFolders: false }; // papka yozuvlari bo'lsa, bulut xizmatlari faylni ocholmasligi mumkin

function escapeXml(text){
  return String(text).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function sourceShape(slideNumber, text){
  var pos = TEASER_SOURCE_POS[slideNumber];
  return '<p:sp><p:nvSpPr><p:cNvPr id="900" name="Sources"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="' + pos[0] + '" y="' + pos[1] + '"/><a:ext cx="11232000" cy="250000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>' +
    '<p:txBody><a:bodyPr wrap="square" lIns="0" rIns="0" tIns="0" bIns="0" anchor="t"/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="800" i="1"><a:solidFill><a:srgbClr val="8A93A3"/></a:solidFill><a:latin typeface="Segoe UI"/></a:rPr><a:t>' + escapeXml(text) + '</a:t></a:r></a:p></p:txBody></p:sp>';
}

/* colors: [shakl foni yoki null, yozuv rangi] */
function recolorShape(shape, colors){
  var parts = shape.split('<p:txBody>');
  var box = colors[0] ? parts[0].replace(/(<\/a:prstGeom><a:solidFill><a:srgbClr val=")[0-9A-F]{6}/, '$1' + colors[0]) : parts[0];
  return box + '<p:txBody>' + parts[1].replace(/(<a:srgbClr val=")[0-9A-F]{6}/g, '$1' + colors[1]);
}

function fillSlideXml(xml, slide, slideNumber){
  var used = {};
  var filled = xml.replace(TEASER_SHAPE, function(shape){
    var id = Number((shape.match(/<p:cNvPr id="(\d+)"/) || [])[1]);
    if(slide.remove.indexOf(id) !== -1) return '';
    var out = slide.recolor[id] ? recolorShape(shape, slide.recolor[id]) : shape, runs = slide.texts[id];
    if(!runs) return out;
    var i = 0;
    used[id] = true;
    return out.replace(/<a:t>[^<]*<\/a:t>|<a:t\/>/g, function(){ return '<a:t>' + escapeXml(runs[i++] || '') + '</a:t>'; });
  });
  var lost = Object.keys(slide.texts).filter(function(id){ return !used[id]; });
  if(lost.length) throw new Error('Namunada ' + slideNumber + '-slaydning ' + lost.join(', ') + '-yozuvi topilmadi');
  return slide.source ? filled.replace('</p:spTree>', sourceShape(slideNumber, slide.source) + '</p:spTree>') : filled;
}

function chartPoints(values){ return '<c:ptCount val="' + values.length + '"/>' + values.map(function(v, i){ return '<c:pt idx="' + i + '"><c:v>' + escapeXml(v) + '</c:v></c:pt>'; }).join(''); }

function fillChartXml(xml, chart){
  var index = 0, last = chart.categories.length + 1, all = chart.series.reduce(function(list, s){ return list.concat(s.values); }, []);
  var filled = xml.replace(/<c:ser>[\s\S]*?<\/c:ser>/g, function(ser){
    var s = chart.series[index], column = String.fromCharCode(66 + index++);
    if(!s) return '';
    return ser.replace(/<c:tx>[\s\S]*?<\/c:tx>/, '<c:tx><c:strRef><c:f>Sheet1!$$' + column + '$$1</c:f><c:strCache>' + chartPoints([s.name]).replace(/\$/g, '$$$$') + '</c:strCache></c:strRef></c:tx>')
      .replace(/<c:cat>[\s\S]*?<\/c:cat>/, function(){ return '<c:cat><c:strRef><c:f>Sheet1!$A$2:$A$' + last + '</c:f><c:strCache>' + chartPoints(chart.categories) + '</c:strCache></c:strRef></c:cat>'; })
      .replace(/<c:val>[\s\S]*?<\/c:val>/, function(){ return '<c:val><c:numRef><c:f>Sheet1!$' + column + '$2:$' + column + '$' + last + '</c:f><c:numCache><c:formatCode>General</c:formatCode>' + chartPoints(s.values) + '</c:numCache></c:numRef></c:val>'; });
  });
  return filled.replace(/<c:max val="[^"]*"\/>/, '<c:max val="' + Math.max.apply(null, all) * 1.3 + '"/>').replace(/<c:min val="[^"]*"\/>/, '<c:min val="' + Math.min(0, Math.min.apply(null, all) * 1.3) + '"/>');
}

/* Diagramma ichidagi Excel jadvali: "Edit data" bosilganda ham to'g'ri sonlar chiqadi */
function chartSheetXml(chart){
  function cell(ref, value){ return typeof value === 'number' ? '<c r="' + ref + '"><v>' + value + '</v></c>' : '<c r="' + ref + '" t="inlineStr"><is><t>' + escapeXml(value) + '</t></is></c>'; }
  var rows = [[''].concat(chart.series.map(function(s){ return s.name; }))].concat(chart.categories.map(function(c, i){ return [c].concat(chart.series.map(function(s){ return s.values[i]; })); }));
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + rows.map(function(row, r){
    return '<row r="' + (r + 1) + '">' + row.map(function(v, c){ return cell(String.fromCharCode(65 + c) + (r + 1), v); }).join('') + '</row>';
  }).join('') + '</sheetData></worksheet>';
}

async function fillTeaserFile(templateBytes, plan, photoBytes){
  var zip = await JSZip.loadAsync(templateBytes);
  for(var n in plan.slides){
    var path = 'ppt/slides/slide' + n + '.xml';
    zip.file(path, fillSlideXml(await zip.file(path).async('string'), plan.slides[n], n), PLAIN_ZIP);
  }
  for(var c in plan.charts){
    var chartPath = 'ppt/charts/chart' + c + '.xml';
    zip.file(chartPath, fillChartXml(await zip.file(chartPath).async('string'), plan.charts[c]), PLAIN_ZIP);
    var rels = await zip.file('ppt/charts/_rels/chart' + c + '.xml.rels').async('string');
    var bookPath = 'ppt/embeddings/' + rels.match(/embeddings\/([^"]+)"/)[1];
    var book = await JSZip.loadAsync(await zip.file(bookPath).async('uint8array'));
    book.file('xl/worksheets/sheet1.xml', chartSheetXml(plan.charts[c]), PLAIN_ZIP);
    zip.file(bookPath, await book.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }), PLAIN_ZIP);
  }
  if(photoBytes) zip.file('ppt/media/image1.jpg', photoBytes, PLAIN_ZIP);
  return zip;
}

/* Muqova rasmi: joyiga kesib moslanadi, tepasi oqartiriladi (HS kod o'qilsin), pasti namunadagi ko'k rangda */
/* source: tanlangan fayl, saytdagi rasm manzili yoki null */
async function makeTeaserPhoto(source){
  var W = TEASER_PHOTO.width, H = TEASER_PHOTO.height, canvas = document.createElement('canvas'), g = canvas.getContext('2d');
  canvas.width = W; canvas.height = H;
  if(source){
    var picture = await createImageBitmap(typeof source === 'string' ? await (await fetch(source)).blob() : source), scale = Math.max(W / picture.width, H / picture.height);
    g.drawImage(picture, (W - picture.width * scale) / 2, (H - picture.height * scale) / 2, picture.width * scale, picture.height * scale);
    var veil = g.createLinearGradient(0, 0, 0, H * .38);
    veil.addColorStop(0, 'rgba(255,255,255,.82)'); veil.addColorStop(.6, 'rgba(255,255,255,.62)'); veil.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = veil; g.fillRect(0, 0, W, H * .38);
  } else {
    var plainFill = g.createLinearGradient(0, 0, W * .4, H);
    plainFill.addColorStop(0, '#EEF1F7'); plainFill.addColorStop(.45, '#B7C3D9'); plainFill.addColorStop(1, '#13294B');
    g.fillStyle = plainFill; g.fillRect(0, 0, W, H);
  }
  var blob = await new Promise(function(done){ canvas.toBlob(done, 'image/jpeg', .88); });
  return new Uint8Array(await blob.arrayBuffer());
}

async function buildTeaserBlob(data, photo){
  var response = await fetch(TEASER_TEMPLATE);
  if(!response.ok) throw new Error('Namuna fayli ochilmadi (' + response.status + ')');
  var zip = await fillTeaserFile(await response.arrayBuffer(), composeTeaser(data), await makeTeaserPhoto(photo));
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', compression: 'DEFLATE' });
}
