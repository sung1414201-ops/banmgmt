/* 화면 */
const $ = s => document.querySelector(s);
const saved = Store.load();
let db = saved || emptyDB();
let view = { page: 'home', prog: '', sel: '', term: '', tab: 'all', cls: null, grade: 0, exam: null, student: null, q: '' };
let notes = [];
let teacher = localStorage.getItem('seochoScore.teacher') || '';

(function boot() {
  /* 선생님 로그인: 명단·지난 점수 반영은 실장 화면에서만 한다(선생님은 읽고 점수만 넣는다) */
  if (window.ME) { db.courses = db.courses || {}; return; }
  dropTeachers(db, (window.ROSTER || {}).drop);
  if (((window.ROSTER || {}).drop || []).includes(teacher)) teacher = '';
  const m = mergeRoster(db, window.ROSTER);
  if (m && m.promoted && saved) notes.push('새 학년 명단이라 전원 한 학년 올렸습니다. 지난 기록은 그대로 이어집니다.');
  if (m && saved) notes.push(`${m.tab} 반영: 반 이름 바뀜 ${m.renamed}개, 반 옮긴 학생 ${m.moved}명, 새 학생 ${m.added}명, 명단에서 빠진 학생 ${m.gone}명(기록은 보존). 자세한 것은 '학생' 메뉴.`);
  const hh = typeof applyHist === 'function' ? applyHist(db, window.HIST) : null;
  if (hh && hh.made && saved) notes.push(`지난 분기 반 ${hh.made}개를 개강명단 이력으로 되살렸습니다(학생 ${hh.linked}건 연결).`);
  const o = applyOld(db, window.OLD);
  if (o.applied) notes.push(`지난 분기 시험 ${o.applied}건을 넣었습니다(실험용, 날짜는 그 달 15일).`);
  if (o.skipped.length) notes.push('넣지 못한 것: ' + o.skipped.join(' / '));
  const fk = typeof fixSepKind === 'function' ? fixSepKind(db) : 0;
  if (fk) notes.push(`9월 G·GS 반 '분기고사' 성적표 ${fk}건을 학력평가로 바꿨습니다(9월은 학력평가 달).`);
  const cl = cleanOldMix(db, window.OLD);
  if (cl) notes.push(`다른 반(대치 등) 학생 점수 ${cl}건을 이 반 성적에서 뺐습니다.`);
  const a = applyAuto(db, window.AUTO);
  const rl = typeof histRelabel === 'function' ? histRelabel(db, window.HIST) : 0;
  mfBaseline(db, window.AUTO);
  db.courses = db.courses || {};
  db.exams.forEach(e => { if (!e.months) e.months = (e.cls && db.classes[e.cls] && trackOf(db, db.classes[e.cls]).months) || 2; });
  const pm = typeof fixPremiumMonths === 'function' ? fixPremiumMonths(db) : 0;
  if (pm) notes.push(`프리미엄관 시험 ${pm}건을 3개월 분기로 묶었습니다(시험·점수는 그대로).`);
  if (a.applied) notes.push(`매쏠로지 점수 ${a.applied}건을 반영했습니다.`);
  if (a.skipped.length) notes.push('확인 필요: ' + a.skipped.join(' / '));
  save();
})();

function save() {
  try { Store.save(db); if (!window.firebase) saveBadge('저장됨'); } catch (e) { alert('저장에 실패했습니다. 백업 파일을 먼저 내려받으세요.'); }
}

/* 휴대폰·태블릿: 자판이 올라온 높이만큼 저장 버튼을 올린다 */
if (window.visualViewport) {
  const lift = () => document.documentElement.style.setProperty('--kb', Math.max(0, window.innerHeight - visualViewport.height - visualViewport.offsetTop) + 'px');
  visualViewport.addEventListener('resize', lift);
  visualViewport.addEventListener('scroll', lift);
}

/* 저장 표시는 입력한 사람에게만: 저장할 것이 있으면 버튼, 저장하고 나면 잠깐 알리고 사라진다. 조회만 할 때는 없다 */
var badgeTimer;   // 첫 화면을 만들 때의 저장이 이 줄보다 먼저 불린다(let 이면 오류)
function saveBadge(text) {
  let b = document.getElementById('badge');
  if (!b) { b = document.createElement('div'); b.id = 'badge'; b.hidden = true; document.body.appendChild(b); }
  const warn = /⚠/.test(text), busy = /중/.test(text) && !warn, todo = text === '저장하기';
  const entered = b.className === 'todo' || b.className === 'busy' || !window.firebase;
  if (!warn && !busy && !todo && !entered) return;
  b.className = warn ? 'warn' : busy ? 'busy' : todo ? 'todo' : '';
  b.textContent = warn ? text : busy ? '저장 중…' : todo ? '💾 저장하기' : '✓ 저장됨';
  b.hidden = false;
  clearTimeout(badgeTimer);
  if (!warn && !busy && !todo) badgeTimer = setTimeout(() => { b.hidden = true; }, 3000);
}

const FULL_VIEW = ['성우진', '한승희', '정예운', '김나연', '박수현'];
/* 입력 확인(누가 넣었고 빈 칸이 있는지)은 실장·원장·부원장·팀장만. 지금은 실장 로그인뿐이라 ME 가 비어 있다 */
const CHECK_VIEW = FULL_VIEW;   // 관리 탭: 실장·간부 5명(2026-12-17). 간부 범위는 allscore.js scopeOf
const canCheck = () => !window.ME || CHECK_VIEW.includes(window.ME);
/* 본인 반만 보는 선생님 */
const limited = () => !!window.ME && !FULL_VIEW.includes(window.ME);
const PAGES = [['home', '홈'], ['hub', '관리'], ['cls', '반별 성적'], ['card', '성적표'], ['paper', '시험범위'], ['cho', '초등모의고사'], ['jung', '중등모의고사'], ['msg', '문자'], ['att', '출석부'], ['ans', '정규 빠른정답'], ['students', '학생별 기록'], ['naesin', '내신 성적'], ['mf', '매쏠로지 가져오기'], ['backup', '백업'], ['check', '관리']];

/* 맨 위 탭 개편(2026-12-17): 큰 탭 5 + 부록(시험지·정규 빠른정답) + 실장 전용. 반 화면 칸·모의고사·일정공지·성적은 위 막대에서 고른다 */
const TOPS = [['home', '홈', ['home']], ['cls', '내 반', ['cls', 'grow', 'card', 'att', 'msg']], ['cho', '모의고사', ['cho', 'jung']], ['cal', '일정·공지', ['cal', 'board']], ['desk', '종합관리', ['desk']]];
const FAB_PAGES = ['hub', 'naesin', 'students', 'paper', 'ans'];
const FAB_ITEMS = [['naesin', '📊', '내신 성적'], ['students', '🧑‍🎓', '학생별 기록'], ['paper', '📝', '시험범위'], ['ans', '⚡', '정규 빠른정답']];
const SIDE = [['mf', '📥', '매쏠로지 가져오기'], ['backup', '💾', '백업'], ['check', '👑', '간부 관리']];
const sideItems = () => SIDE.filter(([k]) => k === 'check' ? canCheck() : ['mf', 'backup'].includes(k) ? !window.ME : true);

function subBar() {
  const p = view.page, mk = list => `<p class="subbar">${list.map(([k, v]) => `<button data-page="${k}" class="${p === k ? 'on' : ''}">${v}</button>`).join('')}</p>`;
  if (['cls', 'grow', 'card', 'att', 'msg'].includes(p) && !(window.ME && ROLE_PAGES[window.ME])) {   // 내 반: 성적·성적표·리포트·출석부·문자(반이 골라져 있으면 그 반 문자)
    const bar = mk([['cls', '성적·기록'], ['msg', '💬 문자'], ['att', '출석부'], ['card', '성적표'], ['grow', '🎯 리포트']]);
    return view.cls && p !== 'msg' ? bar.replace('data-page="msg"', `data-tomsg="${esc(view.cls)}"`) : bar;
  }
  if (['cho', 'jung'].includes(p)) return mk([['cho', '초등모의'], ['jung', '중등모의']]);
  if (['cal', 'board'].includes(p)) return mk([['cal', '월간 일정'], ['board', '공지']]);
  if (['naesin', 'students', 'paper', 'ans'].includes(p)) return mk([['naesin', '내신 성적'], ['students', '학생별 기록'], ['paper', '시험범위'], ['ans', '정규 빠른정답']]);
  return '';
}

/* 뒤로가기(폰 뒤로가기·브라우저 ←·선생님 줄의 [‹ 뒤로]): 화면이 바뀔 때마다 기록에 남기고, 돌아오면 그 화면을 다시 그린다. 2026-12-16 */
var navKey = null, navDepth = 0, navRestoring = false;
function keepNav() {
  const key = [view.page, view.prog, view.sel, view.cls, view.exam, view.student, view.grade, view.mtab, view.gstu, teacher].map(v => v == null ? '' : String(v)).join('|');
  if (key === navKey) return;
  const state = () => ({ v: JSON.parse(JSON.stringify(view)), t: teacher, n: navDepth });
  if (navKey === null || navRestoring) history.replaceState(state(), '');
  else { navDepth++; history.pushState(state(), ''); }
  navKey = key;
  const b = document.querySelector('[data-goback]');
  if (b) b.disabled = !navDepth;
}
addEventListener('popstate', ev => {
  const s = ev.state;
  if (!s || !s.v) return;
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();   // 치던 칸을 먼저 저장
  view = JSON.parse(JSON.stringify(s.v));
  teacher = s.t;
  navDepth = s.n || 0;
  if (view.exam && !db.exams.some(e => e.id === view.exam)) view.exam = null;
  notes = [];
  navRestoring = true;
  try { render(); } finally { navRestoring = false; }
});
document.addEventListener('click', ev => { if (ev.target.closest && ev.target.closest('[data-goback]')) history.back(); });

