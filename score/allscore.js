/* 관리 → 전체 성적(간부용, 2026-12-17 개편).
   GS · FIT · 매쓰마일 · 초등모의고사 · 기타 를 탭으로 고르고(뾰로롱 애니메이션은 기존 #app.pop 재사용),
   과정 탭 안에서는 초등·중등·고등으로 나눠 반마다 둥근 타일을 늘어놓는다. 타일 머리(화살표)를 누르면
   그 자리에서 펼쳐져 학생별 표(이름 · 등수/인원 · 학력평가 · 분기고사)를 보여주고, 여러 타일을 동시에
   열어 둘 수 있다. 누적모의고사는 상세 표 없이 타일 머리에 평균만(상세는 '성적표 화면' 버튼에서).
   초등모의고사는 학년이 타일이 되어 최근 두 회차를 표로, 그 전 회차는 평균 한 줄로 보여준다.
   반 구성은 매번 db.classes/db.exams 에서 guessTrack 으로 다시 계산하므로 분기가 바뀌어 반이 바뀌어도
   이 파일을 손댈 필요가 없다. 보는 범위: 실장·원장·부원장 = 전체 · 김나연 = 프리미엄관 · 박수현 = 프리미엄관 아닌 전부(영재관) */
const scopeOf = () => {
  const m = window.ME;
  if (!m) return 'all';
  return m === '김나연' ? 'prem' : m === '박수현' ? 'young' : 'all';
};
const inScope = c => { const s = scopeOf(); return s === 'all' || (s === 'prem' ? premium(c) : !premium(c)); };

/* 반 이름으로 과정(GS·FIT·매쓰마일·기타)과 학년대(초등·중등·고등)를 가른다.
   trackOf 의 group 은 프리미엄관이면 덮어써지므로, 과정은 항상 guessTrack 원본으로 본다 */
function progGradeOf(c) {
  const g = guessTrack(c.name).group;
  if (g === '매쓰마일') return ['매쓰마일', ''];
  const m = g.match(/^(GS|FIT) (초등|중등|고등)$/);
  return m ? [m[1], m[2]] : ['기타', ''];
}
const AS_GRADES = ['초등', '중등', '고등'];
const CHO_GRADES = [1, 2, 3, 4, 5, 6];

function scoreClasses() {
  return Object.values(db.classes).filter(c => c.active && !c.hist && inScope(c));
}
/* 그 반의 이번 분기 시험: 분기 없는 반은 최근 석 달 */
function scoreExamsOf(c) {
  const months = trackOf(db, c).months || 3, now = today();
  const key = termInfo(now, months).key;
  return db.exams.filter(e => e.cls && examInClass(db, e, c.key) && scored(e) && (trackOf(db, c).months ? termInfo(e.date, months).key === key : e.date >= checkShift(now, -92)));
}

/* ---- 공통 타일·표 ---- */
/* 담임 색: 담임 이름 가나다순으로 고정 배정 */
const TCOLORS = [['#2f9c95', '#e5f3f2'], ['#8b6fc7', '#efeafa'], ['#d0607a', '#fbeaee'], ['#7d8c35', '#f0f3e0'], ['#3d8fd1', '#e6f1fb'], ['#e08a54', '#fceee4'], ['#8d4f7d', '#f4e8f1'],
  ['#3f7d52', '#e6f1e9'], ['#9a7357', '#f3ece6'], ['#3f4f99', '#e8eaf6'], ['#d9669f', '#fbe9f2'], ['#3fae86', '#e4f6ef'], ['#b9952a', '#f8f1d9'], ['#66788a', '#ebeef2']];
function teacherColor(t) {
  const all = [...new Set(Object.values(db.classes).filter(c => c.active && !c.hist && c.teacher).map(c => c.teacher))].sort((a, b) => a.localeCompare(b, 'ko'));
  const i = all.indexOf(t);
  return i < 0 ? null : TCOLORS[i % TCOLORS.length];
}

function asTile(key, headHtml, subHtml, bodyHtml, color) {
  const open = (view.asOpen = view.asOpen || {})[key];
  return `<div class="as-tile${open ? ' open' : ''}"${color ? ` style="border-left:6px solid ${color[0]}"` : ''}>
    <div class="as-top" data-astop="${esc(key)}"><span><b>${headHtml}</b><small>${subHtml}</small></span><span class="as-arrow">⌄</span></div>
    <div class="as-wrap"><div class="as-inner"><div class="as-body">${bodyHtml}</div></div></div></div>`;
}
/* rows: [{name, rank, n, cols:[점수|null, ...]}], cols: 그 열들의 제목
   hist: 같은 시험지 버전의 역대 평균 한 줄을 평균 아래 덧붙일 때 [{avg,n}|null, ...] (열 순서는 cols와 같음) */
