/* 시험지 비교: 같은 시험지(과정·과목·학평/분기·버전)를 치른 서초·대치 평균. 자료 window.PAPERS (이름 없음) */
const paperKey = r => [r.fam === 'GSTOP' ? 'GS' : r.fam, r.course, r.level, r.kind, r.ver].join('|');   // GSTOP 은 GS 와 같은 시험지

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
  const sub = `<h2>시험범위</h2><p class="tabs">${[['range', '시험범위'], ['q', '문항 분석'], ['avg', '평균 비교']].map(([k, v]) => `<button data-ps="${k}" class="${k === ps ? 'on' : ''}">${v}</button>`).join('')}<button data-page="grow">🎯 학생 리포트</button></p>`;
  return sub + (ps === 'range' ? viewRange() : ps === 'q' ? viewQ() : viewAvg());
}

function viewAvg() {
  const all = window.PAPERS || [];
  if (!all.length) return '<p class="empty">평균 자료가 없습니다. \'관리 → 새 자료 불러오기\'로 최신 데이터 파일을 넣으세요.</p>';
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
    return `<div><h3>${esc(rows[0].fam === 'GSTOP' ? 'GS' : rows[0].fam)} ${esc(rows[0].level)} <small>전체 ${cell(rows)} · ${months.length}회 시행 (${String(months[0]).slice(2, 4)}년 ${months[0] % 100}월~${String(months[months.length - 1]).slice(2, 4)}년 ${months[months.length - 1] % 100}월)</small></h3>
      ${window.ME ? ((db.papers[key] || {}).unit ? `<p class="hint">단원: ${esc(db.papers[key].unit)}</p>` : '') : `<p><label>단원 <input data-unit="${esc(key)}" value="${esc((db.papers[key] || {}).unit || '')}" placeholder="한 번만 적으면 됩니다" class="range"></label></p>`}
      <table class="list term"><tr><th>시험 본 달</th><th>서초</th><th>대치</th><th>합친 평균</th></tr>
      ${months.map(m => { const rs = rows.filter(r => r.year * 100 + r.month === m); return `<tr><td>${String(m).slice(2, 4)}년 ${m % 100}월</td><td>${side(rs, '서초')}</td><td>${side(rs, '대치')}</td><td>${cell(rs)}</td></tr>`; }).join('')}
      <tr class="foot"><td>누적 전체</td><td>${side(rows, '서초')}</td><td>${side(rows, '대치')}</td><td><b>${cell(rows)}</b></td></tr></table></div>`;
  }).join('');
  return `
    <p class="empty">같은 시험지를 본 서초+대치 전체 학생의 평균입니다. 2024년부터의 학력평가·분기고사 성적표를 같은 시험지끼리 계속 누적해 합쳤고(GS와 GSTOP 포함), 열리지 않은 파일은 빠져 있습니다. 시험지 버전은 속으로 구분합니다.</p>
    ${pick('pf', groups, view.pf)}${pick('pc', courses, view.pc)}${pick('pk', kinds, view.pk, k => k === '학평' ? '학력평가' : '분기고사')}<div class="pastgrid">${blocks}</div>`;
}

document.addEventListener('click', ev => {
  const b = ev.target.closest('button[data-pf],button[data-pc],button[data-pk]');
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

/* 반 성적표 아래 '시험지 전체 평균'(예전 이름 '총학 평균'): 같은 시험지(과정 레벨·학평/분기·버전)를 본 서초+대치 전체 학생의 평균.
   시험지는 버전(V1·V2)이 돌아가며 나오므로 2024년부터 같은 버전의 성적을 모두 합친다. GS 와 GSTOP 은 같은 시험지라 함께 센다.
   이 시험의 버전은 같은 해·달에 본 성적표에서 읽는다(모르면 같은 해 전체). 자료에 없으면 성적표 파일 한 장에 든 줄로 계산한다. */
const PFAM = { GSTOP: 'GS', GS: 'GS', G: 'GS', FIT: 'FIT', MM: 'BM', BM: 'BM' };
function paperTotals(c, e) {
  if (e.kind !== 'hl' && e.kind !== 'bg') return null;
  const m = c.name.replace(/^GST(?!OP)/, 'GSTOP').match(/^(GSTOP|GS|G|FIT|MM|BM)/), fam = m && PFAM[m[1]];
  const kind = e.kind === 'hl' ? '학평' : '분기', year = yearOf(e), month = monthOf(e), flat = x => String(x).replace(/\s/g, '');
  const all = window.PAPERS || [];
  const out = e.subjects.map((s, i) => {
    /* 3-2 기본 같은 레벨 이름, 공수·중대기는 '기본/심화'가 붙지 않는다 */
    const levels = [flat([s.range || '', s.name].join(' ')), flat(s.range || '')];
    for (const level of levels) {
      const rows = all.filter(p => (!fam || PFAM[p.fam] === fam) && p.kind === kind && flat(p.level) === level);
      if (!rows.length) continue;
      const here = rows.filter(p => p.year === year && p.month === month && p.ver);
      let ver = 0;
      if (here.length) {
        const by = {};
        here.forEach(p => { by[p.ver] = (by[p.ver] || 0) + p.n; });
        ver = +Object.keys(by).sort((a, b) => by[b] - by[a])[0];
      }
      const use = ver ? rows.filter(p => p.ver === ver) : rows.filter(p => p.year === year);
      const n = use.reduce((a, r) => a + r.n, 0);
      if (n) return { avg: use.reduce((a, r) => a + r.sum, 0) / n, n, ver };
    }
    if (e.pool && e.pool.n[i]) return { avg: e.pool.sum[i] / e.pool.n[i], n: e.pool.n[i] };
    return null;
  });
  return out.some(Boolean) ? out : null;
}