function nav() {
  const rp = window.ME && ROLE_PAGES[window.ME];
  if (rp && !rp.includes(view.page)) view.page = rp[0];
  const navBtn = (k, v, on) => `<button data-page="${k}" class="${on ? 'on' : ''}">${v}</button>`;
  if (rp) $('#nav').innerHTML = PAGES.filter(([k]) => rp.includes(k)).map(([k, v]) => navBtn(k, v, view.page === k)).join('');
  else {
    const side = sideItems();
    $('#nav').innerHTML = TOPS.map(([k, v, g]) => navBtn(k, v, g.includes(view.page))).join('')
      + `<button class="fab${FAB_PAGES.includes(view.page) ? ' on' : ''}" data-fab="1" aria-label="메뉴 더 보기" title="성적 · 시험지 · 빠른정답">☰</button>`
      + (side.length ? `<button class="fab navfab${side.some(([k]) => view.page === k) ? ' on' : ''}" data-sidefab="1" aria-label="관리" title="${side.map(([, , v]) => v).join(' · ')}">관리</button>` : '');
  }
  const ts = [...new Set(Object.values(db.classes).filter(c => c.active).flatMap(c => [c.teacher, ...deepTeachers(db, c), ...basicTeachers(c)]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));
  /* 선생님 로그인(window.ME)이 생기면: 본인 탭만, 전체는 아래 다섯 분만. 지금(실장 로그인)은 전부 보인다. */
  const me = window.ME || '';
  const full = !me || FULL_VIEW.includes(me);
  if (!full) teacher = me;
  const label = t => t ? (ROLE_PAGES[t] ? t : t + ' 선생님') : '전체';
  $('#teachers').style.display = view.page === 'desk' ? 'none' : '';
  $('#teachers').innerHTML = '<span>선생님</span>' + (full
    ? `<details class="picker"><summary>${esc(label(teacher))}</summary><div>${['', ...ts].map(t => `<button data-teacher="${esc(t)}" class="${t === teacher ? 'on' : ''}">${esc(t || '전체')}</button>`).join('')}</div></details>`
    : `<b>${esc(label(me))}</b>`) + `<button data-goback class="goback" ${navDepth ? '' : 'disabled'}>‹ 뒤로</button>`;
}

let lastPopKey = '';
function render() {
  if (window.ME && ['mf', 'backup'].includes(view.page)) view.page = 'home';
  nav();
  $('#print').innerHTML = '';
  const banner = notes.map(n => n.length > 160 ? `<details class="banner"><summary>${esc(n.slice(0, 60))}… (눌러서 전체)</summary>${esc(n)}</details>` : `<div class="banner">${esc(n)}</div>`).join('');
  let h = '';
  if (view.page === 'home') h = viewHome();
  else if (view.page === 'paper') h = viewPaper();
  else if (view.page === 'mf') h = viewMf();
  else if (view.page === 'students') h = viewStudents();
  else if (view.page === 'hub') h = viewHub();
  else if (view.page === 'naesin') h = viewNaesin();
  else if (view.page === 'backup') h = viewBackup();
  else if (view.page === 'msg') h = typeof viewMsg === 'function' ? viewMsg() : '';   // 조교는 첫 그리기 때 msg.js 가 아직 없다
  else if (view.page === 'att') h = viewAtt();
  else if (view.page === 'desk') h = viewDesk();
  else if (view.page === 'ans') h = viewAns();
  else if (view.page === 'card') h = viewCard();
  else if (view.page === 'grow') h = viewRep();
  else if (view.page === 'check' && canCheck()) h = viewCheck();
  else if (view.page === 'cal') h = viewCal();
  else if (view.page === 'board') h = viewBoard();
  else if (view.exam) h = viewEntry();
  else if (['cho', 'jung'].includes(view.page)) h = viewGrade();
  else h = viewClass();
  $('#app').innerHTML = banner + subBar() + h;
  /* 문자·담임반 화면은 다른 화면이나 다른 반으로 바뀔 때 뾰로롱 (같은 화면에서 누르는 것은 그대로). 2026-12-19 */
  const popKey = ['cls', 'grow', 'card', 'att', 'msg'].includes(view.page) && !view.exam ? view.page + '|' + (view.cls || '') : '';
  if (popKey && popKey !== lastPopKey) view.pop = true;
  lastPopKey = popKey;
  if (view.pop) {   // 관리 카드를 눌러 열린 화면은 뾰로롱 하고 나타난다
    const el = $('#app'); view.pop = false;
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
  }
  ansFrame(view.page === 'ans' && location.protocol !== 'file:');
  if (view.exam && view.page !== 'msg') refresh();
  if (view.page === 'grow') repHits();
  keepNav();
}

/* 정규 빠른정답(정규반 교재 답만, 선생님용): 같은 주소의 jq.html 을 한 번만 띄워 두고 탭을 오가도 다시 받지 않는다.
   데이터는 score/jq_* (선생님 읽기만). 학생 문자에는 넣지 않는다(msg.js noAnswer). 2026-12-12 */
function viewAns() {
  if (location.protocol === 'file:') return '<p class="hint">정규 빠른정답은 온라인 사이트(로그인 후)에서만 열립니다.</p>';
  return '';
}
function ansFrame(show) {
  let w = document.getElementById('ansWrap');
  if (show && !w) {
    w = document.createElement('div');
    w.id = 'ansWrap';
    w.innerHTML = '<iframe src="jq.html" title="정규 빠른정답"></iframe>';
    document.body.insertBefore(w, $('#print'));
    addEventListener('resize', () => ansFrame(view.page === 'ans'));
  }
  if (!w) return;
  w.style.display = show ? '' : 'none';
  $('#app').style.display = show ? 'none' : '';
  document.querySelectorAll('.datarow').forEach(e => { e.style.display = show ? 'none' : ''; });   // 정답 화면에선 아래 저장·로그아웃 줄을 숨겨 스크롤 겹침 방지
  if (show) w.style.height = Math.max(320, innerHeight - w.getBoundingClientRect().top) + 'px';
}

function classList() {
  return Object.values(db.classes)
    .filter(c => !c.hist && (c.active || db.exams.some(e => examInClass(db, e, c.key))) && (!teacher || teaches(db, c, teacher)))   // 개강명단으로 되살린 '그때 반'(hist)은 목록에 따로 두지 않는다: 지금 반의 분기 탭·지난 기록으로 본다
    .sort((a, b) => a.block.localeCompare(b.block, 'ko') || a.name.localeCompare(b.name, 'ko', { numeric: true }));
}

/* 이번 분기 화면에 보일 반: 지금 반, 또는 이번 분기 시험이 있는 반. 분기가 끝난 옛 이름 반은 '지난 분기'에서만 본다(2026-12-25) */
function nowClass(c) {
  if (c.active) return true;
  const n = trackOf(db, c).months;
  if (!n) return db.exams.some(e => examInClass(db, e, c.key)) || Object.keys(slot('form')).some(k => k.startsWith(c.key + '||'));   // PL·개별은 분기가 없어 지난 기록이 있으면 계속 보인다
  return !!n && db.exams.some(e => examInClass(db, e, c.key) && termInfo(e.date, n).key === termInfo(termDay(), n).key);
}
const countIn = key => Object.values(db.students).filter(s => s.status === '재원' && s.classes.includes(key)).length;
const scored = e => Object.values(e.scores).filter(v => nums(v).length).length;

function examRows(list, key) {
  if (!list.length) return '<p class="empty">아직 시험이 없습니다. 위의 버튼으로 새 시험을 만드세요.</p>';
  return `<table class="list"><tr><th>시험일</th><th>종류</th><th>과목</th><th>입력</th><th></th></tr>${
    list.sort((a, b) => a.date < b.date ? 1 : -1).map(e => `<tr data-exam="${e.id}"><td>${e.date}</td><td>${KINDS[e.kind].label}${e.prog ? ` ${esc(e.prog)}` : ''}${key && e.cls !== key ? ` <small>당시 ${esc(classLabel(db.classes[e.cls]))}</small>` : ''}</td>
      <td>${esc(e.subjects.map(s => s.name).join(' · '))}</td><td>${scored(e)}명</td><td>${openButton(e)}</td></tr>`).join('')}</table>`;
}

/* 아직 점수가 빈 학생 수. 버튼에 할 일이 그대로 보이게 한다 */
const blanks = e => roomOf(db, e).filter(s => !nums(e.scores[s.id] || []).length).length;
/* 시험의 기본(0)·심화(1)와 단원명. 누적모의는 날마다 달라 날짜 밑에 적는다. 2026-12-20 */
const lvOf = name => /심화/.test(name) ? 1 : /기본/.test(name) ? 0 : -1;
const unitName = r => String(r || '').replace(/^(?:\s*(?:GS|FIT)?(?:공수[12]?[상하]?|대수[상하]?|미적[12]?[상하]?|확통|중?\d{1,2}-\d))+/, '').replace(/^\s*\d+\s*회차\s*/, '')
  .replace(/^\s*\d{1,2}\s*[.．]\s*/, '').replace(/^\s*\d{1,2}\s+(?=\D)/, '').replace(/\(\s*(?:쌍둥이)?\s*\)/g, '').trim();
function examLevels(e) {
  return [0, 1, -1].map(lv => {
    const subs = e.subjects.map((s, i) => ({ s, i })).filter(x => lvOf(x.s.name) === lv);
    if (!subs.length) return null;
    const course = (String(subs[0].s.range || '').match(/\d{1,2}-\d|공수[12]?[상하]?/g) || []).pop() || '';
    const units = [...new Set(subs.map(x => unitName(x.s.range)).filter(Boolean))];
    return { lv, label: lv === 0 ? '기본' : lv === 1 ? '심화' : '', course, units, idx: subs.map(x => x.i), names: subs.map(x => x.s.name) };
  }).filter(x => x && (x.label || x.units.length));
}
/* 색 칩: 올리거나 누르면 과정·단원 전체가 뜬다 */
const levelTags = (e, keep) => examLevels(e).filter(x => !keep || keep(x)).map(x => {
  const unit = x.units[0] || '';
  const tip = `${md(e.date)} ${x.label || '시험'}${x.course ? ' · ' + x.course + ' 과정' : ''}\n단원: ${x.units.join(', ') || '적혀 있지 않음'}${x.names.length > 1 ? '\n(' + x.names.join(', ') + ')' : ''}`;
  return `<button type="button" class="utag cs cs${x.lv === 1 ? 1 : 0}" data-utip="${esc(tip)}">${x.label ? `<b>${x.label}</b> ` : ''}<span>${esc(unit)}</span></button>`;
}).join('');
function utipHide() { const t = document.getElementById('utip'); if (t) t.remove(); }
function utipShow(el) {
  utipHide();
  const t = document.createElement('div');
  t.id = 'utip'; t.textContent = el.dataset.utip;
  document.body.appendChild(t);
  const r = el.getBoundingClientRect();
  t.style.left = Math.max(8, Math.min(r.left, innerWidth - t.offsetWidth - 8)) + 'px';
  t.style.top = (r.bottom + 6 + t.offsetHeight > innerHeight ? r.top - t.offsetHeight - 6 : r.bottom + 6) + 'px';
}
if (typeof document !== 'undefined') {
  const tipOf = ev => ev.target.closest && ev.target.closest('[data-utip]');
  document.addEventListener('click', ev => { const el = tipOf(ev); if (el) utipShow(el); else utipHide(); });
  document.addEventListener('mouseover', ev => { const el = tipOf(ev); if (el) utipShow(el); });
  document.addEventListener('mouseout', ev => { if (tipOf(ev)) utipHide(); });
  addEventListener('scroll', utipHide, { passive: true, capture: true });
  document.addEventListener('click', ev => {
    const b = ev.target.closest && ev.target.closest('button[data-nmlv]');
    if (!b) return;
    view.nmLv = b.dataset.nmlv;
    render();
  });
}

function openButton(e, front = '') {
  const n = blanks(e);
  return `<button data-exam="${e.id}" class="${n ? 'todo' : 'full'}">${front}${n ? `✏️ 빈칸 ${n}명 입력하기` : '✓ 입력 완료 · 보기·수정'}</button>`;
}

/* 첫 화면: 분기를 눌러 들어간다. GS 는 두 달, FIT 은 석 달이라 줄을 나눠 이번·지난·지지난 분기만 보인다 */
function recentTerms(months) {
  const out = [termInfo(termDay(), months)];
  while (out.length < 3) {
    const [y, m] = out[0].key.split('-').map(Number);
    out.unshift(termInfo(new Date(Date.UTC(y, m - 1, -14)).toISOString().slice(0, 10), months));   // 앞 분기 가운데 날(말일은 12-28~31 규칙에 걸린다)
  }
  return out;
}
const termShort = (key, months) => { const m = +key.slice(5); return `${m}~${(m + months - 2) % 12 + 1}월`; };
/* 거의 안 쓰는 중대기·경시·단과는 맨 아래에 접어 둔다 */
/* 일요일 '고등단과'는 PL·개별로 본다(2026-12-24 실장) */
const folded = c => /중대기|경시|단과/.test(c.name) && !/^고등\s*단과/.test(c.name);
const foldList = (list, btn) => list.length ? `<details class="fold rare"${list.some(c => c.key === view.cls) ? ' open' : ''}><summary>중대기·단과 <small>${list.length}개 반</small></summary>${list.map(btn).join('')}</details>` : '';
/* 개별진도·PL(분기 없는 반)은 담당 선생님별로 묶어 보여 준다 */
const solo = c => !folded(c) && !trackOf(db, c).months;
const byTeacher = (list, btn) => [...new Set(list.map(c => c.teacher))].sort((a, b) => a.localeCompare(b, 'ko')).map(t => {
  const mine = list.filter(c => c.teacher === t);
  return `<h4>${t ? esc(t) + ' 선생님' : '담당 미정'} <small>${mine.length}개 반</small></h4>` + mine.map(btn).join('');
}).join('');
/* 반 목록 정렬(과정별·선생님별·요일별)과 요일·과정 골라 보기. 정렬은 이 기기에 기억한다.
   요일이 여러 개인 반은 요일마다 나온다 */
const byMode = () => ['teacher', 'day'].includes(localStorage.getItem('seochoScore.by')) ? localStorage.getItem('seochoScore.by') : 'group';
const WDAYS = [...'월화수목금토일'];
const chips = (attr, now, items) => `<p class="tabs bytabs">${items.map(([k, label]) => `<button data-${attr}="${k}" class="${now === k ? 'on' : ''}">${label}</button>`).join('')}</p>`;
/* needProg: 첫 화면에서 GS·FIT 을 고르지 않고 들어온 목록에만 과정 고르기를 둔다. solos: 개별·PL 만 있는 목록 */
function listTools(needProg, solos) {
  const sorts = [['group', '과정별'], ['teacher', '선생님별'], ['day', '요일별']];
  return (needProg ? chips('fp', view.fp || '', [['', '전체'], ['gs', 'GS'], ['fit', 'FIT'], ['etc', 'PL·개별']]) : '')
    + chips('by', solos && byMode() === 'group' ? 'teacher' : byMode(), solos ? sorts.slice(1) : sorts)
    + chips('wd', view.wd || '', [['', '전체'], ...WDAYS.map(d => [d, d])]);
}
const narrow = (list, needProg) => list.filter(c => (!view.wd || daysOf(c.key).includes(view.wd)) && (!needProg || !view.fp || progOf(c) === view.fp));
const byDay = (list, btn) => [...(view.wd ? [view.wd] : [...WDAYS, ''])].map(d => {
  const mine = list.filter(c => d ? daysOf(c.key).includes(d) : !/[월화수목금토일]/.test(daysOf(c.key)))
    .sort((a, b) => a.teacher.localeCompare(b.teacher, 'ko') || a.name.localeCompare(b.name, 'ko', { numeric: true }));
  const now = d === '일월화수목금토'[new Date().getDay()] ? ' · 오늘' : '';
  return mine.length ? `<h4>${d ? d + '요일' : '요일 미정'} <small>${mine.length}개 반${now}</small></h4>` + mine.map(btn).join('') : '';
}).join('');
const byPick = (list, btn) => (byMode() === 'day' ? byDay : byTeacher)(list, btn);
document.addEventListener('click', ev => {
  const b = ev.target.closest && ev.target.closest('[data-by],[data-wd],[data-fp]');
  if (!b) return;
  if (b.dataset.by !== undefined) localStorage.setItem('seochoScore.by', b.dataset.by);
  else if (b.dataset.wd !== undefined) view.wd = b.dataset.wd;
  else view.fp = b.dataset.fp;
  /* 정렬·요일·과정을 바꿔도 보던 위치 그대로(목록 길이가 바뀌어 화면이 위로 튀어 보이던 것, 2026-12-17) */
  const sy = window.scrollY;
  render();
  window.scrollTo(0, sy);
});
const progOf = c => folded(c) ? 'fold' : trackOf(db, c).program;
/* 프리미엄관 반은 GS·FIT·PL 에도 그대로 있고, 첫 화면 버튼으로 모아 볼 수도 있다 */
const premium = c => trackOf(db, c).group === '프리미엄관';

/* 첫 화면(2026-12-10 실장 요청): ① 이번 분기 GS·FIT·PL 큰 칸 ② 지난 분기 작은 칸(지지난은 반 화면 ◀ 화살표) ③ 지금 내 반을 수업 요일 묶음 칸으로.
   이미 받은 자료로 그리기만 한다(서버 읽기·쓰기 없음). */
const DAY_ORDER = d => { const i = WDAYS.findIndex(w => d.includes(w)); return i < 0 ? 99 : i * 10 + d.length; };
function homeQuarter(cls, prog, months, i, big) {
  const mine = cls.filter(c => progOf(c) === prog);
  const pn = mine.filter(premium).length;
  const name = prog === 'gs' ? 'GS' : pn && pn === mine.length ? '⭐ 프리미엄관' : pn ? 'FIT · ⭐프리미엄관' : 'FIT';
  if (!mine.length) return `<div class="qcard off"><small>${name}</small><b>-</b><em>맡은 반 없음</em></div>`;
  const t = recentTerms(months)[i];
  const done = i < 2 && typeof histUnits === 'function'
    ? histUnits(db, prog, t.key, months).filter(u => histUnitFor(db, u, teacher)).reduce((n, u) => n + u.exams.filter(scored).length, 0)
    : db.exams.filter(e => ['nm', 'hl', 'bg'].includes(e.kind) && scored(e) && termInfo(e.date, months).key === t.key && mine.some(c => examInClass(db, e, c.key))).length;
  const plan = big ? EXAM_PLAN.filter(x => KINDS[x.kind] && x.fam.includes(prog === 'gs' ? 'GS' : 'FIT') && termInfo(x.from, months).key === t.key)
    .map(x => `<span>${KINDS[x.kind].label} ${md(x.from)}~${md(x.to)}</span>`).join('') : '';
  return `<button class="qcard" data-quarter="${prog}:${t.key}"><small>${name} · ${t.key.slice(0, 4)}년</small><b>${termShort(t.key, months)}</b>
    <em>${big ? mine.length + '개 반' + (pn && pn < mine.length ? `(⭐프리미엄관 ${pn})` : '') + (pn ? ' · 3개월' : '') + ' · ' : ''}${done ? '입력한 시험 ' + done + '건' : '입력한 시험 없음'}</em>${plan ? `<p>${plan}</p>` : ''}</button>`;
}
function homePL(cls, big) {
  const etc = cls.filter(c => progOf(c) === 'etc');
  if (!etc.length) return `<div class="qcard off"><small>PL·개별</small><b>-</b><em>맡은 반 없음</em></div>`;
  return big ? `<button class="qcard" data-quarter="etc:"><small>PL·개별 · 회차 누적</small><b>PL·개별</b><em>${etc.length}개 반 · 분기 없이 회차로</em></button>`
    : `<button class="qcard" data-quarter="etc:"><small>PL·개별</small><b>지난 회차</b><em>반 화면에서</em></button>`;
}
/* 로그인한(고른) 선생님이 담임이 아니라 함께 맡는 반 — 색만 살짝 다르게(2026-12-27 실장) */
/* 초·중등 모의 화면이 처음 여는 달: 1월 개강 첫 주(12/28~31)에 본 모의는 2027년 1월 시험(2026-12-28 실장) */
function mockMonth() { const t = today(); return t >= '2026-12-28' && t <= '2026-12-31' ? '2027-01' : t.slice(0, 7); }
function coCls(c) { return teacher && c.teacher === teacher ? ' co' : ''; }   // 보랏빛 = 담임반(2026-12-28)
/* 지금 내 반 한 칸: 이번 분기 입력 상태(빈칸 수) */
function homeClassBtn(c) {
  const prog = progOf(c), months = trackOf(db, c).months;
  let tag = '';
  if (months) {
    const cur = termInfo(termDay(), months).key;
    const ex = db.exams.filter(e => ['nm', 'hl', 'bg'].includes(e.kind) && termInfo(e.date, months).key === cur && examInClass(db, e, c.key));
    const bl = ex.reduce((n, e) => n + blanks(e), 0);
    tag = !ex.length ? '<i>시험 없음</i>' : bl ? `<i class="todo">빈칸 ${bl}</i>` : '<i class="ok">✓ 입력 완료</i>';
  }
  const sel = months ? termInfo(termDay(), months).key : '';
  return `<button class="hcls${premium(c) ? ' prem' : ''}${coCls(c)}" data-quarter="${prog}:${sel}" data-pick="${esc(c.key)}"><b>${premium(c) ? '<span class="pstar" title="프리미엄관 · 3개월 분기">⭐</span>' : ''}${esc(classLabel(c))}</b><small>${esc(c.teacher)}${teacher && c.teacher !== teacher ? ' (함께)' : ''} · ${countIn(c.key)}명</small>${classTime(c.key)}${tag}</button>`;
}
/* 시간표(12월 시간표에서 만든 window.TIMETABLE): 반 수업 시각 — 요일마다 같으면 한 번만 */
function classTime(key) {
  const t = window.TIMETABLE && TIMETABLE.classes && TIMETABLE.classes[key];
  if (!t) return '';
  const vals = [...new Set(Object.values(t))];
  const s = vals.length === 1 ? vals[0] : Object.entries(t).map(([d, v]) => d + ' ' + v).join(' · ');
  return `<u class="ctime">🕒 ${esc(s)}</u>`;
}
/* 내 시간표: 그 선생님이 직접 수업하는 칸만(반 시간과 다름). 고칠 수 없게 그림(img)으로 보여 준다 */
function ttMinutes(t) { const [h, m] = t.split(':').map(Number); return (h === 12 || h >= 13 ? h : h + 12) * 60 + m; }
/* 월별 시간표(TIMETABLE.months, 2026-12-24): ◀ ▶ 로 넘겨 본다. 1월은 12/28(반 적용일)부터 처음 화면 */
function ttMonths() {
  const T = window.TIMETABLE;
  return (T && T.months && T.months.length) ? T.months : T ? [{ key: '', label: '', teachers: T.teachers || {} }] : [];
}
function ttNow() {
  const d = today(), now = d >= '2026-12-28' && d < '2027-01-01' ? '2027-01' : d.slice(0, 7), ms = ttMonths();
  let at = 0; ms.forEach((m, i) => { if (m.key <= now) at = i; });
  return at;
}
function myTimetableImage(who, at) {
  const M = ttMonths()[at], ls = (M && M.teachers[who]) || [];
  if (!ls.length) return '';
  const days = [...'월화수목금토일'].filter(d => ls.some(s => s.day === d));
  const st = Math.min(...ls.map(s => ttMinutes(s.time.split('~')[0])));
  const en = Math.max(...ls.map(s => ttMinutes(s.time.split('~')[1])));
  const t0 = Math.floor(st / 60) * 60, t1 = Math.ceil(en / 60) * 60;
  const S = 2, L = 64, TOP = 70, CW = 170, PH = 1.3, W = L + CW * days.length + 16, H = TOP + (t1 - t0) * PH + 30;
  const cv = document.createElement('canvas'); cv.width = W * S; cv.height = H * S;
  const g = cv.getContext('2d'); g.scale(S, S);
  const F = '"Pretendard","Malgun Gothic",sans-serif';
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#1d2733'; g.font = `700 18px ${F}`; g.fillText(`${who} 선생님 수업 시간표`, 16, 28);
  g.fillStyle = '#778'; g.font = `12px ${F}`; g.fillText(M.label ? M.label + (M.draft && M.key > today().slice(0, 7) ? ' (예정 · 수정 중)' : '') : '', 16, 48);
  days.forEach((d, i) => { g.fillStyle = '#f3f6f9'; g.fillRect(L + CW * i, TOP - 18, CW - 4, 18); g.fillStyle = '#1d2733'; g.font = `700 12px ${F}`; g.fillText(d, L + CW * i + CW / 2 - 8, TOP - 5); });
  for (let m = t0; m <= t1; m += 60) {
    const y = TOP + (m - t0) * PH; g.strokeStyle = '#e6ebf0'; g.beginPath(); g.moveTo(L - 6, y); g.lineTo(W - 12, y); g.stroke();
    g.fillStyle = '#889'; g.font = `11px ${F}`; const h = Math.floor(m / 60); g.fillText(`${h > 12 ? h - 12 : h}:00`, 18, y + 4);
  }
  ls.forEach(s => {
    const i = days.indexOf(s.day), [a, b] = s.time.split('~').map(ttMinutes);
    const x = L + CW * i, y = TOP + (a - t0) * PH, h = Math.max(18, (b - a) * PH - 2);
    g.fillStyle = s.home === who ? '#e8f1fb' : '#f4f1ea'; g.fillRect(x, y + 1, CW - 4, h);
    g.fillStyle = s.home === who ? '#1968b3' : '#a08a5a'; g.fillRect(x, y + 1, 3, h);
    g.save(); g.beginPath(); g.rect(x, y, CW - 6, h); g.clip();
    g.fillStyle = '#1d2733'; g.font = `700 11.5px ${F}`; g.fillText(s.cls, x + 8, y + 14);
    if (h > 30) { g.fillStyle = '#556'; g.font = `11px ${F}`; g.fillText(`${s.time} · ${s.course}`, x + 8, y + 28); }
    g.restore();
  });
  return cv.toDataURL('image/png');
}
function showMyTimetable(who) {
  const ms = ttMonths(); let at = ttNow();
  const box = document.createElement('div'); box.className = 'ttmodal';
  const draw = () => {
    const m = ms[at] || {}, src = myTimetableImage(who, at);
    box.innerHTML = `<div class="ttbox"><p class="tthead"><b>🗓 ${esc(who)} 선생님 시간표</b><button data-ttclose="1">닫기 ✕</button></p>
      <p class="ttnav"><button data-ttgo="-1"${at <= 0 ? ' disabled' : ''} aria-label="이전 달">◀</button><b>${esc(m.label || '')}${m.draft && m.key > today().slice(0, 7) ? ' <small>예정 · 수정 중</small>' : ''}</b><button data-ttgo="1"${at >= ms.length - 1 ? ' disabled' : ''} aria-label="다음 달">▶</button></p>
      ${src ? `<img src="${src}" alt="${esc(who)} 선생님 시간표" draggable="false">` : '<p class="empty">이 달 시간표에 이 선생님 수업이 없습니다.</p>'}<small>파란 칸 = 담임 반 · 베이지 칸 = 다른 반에 들어가는 수업.</small></div>`;
  };
  draw();
  box.addEventListener('click', e => {
    const go = e.target.closest('[data-ttgo]');
    if (go) { at = Math.min(ms.length - 1, Math.max(0, at + +go.dataset.ttgo)); draw(); return; }
    if (e.target === box || e.target.dataset.ttclose) box.remove();
  });
  document.body.appendChild(box);
}
const homeDayOpen = {};
document.addEventListener('click', ev => {
  const h = ev.target.closest('[data-dayfold]');
  if (!h) return;
  const d = h.dataset.dayfold; homeDayOpen.d = homeDayOpen.d === d ? '' : d; render();
});
function homeDays(cls) {
  const groups = {};
  cls.forEach(c => { const d = daysOf(c.key).replace(/[^월화수목금토일]/g, '') || '요일 미정'; (groups[d] = groups[d] || []).push(c); });
  const todayW = '일월화수목금토'[new Date().getDay()];
  const keys = Object.keys(groups).sort((a, b) => DAY_ORDER(a) - DAY_ORDER(b));
  const col = d => {
    const list = groups[d].sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }));
    const head = `${d === '요일 미정' ? d : [...d].join('·')}${d.includes(todayW) ? ' <small>오늘</small>' : ''}<small>${list.length}개 반</small>`;
    if (!teacher) {   // 전체 선생님(실장): 요일 칸은 머리만, 고른 요일의 반은 아래 넓은 칸에. 처음엔 오늘 요일
      if (homeDayOpen.d === undefined) homeDayOpen.d = Object.keys(groups).find(k => k.includes(todayW)) || '';
      const open = homeDayOpen.d === d;
      return `<div class="daycol fold shut${d.includes(todayW) ? ' today' : ''}${open ? ' on' : ''}"><h4 data-dayfold="${esc(d)}">${open ? '▾' : '▸'} ${head}</h4></div>`;
    }
    return `<div class="daycol${d.includes(todayW) ? ' today' : ''}"><h4>${head}</h4>${list.map(homeClassBtn).join('')}</div>`;
  };
  if (!keys.length) return '<p class="empty">지금 맡은 반이 없습니다.</p>';
  // 위 칸 = 주 2회 반(월금·화목…), 아래 칸 = 주 1회 반(월·화…), 요일 미정은 아래 칸 끝
  const two = keys.filter(d => d !== '요일 미정' && d.length >= 2), one = keys.filter(d => !two.includes(d));
  const row = (ks, label) => ks.length ? `<div class="dayrow"><span class="daylbl">${label}</span><div class="days">${ks.map(col).join('')}</div></div>` : '';
  if (teacher) return `<div class="days">${keys.map(col).join('')}</div>`;   // 선생님 화면: 요일 순서대로 한 줄
  const rows = row(two, '주 2회') + row(one, '주 1회');
  if (!teacher) {
    const pick = groups[homeDayOpen.d];
    return `${rows}${pick ? `<div class="daypick">${pick.sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true })).map(homeClassBtn).join('')}</div>` : ''}`;
  }
  return rows;
}

