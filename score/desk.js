/* 데스크 탭: 행정용 한눈 조회(반·학생·진도·과제·특이·출결)와 분기 출석 인쇄. 조회만 하고 아무것도 고치지 않는다. (2026-12-24) */
const deskOn = () => !window.ME || window.ME === '데스크' || FULL_VIEW.includes(window.ME);   // 간부(FULL_VIEW) + 데스크 직원 계정
const DESK = { day: '', q: '', form: '', f: {} };
const deskDay = () => DESK.day || '일월화수목금토'[new Date(today() + 'T00:00:00Z').getUTCDay()];
const deskKind = c => /FIT/i.test(c.name) ? 'FIT' : msgKind(c) === 'mm' ? '매쓰마일' : msgKind(c) === 'pl' ? 'PL' : /중대기|경시|단과|특강/.test(c.name) ? '단과' : '정규';
function deskTime(c, day) {
  const t = window.TIMETABLE && TIMETABLE.classes && TIMETABLE.classes[c.key];
  if (!t) return '';
  const hit = Object.entries(t).filter(([d]) => d.includes(day)).map(([, v]) => v);
  return [...new Set(hit.length ? hit : Object.values(t))].join(' · ');
}
const deskMin = s => { const m = String(s).match(/(\d{1,2}):(\d\d)/); if (!m) return 9999; const h = +m[1]; return (h >= 9 ? h : h + 12) * 60 + +m[2]; };
const deskTeach = c => {
  const basic = basicTeachers(c), deep = deepTeachers(db, c);
  return `<b>담임(관리) ${esc(c.teacher || '미정')}</b>${basic.length ? ' · 기본 ' + esc(basic.join(', ')) : ''}${deep.length ? ' · 심화 ' + esc(deep.join(', ')) : ''}`;
};
const deskActive = () => Object.values(db.classes).filter(c => c.active);
/* 이번 분기 수업한 날 */
function deskTerm(c) {
  const n = attMonths(c), key = termInfo(today(), n).key;
  return { label: termInfo(today(), n).label, dates: attDates(c.key).filter(d => termInfo(d, n).key === key) };
}
/* 최근 진도·과제: 정규반은 업무보고, PL 등은 학생별 기록 */
function deskLessons(c, sid, n) {
  if (msgKind(c) === 'pl') {
    if (!sid) return '<p class="dnone">학생별 진도 (아래 학생 줄)</p>';
    const rows = plHist(c.key, sid, n);
    return rows.length ? `<ul class="dles">${rows.map(x => `<li><small>${md(x.d)}</small> ${esc(x.f.progress || '')}${x.f.homework ? ` <span class="hw">과제 ${esc(x.f.homework)}</span>` : ''}${x.f.score ? ` <span class="sc">${esc(x.f.score)}${x.f.max ? '/' + esc(x.f.max) : ''}점</span>` : ''}</li>`).join('')}</ul>` : '<p class="dnone">기록 없음</p>';
  }
  const out = [];
  for (const d of datesOf(c.key)) {
    PARTS.forEach(([part, label]) => {
      const l = lessonOf(c.key + '||' + d, part);
      if (l.progress || l.homework) out.push(`<li><small>${md(d)} ${label}</small> ${esc(l.progress || '')}${l.homework ? ` <span class="hw">과제 ${esc(l.homework)}</span>` : ''}</li>`);
    });
    if (out.length >= n) break;
  }
  return out.length ? `<ul class="dles">${out.join('')}</ul>` : '<p class="dnone">진도 기록 없음</p>';
}
/* 학생의 최근 전달사항(문자 특이사항·보강 약속) */
function deskNotes(c, sid) {
  const pre = c.key + '||', out = [];
  Object.entries(MSG().note || {}).filter(([k, v]) => k.startsWith(pre) && k.endsWith('||' + sid) && String(v).trim())
    .sort().reverse().slice(0, 1).forEach(([k, v]) => out.push(`<span class="dmemo"><small>${md(k.split('||')[1])} 문자</small> ${esc(String(v).replace(/\s+/g, ' ').slice(0, 70))}${String(v).length > 70 ? '…' : ''}</span>`));
  deskTerm(c).dates.forEach(d => {
    const m = ATT()[attKey(c.key, d, sid)];
    if (m && (m.d || m.pl) && (m.d || '') >= today()) out.push(`<span class="dmk">보강 ${attMd(m.d)}${m.pl ? ' ' + esc(m.pl.f || '') : ''}</span>`);
  });
  return out.join(' ');
}
/* 분기 출석: 출석/수업 수 + 결석·보강 날짜 */
function deskAtt(c, sid) {
  const { dates } = deskTerm(c), q = attCount(c.key, sid, dates);
  const miss = dates.map(d => ({ d, x: attCell(c.key, d, sid) })).filter(o => o.x.kind === 'x' || o.x.kind === 'mk');
  return `<b>${q.n ? `${q.o}/${q.n}` : '-'}</b>${miss.map(o => ` <span class="${o.x.kind === 'x' ? 'dabs' : 'dmk'}">${attMd(o.d)}${o.x.kind === 'x' ? ' 결석' : ' 결→' + esc(o.x.sub)}</span>`).join('')}`;
}
function deskToday(c, sid) {
  const m = attMarkOf(c.key, sid, today());
  return m === 'o' ? '<span class="ao">출석</span>' : m === 'x' ? '<span class="dabs">결석</span>' : '<span class="dnone">-</span>';
}
const deskWhere = c => `${esc(daysOf(c.key) || '요일 미정')} ${esc(deskTime(c, deskDay()))}`;

