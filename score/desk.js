/* 종합관리 탭(처음 이름 '데스크'): 행정용 한눈 조회(반·학생·진도·과제·특이·출결)와 분기 출석 인쇄. 조회만 하고 아무것도 고치지 않는다. (2026-12-24) */
/* 모두 보는 사람: 실장(ME 없음)·간부·데스크 직원. 그 밖의 선생님은 자기 반 학생만 (2026-12-24) */
const deskAll = () => !window.ME || window.ME === '데스크' || FULL_VIEW.includes(window.ME);
const deskOn = () => !(window.ME && ROLE_PAGES[window.ME]);   // 조교는 쓰는 화면이 정해져 있다
const deskMine = c => !!c && (deskAll() || teaches(db, c, window.ME));
const DESK = { day: '', q: '', form: '', f: {}, at: {}, t: '' };
const deskByT = c => !DESK.t || teaches(db, c, DESK.t);   // 고른 강사: 담임·기본·심화 어느 쪽이든
const deskDate = () => DESK.date || today();   // 보는 날짜(달력·◀▶). 그날까지의 기록을 보여 준다
const deskDay = () => DESK.day || '일월화수목금토'[new Date(deskDate() + 'T00:00:00Z').getUTCDay()];
const deskMove = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
/* 요일 단추: 보고 있는 주(월~일)의 그 요일, 아직 안 온 날이면 지난주 */
function deskPickDay(w) {
  const d = deskDate(), mon = deskMove(d, -((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7));
  let x = deskMove(mon, '월화수목금토일'.indexOf(w));
  if (x > today()) x = deskMove(x, -7);
  DESK.date = x === today() ? '' : x; DESK.day = '';
}
/* 분기가 바뀌어 새로 생긴 반은 그 전 기록이 지난 반에 있다: 학생 절반 이상이 함께 다닌 반을 이어 본다 */
function deskBefore(c) {
  const room = membersOf(c.key), count = {};
  room.forEach(s => (s.past || []).forEach(k => { if (k !== c.key && db.classes[k] && datesOf(k).length) count[k] = (count[k] || 0) + 1; }));
  return Object.keys(count).filter(k => count[k] * 2 >= room.length);
}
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
const deskOwn = () => deskActive().filter(deskMine);
/* 이번 분기 수업한 날 */
function deskTerm(c) {
  const n = attMonths(c), key = termInfo(today(), n).key;
  return { label: termInfo(today(), n).label, dates: attDates(c.key).filter(d => termInfo(d, n).key === key) };
}
/* 최근 진도·과제: 정규반은 업무보고, PL 등은 학생별 기록. 진도·과제만 (2026-12-24 정리) */
function deskLessons(c, sid, n) {
  const row = (d, label, f) => `<li><small>${md(d)}${label ? ' ' + label : ''}</small>${recRows(f)}</li>`, out = [];
  if (msgKind(c) === 'pl') {
    if (!sid) return '';
    plHist(c.key, sid, 999).filter(x => x.d <= deskDate()).slice(0, n).forEach(x => out.push(row(x.d, '', { progress: x.f.progress, homework: x.f.homework })));
  } else {
    const all = [c.key, ...deskBefore(c)].flatMap(k => datesOf(k).map(d => [d, k])).filter(x => x[0] <= deskDate()).sort((a, b) => b[0].localeCompare(a[0]));
    for (const [d, k] of all) {
      PARTS.forEach(([part, label]) => { const l = lessonOf(k + '||' + d, part); if (l.progress || l.homework) out.push(row(d, label + (k === c.key ? '' : ' (지난 반)'), { progress: l.progress, homework: l.homework })); });
      if (out.length >= n) break;
    }
  }
  return out.length ? `<ul class="dles">${out.join('')}</ul>` : '<p class="dnone">기록 없음</p>';
}
/* 학생의 최근 전달사항(문자 특이사항·보강 약속) */
function deskNotes(c, sid) {
  const out = [];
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
  const room = membersOf(c.key), t = deskTime(c, day), kind = deskKind(c), pl = msgKind(c) === 'pl';
  const special = s => {
    const m = attMarkOf(c.key, s.id, deskDate());
    const memos = deskMemos().filter(x => x.ck === c.key && x.sid === s.id && !(x.done && x.at.slice(0, 10) < deskAgo(7))).map(x => `<div class="dsent">${deskWhat(x)} ${x.done ? '<span class="ao">담임 확인</span>' : '<span class="dwait">담임 확인 전</span>'}</div>`).join('');
    return (m === 'x' ? `<span class="dabs">${attMd(deskDate())} 결석</span> ` : '') + deskNotes(c, s.id) + memos;
  };
  const who = s => `<button type="button" data-dstu="${esc(s.name)}">${esc(s.name)}</button> <small class="dsch">${esc(deskGrade(s.grade))}</small>`;
  let body;
  if (!room.length) body = '<p class="dnone">학생 없음</p>';
  else if (pl) body = `<table class="dtab"><thead><tr><th>학생</th><th>진도 · 과제</th><th>특이사항</th></tr></thead><tbody>${room.map(s => `<tr><td class="nm">${who(s)}</td><td>${deskLessons(c, s.id, 1)}</td><td>${special(s)}</td></tr>`).join('')}</tbody></table>`;
  else {
    const rows = room.map(s => ({ s, x: special(s) })), some = rows.filter(r => r.x);
    body = `${deskLessons(c, null, 2)}<div class="dnames">${rows.map(r => `<span>${who(r.s)}</span>`).join('')}</div>
      ${some.length ? `<table class="dtab"><tbody>${some.map(r => `<tr><td class="nm">${who(r.s)}</td><td>${r.x}</td></tr>`).join('')}</tbody></table>` : ''}`;
  }
  if (typeof isPhone === 'function' && isPhone()) {
    const abs = room.filter(s => attMarkOf(c.key, s.id, deskDate()) === 'x').length;
    return `<section class="dcls" data-ck="${esc(c.key)}"><details class="dfold"${(view.dopen || {})[c.key] ? ' open' : ''}><summary><span class="dtime">${esc(t || '시간 미정')}</span><span class="dk k-${kind}">${kind}</span><b class="dname">${esc(classLabel(c))}</b><small>${room.length}명</small>${abs ? `<span class="dabs">결석 ${abs}</span>` : ''}</summary>
      <header><span>${deskTeach(c)}</span><span>${esc(daysOf(c.key))}</span><button type="button" data-dprint="${esc(c.key)}">🖨 분기 출석 인쇄</button></header>
      ${body}</details></section>`;
  }
  return `<section class="dcls" data-ck="${esc(c.key)}"><header><span class="dtime">${esc(t || '시간 미정')}</span><span class="dk k-${kind}">${kind}</span><b class="dname">${esc(classLabel(c))}</b>
      <span>${deskTeach(c)}</span><span>${room.length}명 · ${esc(daysOf(c.key))}</span><button type="button" data-dprint="${esc(c.key)}">🖨 분기 출석 인쇄</button></header>
    ${body}</section>`;
}
document.addEventListener('toggle', ev => {
  const d = ev.target;
  if (!d.classList || !d.classList.contains('dfold')) return;
  view.dopen = view.dopen || {};
  view.dopen[d.closest('[data-ck]').dataset.ck] = d.open;
}, true);
function deskDayList() {
  const day = deskDay(), list = deskOwn().filter(deskByT).filter(c => day === '전체' || (day === '미정' ? !daysOf(c.key) : daysOf(c.key).includes(day)))
    .sort((a, b) => deskMin(deskTime(a, day)) - deskMin(deskTime(b, day)) || classLabel(a).localeCompare(classLabel(b), 'ko'));
  return `<p class="hint">${DESK.t ? esc(DESK.t) + ' 선생님 · ' : ''}${day}${day.length === 1 ? '요일' : ''} ${list.length}개 반</p>` + list.map(c => deskClass(c, day)).join('');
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
  const own = new Set(deskOwn().map(c => c.key));
  const list = Object.values(db.students).filter(s => s.name.includes(q) && (deskAll() || (s.status === '재원' && s.classes.some(k => own.has(k))))).sort((a, b) => (a.status !== '재원') - (b.status !== '재원') || a.name.localeCompare(b.name, 'ko')).slice(0, 20);
  if (!list.length) return '<p class="empty">찾는 학생이 없습니다</p>';
  return list.map(s => {
    const cls = deskActive().filter(c => s.classes.includes(c.key));
    return `<section class="dcls dstud" data-sk="${esc(s.id)}"><header><b class="dname">${esc(s.name)}</b><span>${esc(deskGrade(s.grade))} · ${deskSchool(s) ? esc(deskSchool(s)) : '<span class="dnone">학교 미등록</span>'}</span><span>${s.status === '재원' ? `다니는 반 ${cls.length}개` : `<span class="dabs">${esc(s.status || '퇴원')}</span>`}</span><button type="button" data-dprints="${esc(s.id)}">🖨 이 학생 출석 인쇄</button></header>
      ${deskTimeline(s)}
      ${cls.length ? `<table><thead><tr><th>반</th><th>요일·시간</th><th>선생님</th><th>오늘</th><th>이번 분기 출석</th><th>전달사항</th></tr></thead><tbody>${cls.map(c => `<tr><td><span class="dk k-${deskKind(c)}">${deskKind(c)}</span> <b>${esc(classLabel(c))}</b></td><td>${deskWhere(c)}</td><td>${deskTeach(c)}</td><td>${deskToday(c, s.id)}</td><td>${deskAtt(c, s.id)}</td><td>${deskNotes(c, s.id)}${deskAll() ? deskMemoArea(c, s.id) : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="dnone">지금 다니는 반이 없습니다</p>'}</section>`;
  }).join('');
}
function deskTeachers() {
  if (!deskAll()) return '';
  const day = deskDay(), list = deskActive().filter(c => day === '전체' || (day === '미정' ? !daysOf(c.key) : daysOf(c.key).includes(day)));
  const names = [...new Set(list.flatMap(c => [c.teacher, ...basicTeachers(c), ...deepTeachers(db, c)]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));
  if (DESK.t && !names.includes(DESK.t)) names.unshift(DESK.t);
  return `<div class="ddays dteach">${['', ...names].map(x => `<button type="button" data-dt="${esc(x)}" class="${x === DESK.t ? 'on' : ''}">${x ? esc(x) : '전체 강사'}</button>`).join('')}</div>`;
}
/* 맨 위 한 줄 요약: 지금 챙길 것의 수(오늘 기준, 내가 볼 수 있는 반만) */
function deskSum() {
  const now = today(), ok = ck => db.classes[ck] && db.classes[ck].active && deskMine(db.classes[ck]) && deskByT(db.classes[ck]);
  let abs = 0, mk = 0;
  Object.entries(ATT()).forEach(([key, v]) => {
    const p = key.split('||');
    if (!v || !ok(p[1])) return;
    if (p.length === 3 && p[2] === now) abs += (v.abs || []).length;
    else if (p.length === 4 && p[2] !== 'memo' && v.d >= now) mk++;
  });
  const wait = deskMemos().filter(m => ok(m.ck) && !m.done).length;
  const box = (label, n, k) => `<span class="${n ? k : 'zero'}">${label} <b>${n}</b></span>`;
  return `<div class="dsum">${box('오늘 결석', abs, 'red')}${box('보강 예정', mk, 'blue')}${box('담임 확인 전', wait, 'amber')}</div>`;
}
/* 폰: 요일·강사 단추를 [필터] 안에 접는다 (2026-12-26) */
const deskFilter = html => typeof isPhone === 'function' && isPhone()
  ? `<details class="fold dfilter"><summary>필터 · ${esc(deskDay())} · ${esc(DESK.t || '전체 강사')}</summary>${html}</details>` : html;
function viewDesk() {
  if (!deskOn()) return '<p class="empty">이 계정은 종합관리를 볼 수 없습니다.</p>';
  attSnapAll();
  const n = typeof noticeNow === 'function' ? noticeNow() : null, day = deskDay();
  return `<div class="desk"><div class="dbar"><input id="dq" type="search" placeholder="🔍 학생 이름" value="${esc(DESK.q)}" autocomplete="off">
      <span class="ddate"><button type="button" data-dshift="-1">◀</button><input type="date" id="ddate" value="${deskDate()}" max="${today()}"><button type="button" data-dshift="1" ${deskDate() >= today() ? 'disabled' : ''}>▶</button>${DESK.date ? '<button type="button" data-dshift="0">오늘</button>' : ''}</span>
    </div>
    ${deskFilter(`<span class="ddays">${['월', '화', '수', '목', '금', '토', '일', '전체'].map(d => `<button type="button" data-dday="${d}" class="${d === day ? 'on' : ''}">${d}</button>`).join('')}</span>` + deskTeachers())}
    ${n ? `<p class="dnotice">📢 ${esc(n.text)}</p>` : ''}
    ${deskSum()}
    <div class="dtop">${deskFeed()}${deskBoard()}</div>
    <div id="dbody">${DESK.q ? deskStudents(DESK.q) : deskDayList()}</div></div>`;
}
/* 학생 수업 단위 조회: 지금 반과 지난 반(분기가 바뀌기 전 포함)의 수업을 날짜로 이어, 하루씩 ◀ ▶ 로 넘긴다 */
function deskHistory(s) {
  const mine = [...new Set([...s.classes, ...(s.past || [])])].filter(k => db.classes[k]);
  const days = {}, now = today();
  const add = (d, k) => { if (d <= now && db.classes[k]) (days[d] || (days[d] = new Set())).add(k); };
  Object.entries(ATT()).forEach(([key, v]) => {
    const p = key.split('||');
    if (p.length === 3 && /^\d{4}-\d\d-\d\d$/.test(p[2]) && v && v.ids && v.ids.includes(s.id)) add(p[2], p[1]);
  });
  mine.forEach(k => {
    if (msgKind(db.classes[k]) === 'pl') plHist(k, s.id, 400).forEach(x => add(x.d, x.cls));
    else datesOf(k).forEach(d => { if (!ATT()[attKey(k, d)]) add(d, k); });
  });
  return Object.keys(days).sort().reverse().map(d => ({ d, keys: [...days[d]] }));
}
function deskOne(s, k, d) {
  const c = db.classes[k], x = attCell(k, d, s.id), rows = [];
  const att = x.kind === 'o' ? '<span class="ao">출석</span>' : x.kind === 'x' ? '<span class="dabs">결석</span>' : x.kind === 'mk' ? `<span class="dmk">결석 → 보강 ${esc(x.sub)}</span>` : '<span class="dnone">출결 기록 없음</span>';
  const line = (label, f) => `<li><small>${label}</small> ${esc(f.progress || '')}${f.homework ? ` <span class="hw">과제 ${esc(f.homework)}</span>` : ''}${f.score ? ` <span class="sc">${esc(f.score)}${f.max ? '/' + esc(f.max) : ''}점</span>` : ''}</li>`;
  if (msgKind(c) === 'pl') { const f = slot('form')[k + '||' + d + '||' + s.id]; if (f && (f.progress || f.homework || f.score)) rows.push(line('개별', f)); }
  else PARTS.forEach(([part, label]) => { const l = lessonOf(k + '||' + d, part); if (l.progress || l.homework) rows.push(line(label, l)); });
  const note = '';
  return `<div class="done1"><p><span class="dk k-${deskKind(c)}">${deskKind(c)}</span> <b>${esc(classLabel(c))}</b> <small>${esc(c.teacher || '')}</small>${s.classes.includes(k) ? '' : ' <span class="dold">지난 반</span>'} ${att}</p>
    ${rows.length ? `<ul class="dles">${rows.join('')}</ul>` : '<p class="dnone">진도·과제 기록 없음</p>'}${note ? `<p class="dmemo"><small>특이</small> ${esc(note)}</p>` : ''}</div>`;
}
function deskTimeline(s) {
  const h = deskHistory(s);
  if (!h.length) return '<p class="dnone">지난 수업 기록이 없습니다</p>';
  const i = Math.min(DESK.at[s.id] || 0, h.length - 1), now = h[i];
  const day = d => `${attWeek(d)} ${attMd(d)}`;
  const go = (n, text, cls) => `<button type="button" data-dat="${esc(s.id)}|${n}" class="${cls || ''}" ${n < 0 || n >= h.length || (n === i && !cls) ? 'disabled' : ''}>${text}</button>`;
  const from = Math.max(0, Math.min(i - 3, h.length - 7));
  const chips = h.slice(from, from + 7).map((x, n) => go(from + n, day(x.d), from + n === i ? 'on' : ' ')).reverse().join('');
  return `<div class="dline"><div class="dnav">${go(i + 1, '◀ 이전 수업')}<b>${day(now.d)} 수업</b>${go(i - 1, '다음 수업 ▶')}<span class="dchips">${chips}</span></div>
    ${now.keys.map(k => deskOne(s, k, now.d)).join('')}</div>`;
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
document.addEventListener('change', ev => { if (ev.target.id !== 'ddate' || !ev.target.value) return; DESK.date = ev.target.value >= today() ? '' : ev.target.value; DESK.day = ''; DESK.q = ''; render(); });
document.addEventListener('click', ev => { if (ev.target.id === 'ddate' && ev.target.showPicker) try { ev.target.showPicker(); } catch (e) {} });   // 칸 어디를 눌러도 달력
document.addEventListener('input', ev => { if (ev.target.id === 'dq') { DESK.q = ev.target.value.trim(); DESK.at = {}; deskDraw(); } });
document.addEventListener('click', ev => {
  const b = ev.target.closest && ev.target.closest('.desk button'); if (!b) return;
  if (b.dataset.dat) { const [sid, i] = b.dataset.dat.split('|'); DESK.at[sid] = +i; deskDraw(); }
  else if (b.dataset.dt !== undefined) { DESK.t = b.dataset.dt; DESK.q = ''; render(); }
  else if (b.dataset.dshift !== undefined) { const n = +b.dataset.dshift, x = n ? deskMove(deskDate(), n) : today(); DESK.date = x >= today() ? '' : x; DESK.day = ''; DESK.q = ''; render(); }
  else if (b.dataset.dday) { if (b.dataset.dday === '전체') DESK.day = '전체'; else deskPickDay(b.dataset.dday); DESK.q = ''; render(); }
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
/* 선생님별 특이사항(담임 기준): 데스크 전달 · 오늘 결석 · 잡힌 보강 · 문자 특이사항·출석부 메모(최근 14일) */
function deskFeed() {
  const now = today(), who = id => (db.students[id] || {}).name || '', box = {};
  const ok = ck => db.classes[ck] && db.classes[ck].active && deskMine(db.classes[ck]) && deskByT(db.classes[ck]);
  const name = id => `<button type="button" data-dstu="${esc(who(id))}">${esc(who(id))}</button>`;
  const add = (ck, sort, html) => { const c = db.classes[ck]; (box[c.teacher || '미정'] || (box[c.teacher || '미정'] = [])).push({ sort, html: `<li><b>${esc(classLabel(c))}</b> ${html}</li>` }); };
  deskMemos().filter(m => ok(m.ck) && (!m.done || m.at.slice(0, 10) >= deskAgo(7)))
    .forEach(m => add(m.ck, '9' + m.at, `${name(m.sid)} ${deskWhat(m)} ${m.done ? '<span class="ao">담임 확인</span>' : '<span class="dwait">담임 확인 전</span>'}`));
  Object.entries(ATT()).forEach(([key, v]) => {
    const p = key.split('||'), ck = p[1];
    if (!v || !ok(ck)) return;
    if (p.length === 3 && p[2] === now) (v.abs || []).forEach(id => add(ck, '8' + now, `${name(id)} <span class="dabs">오늘 결석</span>`));
    else if (p.length === 4 && p[2] !== 'memo' && v.d >= now) add(ck, '7' + v.d, `${name(p[3])} <span class="dmk">${attMd(p[2])} 결석 → ${attMd(v.d)} 보강</span>`);
    else if (p.length === 4 && p[2] === 'memo' && v.d >= deskAgo(14)) add(ck, '5' + v.d, `${v.sid ? name(v.sid) + ' ' : ''}<small>${attMd(v.d)} 출석부 메모</small> ${esc(v.t)}`);
  });
  const html = Object.keys(box).sort((a, b) => a.localeCompare(b, 'ko')).map(t =>
    `<details class="dtch" open><summary><b>${esc(t)}${t === '미정' ? '' : ' 선생님'}</b> <small>${box[t].length}건</small></summary><ul class="dfeed">${box[t].sort((a, b) => b.sort.localeCompare(a.sort)).map(x => x.html).join('')}</ul></details>`).join('');
  if (!html) return '<p class="hint">🔔 지금 선생님별 특이사항은 없습니다</p>';   // 빈 칸은 접어 반 목록이 바로 보이게
  return `<section class="dcls"><header><b class="dname">🔔 선생님별 특이사항</b></header><div class="dscroll">${html || '<p class="dnone">지금 특이사항이 없습니다</p>'}</div></section>`;
}