/* 휴대폰 첫 화면(2026-12-25 실장): 아이들 특이사항 → 오늘 수업(출석 → 문자·과제) → 할 일. 성적·분기는 접어 둔다. 태블릿(760px 초과)은 컴퓨터와 같다 */
/* 학원 전체 휴강이면 그 이름 */
const offNote = d => { const o = typeof OFF_DAYS !== 'undefined' && OFF_DAYS.find(o => d >= o.from && d <= o.to && !(o.fam || []).length); return o ? o.note : ''; };
const isPhone = () => window.matchMedia('(max-width: 760px)').matches;
const phName = (ck, sid) => { const s = db.students[sid]; return s ? `<button type="button" class="dlink" data-phmsg="${esc(ck)}@@${esc(sid)}">${esc(s.name)}</button>` : ''; };
/* 폰 첫 화면에서 보고 있는 날짜(◀ ▶·달력). 비어 있으면 오늘 */
const phDate = () => view.phdate || today();
const phShift = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
function phoneNotes(now) {
  const set = new Set(now.map(c => c.key)), day = phDate(), out = [];
  const ago = n => { const d = new Date(Date.parse(day) - n * 864e5); return d.toISOString().slice(0, 10); };
  const add = (ck, sort, html) => out.push({ sort, html: `<li><small>${esc(classLabel(db.classes[ck]))}</small> ${html}</li>` });
  if (typeof deskMemos === 'function') deskMemos().filter(m => set.has(m.ck) && !m.done)
    .forEach(m => add(m.ck, '9' + m.at, `${phName(m.ck, m.sid)} ${deskWhat(m)}`));
  Object.entries(typeof ATT === 'function' ? ATT() : {}).forEach(([key, v]) => {
    const p = key.split('||'), ck = p[1];
    if (!v || !set.has(ck)) return;
    if (p.length === 3 && p[2] === day) (v.abs || []).forEach(id => add(ck, '8' + day, `${phName(ck, id)} <span class="dabs">${day === today() ? '오늘' : attMd(day)} 결석</span>`));
    else if (p.length === 4 && p[2] !== 'memo' && v.d >= day) add(ck, '7' + v.d, `${phName(ck, p[3])} <span class="dmk">${attMd(p[2])} 결석 → ${attMd(v.d)} 보강</span>`);
    else if (p.length === 4 && p[2] === 'memo' && v.d >= ago(14)) add(ck, '5' + v.d, `${v.sid ? phName(ck, v.sid) + ' ' : ''}<small>${attMd(v.d)}</small> ${esc(v.t)}`);
  });
  out.sort((x, y) => y.sort.localeCompare(x.sort));
  const li = list => `<ul class="phnotes">${list.map(x => x.html).join('')}</ul>`;
  return `<h3 class="hsec">아이들 특이사항 <small>${out.length}건 · 이름을 누르면 문자</small></h3>${out.length ? li(out.slice(0, 8)) + (out.length > 8 ? `<details class="fold"><summary>${out.length - 8}건 더 보기</summary>${li(out.slice(8))}</details>` : '') : '<p class="empty">지금 특이사항이 없습니다.</p>'}`;
}
function phoneHome(cls, rest) {
  /* 화면은 스크립트를 읽는 중에도 한 번 그려진다: 출석 기능(att.js)이 아직이면 잠깐 뒤에 다시 그린다 */
  if (typeof attMarkOf !== 'function' || typeof membersOf !== 'function') { setTimeout(render, 60); return '<p class="empty">불러오는 중…</p>'; }
  const now = cls.filter(c => c.active), date = phDate(), day = '일월화수목금토'[new Date(date + 'T12:00').getDay()], isToday = date === today(), ahead = date > today();
  const at = c => (typeof deskTime === 'function' && deskTime(c, day)) || '';
  const todays = now.filter(c => daysOf(c.key).includes(day)).sort((a, b) => (at(a) && at(b) ? deskMin(at(a)) - deskMin(at(b)) : 0) || classLabel(a).localeCompare(classLabel(b), 'ko'));
  const off = offNote(date);
  let nextDay = '';
  if (off) for (let i = 1; i <= 10 && !nextDay; i++) { const d = phShift(date, i), w = '일월화수목금토'[new Date(d + 'T12:00').getDay()]; if (!offNote(d) && now.some(c => daysOf(c.key).includes(w))) nextDay = d; }
  const card = c => {
    const [n, all] = typeof sentCount === 'function' && msgKind(c) ? sentCount(c, date) : [0, 0];
    const kids = membersOf(c.key), marks = kids.map(s => attMarkOf(c.key, s.id, date));
    const mk = (s, v, m, label) => `<button type="button" data-phk="${esc(c.key)}@@${esc(s.id)}@@${v}" class="${m === v ? 'on ' + v : ''}"${ahead ? ' disabled' : ''}>${label}</button>`;
    return `<div class="phcard${coCls(c)}"><div class="phtop"><div><b>${esc(classLabel(c))}</b><small>${[at(c), teacher ? '' : c.teacher, kids.length + '명', n ? '문자 ' + n + '/' + all : ''].filter(Boolean).map(esc).join(' · ')}</small></div>
      <button type="button" class="primary" data-phmsg="${esc(c.key)}">문자·과제</button></div>
      <details class="phatt" data-phopen="${esc(c.key)}"${(view.phopen ? view.phopen === c.key : teacher && todays[0] === c) ? ' open' : ''}><summary>출석 체크 <small>${marks.filter(Boolean).length}/${kids.length}${marks.includes('x') ? ' · 결석 ' + marks.filter(m => m === 'x').length : ''}</small></summary>
      ${kids.length && !ahead && marks.some(m => !m) ? `<button type="button" class="allin" data-phk="${esc(c.key)}@@*@@o">✅ 모두 출석 <small>결석만 따로 누르세요</small></button>` : ''}
      ${kids.map((s, i) => `<p>${phName(c.key, s.id)}<span class="kmk">${mk(s, 'o', marks[i], '출석')}${mk(s, 'x', marks[i], '결석')}</span></p>`).join('')}</details></div>`;
  };
  const board = typeof boardBanner === 'function' ? boardBanner() : '', top = typeof todoHtml === 'function' ? todoHtml() : '';   // 공지는 휴대폰에선 맨 위
  const installed = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  return `<div class="home phone"><h2>${teacher ? esc(teacher) + ' 선생님' : '전체 선생님'}</h2>${board}
    <div class="phdate"><button type="button" data-phday="-1" aria-label="하루 전">◀</button><input type="date" data-phpick value="${date}" aria-label="날짜 고르기"><button type="button" data-phday="1" aria-label="하루 뒤">▶</button></div>
    <div class="phdays">${[['어제', phShift(today(), -1)], ['오늘', today()]].map(([l, d]) => `<button type="button" data-phgoto="${d}" class="${d === date ? 'on' : ''}">${l}</button>`).join('')}${[...'월화수목금토일'].map(w => {
      /* 요일 단추: 오늘까지에서 가장 가까운 그 요일 */
      const back = (new Date(today() + 'T12:00').getDay() - '일월화수목금토'.indexOf(w) + 7) % 7;
      return `<button type="button" data-phgoto="${phShift(today(), -back)}" class="${w === day ? 'on' : ''}">${w}</button>`;
    }).join('')}</div>
    ${phoneNotes(now)}
    <h3 class="hsec">${isToday ? '오늘' : attMd(date)} 수업 (${day}) <small>${off ? '휴강' : todays.length + '개 반'}</small></h3>
    ${off ? `<p class="tdnone">${esc(off)}</p>${nextDay ? `<p><button type="button" class="nextday" data-phgoto="${nextDay}">다음 수업 ${attMd(nextDay)} 보기 ›</button></p>` : ''}${todays.length ? `<details class="fold"><summary>휴강인데 수업한 반이 있으면 (${todays.length}개)</summary>${todays.map(card).join('')}</details>` : ''}` : todays.length ? (teacher ? todays.map(card).join('') : `<details class="fold"${view.phopen ? ' open' : ''}><summary>전체 ${todays.length}개 반 보기</summary>${todays.map(card).join('')}</details>`) : '<p class="empty">이 날은 수업 반이 없습니다.</p>'}
    <p class="phgo">${top.includes('data-page="msg"') ? '' : '<button type="button" data-page="msg">💬 문자 보내기</button>'}<button type="button" data-page="cal">📅 일정·공지</button></p>
    ${top}
    <details class="fold phmore"><summary>성적·분기·전체 반 보기</summary>${rest}</details>
    ${installed ? '' : '<p class="hint">📱 브라우저 메뉴의 [홈 화면에 추가]를 누르면 앱처럼 쓸 수 있습니다.</p>'}</div>`;
}
document.addEventListener('click', ev => {
  const t = ev.target.closest && ev.target.closest('[data-phk],[data-phmsg],[data-phday],[data-phgoto]');
  if (!t) return;
  if (t.dataset.phgoto) {
    view.phdate = t.dataset.phgoto === today() ? '' : t.dataset.phgoto;
    view.phopen = '';
    render();
    return;
  }
  if (t.dataset.phday !== undefined) {
    const n = +t.dataset.phday;
    view.phdate = n ? phShift(phDate(), n) : '';
    view.phopen = '';
    render();
    return;
  }
  if (t.dataset.phk) {
    ev.preventDefault();
    const [k, sid, v] = t.dataset.phk.split('@@');
    view.phopen = k;
    if (sid === '*') membersOf(k).forEach(s => { if (!attMarkOf(k, s.id, phDate())) attSet(k, phDate(), s.id, 'o'); });   // 모두 출석: 아직 안 누른 학생만
    else attSet(k, phDate(), sid, attMarkOf(k, sid, phDate()) === v ? null : v);
    save();
    const y = window.scrollY; render(); window.scrollTo(0, y);
    return;
  }
  const [k, sid] = t.dataset.phmsg.split('@@');
  view = { ...view, page: 'msg', mtab: 'make', cls: k, msgCls: k, date: phDate() > today() ? today() : phDate(), mstu: sid || '', exam: null, back: 'home', wd: '', fp: '' };
  notes = [];
  render();
  window.scrollTo(0, 0);
});
/* 휴대폰에서는 앱을 보고 있는 동안 화면이 꺼지지 않게(다른 앱으로 가면 풀린다). 지원 안 하는 기기는 그냥 지나간다 */
if ('wakeLock' in navigator && isPhone()) {
  let lock = null;
  const hold = async () => {
    if (lock || document.visibilityState !== 'visible') return;
    try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch (e) { /* 절전 모드 등 */ }
  };
  document.addEventListener('visibilitychange', hold);
  document.addEventListener('click', hold);
  hold();
}
document.addEventListener('change', ev => {
  if (!ev.target.matches || !ev.target.matches('[data-phpick]')) return;
  view.phdate = ev.target.value === today() ? '' : ev.target.value;
  view.phopen = '';
  render();
});
function viewHome() {
  const cls = classList().filter(nowClass);
  const prem = cls.filter(premium).length, rare = cls.filter(folded).length;
  const now = cls.filter(c => c.active);
  const tt = teacher && ttMonths().some(m => m.teachers[teacher]) ? `<button data-mytt="${esc(teacher)}">🗓 내 시간표 보기</button>` : '';
  const tools = `<p class="others">${tt}${prem ? `<button data-quarter="premium:">⭐ 프리미엄관 ${prem}개 반</button>` : ''}${cls.some(c => /단과/.test(c.name)) ? '<button data-danga="1">📘 단과 문자</button>' : ''}<button data-page="cho">초등모의고사</button><button data-page="jung">중등모의고사</button>${rare ? '<button data-quarter="fold:">중대기·단과</button>' : ''}</p>`;
  if (isPhone()) return phoneHome(cls, `${tools}<h3 class="hsec">이번 분기</h3><div class="qrow big">${homeQuarter(cls, 'gs', 2, 2, true)}${homeQuarter(cls, 'fit', 3, 2, true)}${homePL(cls, true)}</div>
    <h3 class="hsec">지난 분기</h3><div class="qrow small">${homeQuarter(cls, 'gs', 2, 1, false)}${homeQuarter(cls, 'fit', 3, 1, false)}${homePL(cls, false)}</div>
    <h3 class="hsec">지금 ${teacher ? '내 ' : ''}반 <small>${now.length}개</small></h3>${homeDays(now)}${typeof histTeacherHtml === 'function' ? histTeacherHtml(db, teacher) : ''}`);
  const top = typeof homeTop === 'function' ? homeTop() : '';
  return `<div class="home wide"><div class="hhead"><h2>${teacher ? esc(teacher) + ' 선생님' : '전체 선생님'}</h2>${top.includes('data-page="msg"') ? tools : tools.replace('<p class="others">', '<p class="others"><button data-page="msg">💬 문자 보내기</button>')}</div>
    ${top}<h3 class="hsec">이번 분기</h3><div class="qrow big">${homeQuarter(cls, 'gs', 2, 2, true)}${homeQuarter(cls, 'fit', 3, 2, true)}${homePL(cls, true)}</div>
    <details class="fold pastq"><summary>지난 분기 <small>그때 반 이름으로 · 더 지난 분기는 반 화면의 ◀ 이전 분기</small></summary><div class="qrow small">${homeQuarter(cls, 'gs', 2, 1, false)}${homeQuarter(cls, 'fit', 3, 1, false)}${homePL(cls, false)}</div></details>
    <h3 class="hsec">지금 ${teacher ? '내 ' : ''}반 <small>수업 요일별 · ${now.length}개 반 · 누르면 반 화면</small></h3>${homeDays(now)}
    ${typeof histTeacherHtml === 'function' ? histTeacherHtml(db, teacher) : ''}</div>`;
}

