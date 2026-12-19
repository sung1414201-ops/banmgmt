/* 엑셀(.xlsx, 예전 '성적입력' 시트 모양)과 성적표 그림(PNG) 저장. 외부 라이브러리 없이 브라우저에서 만든다. */

/* ---------- 압축 없는 zip ---------- */
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function zip(files, type) {
  const enc = new TextEncoder(), body = [], dir = [];
  let at = 0;
  const num = (size, v) => { const b = new Uint8Array(size); for (let i = 0; i < size; i++) b[i] = (v >>> (8 * i)) & 255; return b; };
  files.forEach(([name, content]) => {
    const n = enc.encode(name), d = typeof content === 'string' ? enc.encode(content) : content;
    let c = 0xffffffff;
    for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 255] ^ (c >>> 8);
    c = (c ^ 0xffffffff) >>> 0;
    const common = [num(2, 20), num(2, 0x800), num(2, 0), num(4, 0x00210000), num(4, c), num(4, d.length), num(4, d.length), num(2, n.length), num(2, 0)];
    body.push(num(4, 0x04034b50), ...common, n, d);
    dir.push(num(4, 0x02014b50), num(2, 20), ...common, num(2, 0), num(2, 0), num(2, 0), num(4, 0), num(4, at), n);
    at += 30 + n.length + d.length;
  });
  const size = dir.reduce((a, b) => a + b.length, 0);
  return new Blob([...body, ...dir, num(4, 0x06054b50), num(4, 0), num(2, files.length), num(2, files.length), num(4, size), num(4, at), num(2, 0)], { type });
}