function asTable(cols, rows, hist, daechi) {
  if (!rows.length) return '<p class="empty">점수가 없습니다.</p>';
  const avgCols = cols.map((_, i) => mean(rows.map(r => r.cols[i]).filter(v => v != null)));
  const cell = (v, i) => `<td class="sc${v != null && avgCols[i] != null && v < avgCols[i] ? ' low' : ''}">${v == null ? '-' : f1(v)}</td>`;
  const histCell = h => `<td class="sc">${h ? f1(h.avg) : '-'}</td>`;
  const showHist = hist && hist.some(Boolean);
  return `<table class="as-ct"><tr><th>이름</th>${cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr>
    ${rows.map(r => `<tr><td>${esc(r.name)}${r.rank ? `<span class="as-rk">${r.rank}/${r.n}</span>` : ''}</td>${r.cols.map(cell).join('')}</tr>`).join('')}
    <tr class="avg"><td>평균</td>${avgCols.map(cell).join('')}</tr>
    ${showHist ? `<tr class="hist"><td>역대평균<small>(서초+대치)</small></td>${hist.map(histCell).join('')}</tr>` : ''}
    ${daechi && daechi.some(Boolean) ? `<tr class="hist"><td>대치평균<small>(같은 달)</small></td>${daechi.map(histCell).join('')}</tr>` : ''}</table>`;
}

/* ---- 과정 반 타일: 학력평가·분기고사 표 + 누적모의고사는 평균만 ---- */
function classTile(c) {
  const exams = scoreExamsOf(c);
  const nm = exams.filter(e => e.kind === 'nm');
  const hl = exams.filter(e => e.kind === 'hl').sort((a, b) => a.date < b.date ? 1 : -1)[0];
  const bg = exams.filter(e => e.kind === 'bg').sort((a, b) => a.date < b.date ? 1 : -1)[0];
  const nmVals = nm.flatMap(e => cardMembers(e, c.key).map(s => stats(e).of(s.id)).filter(v => v.has).map(v => v.value));
  const nmAvg = mean(nmVals);
  const stHl = hl && stats(hl), stBg = bg && stats(bg);
  const room = cardMembers(hl || bg || nm[0] || { cls: c.key, scores: {}, extra: [] }, c.key);
  const rows = room.map(s => {
    const vh = stHl ? stHl.of(s.id) : { has: false }, vb = stBg ? stBg.of(s.id) : { has: false };
    const main = vb.has ? vb : vh;
    return { name: s.name, rank: main.has ? main.rank : null, n: main.n, cols: [vh.has ? vh.value : null, vb.has ? vb.value : null] };
  }).filter(r => r.cols.some(v => v != null));
  const hHist = paperAvg(hl, c), bHist = paperAvg(bg, c);
  const verSub = [hl && verTag(hl) ? `학평${verTag(hl)}` : '', bg && verTag(bg) ? `분기${verTag(bg)}` : ''].filter(Boolean).join('·');
  const col = teacherColor(c.teacher);
  const sub = `<span class="as-tch"${col ? ` style="background:${col[1]};color:${col[0]}"` : ''}>${esc(c.teacher)}</span> ${countIn(c.key)}명${nmAvg != null ? ` · 누적 ${f1(nmAvg)}` : ''}${verSub ? ` · ${verSub}` : ''}`;
  const body = `<p class="as-link"><button data-ascard="${esc(c.key)}">성적표 화면 →</button></p>${asTable(['학력평가', '분기고사'], rows, [hHist, bHist], [paperAvg(hl, c, true), paperAvg(bg, c, true)])}`;
  return asTile('c:' + c.key, esc(classLabel(c)) + daysTag(c.key), sub, body, col);
}

/* ---- 초등모의고사 타일: 학년 하나가 타일, 최근 두 회차는 표로 그 전은 평균 한 줄 ----
   (지난 분기 넘어가며 모아 둔 지난 기록(window.CHO)은 아직 포함하지 않음 — 넣게 되면 여기만 고치면 된다) */