function viewHomeOld() {
  const cls = classList();
  const row = (prog, months, title) => {
    const mine = cls.filter(c => progOf(c) === prog);
    if (!mine.length) return '';
    const cards = recentTerms(months).map((t, i) => {
      const done = i < 2 && typeof histUnits === 'function'
        ? histUnits(db, prog, t.key, months).filter(u => histUnitFor(db, u, teacher)).reduce((n, u) => n + u.exams.filter(scored).length, 0)
        : db.exams.filter(e => ['nm', 'hl', 'bg'].includes(e.kind) && scored(e) && termInfo(e.date, months).key === t.key && mine.some(c => examInClass(db, e, c.key))).length;
      const plan = i === 2 ? EXAM_PLAN.filter(x => KINDS[x.kind] && x.fam.includes(prog.toUpperCase()) && termInfo(x.from, months).key === t.key)
        .map(x => `<span>${KINDS[x.kind].label} ${md(x.from)}~${md(x.to)}</span>`).join('') : '';
      return `<button class="quarter${i === 2 ? ' now' : ''}" data-quarter="${prog}:${t.key}">
        <small>${t.key.slice(0, 4)}년 · ${['지지난 분기', '지난 분기', '이번 분기'][i]}</small><b>${termShort(t.key, months)}</b>
        <em>${done ? '입력한 시험 ' + done + '건' : '입력한 시험 없음'}</em>${plan}</button>`;
    }).join('');
    return `<h3>${title} <small>${mine.length}개 반</small></h3><div class="quarters">${cards}</div>`;
  };
  const etc = cls.filter(c => progOf(c) === 'etc').length, rare = cls.filter(folded).length, prem = cls.filter(premium).length;
  return `<div class="home"><h2>${teacher ? esc(teacher) + ' 선생님, ' : ''}어느 분기를 볼까요?</h2>
    ${row('gs', 2, 'GS <small>두 달 단위</small>')}${row('fit', 3, 'FIT <small>석 달 단위</small>')}
    <p class="others">${prem ? `<button data-quarter="premium:">⭐ 프리미엄관 ${prem}개 반</button>` : ''}${etc ? `<button data-quarter="etc:">PL·개별 ${etc}개 반</button>` : ''}<button data-page="msg">💬 문자 보내기</button>${cls.some(c => /단과/.test(c.name)) ? '<button data-danga="1">📘 단과 문자</button>' : ''}<button data-page="cho">초등모의고사</button><button data-page="jung">중등모의고사</button></p>
    ${rare ? `<details class="fold rare"><summary>중대기·단과 <small>${rare}개 반</small></summary><p class="others"><button data-quarter="fold:">열기</button></p></details>` : ''}${typeof histTeacherHtml === 'function' ? histTeacherHtml(db, teacher) : ''}</div>`;
}

/* 첫 화면에서 고른 분기를 반 화면 위에 적어 둔다 */
function pickedBar() {
  if (!view.prog) return '';
  const name = view.prog === 'premium' ? '프리미엄관' : view.prog === 'etc' ? 'PL·개별' : view.prog === 'fold' ? '중대기·단과' : (view.prog === 'fit' && classList().some(c => premium(c) && progOf(c) === 'fit') ? 'FIT·⭐프리미엄관' : view.prog.toUpperCase()) + ' ' + view.sel.slice(0, 4) + '년 ' + termShort(view.sel, view.prog === 'fit' ? 3 : 2) + ' 분기';
  if (!['gs', 'fit'].includes(view.prog)) return `<p class="picked"><button data-page="home">‹ 분기 고르기</button> <b>${name}</b></p>`;
  /* 이전·다음 분기: 기록이 있는 맨 처음 분기부터 이번 분기까지 */
  const months = selMonths(), now = termInfo(termDay(), months).key;
  const dates = db.exams.filter(e => ['nm', 'hl', 'bg'].includes(e.kind)).map(e => e.date).sort();
  const first = dates.length ? termInfo(dates[0], months).key : now;
  const step = n => { const k = termInfo(histAddM(view.sel || now, n * months) + '-01', months).key; return k < first || k > now ? '' : k; };
  const prev = step(-1), next = step(1);
  const arrow = (k, label) => k ? `<button class="qarrow" data-quarter="${view.prog}:${k}">${label}</button>` : `<button class="qarrow" disabled>${label}</button>`;
  return `<p class="picked"><button data-page="home">‹ 분기 고르기</button> ${arrow(prev, '◀ 이전 분기')} <b>${name}</b> ${arrow(next, '다음 분기 ▶')}</p>`;
}

/* 고른 분기가 지난 분기(GS·FIT)인지. 지난 분기는 그때 반 이름·그때 담임으로 보여 준다(hist.js histUnits) */
const selMonths = () => view.prog === 'fit' ? 3 : 2;
const pastSel = () => ['gs', 'fit'].includes(view.prog) && !!view.sel && view.sel < termInfo(termDay(), selMonths()).key && typeof histUnits === 'function';
const pastUnits = () => histUnits(db, view.prog, view.sel, selMonths()).filter(u => histUnitFor(db, u, teacher))
  .sort((a, b) => GROUPS.indexOf(trackOf(db, a.rep).group) - GROUPS.indexOf(trackOf(db, b.rep).group) || a.names[0].localeCompare(b.names[0], 'ko', { numeric: true }));
const unitNow = u => u.now && !u.names.includes(classLabel(u.now)) ? ` · 지금 ${esc(classLabel(u.now))}` : u.now ? '' : ' · 지금 없는 반';

function viewPast() {
  const units = pastUnits();
  if (view.cls && !units.some(u => u.rep.key === view.cls)) view.cls = null;
  if (!view.cls && limited() && units.length) view.cls = units[0].rep.key;
  const btn = u => `<button class="cls ${view.cls === u.rep.key ? 'on' : ''}" data-cls="${esc(u.rep.key)}">${esc(u.names.join(' · '))}<small>${esc(u.then.join(',') || '담임 미정')}${unitNow(u)}</small></button>`;
  const groups = {};
  units.forEach(u => { const g = trackOf(db, u.rep).group; (groups[g] = groups[g] || []).push(u); });
  const left = Object.keys(groups).sort((a, b) => GROUPS.indexOf(a) - GROUPS.indexOf(b)).map(g => `<h3>${g}</h3>` + groups[g].map(btn).join('')).join('') || '<p class="empty">이 분기에 반이 없습니다.</p>';
  return `${pickedBar()}<div class="cols"><aside><p class="hint">${termShort(view.sel, selMonths())} 분기 그때 반 이름입니다.</p>${left}</aside><section>${view.cls ? classPage(db.classes[view.cls]) : canCheck() ? checkPast(units) : '<h2>반별 성적</h2><p class="empty">왼쪽에서 반을 고르세요.</p>'}</section></div>`;
}

/* 지난 분기 입력 확인: 그때 반 이름·그때 담임 */
function checkPast(units) {
  const kinds = ['nm', 'hl', 'bg'];
  const rows = units.map(u => {
    const t = trackOf(db, u.rep);
    const cells = kinds.map(k => {
      if (!t.kinds.includes(k)) return '<td></td>';
      const list = u.exams.filter(e => e.kind === k && scored(e));
      if (!list.length) return '<td class="none"><span class="st">아직</span></td>';
      const part = u.room && list.some(e => scored(e) < u.room);
      return `<td class="${part ? 'part' : 'done'}"><span class="st">${part ? '빈칸' : '✓'} ${list.length}회</span></td>`;
    }).join('');
    return `<tr data-cls="${esc(u.rep.key)}"><td>${esc(u.names.join(' · '))}${u.now ? `<br><small>지금 ${esc(classLabel(u.now))}</small>` : ''}</td><td>${t.group}</td><td>${esc(u.then.join(', '))}</td><td>${termShort(view.sel, selMonths())}</td>${cells}</tr>`;
  });
  return `<h2>${teacher ? esc(teacher) + ' 선생님' : '전체'} ${termShort(view.sel, selMonths())} 분기 입력 확인</h2>
    <p class="hint">그 분기 반 이름·담임으로 보입니다. 줄을 누르면 그 반(지금 이어지는 반)의 그 분기 점수로 갑니다.</p>
    ${rows.length ? `<table class="list check input"><tr><th>반(그때)</th><th>구분</th><th>담임(그때)</th><th>분기</th>${kinds.map(k => `<th>${KINDS[k].label}</th>`).join('')}</tr>${rows.join('')}</table>` : '<p class="empty">이 분기에 반이 없습니다.</p>'}`;
}

function viewClass() {
  if (pastSel()) return viewPast();
  const cls = narrow(classList().filter(c => nowClass(c) || (view.term && c.key === view.cls)).filter(c => !view.prog || (view.prog === 'premium' ? premium(c) : progOf(c) === view.prog)), !view.prog);
  if (view.cls && !cls.some(c => c.key === view.cls)) view.cls = null;
  const group = {};
  cls.forEach(c => { group[c.key] = trackOf(db, c).group; });
  const btn = c => `<button class="cls${coCls(c)} ${view.cls === c.key ? 'on' : ''}" data-cls="${esc(c.key)}">${esc(classLabel(c))}${daysTag(c.key)}<small>${esc(c.teacher)}${otherBasic(c)}${deepTeachers(db, c).length ? ' · 심화 ' + esc(deepTeachers(db, c).join(',')) : ''} · ${countIn(c.key)}명${c.active ? '' : ' · 지난 반'}</small></button>`;
  const flat = view.prog === 'etc' || byMode() !== 'group';
  const left = (view.prog === 'fold' ? cls.map(btn).join('')
    : listTools(!view.prog, view.prog === 'etc') + (flat ? byPick(cls.filter(c => !folded(c)), btn) : GROUPS.map(g => {
      const mine = cls.filter(c => group[c.key] === g && !folded(c));
      return mine.length ? `<h3>${g === '단과·개별·PL' ? '개별·PL' : g === '프리미엄관' ? '⭐ 프리미엄관 <small>3개월 분기</small>' : g}</h3>` + mine.filter(c => !solo(c)).map(btn).join('') + byTeacher(mine.filter(solo), btn) : '';
    }).join('')) + foldList(cls.filter(folded), btn)) || '<p class="empty">없음</p>';
  return `${pickedBar()}<div class="cols"><aside>${left}</aside><section>${view.cls ? classPage(db.classes[view.cls]) : (teacher || limited()) ? todayPage(cls.filter(c => c.active)) : canCheck() ? checkPage(cls.filter(c => c.active)) : '<h2>반별 성적</h2><p class="empty">왼쪽에서 반을 고르세요.</p>'}</section></div>`;
}

/* 선생님 담임반 첫 화면: 오늘 수업 (2026-12-26 시험) */
function todayPage(cls) {
  const W = '일월화수목금토', now = new Date(today() + 'T00:00:00');
  const off = d => offNote(d);
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const on = d => off(iso(d)) ? [] : cls.filter(c => daysOf(c.key).includes(W[d.getDay()]));
  const tm = (c, d) => ((window.TIMETABLE && TIMETABLE.classes[c.key]) || {})[W[d.getDay()]] || '';
  const card = (c, d) => {
    const months = trackOf(db, c).months;
    let bl = 0;
    if (months) { const cur = termInfo(termDay(), months).key; bl = db.exams.filter(e => ['nm', 'hl', 'bg'].includes(e.kind) && termInfo(e.date, months).key === cur && examInClass(db, e, c.key)).reduce((n, e) => n + blanks(e), 0); }
    const t = tm(c, d);
    return `<div class="tdcard${coCls(c)}"><button class="tdmain" data-cls="${esc(c.key)}"><time>${esc(t.split('~')[0] || '-')}</time><span><b>${esc(classLabel(c))}</b><small>${esc(t)}${t ? ' · ' : ''}${countIn(c.key)}명 · 담임 ${esc(c.teacher)}</small>${bl ? `<em>△ 점수 빈칸 ${bl}</em>` : ''}</span></button><p class="tdgo"><button data-page="att" data-att="${esc(c.key)}">✅ 출석</button><button data-tomsg="${esc(c.key)}">💬 문자</button></p></div>`;
  };
  const mins = t => t ? ttMinutes(t.split('~')[0]) : 9999;
  const block = d => on(d).sort((a, b) => mins(tm(a, d)) - mins(tm(b, d))).map(c => card(c, d)).join('');
  const label = d => `${d.getMonth() + 1}/${d.getDate()} (${W[d.getDay()]})`;
  let next = null;
  for (let i = 1; i <= 10 && !next; i++) { const d = new Date(now); d.setDate(d.getDate() + i); if (on(d).length) next = d; }
  const t = on(now).length, o = off(today());
  return `<h2>오늘 수업 <small>${label(now)}</small></h2>
    ${t ? block(now) : `<p class="tdnone">${o ? esc(o) : '오늘은 수업이 없어요'}</p>`}
    ${next ? `<h3 class="tdnext">다음 수업 · ${label(next)}</h3>${block(next)}` : ''}`;
}
/* 이번 분기에 무엇을 넣었는지 한눈에 */
function checkPage(cls) {
  const kinds = ['nm', 'hl', 'bg'];
  const rows = [];
  /* 반이 많으면 구분별 탭으로 나눠 본다 */
  const groups = GROUPS.filter(g => cls.some(c => { const t = trackOf(db, c); return t.group === g && t.months; }));
  const many = cls.length > 15 && groups.length > 1;
  if (view.cg !== '전체' && !groups.includes(view.cg)) view.cg = groups[0];
  const now = many ? view.cg : '전체';
  const tabs = many ? `<p class="tabs">${[...groups, '전체'].map(g => `<button data-cg="${g}" class="${g === now ? 'on' : ''}">${g}</button>`).join('')}</p>` : '';
  GROUPS.filter(g => now === '전체' || g === now).forEach(g => cls.forEach(c => {
    const t = trackOf(db, c);
    if (t.group !== g || !t.months) return;
    const term = view.sel || termInfo(termDay(), t.months).key, room = countIn(c.key);
    const cells = kinds.map(k => {
      if (!t.kinds.includes(k)) return '<td></td>';
      const list = db.exams.filter(e => e.kind === k && examInClass(db, e, c.key) && termInfo(e.date, t.months).key === term && scored(e));
      if (!list.length) return '<td class="none"><span class="st">아직</span></td>';
      const part = list.some(e => scored(e) < room);
      return `<td class="${part ? 'part' : 'done'}"><span class="st">${part ? '빈칸' : '✓'} ${list.length}회</span></td>`;
    }).join('');
    rows.push(`<tr data-cls="${esc(c.key)}"><td>${esc(classLabel(c))}${daysTag(c.key)}</td>${now === '전체' ? `<td>${g}</td>` : ''}<td>${esc(c.teacher)}</td><td>${view.sel ? termShort(view.sel, t.months) : termInfo(termDay(), t.months).label.replace(/^\d{4}년 /, '')}</td>${cells}</tr>`);
  }));
  return `<h2>${teacher ? esc(teacher) + ' 선생님' : '전체'} ${view.sel && view.sel !== termInfo(termDay(), view.prog === 'fit' ? 3 : 2).key ? termShort(view.sel, view.prog === 'fit' ? 3 : 2) : '이번'} 분기 입력 확인</h2>
    <p class="hint">줄을 누르면 그 반으로 갑니다. <b>✓</b> 다 넣음 · <b>빈칸</b> 안 넣은 학생 있음 · <b>아직</b> 시험 입력 없음 (GS 두 달, FIT 석 달)</p>
    ${tabs}${rows.length ? `<table class="list check input"><tr><th>반</th>${now === '전체' ? '<th>구분</th>' : ''}<th>담임</th><th>분기</th>${kinds.map(k => `<th>${KINDS[k].label}</th>`).join('')}</tr>${rows.join('')}</table>` : '<p class="empty">분기별로 입력하는 반이 없습니다.</p>'}`;
}

