/* 초등모의고사 지난 기록(읽기 전용). 자료 window.CHO = [{y, m, grade, prog, subjects, rows:[[이름, 점수…]]}] */
function viewChoPast() {
  const all = window.CHO || [];
  if (!all.length) return '';
  const grades = [...new Set(all.map(g => g.grade))].sort();
  if (!grades.includes(view.og)) view.og = grades.includes(view.grade) ? view.grade : grades[grades.length - 1];
  const mine = all.filter(g => g.grade === view.og);
  const months = [...new Set(mine.map(g => g.y * 100 + g.m))].sort((a, b) => b - a);
  if (!months.includes(view.om)) view.om = months[0];
  const label = m => `${String(m).slice(2, 4)}년 ${m % 100}월`;
  const tabs = (name, values, now, text) => `<p class="tabs">${values.map(v => `<button data-${name}="${v}" class="${v === now ? 'on' : ''}">${text(v)}</button>`).join('')}</p>`;
  /* 달이 많아 화살표(이전·다음)와 목록으로 고른다. months 는 최근 달부터 */
  const stepper = (values, now, text) => {
    const i = values.indexOf(now);
    const arrow = (v, mark, name) => `<button class="arrow" ${v ? `data-om="${v}"` : 'disabled'} aria-label="${name}">${mark}</button>`;
    return `<p class="stepper">${arrow(values[i + 1], '‹', '이전 시험')}<select id="oms">${values.map(v => `<option value="${v}"${v === now ? ' selected' : ''}>${text(v)}</option>`).join('')}</select>${arrow(values[i - 1], '›', '다음 시험')}</p>`;
  };
  return `<div class="past"><h2>지난 기록</h2>
    <p class="empty">서초 성적표 파일에 있던 점수입니다. 고치는 곳이 아니라 보는 곳입니다.</p>
    <p class="find"><label>학생 이름으로 찾기 <input id="oq" class="range" placeholder="이름 입력" value="${esc(view.oq || '')}"></label></p>
    <div id="ofound">${choFound()}</div>
    ${tabs('og', grades, view.og, gradeLabel)}${stepper(months, view.om, label)}
    <div class="pastgrid">${mine.filter(g => g.y * 100 + g.m === view.om).map(choTable).join('')}</div></div>`;
}

/* 성적 보기: 이 사이트에 입력된 모의고사 점수(초등·중등). 내 반 학생이 위, 그다음 합계순. 2026-12-19 */
function viewScores(k, gs) {
  const me = teacher || window.ME || '';
  const list = db.exams.filter(e => e.kind === k && e.grade === view.grade && scored(e)).sort((a, b) => b.date.localeCompare(a.date));
  const tabs = `<p class="tabs">${gs.map(g => `<button data-grade="${g}" class="${g === view.grade ? 'on' : ''}">${gradeLabel(g)}</button>`).join('')}</p>`;
  const table = e => {
    const rows = Object.entries(e.scores).filter(([, v]) => nums(v).length).map(([id, v]) => {
      const s = db.students[id], c = s && mainClass(db, s);
      return { s, c, v, sum: nums(v).reduce((a, x) => a + +x, 0), mine: !!(me && c && teaches(db, c, me)) };
    }).filter(r => r.s).sort((a, b) => (b.mine - a.mine) || (b.sum - a.sum));
    const avg = i => { const x = rows.map(r => r.v[i]).filter(n => n != null && n !== '').map(Number); return x.length ? f1(x.reduce((a, b) => a + b, 0) / x.length) : ''; };
    const many = e.subjects.length > 1;
    return `<table class="list term"><tr><th>이름</th><th>반</th>${e.subjects.map(s => `<th>${esc(s.name)}</th>`).join('')}${many ? '<th>합계</th>' : ''}</tr>
      ${rows.map(r => `<tr${r.mine ? ' class="mine"' : ''}><td>${esc(r.s.name)}</td><td>${r.c ? esc(classLabel(r.c)) : ''}</td>${e.subjects.map((s, i) => `<td>${r.v[i] == null || r.v[i] === '' ? '' : f0(+r.v[i])}</td>`).join('')}${many ? `<td>${f0(r.sum)}</td>` : ''}</tr>`).join('')}
      <tr class="foot"><td>평균</td><td></td>${e.subjects.map((s, i) => `<td>${avg(i)}</td>`).join('')}${many ? '<td></td>' : ''}</tr></table>`;
  };
  return `${tabs}${list.length ? list.map((e, i) => `<details class="fold"${i ? '' : ' open'}><summary>${esc(e.date)} <small>${scored(e)}명</small></summary>${table(e)}</details>`).join('') : '<p class="empty">이 학년에 입력된 점수가 아직 없습니다.</p>'}`;
}

const choSum = row => row.slice(1).reduce((a, x) => a + (x || 0), 0);
const choAvg = (g, i) => {
  const v = g.rows.map(r => r[i + 1]).filter(x => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};
const choHead = g => g.subjects.map(s => `<th>${esc(s.name)}${s.range ? ` <small>${esc(s.range)}</small>` : ''}</th>`).join('');

function choTable(g) {
  const rows = [...g.rows].sort((a, b) => choSum(b) - choSum(a));
  return `<div><h3>${esc(g.prog || '초등모의고사')} <small>${rows.length}명</small></h3>
    <table class="list"><tr><th>이름</th>${choHead(g)}<th>합계</th></tr>
    ${rows.map(r => `<tr><td>${esc(r[0])}</td>${g.subjects.map((s, i) => `<td>${r[i + 1] == null ? '' : f0(r[i + 1])}</td>`).join('')}<td>${f0(choSum(r))}</td></tr>`).join('')}
    <tr class="foot"><td>평균</td>${g.subjects.map((s, i) => `<td>${choAvg(g, i) == null ? '' : f1(choAvg(g, i))}</td>`).join('')}<td></td></tr></table></div>`;
}

/* 한 학생의 지난 점수를 달 순서로 */
function choFound() {
  const q = (view.oq || '').trim();
  if (q.length < 2) return '';
  const hits = [];
  (window.CHO || []).forEach(g => g.rows.forEach(r => { if (r[0].includes(q)) hits.push({ g, r }); }));
  if (!hits.length) return '<p class="empty">그 이름의 기록이 없습니다.</p>';
  hits.sort((a, b) => a.r[0].localeCompare(b.r[0], 'ko') || (b.g.y * 100 + b.g.m) - (a.g.y * 100 + a.g.m));
  return `<table class="list"><tr><th>이름</th><th>시험 본 달</th><th>학년</th><th>점수 (그때 평균)</th></tr>
    ${hits.slice(0, 80).map(({ g, r }) => `<tr><td>${esc(r[0])}</td><td>${String(g.y).slice(2)}년 ${g.m}월</td><td>${gradeLabel(g.grade)}</td>
      <td>${g.subjects.map((s, i) => r[i + 1] == null ? null : `<span class="nw">${esc(s.name)} ${f0(r[i + 1])} (${f1(choAvg(g, i))})</span>`).filter(Boolean).join(' / ')}</td></tr>`).join('')}</table>`;
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-og],[data-om]');
    if (!b) return;
    if (b.dataset.og) view.og = +b.dataset.og;
    else view.om = +b.dataset.om;
    render();
  });
  document.addEventListener('change', ev => {
    if (ev.target.id !== 'oms') return;
    view.om = +ev.target.value;
    render();
  });
  document.addEventListener('input', ev => {
    if (ev.target.id !== 'oq') return;
    view.oq = ev.target.value;
    $('#ofound').innerHTML = choFound();
  });
}