function deskClass(c, day) {
  const room = membersOf(c.key), t = deskTime(c, day), kind = deskKind(c);
  const rows = room.map(s => {
    const others = deskActive().filter(o => o.key !== c.key && s.classes.includes(o.key));
    return `<tr><td class="nm"><button type="button" data-dstu="${esc(s.name)}">${esc(s.name)}</button> <small class="dsch">${esc([deskGrade(s.grade), deskSchool(s)].filter(Boolean).join(' '))}</small></td><td>${deskToday(c, s.id)}</td><td>${deskAtt(c, s.id)}</td>
      <td>${others.map(o => `<span class="dother">${esc(classLabel(o))} <small>${esc(daysOf(o.key))} ${esc(o.teacher)}</small></span>`).join(' ') || '<span class="dnone">-</span>'}</td>
      <td>${msgKind(c) === 'pl' ? deskLessons(c, s.id, 1) : ''}${deskNotes(c, s.id)}${deskMemos().filter(m => m.ck === c.key && m.sid === s.id && !(m.done && m.at.slice(0, 10) < deskAgo(7))).map(m => `<div class="dsent">${deskWhat(m)} ${m.done ? '<span class="ao">담임 확인</span>' : '<span class="dwait">담임 확인 전</span>'}</div>`).join('')}</td></tr>`;
  }).join('');
  return `<section class="dcls" data-ck="${esc(c.key)}"><header><span class="dtime">${esc(t || '시간 미정')}</span><span class="dk k-${kind}">${kind}</span><b class="dname">${esc(classLabel(c))}</b>
      <span>${deskTeach(c)}</span><span>${room.length}명 · ${esc(daysOf(c.key))}</span><button type="button" data-dprint="${esc(c.key)}">🖨 분기 출석 인쇄</button></header>
    ${msgKind(c) === 'pl' ? '' : deskLessons(c, null, 4)}
    <table><thead><tr><th>학생</th><th>오늘</th><th title="${esc(deskTerm(c).label)}">분기 출석</th><th>함께 듣는 반</th><th>${msgKind(c) === 'pl' ? '최근 진도 · 전달사항' : '전달사항'}</th></tr></thead><tbody>${rows || '<tr><td colspan="5">학생 없음</td></tr>'}</tbody></table></section>`;
}
function deskDayList() {
  const day = deskDay(), list = deskActive().filter(c => day === '전체' || (day === '미정' ? !daysOf(c.key) : daysOf(c.key).includes(day)))
    .sort((a, b) => deskMin(deskTime(a, day)) - deskMin(deskTime(b, day)) || classLabel(a).localeCompare(classLabel(b), 'ko'));
  return `<p class="hint">${day}${day.length === 1 ? '요일' : ''} ${list.length}개 반</p>` + list.map(c => deskClass(c, day)).join('');
}
const deskGrade = g => { const n = +g; return !n ? String(g || '') : n <= 6 ? '초' + n : n <= 9 ? '중' + (n - 6) : '고' + (n - 9); };
function deskSchool(s) {
  if (s.school) return s.school;
  const n = +s.grade, end = n >= 7 && n <= 9 ? '중' : n >= 10 ? '고' : '';
  if (!end || !window.NAESIN) return '';
  if (Object.values(db.students).filter(o => o.status === '재원' && o.name === s.name && +o.grade === n).length > 1) return '';
  const hit = [...new Set((NAESIN.rows || []).filter(r => r[1] === s.name && String(r[0]).endsWith(end)).map(r => r[0]))];
  return hit.length === 1 ? hit[0] : '';
}
function deskStudents(q) {
  const list = Object.values(db.students).filter(s => s.name.includes(q)).sort((a, b) => (a.status !== '재원') - (b.status !== '재원') || a.name.localeCompare(b.name, 'ko')).slice(0, 20);
  if (!list.length) return '<p class="empty">찾는 학생이 없습니다</p>';
  return list.map(s => {
    const cls = deskActive().filter(c => s.classes.includes(c.key));
    return `<section class="dcls dstud" data-sk="${esc(s.id)}"><header><b class="dname">${esc(s.name)}</b><span>${esc(deskGrade(s.grade))} · ${deskSchool(s) ? esc(deskSchool(s)) : '<span class="dnone">학교 미등록</span>'}</span><span>${s.status === '재원' ? `다니는 반 ${cls.length}개` : `<span class="dabs">${esc(s.status || '퇴원')}</span>`}</span><button type="button" data-dprints="${esc(s.id)}">🖨 이 학생 출석 인쇄</button></header>
      ${cls.length ? `<table><thead><tr><th>반</th><th>요일·시간</th><th>선생님</th><th>오늘</th><th>이번 분기 출석</th><th>최근 진도·과제 · 전달사항</th></tr></thead><tbody>${cls.map(c => `<tr><td><span class="dk k-${deskKind(c)}">${deskKind(c)}</span> <b>${esc(classLabel(c))}</b></td><td>${deskWhere(c)}</td><td>${deskTeach(c)}</td><td>${deskToday(c, s.id)}</td><td>${deskAtt(c, s.id)}</td><td>${deskLessons(c, s.id, 3)}${deskNotes(c, s.id)}${deskMemoArea(c, s.id)}</td></tr>`).join('')}</tbody></table>` : '<p class="dnone">지금 다니는 반이 없습니다</p>'}</section>`;
  }).join('');
}
function viewDesk() {
  if (!deskOn()) return '<p class="empty">데스크 화면은 권한이 있는 계정만 볼 수 있습니다.</p>';
  attSnapAll();
  const n = typeof noticeNow === 'function' ? noticeNow() : null, day = deskDay();
  return `<div class="desk"><div class="dbar"><input id="dq" type="search" placeholder="🔍 학생 이름" value="${esc(DESK.q)}" autocomplete="off">
      <span class="ddays">${['월', '화', '수', '목', '금', '토', '일', '전체'].map(d => `<button type="button" data-dday="${d}" class="${d === day ? 'on' : ''}">${d}</button>`).join('')}</span></div>
    ${n ? `<p class="dnotice">📢 ${esc(n.text)}</p>` : ''}
    <div class="dtop">${deskBoard()}${deskFeed()}</div>
    <div id="dbody">${DESK.q ? deskStudents(DESK.q) : deskDayList()}</div></div>`;
}
/* 분기 출석 인쇄: 학생 × 수업한 날 */
function deskSheet(c, students) {
  const { dates, label } = deskTerm(c);
  return `<div class="dsheet"><h3>${esc(classLabel(c))} 출석부 <small>${esc(label)} · ${esc(daysOf(c.key))} ${esc(deskTime(c, deskDay()))} · 담임 ${esc(c.teacher)} · ${esc(today())} 출력</small></h3>
    ${dates.length ? `<table><thead><tr><th>학생</th>${dates.map(d => `<th>${attMd(d)}</th>`).join('')}<th>출석</th></tr></thead><tbody>${students.map(s => { const q = attCount(c.key, s.id, dates); return `<tr><td>${esc(s.name)}</td>${dates.map(d => { const x = attCell(c.key, d, s.id); return `<td>${x.kind === 'o' ? 'O' : x.kind === 'x' ? 'X' : x.kind === 'mk' ? '결(' + esc(x.sub) + ')' : '·'}</td>`; }).join('')}<td>${q.n ? q.o + '/' + q.n : '-'}</td></tr>`; }).join('')}</tbody></table>` : '<p>이번 분기 출석 기록이 없습니다.</p>'}</div>`;
}
function deskPrint(html) {
  let box = document.getElementById('dprint');
  if (!box) { box = document.createElement('div'); box.id = 'dprint'; document.body.appendChild(box); }
  box.innerHTML = html;
  document.body.classList.add('deskprint');
  window.print();
}
window.addEventListener('afterprint', () => document.body.classList.remove('deskprint'));
function deskDraw() { const b = document.getElementById('dbody'); if (b) b.innerHTML = DESK.q ? deskStudents(DESK.q) : deskDayList(); }
document.addEventListener('input', ev => { if (ev.target.id === 'dq') { DESK.q = ev.target.value.trim(); deskDraw(); } });
document.addEventListener('click', ev => {
  const b = ev.target.closest && ev.target.closest('.desk button'); if (!b) return;
  if (b.dataset.dday) { DESK.day = b.dataset.dday; DESK.q = ''; render(); }
  else if (b.dataset.dstu) { DESK.q = b.dataset.dstu; const i = document.getElementById('dq'); i.value = DESK.q; deskDraw(); window.scrollTo(0, 0); }
  else if (b.dataset.dmemo) { DESK.form = DESK.form === b.dataset.dmemo ? '' : b.dataset.dmemo; DESK.f = {}; deskDraw(); }
  else if (b.dataset.dsend) deskSend(b.dataset.dsend);
  else if (b.dataset.dcancel) { delete slot('desk')[b.dataset.dcancel]; save(); deskDraw(); }
  else if (b.dataset.dprint) { const c = db.classes[b.dataset.dprint]; deskPrint(deskSheet(c, attStudents(c.key, deskTerm(c).dates))); }
  else if (b.dataset.dprints) { const s = db.students[b.dataset.dprints]; deskPrint(deskActive().filter(c => s.classes.includes(c.key)).map(c => deskSheet(c, [s])).join('')); }
});