const TABS = [['all', '같이 보기', ['nm', 'hl', 'bg']], ['nm', '누적모의고사(일일테스트)', ['nm']], ['hl', '학력평가·분기고사', ['hl', 'bg']]];

const md = date => +date.slice(5, 7) + '/' + +date.slice(8);

function classPage(c) {
  const t = trackOf(db, c);
  const all = db.exams.filter(e => examInClass(db, e, c.key));
  const months = t.months;
  const terms = {};
  if (months) {
    const now = termInfo(termDay(), months);
    terms[now.key] = now.label;
    if (view.term) terms[view.term] = termInfo(view.term + '-01', months).label;
    [c, ...sameCourse(c)].forEach(o => db.exams.filter(e => examInClass(db, e, o.key)).forEach(e => { const x = termInfo(e.date, months); terms[x.key] = x.label; }));
    if (!terms[view.term]) view.term = now.key;
  }
  const room = countIn(c.key);
  const shown = list => (months ? list.filter(e => termInfo(e.date, months).key === view.term) : list).slice().sort((x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : 0);
  const mine = shown(all);
  /* PL·단과·개별은 시험이 거의 없어 문자·출결·진도가 중심: 한눈에 표를 위에, 시험 칸은 시험이 있을 때만, 지난 기록은 접어 둔다 */
  if (typeof msgKind === 'function' && msgKind(c) === 'pl' && typeof plBoard === 'function') {
    const folds = mine.length ? `${scoreFold(c, t, 'nm', '📗 누적모의고사', t.kinds.filter(k => k === 'nm'), mine)}${scoreFold(c, t, 'ex', '📘 학력평가·분기고사', t.kinds.filter(k => k !== 'nm'), mine)}` : '';
    const kids = typeof histKidsHtml === 'function' ? histKidsHtml(db, c).replace(' open', '') : '';
    return `${classHead(c, t, terms, room)}${timetableLine(c, t)}${plBoard(c, today(), 'cls')}${classCalendar(c, t)}${folds}${kids}${typeof histPastHtml === 'function' ? histPastHtml(db, c) : ''}`;
  }
  return `${classHead(c, t, terms, room)}${timetableLine(c, t)}${typeof histTermNote === 'function' ? histTermNote(c, months) : ''}${classCalendar(c, t)}${scoreFold(c, t, 'nm', '📗 누적모의고사', t.kinds.filter(k => k === 'nm'), mine)}${scoreFold(c, t, 'ex', '📘 학력평가·분기고사', t.kinds.filter(k => k !== 'nm'), mine)}${typeof histKidsHtml === 'function' ? histKidsHtml(db, c) : ''}${typeof histPastHtml === 'function' ? histPastHtml(db, c) : ''}${peerTables(c, t.kinds)}`;
}

/* 시간표 기준 담당. 담임이 아닌 선생님이 기본을 맡는 반은 목록에도 적는다 */
const otherBasic = c => { const t = basicTeachers(c).filter(n => n !== c.teacher); return t.length ? ' · 기본 ' + esc(t.join(',')) : ''; };
function timetableLine(c, t) {
  const tt = timetableOf(c.key);
  if (!tt) return '';
  const part = (label, range, who) => who.length ? `<b>${label}</b> ${esc(range || '-')} · ${esc(who.join(', '))} 선생님` : '';
  return `<p class="timetable">${[part('기본', t.basic, tt.basicBy), part('심화', t.deep, deepOf(c, tt))].filter(Boolean).join(' &nbsp;|&nbsp; ')}</p>`;
}
/* 반 화면에서 심화 담당을 고쳐 적었으면 그것, 아니면 시간표(담임이 맡는 경우 포함) */
const deepOf = (c, tt) => ((db.courses || {})[c.gid] || {}).deepTeacher != null ? deepTeachers(db, c) : tt.deepBy;

/* 같은 과정(기본 범위가 같은) 다른 반. 점수는 보기만 한다 */
function sameCourse(c) {
  const key = o => String(trackOf(db, o).basic || '').replace(/\s/g, '');
  const mine = key(c);
  return !mine ? [] : Object.values(db.classes).filter(o => o.active && o.gid !== c.gid && key(o) === mine)
    .sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }));
}

function peerTables(c, kinds) {
  const months = trackOf(db, c).months;
  const tables = sameCourse(c).map(o => {
    const list = db.exams.filter(e => kinds.includes(e.kind) && examInClass(db, e, o.key) && (!months || termInfo(e.date, months).key === view.term))
      .sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
    return termTable(o, list, `${esc(classLabel(o))} <small>${esc(o.teacher)}</small>`);
  }).filter(Boolean);
  return tables.length ? `<details class="fold peers"${view.peers ? ' open' : ''}><summary>같은 과정 다른 반 점수 보기 <small>${tables.length}개 반 · 보기만</small></summary>${tables.join('')}</details>` : '';
}

/* 분기 누적표: 학생 × 시험. 칸은 과목 순서대로 '기본 / 심화' */
/* 한 시험의 값들을 [기본, 심화] 두 칸으로. 칸 이름이 없는 시험은 순서대로. 같은 칸이 여럿이면 평균. */
function twoSlots(e, vals) {
  const named = e.subjects.some(s => /기본|심화/.test(s.name));
  if (!named) return e.subjects.map((s, i) => vals[i] == null ? null : vals[i]);
  return [0, 1].map(k => {
    const got = vals.filter((v, i) => v != null && e.subjects[i] && (/심화/.test(e.subjects[i].name) ? 1 : 0) === k);
    return got.length ? mean(got) : null;
  });
}

/* 분기 누적표를 둘로 나눈다: 누적모의고사 / 학력평가·분기고사(총학 평균 포함) */
function termTable(c, list, title) {
  const done = list.filter(e => scored(e));
  if (!done.length) return '';
  if (title) return termBlock(c, done, title, done.some(e => e.kind !== 'nm'));
  const nm = done.filter(e => e.kind === 'nm'), ex = done.filter(e => e.kind !== 'nm');
  return (nm.length ? termBlock(c, nm, '누적모의고사 <small>기본 / 심화</small>', false) : '')
    + (ex.length ? termBlock(c, ex, '학력평가·분기고사 <small>기본 / 심화</small>', true) : '');
}

function termBlock(c, done, title, withTotal) {
  /* 누적모의는 기본만·심화만 따로 볼 수도 있다 */
  const all = done, both = !withTotal && [0, 1].every(k => all.some(e => e.subjects.some(s => lvOf(s.name) === k)));
  const only = both && (view.nmLv === '0' || view.nmLv === '1') ? +view.nmLv : null;
  if (only != null) done = done.filter(e => e.subjects.some(s => lvOf(s.name) === only));
  const pick = v => only == null ? v : v.map((x, k) => k === only ? x : null);
  const lvBar = both ? `<p class="tabs nmlv">${[['', '같이 보기'], ['0', '기본만'], ['1', '심화만']].map(([v, t]) => `<button data-nmlv="${v}" class="${(only == null ? '' : String(only)) === v ? 'on' : ''}">${t}</button>`).join('')}</p>` : '';
  const ids = new Set(done.flatMap(e => Object.keys(e.scores).filter(id => nums(e.scores[id]).length)));
  Object.values(db.students).forEach(s => { if (s.status === '재원' && s.classes.includes(c.key)) ids.add(s.id); });
  const rows = [...ids].map(id => db.students[id]).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  const cell = v => {
    if (!v.some(x => x != null)) return '';
    const out = v.map(x => x == null ? '-' : f0(x));
    while (out.length > 1 && out[out.length - 1] === '-') out.pop();
    return out.join(' / ');
  };
  const of = (e, id) => pick(twoSlots(e, e.scores[id] || []));
  /* 칸 머리에 그 시험이 기본인지 심화인지와 단원을 적는다. 점수가 있는 것만 */
  const slotTag = e => levelTags(e, x => (only == null || x.lv === only) && rows.some(s => x.idx.some(i => (e.scores[s.id] || [])[i] != null)));
  /* 점수 칸: 기본은 파랑, 심화는 주황 알약으로 숫자만 보여 준다. 없는 칸은 아예 그리지 않는다('- / 70' 같은 표시 없음).
     칸 이름이 기본/심화가 아닌 시험(1회·2회 등)은 예전처럼 '/' 로 잇는다. */
  const isNamed = e => e.subjects.some(s => /기본|심화/.test(s.name));
  const pill = v => v.some(x => x != null) ? v.map((x, i) => x == null ? '' : `<span class="sv sv${i}">${f0(x)}</span>`).join('') : '';
  const cellE = (e, v) => isNamed(e) ? pill(v) : cell(v);
  const editing = view.tedit === title;
  /* 편집 칸: 기본·심화 자리에 해당하는 과목 번호를 찾아 그 칸만 만든다 */
  const editCell = (e, id) => [0, 1].filter(k => only == null || k === only).map(k => {
    const i = isNamed(e) ? e.subjects.findIndex(x => /기본|심화/.test(x.name) && (/심화/.test(x.name) ? 1 : 0) === k) : (k < e.subjects.length ? k : -1);
    return i < 0 ? '' : `<input class="tedit num sv${k}" inputmode="decimal" data-te="${e.id}|${id}|${i}" value="${(e.scores[id] || [])[i] ?? ''}" placeholder="${isNamed(e) ? (k ? '심화' : '기본') : i + 1}">`;
  }).join('');
  const cellA = v => done.some(isNamed) ? pill(v) : cell(v);
  /* 지난 분기를 볼 때는 점수 아래에 기본·심화 등수(상담용) */
  const past = view.term && trackOf(db, c).months && view.term < termInfo(termDay(), trackOf(db, c).months).key;
  const ranks = (e, id) => {
    if (!past) return '';
    const me = stats(e).of(id);
    const t = me.sub.map((v, i) => v.rank && v.n > 1 ? `<span class="crk">${/심화/.test(e.subjects[i].name) ? '심' : /기본/.test(e.subjects[i].name) ? '기' : ''} ${v.rank}/${v.n}</span>` : '').join('');
    return t ? `<small class="crks">${t}</small>` : '';
  };
  const count = {};
  const head = done.map(e => { count[e.kind] = (count[e.kind] || 0) + 1; const tag = slotTag(e); return `<th>${KINDS[e.kind].label.replace('누적모의고사', '누적')}${e.kind === 'nm' ? ' ' + count[e.kind] + '회' : ''}<br><small>${md(e.date)}</small>${tag ? '<br>' + tag : ''}</th>`; }).join('');
  const width = Math.max(2, ...done.map(e => twoSlots(e, []).length));
  const avg = values => [...Array(width).keys()].map(i => mean(nums(values.map(v => v[i]))));
  const total = withTotal ? `<tr class="foot total"><td>시험지 전체 평균<br><small>서초+대치 · 같은 시험지</small></td>${done.map(e => {
    const t = paperTotals(c, e);
    return `<td>${t ? cellE(e, twoSlots(e, t.map(x => x && x.avg))) + `<br><small>${Math.max(...t.map(x => x ? x.n : 0))}명</small>` : '<small>자료 없음</small>'}</td>`;
  }).join('')}<td></td></tr>` : '';
  return `<h3>${title} <button class="teditbtn" data-tedit="${esc(title)}">${editing ? '편집 끝' : '✎ 편집'}</button></h3>${lvBar}<div class="wide"><table class="list term ${withTotal ? 'ex' : 'nm'}"><tr><th>이름</th>${head}<th>${withTotal ? '분기 평균' : '누적 평균'}${done.some(isNamed) ? '<br><span class="cs cs0">기본</span><span class="cs cs1">심화</span>' : ''}</th></tr>
    ${rows.map(s => { const out = done.some(e => isOutIn(e, s.id)), fresh = !out && done.some(e => isNewIn(s, e)); return `<tr${out ? ' class="outrow"' : ''}><td><button class="sname" data-srep="term:${s.id}:${esc(c.key)}" title="이 학생 분기·전체 누적 성적표">${esc(s.name)}</button>${out ? ' <em class="out">퇴원</em>' : fresh ? ' <em class="new">신입</em>' : ''}</td>${done.map(e => `<td>${editing ? editCell(e, s.id) : cellE(e, of(e, s.id)) + ranks(e, s.id)}</td>`).join('')}<td class="avgc">${cellA(avg(done.map(e => of(e, s.id))))}</td></tr>`; }).join('')}
    <tr class="foot"><td>반 평균</td>${done.map(e => `<td>${cellE(e, pick(twoSlots(e, stats(e).subs.map(s => s.avg))))}</td>`).join('')}<td class="avgc">${cellA(avg(done.map(e => pick(twoSlots(e, stats(e).subs.map(s => s.avg))))))}</td></tr>${total}${withTotal && typeof histRows === 'function' ? histRows(c, done) : ''}</table></div>`;
}

/* 최근 진도: 날짜마다 기본 / 심화 한 줄씩. 같은 날짜는 한 번만 적는다 */
function lessonList(c) {
  const mine = (window.LESSONS || []).filter(l => db.classes[l.cls] && db.classes[l.cls].gid === c.gid && (l.progress || '').trim());
  const days = [...new Set(mine.map(l => l.date))].sort().reverse().slice(0, 5);
  if (!days.length) return '';
  const line = (date, part) => [...new Set(mine.filter(l => l.date === date && (l.part === 'adv') === (part === 'adv')).map(l => l.progress.trim()))].join(' · ');
  const body = days.map(d => {
    const parts = [['basic', '기본'], ['adv', '심화']].map(([k, label]) => [label, k, line(d, k)]).filter(x => x[2]);
    return parts.map(([label, k, text], i) => `<tr class="${i ? '' : 'first'}">${i ? '' : `<th rowspan="${parts.length}">${dayLabel(d)}</th>`}<td class="pt ${k}">${label}</td><td>${esc(text)}</td></tr>`).join('');
  }).join('');
  return `<h3>최근 진도 <small>업무보고</small></h3><table class="list lessons">${body}</table>`;
}
function viewGrade() {
  const k = view.page, gs = KINDS[k].grades;
  if (!gs.includes(view.grade)) view.grade = gs[gs.length - 1];
  const n = Object.values(db.students).filter(s => s.status === '재원' && s.grade === view.grade).length;
  const subTabs = true ? `<p class="tabs">${[['', '시험 입력'], ['past', '성적 보기']].map(([v, t]) => `<button data-sub2="${v}" class="${(view.sub || '') === v ? 'on' : ''}">${t}</button>`).join('')}</p>` : '';
  if (view.sub === 'past') return `<h2>${KINDS[k].label}</h2>${subTabs}${viewScores(k, gs)}${k === 'cho' ? viewChoPast() : ''}`;
  return `<h2>${KINDS[k].label}</h2>${subTabs}
    ${roundBox(k, gs)}
    <details class="fold"><summary>지난 시험 목록 (학년별)</summary>
    <p class="tabs">${gs.map(g => `<button data-grade="${g}" class="${g === view.grade ? 'on' : ''}">${gradeLabel(g)}</button>`).join('')}</p>
    <p>${gradeLabel(view.grade)} 재원 ${n}명 <button class="primary" data-new="${k}">+ 새 시험</button></p>
    ${examRows(db.exams.filter(e => e.kind === k && e.grade === view.grade))}</details>`;
}