function choTile(g) {
  const all = db.exams.filter(e => e.kind === 'cho' && e.grade === g && scored(e)).sort((a, b) => a.date < b.date ? 1 : -1);
  const recent = all.slice(0, 2), older = all.slice(2);
  const olderAvg = mean(older.flatMap(e => roomOf(db, e).map(s => stats(e).of(s.id)).filter(v => v.has).map(v => v.value)));
  const room = recent.length ? roomOf(db, recent[0]) : [];
  const sts = recent.map(e => stats(e));
  const rows = room.map(s => {
    const cols = sts.map(st => { const v = st.of(s.id); return v.has ? v.value : null; });
    const main = sts.length ? sts[sts.length - 1].of(s.id) : null;
    return { name: s.name, rank: main && main.has ? main.rank : null, n: main ? main.n : null, cols };
  }).filter(r => r.cols.some(v => v != null));
  const n = Object.values(db.students).filter(s => s.status === '재원' && s.grade === g).length;
  const sub = `재원 ${n}명${olderAvg != null ? ` · 이전 평균 ${f1(olderAvg)}` : ''}`;
  return asTile('cho:' + g, gradeLabel(g), sub, asTable(recent.map(e => md(e.date)), rows));
}

function asTabsAvail(cls) {
  const progs = new Set(cls.map(c => progGradeOf(c)[0]));
  const tabs = ['GS', 'FIT', '매쓰마일', '기타'].filter(t => progs.has(t));
  if (CHO_GRADES.some(g => db.exams.some(e => e.kind === 'cho' && e.grade === g && scored(e)))) tabs.push('초등모의고사');
  return tabs;
}

function viewAllScores() {
  const cls = scoreClasses(), tabs = asTabsAvail(cls);
  if (!tabs.length) return '<h2>전체 성적</h2><p class="empty">볼 자료가 없습니다.</p>';
  if (!tabs.includes(view.asTab)) view.asTab = tabs[0];
  const who = scopeOf() === 'all' ? '전체' : scopeOf() === 'prem' ? '프리미엄관' : '프리미엄관 외 전체(영재관)';
  const tabBtns = tabs.map(t => `<button class="as-tab${view.asTab === t ? ' on' : ''}" data-astab="${esc(t)}">${esc(t)}</button>`).join('');
  let body;
  if (view.asTab === '초등모의고사') {
    const grades = CHO_GRADES.filter(g => db.exams.some(e => e.kind === 'cho' && e.grade === g && scored(e)));
    body = `<div class="as-grid">${grades.map(choTile).join('')}</div>`;
  } else {
    const mine = cls.filter(c => progGradeOf(c)[0] === view.asTab).sort((a, b) => String(a.teacher).localeCompare(String(b.teacher), 'ko') || classLabel(a).localeCompare(classLabel(b), 'ko', { numeric: true }));
    const special = view.asTab === 'GS' ? mine.filter(c => SPECIAL[c.name]) : [];
    const normal = mine.filter(c => !special.includes(c));
    body = (view.asTab === '기타' || view.asTab === '매쓰마일') ? `<div class="as-grid">${mine.map(classTile).join('') || '<p class="empty">볼 반이 없습니다.</p>'}</div>`
      : AS_GRADES.map(gr => {
        const list = normal.filter(c => progGradeOf(c)[1] === gr);
        return list.length ? `<div class="as-glabel">${gr}</div><div class="as-grid">${list.map(classTile).join('')}</div>` : '';
      }).join('') || (special.length ? '' : '<p class="empty">볼 반이 없습니다.</p>');
    if (special.length) body += `<div class="as-glabel">중1 특별반</div><div class="as-grid">${special.map(classTile).join('')}</div>`;
  }
  return `<h2>전체 성적 <small>${who} · 이번 분기</small></h2>
    <div class="as-tabs">${tabBtns}<button class="as-all" data-asall>전체 열기 / 닫기</button></div>${body}`;
}

document.addEventListener('click', ev => {
  /* 관리 화면 위쪽 '현황 / 전체 성적' 탭: 2026-12-17 개편 때 추가된 버튼인데 누름 처리가 빠져 있었다(검수 중 발견) */
  const ck = ev.target.closest('button[data-ck]');   // 종합관리 반 카드(data-ck)는 탭이 아니다
  if (ck) { view.ck = ck.dataset.ck; render(); return; }
  const tab = ev.target.closest('[data-astab]');
  if (tab) { view.asTab = tab.dataset.astab; view.pop = true; render(); return; }
  if (ev.target.closest('[data-asall]')) {
    const tops = [...document.querySelectorAll('[data-astop]')], o = view.asOpen = view.asOpen || {};
    const open = tops.some(x => !o[x.dataset.astop]);
    tops.forEach(x => { o[x.dataset.astop] = open; });
    view.pop = true; render(); return;
  }
  const top = ev.target.closest('[data-astop]');
  if (top) { const o = view.asOpen = view.asOpen || {}, k = top.dataset.astop; o[k] = !o[k]; render(); return; }
  const card = ev.target.closest('[data-ascard]');
  if (card) { view = { ...view, page: 'card', cls: card.dataset.ascard, exam: null }; render(); }
});