function saveBlob(name, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name.replace(/[\\/:*?"<>|]/g, '_');
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

const examTitle = e => `${e.cls ? classLabel(db.classes[e.cls]) : gradeLabel(e.grade)} ${yearOf(e)}년 ${monthOf(e)}월 ${KINDS[e.kind].label}`;

/* ---------- 엑셀 ---------- */
const FILLS = ['D9D9D9', 'C0C0C0', '99DCE7', 'C0CDEF'];
const colName = i => i < 26 ? String.fromCharCode(65 + i) : colName(Math.floor(i / 26) - 1) + colName(i % 26);

function xlsx(sheetName, rows, widths, merges, heights, land) {
  const styles = ['0|0|0|0'];
  const styleOf = c => {
    const key = [c.fill ? FILLS.indexOf(c.fill) + 2 : 0, c.fmt === '0.0' ? 164 : c.fmt === '0' ? 1 : 0, c.title ? 1 : 0, c.title ? 0 : 1].join('|');
    if (!styles.includes(key)) styles.push(key);
    return styles.indexOf(key);
  };
  const data = rows.map((row, r) => `<row r="${r + 1}"${heights[r] ? ` ht="${heights[r]}" customHeight="1"` : ''}>` + (row || []).map((c, i) => {
    if (!c) return '';
    const at = `r="${colName(i)}${r + 1}" s="${styleOf(c)}"`;
    if (c.v == null || c.v === '') return `<c ${at}/>`;
    return typeof c.v === 'number' ? `<c ${at}><v>${c.v}</v></c>` : `<c ${at} t="inlineStr"><is><t>${esc(c.v)}</t></is></c>`;
  }).join('') + '</row>').join('');
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const pk = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const styleXml = `${X}<styleSheet xmlns="${main}"><numFmts count="1"><numFmt numFmtId="164" formatCode="0.0"/></numFmts>
<fonts count="2"><font><sz val="10"/><name val="맑은 고딕"/></font><font><b/><sz val="18"/><name val="맑은 고딕"/></font></fonts>
<fills count="${FILLS.length + 2}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${FILLS.map(f => `<fill><patternFill patternType="solid"><fgColor rgb="FF${f}"/></patternFill></fill>`).join('')}</fills>
<borders count="2"><border/><border><left style="thin"/><right style="thin"/><top style="thin"/><bottom style="thin"/></border></borders>
<cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="${styles.length}">${styles.map(k => {
    const [fill, fmt, font, border] = k.split('|');
    return `<xf numFmtId="${fmt}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>`;
  }).join('')}</cellXfs></styleSheet>`;
  return zip([
    ['[Content_Types].xml', `${X}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${pk}sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${pk}worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${pk}styles+xml"/></Types>`],
    ['_rels/.rels', `${X}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${X}<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="${sheetName}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${X}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', styleXml],
    ['xl/worksheets/sheet1.xml', `${X}<worksheet xmlns="${main}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${data}</sheetData>${merges.length ? `<mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0" footer="0"/><pageSetup paperSize="9"${land ? ' orientation="landscape" fitToWidth="1" fitToHeight="1"' : ' fitToHeight="0"'}/></worksheet>`]
  ], pk.replace('spreadsheetml.', 'spreadsheetml.sheet'));
}

function examXlsx(e) {
  const st = stats(e), room = roomOf(db, e).filter(s => st.of(s.id).has), byGrade = KINDS[e.kind].by === 'grade';
  const cell = (v, fill, fmt) => ({ v, fill, fmt });
  const r1 = n => n == null ? null : Math.round(n * 10) / 10;
  const label = s => byGrade ? s.name + (s.range || '') : (s.range || '') + s.name;
  const mine = s => { const m = st.of(s.id); const all = nums(m.sub.map(x => x.score)); return { ...m, mean: all.length ? r1(mean(all)) : null }; };
  const rows = [[{ v: '성적입력  ' + examTitle(e), title: true }]], merges = [], widths = [4.5, 9, 13];

  if (byGrade) {
    /* 초등·중등 모의: 요약 3줄 + 이름·반·과목·석차 … 평균·수학석차 */
    const line = (name, f) => {
      const row = [null, null, cell(name, 'C0CDEF')];
      e.subjects.forEach((_, i) => row.push(cell(f(st.subs[i])), null));
      return row;
    };
    rows.push(line('과목별 응시인원', x => x.n + '명'), line('과목별 평균', x => r1(x.avg)), line('최고점수', x => x.max), []);
    const head = ['', '이름', '반', ...e.subjects.flatMap(s => [label(s), '석차']), '평균', '수학석차'];
    rows.push(head.map(v => cell(v, 'C0C0C0')));
    room.forEach((s, n) => {
      const m = mine(s);
      rows.push([cell(n + 1, 'C0CDEF', '0'), cell(s.name), cell(studentClass(db, s, e)),
        ...m.sub.flatMap(x => [cell(x.score, 'C0CDEF'), cell(x.rank)]), cell(m.mean, null, '0.0'), cell(m.rank)]);
    });
    merges.push(`A1:${colName(head.length - 1)}1`);
    e.subjects.forEach(() => widths.push(11, 7));
    widths.push(8, 9);
  } else {
    /* 반별 시험: 총 응시·평균 + 과목(점수·석차·백분위) + 수학평균 */
    const blocks = [...e.subjects.map((s, i) => ({ name: label(s), n: st.subs[i].n, avg: st.subs[i].avg }))];
    const means = room.map(s => mine(s).mean).filter(v => v != null);
    blocks.push({ name: '수학평균', n: means.length, avg: mean(means) });
    rows.push([null, null, cell('총 응시', 'D9D9D9'), ...blocks.flatMap(b => [cell(b.n + '명'), null, null])]);
    rows.push([null, null, cell('평균', 'D9D9D9'), ...blocks.flatMap(b => [cell(r1(b.avg), null, '0.0'), null, null])]);
    const tone = i => i % 2 ? 'C0C0C0' : 'D9D9D9';
    const head = [cell('', 'D9D9D9'), cell('이름', 'D9D9D9'), cell('반', 'D9D9D9'), ...blocks.flatMap((b, i) => {
      const last = i === blocks.length - 1;
      return [cell(b.name, tone(last ? 0 : i)), cell('석차', tone(last ? 0 : i)), cell(last ? '수학백분위' : '백분위', tone(last ? 0 : i))];
    })];
    rows.push(head, head.map(c => cell('', c.fill)));
    head.forEach((_, i) => merges.push(`${colName(i)}4:${colName(i)}5`));
    merges.push(`A1:${colName(head.length - 1)}1`);
    room.forEach((s, n) => {
      const m = mine(s);
      rows.push([cell(n + 1, '99DCE7', '0'), cell(s.name), cell(studentClass(db, s, e)),
        ...m.sub.flatMap(x => [cell(x.score, '99DCE7'), cell(x.rank), cell(r1(x.pct), null, '0.0')]),
        cell(m.mean, '99DCE7', '0.0'), cell(m.rank, '99DCE7'), cell(m.rank ? r1(m.rank / m.n * 100) : null, '99DCE7', '0.0')]);
    });
    blocks.forEach(() => widths.push(9, 6, 8));
  }
  saveBlob(`${examTitle(e)} 성적표.xlsx`, xlsx('성적입력', rows, widths, merges, [30]));
}

/* ---------- 성적표 그림 ---------- */
const KEEP = ('display position top left right bottom width height box-sizing margin-top margin-right margin-bottom margin-left padding-top padding-right padding-bottom padding-left '
  + 'border-top border-right border-bottom border-left border-collapse border-spacing table-layout vertical-align text-align white-space text-wrap line-height letter-spacing word-break '
  + 'font-family font-size font-weight font-style color background-color fill stroke stroke-width stroke-dasharray text-anchor dominant-baseline '
  + 'flex-direction flex-wrap flex-grow flex-shrink flex-basis align-items align-self justify-content gap grid-template-columns overflow opacity z-index min-height border-radius').split(' ');

async function renderCanvas(html) {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:-10000px;top:0;width:210mm';
  box.innerHTML = html;
  document.body.appendChild(box);
  const page = box.firstElementChild;
  page.style.cssText += ';margin:0;box-shadow:none;zoom:1';
  /* 로고가 읽히기 전에 크기를 재면 폭이 0 으로 잡힌다 */
  await Promise.all([...box.querySelectorAll('img')].map(i => i.complete || new Promise(ok => { i.onload = i.onerror = ok; })));
  const w = page.offsetWidth, h = page.offsetHeight;
  const clone = page.cloneNode(true);
  const from = [page, ...page.querySelectorAll('*')], to = [clone, ...clone.querySelectorAll('*')];
  from.forEach((el, i) => {
    const cs = getComputedStyle(el);
    to[i].setAttribute('style', KEEP.map(p => p + ':' + cs.getPropertyValue(p)).join(';'));
  });
  box.remove();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="100%" height="100%"><style xmlns="http://www.w3.org/1999/xhtml">${window.FONT_CSS || ''}</style>${new XMLSerializer().serializeToString(clone)}</foreignObject></svg>`;
  const img = new Image();
  await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('그림 변환 실패')); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
  /* 글꼴이 그림 안에서 다 읽힐 때까지 한 번 그려 보고 기다린 뒤 다시 그린다 */
  if (img.decode) await img.decode().catch(() => {});
  await new Promise(ok => setTimeout(ok, 120));
  const canvas = document.createElement('canvas');
  canvas.width = w * 2; canvas.height = h * 2;
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function pagePng(html) {
  const canvas = await renderCanvas(html);
  const blob = await new Promise(ok => canvas.toBlob(ok, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}

async function pageJpeg(html) {
  const canvas = await renderCanvas(html);
  const blob = await new Promise(ok => canvas.toBlob(ok, 'image/jpeg', 0.92));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w: canvas.width, h: canvas.height };
}

/* ---------- 성적표 그림을 그대로 담은 A4 PDF(장마다 한 장), 외부 라이브러리 없이 ---------- */
function pdfFromJpegPages(pages) {
  const enc = new TextEncoder();
  const chunks = []; let at = 0;
  const push = part => { const b = typeof part === 'string' ? enc.encode(part) : part; chunks.push(b); at += b.length; };
  const offsets = [0];   // offsets[n] = object n 의 시작 위치(1부터 씀)
  const obj = (n, body) => { offsets[n] = at; push(`${n} 0 obj\n${body}\nendobj\n`); };
  const PW = 595.28, PH = 841.89;
  push('%PDF-1.4\n');
  push(new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));   // 이진 파일 표시용 줄(값 자체는 의미 없음)
  const n = pages.length;
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + 3 * i} 0 R`).join(' ')}] /Count ${n} >>`);
  pages.forEach((p, i) => {
    const pg = 3 + 3 * i, im = 4 + 3 * i, ct = 5 + 3 * i;
    obj(pg, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${ct} 0 R >>`);
    offsets[im] = at;
    push(`${im} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.bytes.length} >>\nstream\n`);
    push(p.bytes);
    push('\nendstream\nendobj\n');
    const stream = `${PW.toFixed(2)} 0 0 ${PH.toFixed(2)} 0 0 cm /Im0 Do`;
    obj(ct, `<< /Length ${enc.encode(stream).length} >>\nstream\n${stream}\nendstream`);
  });
  const xrefAt = at;
  const total = 3 + 3 * n;
  push(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let i = 1; i < total; i++) push(String(offsets[i]).padStart(10, '0') + ' 00000 n \n');
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF`);
  return new Blob(chunks, { type: 'application/pdf' });
}