/* 분기 시작 때: 한 달을 고르고 전 학년 시험을 한 번에 만든 뒤, 학년 줄을 눌러 입력한다 */
function roundBox(k, gs) {
  const month = view.gm || mockMonth();
  /* 한 학년에 G·GS 처럼 시험지가 둘이면 줄을 따로 */
  const rows = gs.flatMap(g => {
    const list = db.exams.filter(e => e.kind === k && e.grade === g && e.date.slice(0, 7) === month);
    return (list.length ? list : [null]).map(e => [g, e]);
  }).map(([g, e]) => {
    const n = e ? roomOf(db, e).length : Object.values(db.students).filter(s => s.status === '재원' && s.grade && s.grade - examShift(db, month + '-01') === g).length;
    if (!n) return '';
    const done = e ? scored(e) : 0;
    const state = !e ? '<td class="none">아직 안 만듦</td>' : `<td class="${done >= n ? 'done' : done ? 'part' : 'none'}">${done} / ${n}명${done >= n ? ' ✓' : ''}</td>`;
    return `<tr${e ? ` data-exam="${e.id}"` : ''}><td>${gradeLabel(g)}${e && e.prog ? ` ${esc(e.prog)}` : ''}</td><td>${n}명</td>${state}<td>${e ? openButton(e) : `<button class="todo" data-newone="${g}">✏️ 점수 입력하기</button>`}</td></tr>`;
  }).join('');
  const [yy, mm] = month.split('-').map(Number);
  const choHere = k === 'cho' && (window.CHO || []).some(g => g.y === yy && g.m === mm);
  return `<p class="stepper"><label>시험 보는 달 <input type="month" id="gm" value="${month}"></label>
      ${window.ME ? '' : `<button class="primary" data-newall="${k}">전 학년 시험 만들기</button>${choHere ? '<button data-fillcho="1">📥 지난 기록으로 채우기</button>' : ''}`}</p>
    <table class="list check round"><tr><th>학년</th><th>재원</th><th>입력</th><th></th></tr>${rows}</table>
    <p class="hint">노란 [입력하기] 버튼을 누르면 반별 순서로 입력 화면이 열립니다. 이미 만든 학년은 다시 만들지 않습니다.</p>
    ${choHere && !window.ME ? '<p class="hint">[📥 지난 기록으로 채우기]는 엑셀로 모은 지난 기록(지난 기록 보기 탭)을 이 시험에 옮겨, 학생별 그래프 성적표가 나오게 합니다. 이미 입력된 칸은 안 건드리고 빈 칸만 채웁니다.</p>' : ''}`;
}

const pickBar = () => `<div class="pickbar"><b>성적표</b> <span class="pickedinfo"></span>
  <button class="primary" data-rep="view">미리보기</button> <button data-rep="png">이미지로 받기</button> <button data-rep="pdf">PDF로 받기</button> <button data-rep="print">미리보기+인쇄</button></div>`;

/* 문항 정오표(2026-12-29 실장): 시험을 열면 탭으로 펼친다. 이번 분기 시험만 — 분기가 지나면 안 보이고, 약한 단원(e.weak)만 리포트에 남는다 */
function oxLive(e) {
  if (!e.items || !e.ox) return false;
  const m = (e.cls && db.classes[e.cls] && trackOf(db, db.classes[e.cls]).months) || 2;
  return termInfo(e.date, m).key === termInfo(termDay(), m).key;
}
const oxAns = a => [].concat(a == null ? '' : a).map(v => typeof v === 'number' || /^[1-5]$/.test(v) ? '①②③④⑤'[v - 1] : String(v).replace(/⟦\{(.*?)\} over \{(.*?)\}⟧/g, '$1/$2').replace(/[⟦⟧]/g, '')).join(' ');
function oxPanel(e, room) {
  if (!oxLive(e)) return '';
  const tabs = `<p class="tabs">${e.items.map((x, i) => `<button data-ox="${i}" class="${view.ox === e.id + i ? 'on' : ''}">📋 ${esc(x.name)} 정오표</button>`).join('')}</p>`;
  const i = e.items.findIndex((x, n) => view.ox === e.id + n);
  if (i < 0) return tabs;
  const who = room.filter(s => (e.ox[s.id] || [])[i]);
  if (!who.length) return tabs + '<p class="empty">이 반에는 문항 기록이 없습니다.</p>';
  const rows = e.items[i].q.map((q, n) => {
    const got = who.map(s => e.ox[s.id][i]), ok = got.filter(g => g.s[n] === '1').length;
    return `<tr><th>${esc(q.no)}</th><td>${esc(oxAns(q.ans))}</td><td><small>${esc(q.unit || '')}</small></td>${got.map(g => g.s[n] === '1' ? '<td class="o">○</td>'
      : `<td class="x">✕${g.a && g.a[n] ? `<small>${esc(oxAns(g.a[n]))}</small>` : ''}</td>`).join('')}<td><small>${Math.round(ok / got.length * 100)}%</small></td></tr>`;
  }).join('');
  return tabs + `<div class="oxwrap"><table class="list oxtab"><tr><th>번호</th><th>정답</th><th>단원</th>${who.map(s => `<th>${esc(s.name)}</th>`).join('')}<th>정답률</th></tr>${rows}</table></div>
    <p class="hint">✕ 아래 작은 글씨는 학생이 적은 답입니다. 이 정오표는 이번 분기에만 보입니다.</p>`;
}
document.addEventListener('click', ev => {
  const b = ev.target.closest('button[data-ox]');
  if (!b) return;
  const key = view.exam + b.dataset.ox;
  view.ox = view.ox === key ? '' : key;
  render();
});

function viewEntry() {
  const e = db.exams.find(x => x.id === view.exam);
  let room = roomOf(db, e, true);
  /* 학년별 시험: 반별로 묶어 반 이름 → 학생 이름 순. 반 탭으로 한 반씩 볼 수 있다 */
  let classTabs = '';
  const classOf = s => mainClass(db, s);
  const label = c => c ? classLabel(c) : '반 없음';
  let keys = [];
  if (!e.cls) {
    room.sort((a, b) => compareClass(db, classOf(a), classOf(b)) || a.name.localeCompare(b.name, 'ko'));
    keys = [...new Set(room.map(s => (classOf(s) || {}).key || '-'))];
    if (!keys.includes(view.ec)) view.ec = '';
    if (keys.length > 1) {
      /* 반이 많으므로 ‹ › 로 한 반씩 넘기거나 목록에서 고른다 */
      const all = ['', ...keys], i = all.indexOf(view.ec);
      const name = key => !key ? '전체 (반 순서)' : key === '-' ? '반 없음' : `${label(db.classes[key])} · ${db.classes[key].teacher}`;
      const arrow = (key, mark, title) => `<button class="arrow" ${key === undefined ? 'disabled' : `data-ec="${esc(key)}"`} aria-label="${title}">${mark}</button>`;
      classTabs = `<p class="stepper">${arrow(all[i - 1], '‹', '이전 반')}<select id="ecs">${all.map(key => `<option value="${esc(key)}"${key === view.ec ? ' selected' : ''}>${esc(name(key))}</option>`).join('')}</select>${arrow(all[i + 1], '›', '다음 반')}</p>`;
    }
    if (view.ec) room = room.filter(s => ((classOf(s) || {}).key || '-') === view.ec);
  }
  const foldable = !e.cls && !view.ec && keys.length > 1;
  if (foldable) classTabs += `<p class="foldall"><button data-foldall="open">모두 펼치기</button> <button data-foldall="close">모두 접기</button></p>`;
  let last = null;
  const head = s => {
    if (e.cls) return '';
    const c = classOf(s), name = label(c);
    if (name === last) return '';
    last = name;
    const key = (c || {}).key || '-';
    const collapsed = foldable && (view.efold || {})[key];
    const cnt = room.filter(x => ((classOf(x) || {}).key || '-') === key).length;
    return `<tr class="classrow"><td colspan="${e.subjects.length + 4}"><label><input type="checkbox" data-pickclass="${esc(key)}"> <span>${esc(name)}${c ? ` · ${esc(c.teacher)}` : ''}</span> <small>이 반 모두 고르기</small></label>${foldable ? ` <button class="foldbtn" data-foldcls="${esc(key)}">${collapsed ? `▶ 펼치기 (${cnt}명)` : '▼ 접기'}</button>` : ''}</td></tr>`;
  };
  const where = e.cls ? classLabel(db.classes[e.cls]) + ' · ' + db.classes[e.cls].teacher : gradeLabel(e.grade) + (e.prog ? ' ' + e.prog + '반 시험지' : '');
  const subs = e.subjects.map((s, i) => `<div class="subedit">
      <input data-sub="${i}" data-f="name" value="${esc(s.name)}" placeholder="과목">
      <input data-sub="${i}" data-f="range" value="${esc(s.range)}" placeholder="범위" class="range">
      <label>만점 <input data-sub="${i}" data-f="max" type="number" min="1" value="${s.max}" class="num"></label>
      ${e.subjects.length > 1 ? `<button data-delsub="${i}">과목 빼기</button>` : ''}</div>`).join('');
  const notice = e.notice == null ? defaultNotice(e) : e.notice;
  return `<p><button data-back>← 목록</button></p>
    <h2>${KINDS[e.kind].label} <small>${esc(where)}</small></h2>
    ${rangeBox(db.classes[e.cls] || Object.values(db.classes).find(x => e.gid && x.gid === e.gid && x.active), e.kind, e.date)}
    ${typeof verRow === 'function' ? verRow(e) : ''}
    ${e.cls ? planFold(db.classes[e.cls]) : ''}
    <details class="fold setup"${view.openSetup ? ' open' : ''}><summary>시험일·과목·범위 <small>${e.date}${planDay(db, e.kind, e.cls) === e.date ? ' (일정표 기준)' : ''} · ${esc(e.subjects.map(s => `${s.name} ${s.max}점`).join(' / '))}</small></summary>
    <p><label>시험일 <input type="date" id="date" value="${e.date}"></label></p>
    ${subs}${e.subjects.length < 3 ? '<button data-addsub>+ 과목</button>' : ''}</details>
    ${classTabs}${oxPanel(e, room)}<p class="blankbar"><button class="todo" data-blank></button> <button data-naall>남은 빈칸은 미응시로 마감</button></p>
    <p class="hint">${window.firebase ? '노란 칸에 점수를 쓰고 아래 <b>[저장하기]</b>를 누르세요. 다른 화면으로 가도 저장됩니다.' : '노란 칸에 점수를 쓰면 바로 저장됩니다.'} Enter 는 아래 칸으로, 엑셀에서 복사한 점수 열을 첫 칸에 붙여넣을 수 있습니다. 결시는 비워 두세요.</p>
    ${pickBar()}
    <table class="list entry"><tr><th><label><input type="checkbox" id="pickall"> 이름</label></th>${e.cls ? '<th>학년</th>' : ''}${e.subjects.map(s => `<th>${esc(s.name)}</th>`).join('')}<th>${avgName(e)}</th><th>석차</th><th></th></tr>
    ${room.map((s, r) => { const gkey = (classOf(s) || {}).key || '-'; const hidden = foldable && (view.efold || {})[gkey]; return `${head(s)}<tr data-sid="${s.id}" data-g="${esc(gkey)}"${hidden ? ' style="display:none"' : ''}${isOutIn(e, s.id) ? ' class="outrow"' : ''}><td><label><input type="checkbox" class="pick" ${(view.pick || {})[s.id] ? 'checked' : ''}> ${esc(s.name)}</label>${isOutIn(e, s.id) ? ' <em class="out">퇴원</em>' : s.status !== '재원' ? ' <em>명단에 없음</em>' : s.manual ? ' <em>직접 추가</em>' : isNewIn(s, e) ? ' <em class="new">신입</em>' : ''}</td>
      ${e.cls ? `<td>${gradeLabel(s.grade)}</td>` : ''}
      ${e.subjects.map((_, i) => `<td><input class="score num" inputmode="decimal" data-r="${r}" data-i="${i}" value="${(e.scores[s.id] || [])[i] ?? ''}" placeholder="${naOf(e, s) || '입력'}"></td>`).join('')}
      <td class="v"></td><td class="rk"></td><td style="white-space:nowrap"><button data-na="${s.id}" class="nabtn${naOf(e, s) ? ' on' : ''}">${naOf(e, s) || '미응시 표시'}</button> <button data-show="${s.id}">미리보기</button> <button data-png="${s.id}">이미지</button> <button data-pdf="${s.id}">PDF</button> ${e.cls ? `<button data-out="${s.id}" class="${isOutIn(e, s.id) ? 'undo' : 'outbtn'}">${isOutIn(e, s.id) ? '퇴원 취소' : '퇴원'}</button>` : ''}</td></tr>`; }).join('')}
    <tr class="foot"><td colspan="${e.cls ? 2 : 1}">${e.cls ? '반' : '학년'} 평균</td>${e.subjects.map((_, i) => `<td class="avg" data-i="${i}"></td>`).join('')}<td colspan="3" class="n"></td></tr></table>
    ${pickBar()}
    <details class="fold"><summary>${window.ME ? '공지사항' : '학생 추가 · 공지사항'}</summary>
    ${window.ME ? '' : '<p><input id="newstu" placeholder="명단에 없는 학생: 이름+학년숫자 (예: 홍길동8)" class="range"> <button data-addstu>학생 추가</button></p>'}
    <h3>공지사항 ${e.kind === 'hl' || e.kind === 'bg' ? '' : '(비우면 표시 안 함)'}</h3>
    <textarea id="notice" rows="4">${esc(notice)}</textarea></details>
    <p><button data-xlsx>엑셀 저장</button> ${!window.ME || !scored(e) ? '<button class="danger" data-delexam>시험 삭제</button>' : ''}</p>`;
}

function refresh() {
  const e = db.exams.find(x => x.id === view.exam), st = stats(e);
  document.querySelectorAll('tr[data-sid]').forEach(tr => {
    const me = st.of(tr.dataset.sid);
    tr.querySelector('.v').textContent = f1(me.value);
    tr.querySelector('.rk').textContent = me.rank ? me.rank + '/' + me.n : '-';
  });
  document.querySelectorAll('td.avg').forEach(td => { td.textContent = f1(st.subs[+td.dataset.i].avg); });
  const n = document.querySelector('td.n');
  if (n) n.textContent = '입력 ' + scored(e) + '명';
  const left = emptyBoxes(), b = document.querySelector('[data-blank]');
  if (b) {
    const people = new Set(left.map(x => x.closest('tr').dataset.sid)).size;
    b.className = left.length ? 'todo' : 'full';
    b.textContent = left.length ? `✏️ 빈칸에 입력하기 (남은 학생 ${people}명)` : '✓ 빈칸 없이 모두 입력했습니다';
  }
  picked();
}

const emptyBoxes = () => [...document.querySelectorAll('.entry input.score')].filter(x => x.value.trim() === '' && !x.closest('tr').querySelector('.nabtn.on'));
/* 점수가 없는 까닭: 결석·합류 전·미응시. 시험 뒤에 온 학생은 저절로 '합류 전'. 손으로 지우면 '' 로 남아 다시 붙지 않는다 */
const naOf = (e, s) => e.na && e.na[s.id] !== undefined ? e.na[s.id] : s.joined && s.joined > e.date && !nums(e.scores[s.id] || []).length ? '합류 전' : '';
document.addEventListener('click', ev => {
  const one = ev.target.closest && ev.target.closest('[data-na]'), all = ev.target.closest && ev.target.closest('[data-naall]');
  if (!one && !all) return;
  const e = db.exams.find(x => x.id === view.exam);
  if (!e) return;
  e.na = { ...(e.na || {}) };
  if (one) {
    const s = db.students[one.dataset.na], steps = ['', '결석', '합류 전', '미응시'];
    e.na[s.id] = steps[(steps.indexOf(naOf(e, s)) + 1) % steps.length];
  } else {
    const ids = [...new Set(emptyBoxes().map(x => x.closest('tr').dataset.sid))].filter(id => !nums(e.scores[id] || []).length);
    if (!ids.length || !confirm(`점수가 하나도 없는 ${ids.length}명을 '미응시'로 표시할까요? 점수를 넣으면 그대로 저장됩니다.`)) return;
    ids.forEach(id => { e.na[id] = '미응시'; });
  }
  save();
  render();
});

