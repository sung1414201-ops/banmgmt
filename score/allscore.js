/* 관리 → 전체 성적(간부용): 반을 칩으로 깔아 두고 누르면 아래로 그 반의 이번 분기 시험이 시험 단위 블록으로 펼쳐진다.
   표 하나로 합치지 않고 시험마다 따로 칸을 둔다. 학생은 이름·점수만, 평균 미만은 색으로. 2026-12-17
   보는 범위: 실장·원장·부원장 = 전체 · 김나연 = 프리미엄관 · 박수현 = 프리미엄관 아닌 전부(영재관) */
const scopeOf = () => {
  const m = window.ME;
  if (!m) return 'all';
  return m === '김나연' ? 'prem' : m === '박수현' ? 'young' : 'all';
};
const inScope = c => { const s = scopeOf(); return s === 'all' || (s === 'prem' ? premium(c) : !premium(c)); };
const SC_KINDS = ['hl', 'bg', 'nm'];

function scoreClasses() {
  return Object.values(db.classes).filter(c => c.active && !c.hist && inScope(c))
    .sort((a, b) => GROUPS.indexOf(trackOf(db, a).group) - GROUPS.indexOf(trackOf(db, b).group) || a.name.localeCompare(b.name, 'ko', { numeric: true }));
}
/* 그 반의 이번 분기 시험: 분기 없는 반은 최근 석 달 */
function scoreExamsOf(c) {
  const months = trackOf(db, c).months || 3, now = today();
  const key = termInfo(now, months).key;
  return db.exams.filter(e => e.cls && examInClass(db, e, c.key) && scored(e) && (trackOf(db, c).months ? termInfo(e.date, months).key === key : e.date >= checkShift(now, -92)));
}

function scoreBlock(e, c) {
  const st = stats(e), list = cardMembers(e, c.key).filter(s => st.of(s.id).has);
  const vals = list.map(s => st.of(s.id).value).filter(v => v != null), av = mean(vals);
  const cells = list.map(s => { const v = st.of(s.id).value; return `<span class="ascell${av != null && v < av ? ' low' : ''}"><i>${esc(s.name)}</i><b>${f1(v)}</b></span>`; }).join('');
  return `<div class="asblock"><h4>${esc(examName(e))} <small>${e.date}</small></h4>
    <p class="asm">평균 <b>${av == null ? '-' : f1(av)}</b> · 응시 ${list.length}명</p><div class="asgrid">${cells || '<small class="empty">점수 없음</small>'}</div></div>`;
}

function scorePanel(c) {
  const exams = scoreExamsOf(c);
  const body = SC_KINDS.map(k => {
    const mine = exams.filter(e => e.kind === k).sort((a, b) => a.date < b.date ? -1 : 1);
    return mine.length ? `<h5>${KINDS[k].label}</h5><div class="asblocks">${mine.map(e => scoreBlock(e, c)).join('')}</div>` : '';
  }).join('');
  return `<section class="aspanel"><h3>${esc(classLabel(c))}${daysTag(c.key)} <small>${esc(c.teacher)} · ${countIn(c.key)}명</small>
    <button data-ascard="${esc(c.key)}">성적표 화면</button></h3>${body || '<p class="empty">이번 분기에 점수가 들어온 시험이 없습니다.</p>'}</section>`;
}

function viewAllScores() {
  const cls = scoreClasses(), open = view.asOpen = view.asOpen || {};
  const chips = cls.map(c => {
    const n = scoreExamsOf(c).length;
    return `<button class="aschip${open[c.key] ? ' on' : ''}${n ? '' : ' none'}" data-asc="${esc(c.key)}">${esc(classLabel(c))}<small>${n ? n + '개 시험' : '입력 없음'}</small></button>`;
  }).join('');
  const who = scopeOf() === 'all' ? '전체 반' : scopeOf() === 'prem' ? '프리미엄관' : '프리미엄관 외 전체(영재관)';
  return `<h2>전체 성적 <small>${who} · 이번 분기 · 반을 누르면 아래에 펼쳐집니다</small></h2>
    <p><button data-asopen="all">전부 펼치기</button> <button data-asopen="none">전부 접기</button></p>
    <div class="aschips">${chips || '<p class="empty">볼 반이 없습니다.</p>'}</div>
    ${cls.filter(c => open[c.key]).map(scorePanel).join('')}`;
}

document.addEventListener('click', ev => {
  const t = ev.target.closest && ev.target.closest('[data-asc],[data-asopen],[data-ascard],[data-ck]');
  if (!t) return;
  const d = t.dataset;
  if ('asc' in d) { const o = view.asOpen = view.asOpen || {}; o[d.asc] = !o[d.asc]; render(); }
  else if ('asopen' in d) { const o = view.asOpen = {}; if (d.asopen === 'all') scoreClasses().forEach(c => { o[c.key] = true; }); render(); }
  else if ('ascard' in d) { view = { ...view, page: 'card', cls: d.ascard, exam: null }; render(); }
  else if ('ck' in d) { view.ck = d.ck; render(); }
});