/* 반이름 학생이름(동명이인은 뒤에 번호) — 학년별 모의고사처럼 여러 반이 섞인 목록에서도 구분되게 */
function reportFileName(e, s, seen) {
  seen[s.name] = (seen[s.name] || 0) + 1;
  const cls = studentClass(db, s, e);
  return `${cls ? cls + ' ' : ''}${s.name}${seen[s.name] > 1 ? seen[s.name] : ''}`;
}

async function examImages(e, ids, button) {
  const st = stats(e);
  const list = ids.map(id => db.students[id]).filter(s => s && st.of(s.id).has);
  if (!list.length) { alert('점수가 입력된 학생이 없습니다.'); return; }
  const was = button.textContent, files = [], seen = {};
  button.disabled = true;
  try {
    for (let i = 0; i < list.length; i++) {
      button.textContent = `그림 만드는 중 ${i + 1}/${list.length}`;
      const s = list[i];
      files.push([`${reportFileName(e, s, seen)}.png`, await pagePng(reportFor(db, e, s))]);
    }
    /* 압축하지 않고 '반명 이름.png' 를 하나씩 받는다. 브라우저가 여러 파일 받기를 물으면 '허용' */
    for (let i = 0; i < files.length; i++) {
      button.textContent = `받는 중 ${i + 1}/${files.length}`;
      saveBlob(files[i][0], new Blob([files[i][1]], { type: 'image/png' }));
      await new Promise(ok => setTimeout(ok, 700));
    }
  } catch (err) {
    alert('그림을 만들지 못했습니다. ' + err.message);
  } finally {
    button.disabled = false;
    button.textContent = was;
  }
}