/* 성적표를 받을 학생: 체크한 사람, 없으면 지금 화면에 보이는 전체 */
function targets() {
  const e = db.exams.find(x => x.id === view.exam);
  const chosen = roomOf(db, e).filter(s => (view.pick || {})[s.id]).map(s => s.id);
  return chosen.length ? chosen : [...document.querySelectorAll('.entry tr[data-sid]')].map(tr => tr.dataset.sid);
}

function picked() {
  const outs = document.querySelectorAll('.pickedinfo');
  if (!outs.length) return;
  const e = db.exams.find(x => x.id === view.exam), st = stats(e);
  const ids = targets(), n = ids.filter(id => st.of(id).has).length;
  const some = Object.values(view.pick || {}).some(Boolean);
  const text = `${some ? '체크한 학생' : '전체'} ${ids.length}명${n < ids.length ? ` · 점수 있는 ${n}명` : ''}`;
  outs.forEach(out => { out.textContent = text; });
  const rows = [...document.querySelectorAll('.entry tr[data-sid]')];
  const on = tr => tr.querySelector('.pick').checked;
  const all = document.getElementById('pickall');
  if (all) all.checked = rows.length > 0 && rows.every(on);
  document.querySelectorAll('[data-pickclass]').forEach(box => { box.checked = rows.filter(tr => tr.dataset.g === box.dataset.pickclass).every(on); });
}

function setScore(input) {
  const e = db.exams.find(x => x.id === view.exam);
  const sid = input.closest('tr').dataset.sid, i = +input.dataset.i;
  const t = input.value.trim();
  const v = t === '' ? null : Number(t);
  const bad = v != null && (!isFinite(v) || v < 0 || v > e.subjects[i].max);
  input.classList.toggle('bad', bad);
  if (bad) return;
  const cur = e.scores[sid] || e.subjects.map(() => null);
  cur[i] = v;
  e.scores[sid] = cur;
  save();
  refresh();
}

document.addEventListener('click', ev => {
  const b = ev.target.closest && ev.target.closest('[data-tedit]');
  if (!b) return;
  view.tedit = view.tedit === b.dataset.tedit ? null : b.dataset.tedit;
  render();
});
document.addEventListener('change', ev => {
  const t = ev.target;
  if (!t.dataset || !t.dataset.te) return;
  const [id, sid, i] = t.dataset.te.split('|'), e = db.exams.find(x => x.id === id);
  const v = t.value.trim() === '' ? null : Number(t.value);
  const bad = v != null && (!isFinite(v) || v < 0 || v > e.subjects[+i].max);
  t.classList.toggle('bad', bad);
  if (bad) return;
  const cur = e.scores[sid] || e.subjects.map(() => null);
  cur[+i] = v;
  e.scores[sid] = cur;
  save();
});

function showReports(ids, e = db.exams.find(x => x.id === view.exam)) {
  const st = stats(e);
  const list = ids.map(id => db.students[id]).filter(s => st.of(s.id).has);
  if (!list.length) { alert('점수가 입력된 학생이 없습니다.'); return; }
  $('#print').innerHTML = `<div class="printbar"><b>성적표 ${list.length}장</b>
      <button class="primary" data-doprint>인쇄 / PDF 저장</button> <button data-png="${list.map(s => s.id).join(',')}" data-eid="${e.id}">이미지 저장</button> <button data-closeprint>닫기</button>
      <span>인쇄 창에서 '대상: PDF로 저장', '배경 그래픽' 켜기</span></div>` + list.map(s => reportFor(db, e, s)).join('');
  const base = e.cls ? classLabel(db.classes[e.cls]) : gradeLabel(e.grade);
  document.title = `${base} ${monthOf(e)}월 ${KINDS[e.kind].label} 성적표${list.length === 1 ? ' ' + list[0].name : ''}`;
  document.body.classList.add('previewing');
  window.scrollTo(0, 0);
}

/* 학생 개인 성적표: 이번 분기 / 전체 분기 누적 (report.js buildStuTerm·buildStuAll) */
function stuTermKey(s, ckey) {
  if (ckey && view.term && view.cls === ckey) return view.term;
  const mine = db.exams.filter(e => KINDS[e.kind] && tookExam(e, s.id) && !sideExam(db, e) && (!ckey || examInClass(db, e, ckey))).sort((a, b) => a.date < b.date ? -1 : 1);
  return mine.length ? termOf(mine[mine.length - 1]) : termInfo(termDay(), 2).key;
}
const studentReportButtons = s => `<p class="sturep"><button data-srep="term:${s.id}:">📄 이번 분기 성적표</button> <button data-srep="all:${s.id}:">📈 전체 분기 누적 성적표</button> <button data-grow="${s.id}:">🎯 성적 분석 보기</button></p>`;
function showStu(mode, sid, ckey) {
  const s = db.students[sid];
  if (!s) return;
  const term = stuTermKey(s, ckey);
  const html = mode === 'all' ? stuAllReport(db, s) : stuTermReport(db, s, term);
  const tab = (m, t) => `<button data-srep="${m}:${sid}:${esc(ckey || '')}" class="${m === mode ? 'primary' : ''}">${t}</button>`;
  $('#print').innerHTML = `<div class="printbar"><b>${esc(s.name)}</b> ${tab('term', '이번 분기')} ${tab('all', '전체 분기 누적')}
    <button data-doprint>인쇄 / PDF 저장</button> <button data-sreppng="${mode}:${sid}:${esc(ckey || '')}">이미지 저장</button> <button data-grow="${sid}:${esc(ckey || '')}">🎯 성적 분석 보기</button> <button data-closeprint>닫기</button>
    <span>인쇄 창에서 '대상: PDF로 저장', '배경 그래픽' 켜기</span></div>` + html;
  document.title = `${s.name} ${mode === 'all' ? '전체 분기 누적' : '분기'} 성적표`;
  document.body.classList.add('previewing');
  window.scrollTo(0, 0);
}
document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-srep], [data-sreppng]');
  if (!b) return;
  ev.preventDefault();
  const [mode, sid, ...rest] = (b.dataset.srep || b.dataset.sreppng).split(':'), ckey = rest.join(':');
  if (b.dataset.srep) return showStu(mode, sid, ckey);
  const s = db.students[sid], was = b.textContent;
  b.disabled = true; b.textContent = '그림 만드는 중…';
  pagePng(mode === 'all' ? stuAllReport(db, s) : stuTermReport(db, s, stuTermKey(s, ckey)))
    .then(png => saveBlob(`${s.name} ${mode === 'all' ? '전체 분기 누적' : '분기'} 성적표.png`, new Blob([png], { type: 'image/png' })))
    .catch(err => alert('그림을 만들지 못했습니다. ' + err.message))
    .finally(() => { b.disabled = false; b.textContent = was; });
});

function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function csv() {
  const e = db.exams.find(x => x.id === view.exam), st = stats(e);
  const q = v => {
    let t = String(v == null ? '' : v);
    if (/^[=+\-@]/.test(t)) t = "'" + t;
    return '"' + t.replace(/"/g, '""') + '"';
  };
  const rows = [['이름', '반', ...e.subjects.map(s => s.name), avgName(e), '석차']];
  roomOf(db, e).forEach(s => {
    const me = st.of(s.id);
    rows.push([s.name, studentClass(db, s, e), ...me.sub.map(x => x.score), me.value == null ? '' : f1(me.value), me.rank]);
  });
  download(`${e.date} ${KINDS[e.kind].label}.csv`, '﻿' + rows.map(r => r.map(q).join(',')).join('\r\n'), 'text/csv');
}

function viewStudents() {
  const all = Object.values(db.students);
  let detail = '';
  if (view.student && limited() && !mineStudent(db.students[view.student])) view.student = null;
  if (view.student) {
    const s = db.students[view.student];
    const hist = db.exams.filter(e => nums(e.scores[s.id] || []).length).sort((a, b) => a.date < b.date ? 1 : -1);
    const names = k => k.map(x => classLabel(db.classes[x])).join(', ') || '-';
    detail = `<h2>${esc(s.name)} <small>${gradeLabel(s.grade)} · ${s.status}</small></h2>
      <p>현재 반: ${esc(names(s.classes))}<br>지난 반: ${esc(names(s.past))}</p>
      ${moveHistory(s.id)}
      ${typeof histStudentHtml === 'function' ? histStudentHtml(db, s) : ''}
      ${studentReportButtons(s)}
      ${hist.length ? [[false, '정규반 시험'], [true, '경시·중대기 <small>정규반과 따로</small>']].filter(([side]) => !side || !limited()).map(([side, title]) => {
        const list = hist.filter(e => sideExam(db, e) === side);
        return list.length ? `<h3>${title}</h3><table class="list"><tr><th>시험일</th><th>종류</th><th>반</th><th>점수</th><th>석차</th></tr>${list.map(e => {
          const me = stats(e).of(s.id), c = db.classes[e.cls];
          return `<tr><td>${e.date}</td><td>${KINDS[e.kind].label}</td><td>${c ? esc(classLabel(c)) : '-'}</td><td>${me.sub.map((x, i) => esc(e.subjects[i].name) + ' ' + f0(x.score)).join(' · ')}</td><td>${me.rank ? me.rank + '/' + me.n : '-'}</td></tr>`;
        }).join('')}</table>` : '';
      }).join('') : '<p class="empty">기록이 없습니다.</p>'}`;
  }
  return `<div class="cols"><aside><input id="q" placeholder="이름 검색" value="${esc(view.q)}"><div id="found">${found()}</div></aside>
    <section>${detail || (limited() ? '<p><b>우리 반 학생의 기록을 모아 보는 곳입니다.</b><br>왼쪽에서 고르면 예전 반에서 본 시험까지 한 번에 봅니다.</p>' : `<p><b>학생 한 명의 기록을 모아 보는 곳입니다.</b><br>왼쪽에서 이름을 검색하면 반이 바뀌어도 이어지는 시험 점수·석차, 보낸 문자, 반 이동을 한 번에 봅니다. (검색 전 왼쪽 목록은 지금 명단에 없는 학생)</p><p class="empty">전체 ${all.length}명 · 재원 ${all.filter(s => s.status === '재원').length}명<br>개강명단 기준: ${esc((window.ROSTER || {}).tab || '-')} (${db.rosterAt.slice(0, 10)} 읽음)</p>${window.ME ? '' : moveSummary()}`)}</section></div>`;
}

function moveHistory(id) {
  const lines = (db.moves || []).flatMap(m => m.moved.filter(x => x.id === id).map(x => `${m.at} ${x.from || '(없음)'} → ${x.to || '(없음)'}`));
  return (lines.length ? `<p class="hint">반 이동: ${lines.map(esc).join('<br>')}</p>` : '') + (window.studentMessages ? studentMessages(id) : '');
}

function moveSummary() {
  return (db.moves || []).slice().reverse().map((m, i) => {
    const who = id => esc((db.students[id] || {}).name || '');
    const table = (title, head, rows) => rows.length ? `<h3>${title} <small>${rows.length}</small></h3><table class="list"><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows.join('')}</table>` : '';
    return `<details ${i ? '' : 'open'}><summary>${m.at} ${esc(m.tab)} 반영에서 바뀐 것</summary>
      ${table('이름·담임이 바뀐 반(기록은 따라감)', ['전', '후', '인원'], m.renamed.map(x => `<tr><td>${esc(x.from)}</td><td>${esc(x.to)}</td><td>${x.n}명</td></tr>`))}
      ${table('반을 옮긴 학생', ['이름', '전', '후'], m.moved.map(x => `<tr><td>${who(x.id)}</td><td>${esc(x.from || '-')}</td><td>${esc(x.to || '-')}</td></tr>`))}
      ${table('새 학생', ['이름', '반'], m.added.map(id => `<tr><td>${who(id)}</td><td>${esc((db.students[id].classes || []).map(k => classLabel(db.classes[k])).join(', '))}</td></tr>`))}
      ${table('명단에서 빠진 학생(기록 보존)', ['이름', '마지막 반'], m.left.map(x => `<tr><td>${who(x.id)}</td><td>${esc(x.from)}</td></tr>`))}</details>`;
  }).join('');
}

/* 고른 선생님의 반(지금·예전)에 있던 학생 */
/* 일반 선생님(limited)은 지금 담임·담당하는 반에 있는 재원생만(2026-12-21). 실장·간부가 선생님을 골라 볼 때는 지난 반까지 */
const mineStudent = s => !teacher || (!limited() || s.status === '재원') && (limited() ? s.classes : [...s.classes, ...s.past]).some(k => db.classes[k] && teaches(db, db.classes[k], teacher));

function found() {
  const q = view.q.trim();
  return Object.values(db.students)
    .filter(s => q ? s.name.includes(q) : s.status === (limited() ? '재원' : '명단에 없음'))
    .filter(mineStudent)
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'))
    .slice(0, 60)
    .map(s => `<button class="cls" data-stu="${s.id}">${esc(s.name)}<small>${gradeLabel(s.grade)} · ${s.status}</small></button>`).join('');
}

function viewBackup() {
  return `<h2>백업</h2>
    <p class="banner">${window.firebase ? '점수와 문자 기록은 온라인 저장소에 저장됩니다. 일주일에 한 번쯤 백업 파일을 내려받아 D드라이브에 보관하세요. 학생 이름·점수가 들어 있으니 다른 곳에 올리지 마세요.' : '지금은 점수와 문자 기록이 <b>이 PC의 이 브라우저에만</b> 저장됩니다. 입력한 날에는 백업 파일을 내려받아 두세요.'}</p>
    <p>마지막 백업: ${db.backupAt || '없음'} · 시험 ${db.exams.length}건</p>
    <p><button class="primary" data-backup>백업 파일 내려받기</button></p>
    <p>백업에서 되돌리기 <input type="file" id="restore" accept=".json"></p>
    <h3>📤 엑셀로 꺼내기</h3>
    <p class="hint">사이트에 입력한 시험 점수를 예전 엑셀 성적입력 양식으로 내려받습니다. 시험을 고르고 버튼을 누르세요. (반별 성적표 화면에도 같은 버튼이 있습니다.)</p>
    <p><select id="xlexam">${db.exams.filter(x => scored(x)).sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 150).map(x => `<option value="${x.id}">${esc(examTitle(x))}</option>`).join('')}</select>
      <button class="primary" id="xlgo">엑셀로 꺼내기</button></p>`;
}
document.addEventListener('click', ev => {
  if (!ev.target.closest || !ev.target.closest('#xlgo')) return;
  const e = db.exams.find(x => x.id === $('#xlexam').value);
  if (e) examXlsx(e);
});

/* 선생님 목록은 바깥을 누르면 닫는다 */
document.addEventListener('click', ev => { const p = $('#teachers details[open]'); if (p && !p.contains(ev.target)) p.open = false; }, true);

document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-cg]');
  if (!b) return;
  view.cg = b.dataset.cg;
  render();
});

/* 폰: 반을 고르면 아래 내용으로 내려간다 */
document.addEventListener('click', ev => {
  if (!ev.target.closest('button.cls') || !matchMedia('(max-width: 760px)').matches) return;
  setTimeout(() => { const s = $('.cols section'); if (s && s.getBoundingClientRect().top > innerHeight * .7) s.scrollIntoView(); }, 0);
});