/* ── 데스크 전달 메모 (2026-12-24): 데스크는 적기만 하고, 담임이 홈에서 버튼을 눌러야 출석부에 반영된다.
   MSG().desk, 키 = 반||적은 날||번호 → { sid, kind: 'mk'|'abs'|'etc', abs, to, old, text, by, at, done } */
const DESK_KIND = { mk: '보강 날짜', abs: '결석 연락', etc: '기타 전달' };
const deskMemos = () => Object.entries(slot('desk')).map(([key, v]) => ({ key, ck: key.split('||')[0], ...v })).sort((a, b) => String(b.at).localeCompare(String(a.at)));
function deskWhat(m) {
  const t = m.kind === 'mk' ? `${attMd(m.abs)} 결석 보강 → <b>${attMd(m.to)}</b>${m.old ? ` <small>(원래 ${attMd(m.old)})</small>` : ''}` : m.kind === 'abs' ? `<b>${attMd(m.abs)}</b> 결석 예정/연락` : '';
  return `<b class="dkind">${DESK_KIND[m.kind]}</b> ${t}${m.text ? ' ' + esc(m.text) : ''}`;
}
/* 그 학생의 결석일(이번 분기) 중 가장 최근 것과 잡혀 있는 보강일 */
function deskLastAbs(c, sid) {
  const d = deskTerm(c).dates.filter(x => ['x', 'mk'].includes(attCell(c.key, x, sid).kind)).pop();
  return d ? { d, old: (ATT()[attKey(c.key, d, sid)] || {}).d || '' } : { d: '', old: '' };
}
function deskMemoArea(c, sid) {
  const id = c.key + '@@' + sid;
  const list = deskMemos().filter(m => m.ck === c.key && m.sid === sid).slice(0, 3).map(m => `<div class="dsent">${deskWhat(m)} ${m.done ? `<span class="ao">담임 확인(${esc(m.done.by)})</span>` : `<span class="dwait">담임 확인 전</span> <button type="button" data-dcancel="${esc(m.key)}">취소</button>`}</div>`).join('');
  let form = '';
  if (DESK.form === id) {
    const f = DESK.f, kind = f.kind || 'mk', last = deskLastAbs(c, sid);
    const abs = f.abs !== undefined ? f.abs : kind === 'mk' ? last.d : today();
    form = `<div class="dform"><select data-df="kind">${Object.entries(DESK_KIND).map(([k, v]) => `<option value="${k}" ${k === kind ? 'selected' : ''}>${v}</option>`).join('')}</select>
      ${kind === 'etc' ? '' : `<label>${kind === 'mk' ? '결석한 날' : '결석하는 날'} <input type="date" data-df="abs" value="${esc(abs)}"></label>`}
      ${kind === 'mk' ? `<label>바꿀 보강일 <input type="date" data-df="to" value="${esc(f.to || '')}"></label>${last.old ? `<small>지금 잡힌 보강 ${attMd(last.old)}</small>` : ''}` : ''}
      <input type="text" data-df="text" placeholder="전달할 말" value="${esc(f.text || '')}">
      <button type="button" class="primary" data-dsend="${esc(id)}">담임께 전달</button></div>`;
  }
  return `<div class="dmemobox">${list}<button type="button" class="dadd" data-dmemo="${esc(id)}">✎ 전달 메모</button>${form}</div>`;
}
function deskSend(id) {
  const [ck, sid] = id.split('@@'), c = db.classes[ck], f = DESK.f, kind = f.kind || 'mk', last = deskLastAbs(c, sid);
  const abs = kind === 'etc' ? '' : f.abs !== undefined ? f.abs : kind === 'mk' ? last.d : today(), text = (f.text || '').trim();
  if (kind !== 'etc' && !abs) return alert('결석 날짜를 적어 주세요.');
  if (kind === 'mk' && !f.to) return alert('바꿀 보강일을 적어 주세요.');
  if (kind === 'etc' && !text) return alert('전달할 말을 적어 주세요.');
  const old = kind === 'mk' ? (ATT()[attKey(ck, abs, sid)] || {}).d || '' : '';
  slot('desk')[[ck, today(), Date.now().toString(36)].join('||')] = Object.assign({ sid, kind, abs, text, by: window.ME || '실장', at: new Date().toISOString() }, kind === 'mk' ? { to: f.to, old } : {});
  DESK.form = ''; DESK.f = {}; save(); deskDraw();
}
document.addEventListener('input', ev => { const k = ev.target.dataset && ev.target.dataset.df; if (k && k !== 'kind') DESK.f[k] = ev.target.value; });
document.addEventListener('change', ev => { if (ev.target.dataset && ev.target.dataset.df === 'kind') { DESK.f = { kind: ev.target.value, text: DESK.f.text }; deskDraw(); } });
/* 담임 홈: 아직 확인하지 않은 전달 (t 가 비면 전체) */
function deskInbox(t) {
  const rows = deskMemos().filter(m => !m.done && db.classes[m.ck] && db.students[m.sid] && (!t || teaches(db, db.classes[m.ck], t)));
  if (!rows.length) return '';
  return `<h3>데스크 전달 <small>${rows.length}건</small></h3>` + rows.map(m => {
    const c = db.classes[m.ck], pl = m.kind === 'mk' && (ATT()[attKey(m.ck, m.abs, m.sid)] || {}).pl;
    const label = m.kind === 'mk' ? '보강일 변경' : m.kind === 'abs' && m.abs <= today() ? '출석부에 결석 표시' : '확인';
    return `<div class="trow note desk-in"><b>${esc(classLabel(c))}</b> ${esc(db.students[m.sid].name)} · ${deskWhat(m)} <small>${esc(m.by)} ${md(m.at.slice(0, 10))}</small>${pl ? ' <small class="dabs">PL 시간 보강은 다시 지정해 주세요</small>' : ''} <button type="button" class="primary" data-dapply="${esc(m.key)}">${label}</button></div>`;
  }).join('');
}
document.addEventListener('click', ev => {
  const b = ev.target.closest && ev.target.closest('[data-dapply]'); if (!b) return;
  const m = slot('desk')[b.dataset.dapply]; if (!m) return;
  const ck = b.dataset.dapply.split('||')[0];
  if (m.kind === 'mk') {
    if (m.abs <= today() && attMarkOf(ck, m.sid, m.abs) !== 'x') attSet(ck, m.abs, m.sid, 'x');
    ATT()[attKey(ck, m.abs, m.sid)] = { d: m.to };
  } else if (m.kind === 'abs' && m.abs <= today()) attSet(ck, m.abs, m.sid, 'x');
  slot('desk')[b.dataset.dapply] = Object.assign({}, m, { done: { by: window.ME || '실장', at: new Date().toISOString() } });
  save(); render();
});

