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

/* 성적 보기: 이 사이트에 입력된 모의고사 점수(초등·중등). 석차(환산평균) 순, 내 반 학생은 색으로 표시. 2026-12-29 */
function viewScores(k, gs) {
  const me = teacher || window.ME || '';
  const list = db.exams.filter(e => e.kind === k && e.grade === view.grade && scored(e)).sort((a, b) => b.date.localeCompare(a.date));
  const tabs = `<p class="tabs">${gs.map(g => `<button data-grade="${g}" class="${g === view.grade ? 'on' : ''}">${gradeLabel(g)}</button>`).join('')}</p>`;
  const table = e => {
    const st = stats(e);
    const rows = Object.entries(e.scores).filter(([, v]) => nums(v).length).map(([id, v]) => {
      const s = db.students[id], c = s && mainClass(db, s), r = st.of(id);
      return { s, c, v, value: r.value, rank: r.rank, n: r.n, mine: !!(me && c && teaches(db, c, me)) };
    }).filter(r => r.s).sort((a, b) => (a.rank || 1e9) - (b.rank || 1e9) || a.s.name.localeCompare(b.s.name, 'ko'));
    const many = e.subjects.length > 1;
    const total = mean(rows.map(r => r.value).filter(v => v != null));
    return `<table class="list term"><tr><th>이름</th><th>반</th>${e.subjects.map(s => `<th>${esc(s.name)}</th>`).join('')}${many ? `<th>${avgName(e)}</th>` : ''}<th>석차</th></tr>
      ${rows.map(r => `<tr${r.mine ? ' class="mine"' : ''}><td>${esc(r.s.name)}</td><td>${r.c ? esc(classLabel(r.c)) : ''}</td>${e.subjects.map((s, i) => `<td>${r.v[i] == null || r.v[i] === '' ? '' : f0(+r.v[i])}</td>`).join('')}${many ? `<td>${r.value == null ? '' : f1(r.value)}</td>` : ''}<td>${r.rank ? r.rank + '/' + r.n : '-'}</td></tr>`).join('')}
      <tr class="foot"><td>평균</td><td></td>${e.subjects.map((s, i) => `<td>${st.subs[i].avg == null ? '' : f1(st.subs[i].avg)}</td>`).join('')}${many ? `<td>${total == null ? '' : f1(total)}</td>` : ''}<td></td></tr></table>`;
  };
  return `${tabs}${list.length ? list.map((e, i) => `<details class="fold"${i ? '' : ' open'}><summary>${esc(e.date)}${e.prog ? ` <b>${esc(e.prog)}반 시험지</b>` : ''} <small>${scored(e)}명</small></summary>${table(e)}</details>`).join('') : '<p class="empty">이 학년에 입력된 점수가 아직 없습니다.</p>'}`;
}

const choAvg = (g, i) => {
  const v = g.rows.map(r => r[i + 1]).filter(x => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};
const choHead = g => g.subjects.map(s => `<th>${esc(s.name)}${s.range ? ` <small>${esc(s.range)}</small>` : ''}</th>`).join('');

/* 지난 기록도 100점 환산 평균으로. 파일에 있던 「평균」 열은 계산에서 뺀다 */
function choTable(g) {
  const cols = g.subjects.map((s, i) => !/평균/.test(s.name) && g.rows.some(r => r[i + 1] != null) ? i : -1).filter(i => i >= 0);
  const conv = r => cols.length && cols.every(i => r[i + 1] != null) ? cols.reduce((a, i) => a + r[i + 1] / (g.subjects[i].max || 100) * 100, 0) / cols.length : null;
  const all = g.rows.map(conv).filter(v => v != null);
  const rows = g.rows.map(r => ({ r, v: conv(r) })).sort((a, b) => (b.v == null ? -1 : b.v) - (a.v == null ? -1 : a.v));
  return `<div><h3>${esc(g.prog || '초등모의고사')} <small>${rows.length}명</small></h3>
    <table class="list"><tr><th>이름</th>${choHead(g)}<th>환산평균</th><th>석차</th></tr>
    ${rows.map(({ r, v }) => `<tr><td>${esc(r[0])}</td>${g.subjects.map((s, i) => `<td>${r[i + 1] == null ? '' : f0(r[i + 1])}</td>`).join('')}<td>${v == null ? '' : f1(v)}</td><td>${v == null ? '-' : rankIn(v, all) + '/' + all.length}</td></tr>`).join('')}
    <tr class="foot"><td>평균</td>${g.subjects.map((s, i) => `<td>${choAvg(g, i) == null ? '' : f1(choAvg(g, i))}</td>`).join('')}<td>${all.length ? f1(all.reduce((a, b) => a + b, 0) / all.length) : ''}</td><td></td></tr></table></div>`;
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