async function examPdfs(e, ids, button) {
  const st = stats(e);
  const list = ids.map(id => db.students[id]).filter(s => s && st.of(s.id).has);
  if (!list.length) { alert('점수가 입력된 학생이 없습니다.'); return; }
  const was = button.textContent, seen = {};
  button.disabled = true;
  try {
    if (list.length === 1) {
      button.textContent = 'PDF 만드는 중...';
      const page = await pageJpeg(reportFor(db, e, list[0]));
      saveBlob(`${examTitle(e)} 성적표 ${reportFileName(e, list[0], seen)}.pdf`, pdfFromJpegPages([page]));
    } else {
      const pages = [];
      for (let i = 0; i < list.length; i++) {
        button.textContent = `PDF 만드는 중 ${i + 1}/${list.length}`;
        pages.push(await pageJpeg(reportFor(db, e, list[i])));
      }
      saveBlob(`${examTitle(e)} 성적표 ${list.length}명.pdf`, pdfFromJpegPages(pages));
    }
  } catch (err) {
    alert('PDF를 만들지 못했습니다. ' + err.message);
  } finally {
    button.disabled = false;
    button.textContent = was;
  }
}

document.addEventListener('click', ev => {
  const b = ev.target.closest('button[data-xlsx], button[data-png]');
  if (!b) return;
  const e = db.exams.find(x => x.id === (b.dataset.eid || view.exam));
  if (!e) return;
  if ('xlsx' in b.dataset) examXlsx(e);
  else examImages(e, b.dataset.png ? b.dataset.png.split(',') : roomOf(db, e).map(s => s.id), b);
});
