/* 시험지 비교: 같은 시험지(과정·과목·학평/분기·버전)를 치른 서초·대치 평균. 자료 window.PAPERS (이름 없음) */
const paperKey = r => [r.fam, r.course, r.level, r.kind, r.ver].join('|');

/* 묶음: GS·FIT 를 초등·중등으로. 과정 번호 4~6 은 초등, BM(예전 MM)은 3학년 과정도 초등 */
const PAPER_GROUPS = ['GS 초등', 'GS/GSTOP 중등', 'FIT 초등', 'FIT 중등', '기타'];
function paperGroup(r) {
  const elem = r.fam === 'BM' || +r.course[0] >= 4;
  if (r.fam === 'GS' || r.fam === 'GSTOP') return elem ? 'GS 초등' : 'GS/GSTOP 중등';
  if (r.fam === 'FIT' || r.fam === 'BM') return elem ? 'FIT 초등' : 'FIT 중등';
  return '기타';
}


function viewPaper() {
  const ps = ['range', 'q', 'avg'].includes(view.ps) ? view.ps : 'range';
  const sub = `<h2>시험지</h2><p class="tabs">${[['range', '범위표'], ['q', '문항 분석'], ['avg', '평균 비교']].map(([k, v]) => `<button data-ps="${k}" class="${k === ps ? 'on' : ''}">${v}</button>`).join('')}</p>`;
  return sub + (ps === 'range' ? viewRange() : ps === 'q' ? viewQ() : viewAvg());
}

function viewAvg() {
  const all = window.PAPERS || [];
  if (!all.length) return '<p class="empty">평균 자료가 없습니다. 아래 \'새 자료 불러오기\'로 최신 데이터 파일을 넣으세요.</p>';
  db.papers = db.papers || {};
  const groups = PAPER_GROUPS.filter(g => all.some(r => paperGroup(r) === g));
  if (!groups.includes(view.pf)) view.pf = groups[0];
  const here = all.filter(r => paperGroup(r) === view.pf);
  const courses = [...new Set(here.map(r => r.course))].sort();
  if (!courses.includes(view.pc)) view.pc = courses[0];
  const mine = here.filter(r => r.course === view.pc);
  const kinds = ['학평', '분기'].filter(k => mine.some(r => r.kind === k));
  if (!kinds.includes(view.pk)) view.pk = kinds[0];
  const list = mine.filter(r => r.kind === view.pk);
  const pick = (name, values, now, label) => `<p class="tabs">${values.map(v => `<button data-${name}="${v}" class="${v === now ? 'on' : ''}">${label ? label(v) : v}</button>`).join('')}</p>`;
  const cell = rows => {
    const n = rows.reduce((a, r) => a + r.n, 0);
    return n ? `${(rows.reduce((a, r) => a + r.sum, 0) / n).toFixed(1)} <small>${n}명</small>` : '';
  };
  const blocks = [...new Set(list.map(paperKey))].sort().map(key => {
    const rows = list.filter(r => paperKey(r) === key);
    const months = [...new Set(rows.map(r => r.year * 100 + r.month))].sort((a, b) => a - b);
    const side = (rs, c) => cell(rs.filter(r => r.campus === c));
    return `<div><h3>${esc(rows[0].fam)} ${esc(rows[0].level)} · ${rows[0].ver ? 'V' + rows[0].ver : '버전 미확인'}</h3>
      ${window.ME ? ((db.papers[key] || {}).unit ? `<p class="hint">단원: ${esc(db.papers[key].unit)}</p>` : '') : `<p><label>단원 <input data-unit="${esc(key)}" value="${esc((db.papers[key] || {}).unit || '')}" placeholder="한 번만 적으면 됩니다" class="range"></label></p>`}
      <table class="list term"><tr><th>시험 본 달</th><th>서초</th><th>대치</th><th>합친 평균</th></tr>
      ${months.map(m => { const rs = rows.filter(r => r.year * 100 + r.month === m); return `<tr><td>${String(m).slice(2, 4)}년 ${m % 100}월</td><td>${side(rs, '서초')}</td><td>${side(rs, '대치')}</td><td>${cell(rs)}</td></tr>`; }).join('')}
      <tr class="foot"><td>전체</td><td>${side(rows, '서초')}</td><td>${side(rows, '대치')}</td><td><b>${cell(rows)}</b></td></tr></table></div>`;
  }).join('');
  return `
    <p class="empty">같은 시험지를 치른 학생들의 평균입니다. 2025·2026년 학력평가·분기고사 성적표가 들어 있고, 열리지 않은 파일은 빠져 있습니다.</p>
    ${pick('pf', groups, view.pf)}${pick('pc', courses, view.pc)}${pick('pk', kinds, view.pk, k => k === '학평' ? '학력평가' : '분기고사')}<div class="pastgrid">${blocks}</div>`;
}

document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-pf],[data-pc],[data-pk]');
  if (!b) return;
  Object.assign(view, b.dataset);
  render();
});
document.addEventListener('change', ev => {
  const key = ev.target.dataset && ev.target.dataset.unit;
  if (!key) return;
  db.papers = db.papers || {};
  db.papers[key] = { unit: ev.target.value.trim() };
  save();
});

/* 반 성적표 아래 '총학 평균': 같은 시험지(과정·과목·학평/분기)를 올해 치른 서초+대치 전체 평균.
   버전·달은 구분하지 않고 합친다. 평균 자료에 없으면(고등 등) 성적표 파일에 같이 들어 있던 줄로 계산한다. */
const PFAM = { GSTOP: 'GSTOP', GS: 'GS', G: 'GS', FIT: 'FIT', MM: 'BM', BM: 'BM' };
function paperTotals(c, e) {
  if (e.kind !== 'hl' && e.kind !== 'bg') return null;
  const m = c.name.match(/^(GSTOP|GS|G|FIT|MM|BM)/), fam = m && PFAM[m[1]];
  const kind = e.kind === 'hl' ? '학평' : '분기', year = yearOf(e), flat = s => String(s).replace(/\s/g, '');
  const out = e.subjects.map((s, i) => {
    const level = flat([s.range || '', s.name].join(' '));
    const rows = (window.PAPERS || []).filter(p => (!fam || p.fam === fam) && p.kind === kind && p.year === year && flat(p.level) === level);
    const n = rows.reduce((a, r) => a + r.n, 0);
    if (n) return { avg: rows.reduce((a, r) => a + r.sum, 0) / n, n };
    if (e.pool && e.pool.n[i]) return { avg: e.pool.sum[i] / e.pool.n[i], n: e.pool.n[i] };
    return null;
  });
  return out.some(Boolean) ? out : null;
}