const deskAgo = n => new Date(Date.parse(today() + 'T00:00:00Z') - n * 864e5).toISOString().slice(0, 10);
/* 공지 게시판(일정·공지 → 공지): 읽기만 */
function deskBoard() {
  const list = typeof boardAll === 'function' ? boardAll().slice(0, 5) : [];
  return `<section class="dcls"><header><b class="dname">📌 공지</b></header>${list.length ? list.map(b => `<details class="dpost"><summary>${b.pin ? '📌 ' : ''}${esc(b.title || '(제목 없음)')} <small>${md(b.d)} ${esc(b.by || '')}</small></summary><div>${esc(b.text || '').replace(/\n/g, '<br>')}</div></details>`).join('') : '<p class="dnone">공지가 없습니다</p>'}</section>`;
}
/* 전달·특이사항 모아보기: 데스크 메모(확인 전 전부 + 최근 7일) · 오늘 결석 · 잡힌 보강 · 출석부 메모(최근 14일) */
function deskFeed() {
  const now = today(), who = id => (db.students[id] || {}).name || '', cls = k => db.classes[k] ? classLabel(db.classes[k]) : '';
  const memos = deskMemos().filter(m => db.classes[m.ck] && (!m.done || m.at.slice(0, 10) >= deskAgo(7)))
    .map(m => `<li><b>${esc(cls(m.ck))}</b> <button type="button" data-dstu="${esc(who(m.sid))}">${esc(who(m.sid))}</button> ${deskWhat(m)} ${m.done ? '<span class="ao">담임 확인</span>' : '<span class="dwait">담임 확인 전</span>'}</li>`);
  const abs = [], mks = [], notes = [];
  Object.entries(ATT()).forEach(([key, v]) => {
    const p = key.split('||'), ck = p[1];
    if (!db.classes[ck] || !db.classes[ck].active || !v) return;
    if (p.length === 3 && p[2] === now) (v.abs || []).forEach(id => abs.push(`<li><b>${esc(cls(ck))}</b> <button type="button" data-dstu="${esc(who(id))}">${esc(who(id))}</button> <span class="dabs">오늘 결석</span></li>`));
    else if (p.length === 4 && p[2] !== 'memo' && v.d >= now) mks.push([v.d, `<li><b>${esc(cls(ck))}</b> <button type="button" data-dstu="${esc(who(p[3]))}">${esc(who(p[3]))}</button> <span class="dmk">${attMd(p[2])} 결석 → ${attMd(v.d)} 보강</span></li>`]);
    else if (p.length === 4 && p[2] === 'memo' && v.d >= deskAgo(14)) notes.push([v.d, `<li><b>${esc(cls(ck))}</b> ${v.sid ? esc(who(v.sid)) + ' ' : ''}<small>${attMd(v.d)}</small> ${esc(v.t)}</li>`]);
  });
  const part = (title, rows) => rows.length ? `<h4>${title} <small>${rows.length}</small></h4><ul class="dfeed">${rows.join('')}</ul>` : '';
  const html = part('데스크 전달', memos) + part('오늘 결석', abs) + part('잡힌 보강', mks.sort((a, b) => a[0].localeCompare(b[0])).map(x => x[1])) + part('출석부 메모', notes.sort((a, b) => b[0].localeCompare(a[0])).map(x => x[1]));
  return `<section class="dcls"><header><b class="dname">🔔 전달 · 특이사항</b></header><div class="dscroll">${html || '<p class="dnone">지금 전달·특이사항이 없습니다</p>'}</div></section>`;
}