document.addEventListener('click', ev => {
  if (ev.target.closest('label, input')) return;
  const t = ev.target.closest('button, tr[data-exam], tr[data-cls]');
  if (!t || t.closest('[data-srep], [data-sreppng], [data-grow], [data-utip], [data-nmlv]')) return;   // 학생 개인 성적표 버튼은 위(showStu)에서 처리
  const d = t.dataset;
  const e = db.exams.find(x => x.id === view.exam);
  if (d.mytt) { showMyTimetable(d.mytt); return; }
  if (d.ttclose) return;
  if (d.page) {
    const prev = view.page;
    view = { ...view, page: d.page, exam: null, student: null, pop: prev === 'hub' || d.hub !== undefined }; notes = [];
    if (d.page === 'cls' && t.closest('#nav')) Object.assign(view, { prog: '', sel: '', term: '' });   // 위 [담임반] 탭은 늘 이번 분기
    if (d.page === 'paper' && d.hub !== undefined) view.ps = 'range';   // 메뉴에서 열면 항상 시험범위 화면부터
    if (d.page === 'att' && d.att) view.cls = d.att;
    if (d.page === 'att' && view.cls) view.acls = view.cls;
    else if (prev === 'att' && ['cls', 'grow', 'card'].includes(d.page) && view.acls) view.cls = view.acls;
  }
  else if (d.quarter) { const [prog, key] = d.quarter.split(':'); view = { ...view, page: 'cls', prog, sel: key, term: key, cls: d.pick || (t.classList.contains('qarrow') ? view.cls : null), exam: null, cg: '' }; notes = []; }   // 화살표로 옮기면 보던 반을 그대로(그 분기에도 있으면)
  else if (d.plcare) { const [pc, ps] = d.plcare.split('@@'); view = { ...view, page: 'grow', cls: pc, gstu: ps, exam: null, student: null, rtab: 'care', rsub: 'sum', rsel: null, rlv: null, back: 'cls' }; notes = []; }
  else if (d.plmsg) { const [pc, ps] = d.plmsg.split('@@'); view = { ...view, page: 'msg', mtab: 'make', cls: pc, msgCls: pc, date: today(), mstu: ps, exam: null, back: 'cls', wd: '', fp: '' }; notes = []; }
  else if (d.tomsg) { view = { ...view, page: 'msg', mtab: 'make', cls: d.tomsg, exam: null, back: 'cls' }; notes = []; }
  else if (d.danga) { const first = classList().find(c => /단과/.test(c.name)); view = { ...view, page: 'msg', mtab: 'make', cls: first.key, exam: null }; notes = []; }
  else if (d.cls) { view.cls = d.cls; view.term = view.sel; }
  else if (d.term) view.term = d.term;
  else if (d.tab) view.tab = d.tab;
  else if (d.teacher !== undefined) {
    teacher = d.teacher;
    /* 전에 보던 반이 새로 고른 선생님(또는 전체)에서도 그대로 보이면 유지한다.
       무조건 비우면 화면이 확 줄어 스크롤이 위로 튀어 보였다(2026-12-17 실장 지적). */
    if (view.cls) {
      const c = db.classes[view.cls];
      if (!c || !(!teacher || teaches(db, c, teacher))) view.cls = null;
    }
    localStorage.setItem('seochoScore.teacher', teacher);
    view.exam = null;
  }
  else if (d.grade) view.grade = +d.grade;
  else if (d.exam) { view.exam = d.exam; view.ec = ''; view.openSetup = false; view.pick = {}; }
  else if (d.newone) {
    const month = view.gm || mockMonth();
    view.exam = newExam(db, view.page, { grade: +d.newone, date: month === today().slice(0, 7) ? today() : month + '-15' }).id;
    view.ec = ''; view.pick = {};
    save();
  }
  else if ('blank' in d) { const box = emptyBoxes()[0]; if (box) { box.scrollIntoView({ block: 'center' }); box.focus(); } return; }
  else if (d.rep) {
    const ids = targets();
    if (d.rep === 'png') return examImages(e, ids, t);
    if (d.rep === 'pdf') return examPdfs(e, ids, t);
    showReports(ids);
    if (d.rep === 'print' && document.body.classList.contains('previewing')) window.print();
    return;
  }
  else if (d.pdf) return examPdfs(e, [d.pdf], t);
  else if (d.sub2 !== undefined) view.sub = d.sub2;
  else if (d.ec !== undefined) view.ec = d.ec;
  else if (d.foldcls !== undefined) { view.efold = view.efold || {}; view.efold[d.foldcls] = !view.efold[d.foldcls]; }
  else if (d.foldall) {
    const classOf = s => mainClass(db, s);
    const keys = [...new Set(roomOf(db, e, true).map(s => (classOf(s) || {}).key || '-'))];
    view.efold = {};
    if (d.foldall === 'close') keys.forEach(k => view.efold[k] = true);
  }
  else if (d.newall) {
    const k = d.newall, month = view.gm || mockMonth();
    const date = month === today().slice(0, 7) ? today() : month + '-15';
    let made = 0;
    KINDS[k].grades.forEach(g => {
      if (db.exams.some(x => x.kind === k && x.grade === g && x.date.slice(0, 7) === month)) return;
      if (!Object.values(db.students).some(s => s.status === '재원' && s.grade - yearsSince(db, date) === g)) return;
      newExam(db, k, { grade: g, date });
      made++;
    });
    if (made) save();
    else alert('이 달 시험은 이미 모두 만들어져 있습니다.');
  }
  else if (d.fillcho) {
    const month = view.gm || mockMonth();
    const [yy, mm] = month.split('-').map(Number);
    const groups = (window.CHO || []).filter(g => g.y === yy && g.m === mm);
    if (!groups.length) { alert('이 달 CHO 자료가 없습니다.'); return; }
    const report = fillChoExams(db, groups, month);
    save();
    alert(report);
  }
  else if (d.new) {
    const byClass = KINDS[d.new].by === 'class';
    /* 일정표 날짜의 시험이 이미 있으면 하나 더 만들지 않고 연다 */
    let day = byClass ? planDay(db, d.new, view.cls) : '';
    const span = byClass ? trackOf(db, db.classes[view.cls]).months : 0;
    /* 지난 분기를 보면서 만들면 그 분기 날짜로 만든다 */
    const past = span && view.term && view.term < termInfo(termDay(), span).key;
    if (past) {
      if (!confirm(`지난 분기(${termShort(view.term, span)})에 새 시험을 만듭니다. 계속할까요?`)) return;
      const [y, m] = view.term.split('-').map(Number);
      if (!day || termInfo(day, span).key !== view.term) day = new Date(Date.UTC(y, m - 1 + span - 1, 15)).toISOString().slice(0, 10);
    }
    if (!past && !day && span && termInfo(today(), span).key !== termInfo(termDay(), span).key) day = termDay();   // 개강 전 며칠: 새 분기 시험으로
    const had = day && db.exams.find(x => x.kind === d.new && x.date === day && examInClass(db, x, view.cls));
    const made = had || newExam(db, d.new, byClass ? { cls: view.cls, date: day } : { grade: view.grade });
    view.exam = made.id;
    const months = byClass ? trackOf(db, db.classes[view.cls]).months : 0;
    if (months) view.term = termInfo(made.date, months).key;
    view.pick = {};
    save();
  }
  else if ('back' in d) view.exam = null;
  else if ('addsub' in d) { view.openSetup = true; e.subjects.push({ name: '과목' + (e.subjects.length + 1), range: '', max: 100 }); save(); }
  else if (d.delsub !== undefined) {
    if (!confirm('이 과목과 입력한 점수를 지울까요?')) return;
    e.subjects.splice(+d.delsub, 1);
    Object.values(e.scores).forEach(v => v.splice(+d.delsub, 1));
    save();
  }
  else if ('addstu' in d) {
    const key = $('#newstu').value.trim();
    if (!/^[가-힣A-Za-z]+\d{1,2}$/.test(key)) { alert('이름 뒤에 학년 숫자를 붙여 주세요. 예: 홍길동8 (중2)'); return; }
    const s = addStudent(db, key, true);
    if (!s.joined) s.joined = today();
    if (s.manual && e.cls && !s.classes.includes(e.cls)) s.classes.push(e.cls);
    if (!e.extra.includes(s.id)) e.extra.push(s.id);
    save();
  }
  else if (d.out) {
    const s = db.students[d.out], on = !isOutIn(e, d.out);
    if (!s) return;
    if (on && !confirm(`${s.name} 학생을 퇴원 처리할까요?\n이번 분기 평균·인원에서 빠지고, 점수 기록은 남습니다. 언제든 '퇴원 취소'로 되돌릴 수 있습니다.`)) return;
    setOut(db, s, on);
    save();
  }
  else if (d.show) return showReports([d.show]);
  else if ('doprint' in d) return window.print();
  else if ('closeprint' in d) { document.body.classList.remove('previewing'); $('#print').innerHTML = ''; document.title = 'CMS 반 관리 프로그램'; return; }
  else if ('csv' in d) return csv();
  else if ('delexam' in d) {
    if (!confirm('이 시험과 점수를 지울까요? 되돌릴 수 없습니다.')) return;
    db.exams = db.exams.filter(x => x.id !== e.id);
    view.exam = null;
    save();
  }
  else if (d.stu) view.student = d.stu;
  else if ('backup' in d) {
    db.backupAt = today();
    save();
    Log.ready.then(() => download(`성적백업_${today()}.json`, JSON.stringify({ ...db, msgLog: Log.list() }), 'application/json'),
      () => download(`성적백업_${today()}.json`, JSON.stringify(db), 'application/json'));
  }
  else return;
  render();
});

document.addEventListener('input', ev => {
  const t = ev.target;
  if (t.classList.contains('score')) setScore(t);
  else if (t.id === 'notice') { db.exams.find(x => x.id === view.exam).notice = t.value; save(); }
  else if (t.id === 'q') { view.q = t.value; $('#found').innerHTML = found(); }
});

/* 성적표 받을 학생 고르기 */
document.addEventListener('change', ev => {
  const t = ev.target;
  if (!t.matches('.pick, #pickall, [data-pickclass]')) return;
  view.pick = view.pick || {};
  const rows = t.matches('.pick') ? [t.closest('tr')] : [...document.querySelectorAll('.entry tr[data-sid]')]
    .filter(tr => t.id === 'pickall' || tr.dataset.g === t.dataset.pickclass);
  rows.forEach(tr => { tr.querySelector('.pick').checked = t.checked; view.pick[tr.dataset.sid] = t.checked; });
  picked();
});

document.addEventListener('toggle', ev => { if (ev.target.classList && ev.target.classList.contains('peers')) view.peers = ev.target.open; }, true);

document.addEventListener('change', ev => {
  const t = ev.target;
  if (t.dataset.course) {
    const c = db.classes[view.cls], now = trackOf(db, c);
    const next = { basic: now.basic, deep: now.deep, months: now.months };
    if ((db.courses[c.gid] || {}).deepTeacher != null) next.deepTeacher = db.courses[c.gid].deepTeacher;
    next[t.dataset.course] = t.dataset.course === 'months' ? +t.value : t.value.trim();
    db.courses[c.gid] = next;
    db.exams.forEach(e => { if (e.gid === c.gid) e.months = next.months || 2; });
    view.term = '';
    save();
    render();
  } else if (t.dataset.sub !== undefined) {
    view.openSetup = true;
    const e = db.exams.find(x => x.id === view.exam), s = e.subjects[+t.dataset.sub];
    s[t.dataset.f] = t.dataset.f === 'max' ? Math.max(1, +t.value || 100) : t.value;
    save();
    render();
  } else if (t.id === 'ecs') {
    view.ec = t.value;
    render();
  } else if (t.id === 'gm' && t.value) {
    view.gm = t.value;
    render();
  } else if (t.id === 'date' && t.value) {
    db.exams.find(x => x.id === view.exam).date = t.value;
    save();
    render();
  } else if (t.id === 'restore' && t.files[0]) {
    t.files[0].text().then(txt => {
      let data;
      try { data = JSON.parse(txt); } catch (err) { data = null; }
      if (!data || !data.students || !Array.isArray(data.exams)) { alert('성적 백업 파일이 아닙니다.'); return; }
      if (!confirm(`지금 기록(시험 ${db.exams.length}건)을 백업 파일(시험 ${data.exams.length}건)로 바꿀까요?`)) return;
      /* 문자 기록은 지우지 않고 합친다 */
      const log = data.msgLog || [];
      delete data.msgLog;
      db = data;
      ensureGroups(db);
      save();
      Log.put(log).then(render, render);
    });
  }
});

document.addEventListener('keydown', ev => {
  const t = ev.target;
  if (!t.classList || !t.classList.contains('score') || !['Enter', 'ArrowDown', 'ArrowUp'].includes(ev.key)) return;
  ev.preventDefault();
  const r = +t.dataset.r + (ev.key === 'ArrowUp' ? -1 : 1);
  const next = document.querySelector(`.score[data-r="${r}"][data-i="${t.dataset.i}"]`);
  if (next) { next.focus(); next.select(); }
});

document.addEventListener('paste', ev => {
  const t = ev.target;
  if (!t.classList || !t.classList.contains('score')) return;
  const text = ev.clipboardData.getData('text');
  if (!/[\t\n]/.test(text.trim())) return;
  ev.preventDefault();
  text.replace(/\r/g, '').replace(/\n$/, '').split('\n').forEach((line, dr) => {
    line.split('\t').forEach((v, di) => {
      const cell = document.querySelector(`.score[data-r="${+t.dataset.r + dr}"][data-i="${+t.dataset.i + di}"]`);
      if (cell) { cell.value = v.trim(); setScore(cell); }
    });
  });
});

render();


/* 관리 탭(선생님용): 카드를 누르면 그 화면이 뾰로롱 열린다. 2026-12-17 */
function viewHub() {
  const cards = [
    ['naesin', '📊', '내신 성적', '학교 → 학년·학기 → 시험 순서로 봅니다'],
    ['students', '🧑‍🎓', '학생별 기록', window.ME ? '내 반 학생과 같은 시험지 기록' : '학생 한 명의 시험 기록'],
    ['paper', '📝', '시험범위', '반별 시험범위 · 문항 분석 · 평균 비교'],
    ['ans', '⚡', '정규 빠른정답', '교재 빠른정답을 바로 찾아봅니다']
  ];
  return `<h2>관리 <small>${teacher ? esc(teacher) + (ROLE_PAGES[teacher] ? '' : ' 선생님') : '전체'} · 아래 카드를 누르세요</small></h2>
    <div class="hubgrid">${cards.map(([k, ic, t, d], i) => `<button class="hubcard" data-page="${k}" data-hub="1" style="animation-delay:${i * 70}ms"><span class="hi">${ic}</span><b>${t}</b><small>${d}</small></button>`).join('')}</div>`;
}


/* 탭 줄의 동그라미 버튼 → 누르면 동그란 메뉴가 뾰로롱 펼쳐진다(화면 밖으로 안 잘리게 body 에 고정 위치로 둔다). 2026-12-17 */
function fabClose() { const m = document.getElementById('fabmenu'); if (m) m.remove(); }
document.addEventListener('click', ev => {
  const t = ev.target.closest && ev.target.closest('[data-fab]');
  const inMenu = ev.target.closest && ev.target.closest('#fabmenu');
  if (t) {
    if (document.getElementById('fabmenu')) { fabClose(); return; }
    const m = document.createElement('div');
    m.id = 'fabmenu';
    m.innerHTML = FAB_ITEMS.map(([k, ic, name], i) => `<button data-page="${k}" data-hub="1" class="${view.page === k ? 'on' : ''}" style="animation-delay:${i * 60}ms"><span class="bub">${ic}</span><small>${name}</small></button>`).join('');
    document.body.appendChild(m);
    const r = t.getBoundingClientRect(), w = m.offsetWidth;
    m.style.top = (r.bottom + 8) + 'px';
    m.style.left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8)) + 'px';
    return;
  }
  if (!inMenu) fabClose();
  else setTimeout(fabClose, 0);
});

/* ☰·관리 메뉴는 화면에 붙어 따라오므로, 휠·손가락으로 조금 내리면 부드럽게 접는다(살짝 움직인 것은 그대로). 2026-12-19 */
let menuY = null, menuWheel = 0;
function menuFade() {
  document.querySelectorAll('#fabmenu:not(.bye), #sidemenu:not(.bye)').forEach(m => { m.classList.add('bye'); setTimeout(() => m.remove(), 380); });
  menuY = null; menuWheel = 0;
}
function menuMoved(wheel) {
  if (!document.querySelector('#fabmenu:not(.bye), #sidemenu:not(.bye)')) { menuY = null; menuWheel = 0; return; }
  if (menuY === null) menuY = scrollY;
  menuWheel += wheel;
  if (Math.abs(scrollY - menuY) > 90 || Math.abs(menuWheel) > 240) menuFade();
}
if (typeof addEventListener === 'function') {
  addEventListener('scroll', () => menuMoved(0), { passive: true });
  addEventListener('wheel', ev => menuMoved(ev.deltaY), { passive: true });
  addEventListener('click', () => { menuY = document.querySelector('#fabmenu, #sidemenu') ? scrollY : null; menuWheel = 0; });
}

/* 오른쪽 끝 '관리' 버튼(매쏠로지 가져오기·백업·간부 관리를 한데 모음, 2026-12-18 실장 지시) — ☰ 메뉴와 같은 뾰로롱 방식 */
function sideClose() { const m = document.getElementById('sidemenu'); if (m) m.remove(); }
document.addEventListener('click', ev => {
  const t = ev.target.closest && ev.target.closest('[data-sidefab]');
  const inMenu = ev.target.closest && ev.target.closest('#sidemenu');
  if (t) {
    if (document.getElementById('sidemenu')) { sideClose(); return; }
    const m = document.createElement('div');
    m.id = 'sidemenu';
    m.innerHTML = sideItems().map(([k, ic, name], i) => `<button data-page="${k}" data-hub="1" class="${view.page === k ? 'on' : ''}" style="animation-delay:${i * 60}ms"><span class="bub">${ic}</span><small>${name}</small></button>`).join('');
    /* 실장: 맨 아래 줄의 계정·자료 단추를 여기로(cloud.js 가 채운다) */
    (window.ADMIN_ITEMS || []).forEach(([ic, name, run]) => { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = `<span class="bub">${ic}</span><small>${typeof name === 'function' ? name() : name}</small>`; b.onclick = run; m.appendChild(b); });
    document.body.appendChild(m);
    const r = t.getBoundingClientRect(), w = m.offsetWidth;
    m.style.top = (r.bottom + 8) + 'px';
    m.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px';
    return;
  }
  if (!inMenu) sideClose();
  else setTimeout(sideClose, 0);
});
