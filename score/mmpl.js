/* 매번 학생마다 보내는 문자: 매쓰마일(MM)과 PL·단과·개별.
   보내는 기능은 없다. [카카오 발송] = 글 복사 + 그 학생의 카카오 채널 창 열기(붙여넣고 보내는 것은 선생님).
   저장: MSG().form[반||날짜] 공통, form[반||날짜||학생] 개별, MSG().kakao['keep||학생'] 채널 링크 */
const msgKind = c => /^(MM|BM)/.test(c.name) ? 'mm' : !/중대기|경시/.test(c.name) && !trackOf(db, c).months ? 'pl' : '';
const kakaoOf = id => (slot('kakao')['keep||' + id] || '').trim();
const isKakao = url => /^https:\/\/([a-z0-9-]+\.)*kakao\.com\//i.test(url);
/* 학생 링크가 없을 때: 저장된 아무 링크에서 채널의 채팅 목록 주소를 만들어, 거기서 이름을 눌러 보내게 한다 */
function chatList() {
  const any = Object.values(slot('kakao')).find(u => isKakao(u || '') && /\/chats\/[^/?#]+/.test(u));
  return any ? any.replace(/\/chats\/[^/?#]+.*$/, '/chats') : '';
}

/* 엑셀에서 복사해 붙인 줄마다 이름과 카카오 주소를 찾아 연결한다. 같은 이름이 여럿이면 학년·반으로 가리고, 못 가리면 넣지 않는다 */
function putLinks(text) {
  const students = Object.values(db.students).filter(s => s.status === '재원');
  const out = { done: 0, none: [], many: [] };
  text.split(/\r?\n/).forEach(line => {
    const cells = line.split(/\t|,|\s+(?=https:)/).map(x => x.trim()).filter(Boolean);
    const url = cells.find(isKakao);
    if (!url) return;
    let found = students.filter(s => cells.includes(s.name));
    const narrow = test => { const n = found.filter(test); if (n.length) found = n; };
    if (found.length > 1) narrow(s => cells.includes(gradeLabel(s.grade)));
    if (found.length > 1) narrow(s => s.classes.some(k => db.classes[k] && cells.some(c => c.includes(db.classes[k].name))));
    const who = found.length ? found[0].name : cells.find(c => !isKakao(c)) || '(이름 없음)';
    if (found.length !== 1) { out[found.length ? 'many' : 'none'].push(who); return; }
    slot('kakao')['keep||' + found[0].id] = url;
    out.done++;
  });
  return out;
}

const linkLine = id => `<p class="hint">${kakaoOf(id) ? '채널 링크 연결됨' : '<b>채널 링크 없음</b>' + (chatList() ? ' · 발송을 누르면 채팅 목록이 열립니다' : ' · 발송을 누르면 복사만 됩니다')} <button data-p="link">${kakaoOf(id) ? '링크 바꾸기' : '링크 넣기'}</button></p>`;
const noLink = id => kakaoOf(id) ? '' : ' <small>링크 없음</small>';
const bulkBox = () => `<details class="fold"><summary>링크 한꺼번에 넣기</summary>
  <p class="hint">엑셀에서 이름과 카카오 링크가 있는 줄들을 복사해 붙여 넣으세요. 다른 칸이 섞여 있어도 됩니다.</p>
  <textarea id="mlinks" rows="5" style="width:100%" placeholder="홍길동  https://business.kakao.com/…/chats/…"></textarea>
  <p><button data-p="bulk">연결하기</button></p></details>`;

const shortDay = date => `${+date.slice(5, 7)}/${+date.slice(8)}(${'일월화수목금토'[new Date(date + 'T00:00:00Z').getUTCDay()]})`;

/* 이 반(학생)에서 이 날 전에 마지막으로 쓴 것 */
function lastForm(cls, date, id, has) {
  /* 반 이름·담임이 바뀌어도 같은 반(gid)이면 이어진다 */
  const gid = k => (db.classes[k] || {}).gid || k;
  const keys = Object.keys(slot('form')).filter(k => {
    const p = k.split('||');
    return gid(p[0]) === gid(cls) && p[1] < date && p[2] === id && (!has || slot('form')[k][has]);
  }).sort((a, b) => a.split('||')[1] < b.split('||')[1] ? -1 : 1);
  if (keys.length) return slot('form')[keys[keys.length - 1]];
  /* 반을 옮긴 학생: 같은 반 기록이 없으면 이전 반의 가장 최근 기록을 이어 받는다(인수인계) */
  const any = Object.keys(slot('form')).filter(k => { const p = k.split('||'); return p.length === 3 && p[1] < date && p[2] === id && (!has || slot('form')[k][has]); })
    .sort((a, b) => a.split('||')[1] < b.split('||')[1] ? -1 : 1);
  return any.length ? slot('form')[any[any.length - 1]] : {};
}

function commonForm(k) {
  const saved = slot('form')[k];
  if (saved) return saved;
  const [cls, date] = k.split('||'), last = lastForm(cls, date);
  const l = [lessonOf(k, 'basic'), lessonOf(k, 'adv')].find(hasLesson) || {};
  const books = (last.books || [{ name: '' }]).map((b, i) => ({ name: b.name, p: i ? '' : l.progress || '', h: i ? '' : l.homework || '' }));
  return { books, testCourse: last.testCourse || '', testUnit: '', testMax: last.testMax || '' };
}

/* PL·단과·개별의 '분기': 교재가 바뀔 때 새로 시작한다. term = 그 분기를 시작한 날(처음 분기는 '').
   회차는 분기 안에서 세고, 지난 분기 기록은 그대로 남는다 */
function nextNo(cls, date, id, term) {
  /* 번호를 적었던 가장 최근 날에서 이어 센다(비운 날이 있어도 끊기지 않게) */
  const r = lastForm(cls, date, id, 'session');
  return (r.term || '') === term && /^\d+$/.test(r.session || '') ? String(+r.session + 1) : '';
}

function ownForm(k, id) {
  const saved = slot('form')[k + '||' + id] || {};
  const [cls, date] = k.split('||'), last = lastForm(cls, date, id);
  const term = saved.term !== undefined ? saved.term : last.term || '';
  return { course: last.course || '', session: nextNo(cls, date, id, term), progress: '', homework: '', testRange: '', score: '', max: last.max || '', grade: '', ...saved, term };
}

function startTerm(id) {
  const k = keyNow();
  slot('form')[k + '||' + id] = { ...ownForm(k, id), term: view.date, session: '1', course: '' };
}

/* 잘못 눌렀을 때. 선생님들 사이에 칸 단위로 합쳐지므로 지우지 않고 이전 값을 다시 적는다 */
function cancelTerm(id) {
  const k = keyNow(), [cls, date] = k.split('||'), last = lastForm(cls, date, id), term = last.term || '';
  slot('form')[k + '||' + id] = { ...ownForm(k, id), term, course: last.course || '', session: nextNo(cls, date, id, term) };
}

function termList(cls, id) {
  const gid = k => (db.classes[k] || {}).gid || k, terms = {};
  Object.keys(slot('form')).map(k => k.split('||').concat(k))
    .filter(p => p[2] === id && gid(p[0]) === gid(cls))
    .sort((a, b) => a[1] < b[1] ? -1 : 1)
    .forEach(([, date, , key]) => {
      const f = slot('form')[key], t = terms[f.term || ''] = terms[f.term || ''] || { from: date, course: '', session: '' };
      t.to = date;
      if (f.course) t.course = f.course;
      if (f.session) t.session = f.session;
    });
  return Object.values(terms).sort((a, b) => a.from < b.from ? 1 : -1);
}

function termBox(f, id) {
  const day = d => `${d.slice(2, 4)}.${+d.slice(5, 7)}.${+d.slice(8)}`, list = termList(view.cls, id);
  return `<p class="hint">${f.term ? `이번 분기 ${shortDay(f.term)} 시작 ` : ''}${f.term === view.date
    ? '<button data-p="unterm">새 분기 취소</button>'
    : '<button data-p="newterm">새 분기 시작</button> <button data-p="newtermall">반 전체 새 분기</button>'}</p>
    ${list.length > 1 ? `<details class="fold"><summary>분기 기록 ${list.length}개</summary>${list.map(t =>
      `<p class="hint">${day(t.from)} ~ ${day(t.to)} · ${esc(t.course || '과정 미입력')}${t.session ? ` · ${esc(t.session)}회차까지` : ''}</p>`).join('')}</details>` : ''}`;
}

/* MM 코멘트 단계별 버튼(2026-12-24): 잘한 점 → 어려워한 점 → 다음 시간 → 가정 부탁. 누르면 코멘트 끝에 붙고 직접 고칠 수 있다 */
const MM_STEPS = [
  ['잘한 점', [['개념 이해', '개념 설명을 잘 이해했습니다.'], ['집중', '끝까지 집중해서 문제를 풀었습니다.'], ['오답 해결', '틀린 문제를 다시 풀어 스스로 해결했습니다.'], ['과제', '과제를 꼼꼼하게 해 왔습니다.'], ['적극적', '모르는 부분을 적극적으로 질문했습니다.']]],
  ['어려워한 점', [['계산 실수', '다만 계산에서 작은 실수가 있었습니다.'], ['개념 헷갈림', '다만 새로 배운 개념을 조금 헷갈려했습니다.'], ['문장제', '다만 문장제 문제에서 식 세우기를 어려워했습니다.'], ['꼼꼼히 읽기', '다만 문제를 끝까지 읽는 연습이 조금 더 필요합니다.']]],
  ['다음 시간', [['오답 다시', '다음 시간에 틀린 유형을 한 번 더 확인하겠습니다.'], ['개념 다시', '다음 시간에 개념을 다시 짚고 이어 가겠습니다.'], ['단원 TEST', '다음 시간에는 단원을 마무리하고 TEST를 보겠습니다.'], ['새 단원', '다음 시간에는 새 단원을 시작하겠습니다.']]],
  ['가정 부탁', [['칭찬', '오늘도 열심히 했으니 칭찬 부탁드립니다.'], ['과제 확인', '과제를 잘 챙겨 올 수 있게 한 번 살펴 주세요.'], ['오답 복습', '집에서 틀린 문제를 한 번 더 풀어 보면 좋겠습니다.']]],
];
const mmChips = () => `<div class="mj mmsteps">${MM_STEPS.map(([title, list]) => `<p><b>${title}</b> ${list.map(([k, v]) => `<button type="button" data-mms="${esc(v)}">${k}</button>`).join(' ')}</p>`).join('')}</div>`;
document.addEventListener('click', ev => {
  const b = ev.target.closest && ev.target.closest('button[data-mms]'), n = document.getElementById('mnote');
  if (!b || !n || n.value.includes(b.dataset.mms)) return;
  n.value = (n.value.trim() ? n.value.trim() + ' ' : '') + b.dataset.mms;
  n.dispatchEvent(new Event('input', { bubbles: true }));
});

function personalText(s, cls) {
  const k = keyNow(), f = ownForm(k, s.id), note = (MSG().note[k + '||' + s.id] || '').trim(), all = classNote(k), out = [];
  if (msgKind(cls) === 'mm') {
    const c = commonForm(k);
    out.push(shortDay(view.date) + ' 진도 및 과제 안내', '');
    [['p', '■ 진도'], ['h', '■ 과제']].forEach(([key, title]) => {
      const lines = c.books.filter(b => (b[key] || '').trim()).map(b => (b.name ? `[${b.name}] ` : '') + b[key].trim());
      if (lines.length) out.push(title, ...lines, '');
    });
    const test = [c.testCourse, c.testUnit, f.score && f.score + '점', f.score && c.testMax && c.testMax + '점 만점'].filter(Boolean);
    if (c.testUnit || f.score) out.push('■ 일일TEST', test.join(' / '), '');
    if (all) out.push(all, '');
    if (note) out.push(`오늘 ${s.name}학생은`, note);
  } else {
    out.push(shortDay(view.date), `${s.name}학생의 ${[f.course, f.session && f.session + '회차'].filter(Boolean).join(' ')} 수업안내`.replace('  ', ' '), '');
    if (f.progress) out.push('■ L-Class진도', f.progress, '');
    if (f.homework) out.push('■ 가정학습 과제', f.homework, '');
    const lines = [f.grade && '* 과제이행 등급 : ' + f.grade, f.testRange && '* 일일TEST범위 : ' + f.testRange,
      f.score && `* 일테결과 : ${f.score}점${f.max ? ` / ${f.max}점 만점` : ''}`].filter(Boolean);
    if (lines.length) out.push(...lines, '');
    out.push(noteFor(k, s.id));
  }
  return out.join('\n').trim();
}

/* 복사할 때 화면에 보이던 값(지난번에서 이어 온 과정·회차 포함)을 그날 기록으로 남긴다 */
function keepForm(id) {
  const k = keyNow(), kind = msgKind(db.classes[view.cls]);
  if (!kind) return;
  if (kind === 'mm') slot('form')[k] = commonForm(k);
  slot('form')[k + '||' + id] = ownForm(k, id);
}

const sentCount = (c, date) => { const room = membersOf(c.key); return [room.filter(s => MSG().copied[c.key + '||' + date + '||' + s.id]).length, room.length]; };

/* PL·단과·개별 한눈에: 학생마다 오늘 출결 · 과정/회차 · 최근 진도(날짜별) · 과제 · 점수 · 문자 상태. 문자창 위와 반 화면 맨 위에 같은 표 */
/* 기록은 진도·과제만 두 줄로. 번호(1) 2) …)와 「완료」 말은 덜어 가운뎃점으로 잇는다 (2026-12-24 정리) */
const tidyRec = s => String(s || '').split(/\n|\d{1,2}\)\s*|(?:^|\s)\d{1,2}\.\s+/)
  .map(x => x.replace(/\s*(전체\s*)?(개념\s*)?(설명|풀이)?\s*완료\.?$/, '').trim()).filter(Boolean).join(' · ');
const recRows = f => `<dl class="rrow">${f.progress ? `<dt>진도</dt><dd title="${esc(f.progress)}">${esc(tidyRec(f.progress))}</dd>` : ''}${f.homework ? `<dt>과제</dt><dd title="${esc(f.homework)}">${esc(tidyRec(f.homework))}</dd>` : ''}${f.score ? `<dt>점수</dt><dd>${esc(f.score)}${f.max ? ' / ' + esc(f.max) : ''}</dd>` : ''}</dl>`;
function plHist(cls, sid, n) {
  /* 반을 옮겨도 인수인계가 되게: 학생 기준으로 모든 반의 기록(진도·과제·점수)을 모은다(다른 반에서 한 것은 반·담임 표시) */
  const F = slot('form');
  return Object.keys(F).filter(k => { const p = k.split('||'); return p.length === 3 && p[2] === sid && F[k] && (F[k].progress || F[k].homework || F[k].score); })
    .sort((a, b) => a.split('||')[1] < b.split('||')[1] ? 1 : -1).slice(0, n).map(k => ({ d: k.split('||')[1], f: F[k], cls: k.split('||')[0] }));
}
/* 학생 카드: 이름 · 출석/결석 · 문자 → 아래에 기록(날짜순, 진도·과제·점수를 한 줄에). 최근 3건은 바로, 나머지는 [더 보기] */
function plBoard(cls, date, mode) {
  const room = membersOf(cls.key), F = slot('form'), kk = cls.key + '||' + date;
  const line = (x, i) => {
    const f = x.f, other = x.cls !== cls.key && (db.classes[x.cls] || {}).gid !== cls.gid && db.classes[x.cls];
    const when = mode === 'msg' && x.cls === cls.key ? `<button type="button" class="dlink" data-m="date" data-d="${x.d}" title="이 날짜로 가기">${md(x.d)}</button>` : `<small>${md(x.d)}</small>`;
    return `<li class="${i ? 'older' : 'latest'}">${when}${other ? ` <small class="from">${esc(classLabel(other))} ${esc(other.teacher)}</small>` : ''}${recRows(f)}</li>`;
  };
  const cards = room.map(s => {
    const all = plHist(cls.key, s.id, 999).filter(x => mode !== 'msg' || x.d <= date), last = lastForm(cls.key, '9999-12-31', s.id), cur = F[kk + '||' + s.id] || {};
    const course = cur.course || last.course || '', no = cur.session || last.session || '';
    const sent = MSG().copied[kk + '||' + s.id];
    const go = mode === 'msg' ? `<button data-m="stu" data-id="${s.id}" class="${view.mstu === s.id ? 'on' : ''}">문자 쓰기</button>` : `<button data-plmsg="${esc(cls.key)}@@${esc(s.id)}">문자 쓰기</button>`;
    const rec = all.length ? `<ul class="plrec">${line(all[0], 0)}</ul>${all.length > 1 ? `<details class="plmore"><summary>지난 기록 ${all.length - 1}건</summary><ul class="plrec">${all.slice(1).map((x, i) => line(x, i + 1)).join('')}</ul></details>` : ''}` : '<p class="empty">기록 없음</p>';
    return `<div class="plcard"><div class="plhead"><button class="plname" data-plcare="${esc(cls.key)}@@${esc(s.id)}">${esc(s.name)}</button>${typeof attKidBtns === 'function' ? attKidBtns(cls.key, s.id, date) : ''}
      <small class="plmeta">${esc(course)}${no ? ' ' + esc(no) + '회' : ''}</small><span class="plgo">${sent ? '<span class="ok">✓ 보냄</span>' : ''} ${go}</span></div>${rec}</div>`;
  }).join('');
  const guests = typeof attPlGuests === 'function' ? attPlGuests(cls.key, date).filter(g => db.students[g.sid]) : [];
  const guestBox = guests.length ? `<div class="plguest"><b>🔔 ${typeof attMd === 'function' ? attMd(date) : ''} 보강 오는 학생</b> ${guests.map(g => { const st = db.students[g.sid], fc = db.classes[g.from]; return `<span class="chip">${esc(st.name)} <small>${fc ? esc(classLabel(fc)) + ' ' : ''}${g.f ? esc(g.f) + (g.t ? '~' + esc(g.t) : '') : '시간 미정'}</small></span>`; }).join(' ')}</div>` : '';
  return `<div class="plb">${guestBox}<h3>학생별 기록 <small>${typeof attMd === 'function' ? attMd(date) : ''} · 이름 옆 [출석][결석] · 이름을 누르면 전체 기록</small></h3><div class="plcards">${cards || '<p class="empty">학생이 없습니다</p>'}</div></div>`;
}

/* 수업일 단추: 반 수업 요일의 최근 6번 + 그 사이에 기록이 있는 날(보강) + 지금 고른 날. 기록이 있으면 ✓ (2026-12-24) */
function lessonDates(cls) {
  const days = String(((typeof rosterOf === 'function' && rosterOf(cls.key)) || {}).days || '').replace(/요일/g, '');
  const out = [], t = Date.parse(today() + 'T00:00:00Z');
  for (let i = 0; i < 70 && out.length < 6; i++) { const d = new Date(t - i * 864e5); if (days.includes('일월화수목금토'[d.getUTCDay()])) out.push(d.toISOString().slice(0, 10)); }
  const rec = datesOf(cls.key), from = out[out.length - 1];
  return [...new Set([...out, ...(out.length ? rec.filter(d => d >= from) : rec.slice(0, 6)), view.date])].sort().reverse().slice(0, 9);
}
function dateBar(cls) {
  const has = new Set(datesOf(cls.key)), list = lessonDates(cls), last = [...has].find(d => d < today() && !list.includes(d));
  const btn = (d, label) => `<button data-m="date" data-d="${d}" class="${d === view.date ? 'on' : ''}">${label}</button>`;
  return `<p class="datebar"><label>수업일 <input type="date" id="mdate" value="${view.date}"></label> ${btn(today(), '오늘')}
    ${list.filter(d => d !== today()).map(d => btn(d, shortDay(d) + (has.has(d) ? ' ✓' : ''))).join(' ')}${last ? ' ' + btn(last, '지난 기록 ' + shortDay(last) + ' ✓') : ''}</p>`;
}

function personalBody(cls) {
  const kind = msgKind(cls);
  if (view.msgCls !== view.cls) {
    view.msgCls = view.cls; view.date = today(); view.mstu = null;
    /* 오늘이 수업 요일이 아니면 마지막 수업일을 먼저 보인다(다른 날짜에 출석·기록이 남지 않게) */
    const days = String(((typeof rosterOf === 'function' && rosterOf(cls.key)) || {}).days || '').replace(/요일/g, '');
    if (days && !days.includes('일월화수목금토'[new Date(today() + 'T00:00:00Z').getUTCDay()])) view.date = lessonDates(cls).find(d => d < today()) || today();
  }
  const k = keyNow(), room = membersOf(view.cls);
  if (!room.some(s => s.id === view.mstu)) view.mstu = room.length ? room[0].id : null;
  const s = view.mstu && db.students[view.mstu];
  const input = (scope, name, label, value, hint = '') => `<label><span>${label}</span><input data-pf="${scope}:${name}" value="${esc(value || '')}" placeholder="${hint}"></label>`;
  const area = (scope, name, label, value, hint = '') => `<label><span>${label}</span><textarea rows="2" data-pf="${scope}:${name}" placeholder="${esc(hint)}">${esc(value || '')}</textarea></label>`;

  let common = '';
  if (kind === 'mm') {
    const c = commonForm(k);
    common = `<div class="lesson"><h3>공통 내용 <small>반 전체 학생에게</small></h3>
      ${c.books.map((b, i) => `<div class="book">${input('b' + i, 'name', '교재', b.name, '교재 이름')}${area('b' + i, 'p', '진도', b.p)}${area('b' + i, 'h', '과제', b.h)}</div>`).join('')}
      <p><button data-p="addbook">+ 교재 칸</button></p>
      <div class="trio">${input('c', 'testCourse', '일일TEST 과정', c.testCourse, '초4-1')}${input('c', 'testUnit', '단원', c.testUnit)}${input('c', 'testMax', '만점', c.testMax)}</div></div>`;
  }

  let own = '', done = '';
  if (s) {
    const f = ownForm(k, s.id), last = lastForm(view.cls, view.date, s.id), [n, all] = sentCount(cls, view.date);
    const fields = kind === 'mm' ? input('s', 'score', '일일TEST 점수', f.score)
      : `<div class="trio">${input('s', 'course', '과정', f.course, f.term === view.date && last.course ? '지난 분기: ' + esc(last.course) : '중2 내신')}${input('s', 'session', '회차', f.session, '3')}</div>
        ${termBox(f, s.id)}
        ${area('s', 'progress', 'L-Class 진도', f.progress, last.progress ? '지난번: ' + last.progress : '')}
        ${area('s', 'homework', '가정학습 과제', f.homework, last.homework ? '지난번: ' + last.homework : '')}
        ${input('s', 'testRange', '일일TEST 범위', f.testRange)}
        <div class="trio">${input('s', 'score', '점수', f.score)}${input('s', 'max', '만점', f.max)}${input('s', 'grade', '과제이행 등급', f.grade, 'A')}</div>`;
    done = `<small>${n}/${all}명 복사함</small>`;
    const mj = kind !== 'mm' && window.MJ && (!window.ME || window.ME === '성우진'), mid = k + '||' + s.id;
    own = `<div class="compose${mj ? ' mjwrap' : ''}">
      <div class="lesson"><h3>${mj ? '① 적기 · ' : ''}${esc(s.name)} <small>이 학생에게만</small></h3>${mj ? `<details class="mjrec" ${f.progress || f.homework ? '' : 'open'}><summary>수업 기록 (과정·진도·과제·점수)</summary>${fields}</details>${MJ.html(s.name, mid)}` : fields}
        ${mj ? '' : `<label><span>코멘트</span><textarea id="mnote" rows="6" placeholder="오늘 수업 내용, 칭찬, 주의할 점">${esc(MSG().note[mid] || '')}</textarea></label>${pinBox(k)}${window.MJ ? MJ.brief(s.name, mid) : ''}`}${kind === 'mm' ? mmChips() : ''}</div>
      <div>${mj ? `<h3>② 완성된 글 <small>바로 고쳐도 됩니다</small></h3><textarea id="mnote" class="mjfinal" rows="7" placeholder="왼쪽에 적고 [문장으로 만들기]. 직접 써도 됩니다">${esc(MSG().note[mid] || '')}</textarea>${pinBox(k)}${MJ.after()}` : ''}
        <h3>문자 미리보기 <small>여기서 바로 고칠 수 있습니다</small></h3><textarea id="mpreview" rows="18">${esc(shownText(s, room))}</textarea>
        <p id="medited" class="hint"${edited(s) === undefined ? ' hidden' : ''}>직접 고친 글입니다. 왼쪽 칸을 바꿔도 반영되지 않습니다. <button data-m="auto">자동 문구로 되돌리기</button></p>
        ${noticeCheck(s)}
        <p><button class="kakao" data-p="send">💬 카카오 발송</button> <button data-m="copy">복사만</button> <button data-m="next">다음 학생</button></p>
        ${linkLine(s.id)}
        ${studentMessages(s.id)}</div></div>`;
  }

  return `<h2>${esc(classLabel(cls))}${daysTag(cls.key)} <small>담임 ${esc(cls.teacher)} · ${kind === 'mm' ? '매쓰마일' : '학생별 문자'}</small></h2>
    ${dateBar(cls)}
    ${kind !== 'mm' ? plBoard(cls, view.date, 'msg') : ''}
    ${common}
    <h3>학생 ${done}</h3>
    <div class="chips">${room.map(x => `<button data-m="stu" data-id="${x.id}" class="chip ${view.mstu === x.id ? 'on' : ''}">${MSG().copied[k + '||' + x.id] ? '✓ ' : ''}${esc(x.name)}${noLink(x.id)}</button>`).join('')}</div>
    ${own || '<p class="empty">이 반에 학생이 없습니다.</p>'}
    ${bulkBox()}`;
}

document.addEventListener('input', ev => {
  const t = ev.target;
  if (!t.dataset.pf) return;
  const [scope, name] = t.dataset.pf.split(':'), k = keyNow();
  if (scope === 's') (slot('form')[k + '||' + view.mstu] = ownForm(k, view.mstu))[name] = t.value;
  else {
    const c = (slot('form')[k] = commonForm(k));
    if (scope === 'c') c[name] = t.value; else c.books[+scope.slice(1)][name] = t.value;
  }
  save();
  preview();
});

document.addEventListener('click', ev => {
  const t = ev.target.closest('button[data-p]');
  if (!t) return;
  const s = db.students[view.mstu];
  if (t.dataset.p === 'addbook') {
    const c = (slot('form')[keyNow()] = commonForm(keyNow()));
    c.books.push({ name: '', p: '', h: '' });
  } else if (t.dataset.p === 'newterm') {
    if (!confirm(`${s.name} 학생의 새 분기를 ${shortDay(view.date)}부터 시작할까요?\n회차가 1부터 다시 시작됩니다. 지난 기록은 남습니다.`)) return;
    startTerm(s.id);
  } else if (t.dataset.p === 'newtermall') {
    const room = membersOf(view.cls);
    if (!confirm(`이 반 ${room.length}명 모두 새 분기를 ${shortDay(view.date)}부터 시작할까요?\n회차가 1부터 다시 시작됩니다. 지난 기록은 남습니다.`)) return;
    room.forEach(x => startTerm(x.id));
  } else if (t.dataset.p === 'unterm') {
    cancelTerm(s.id);
  } else if (t.dataset.p === 'link') {
    const url = prompt(`${s.name} 학생의 카카오 채널 채팅 주소를 붙여 넣으세요. (비우면 지움)`, kakaoOf(s.id));
    if (url === null) return;
    if (url.trim() && !isKakao(url.trim())) { alert('카카오 주소(https://…kakao.com/…)만 넣을 수 있습니다.'); return; }
    slot('kakao')['keep||' + s.id] = url.trim();
  } else if (t.dataset.p === 'bulk') {
    const r = putLinks($('#mlinks').value);
    alert([`${r.done}명 연결했습니다.`, r.none.length ? '명단에서 못 찾음: ' + r.none.join(', ') : '', r.many.length ? '이름이 같아 넣지 않음(학생을 골라 직접 넣기): ' + r.many.join(', ') : ''].filter(Boolean).join('\n'));
  } else if (t.dataset.p === 'send') {
    const url = kakaoOf(s.id), to = isKakao(url) ? url : chatList();
    /* 카카오 창은 화면 오른쪽의 작은 창으로(2026-12-28). 휴대폰은 이 설정을 무시한다 */
    const small = `popup,noopener,width=520,height=${Math.min(860, screen.availHeight - 40)},left=${(screen.availLeft || 0) + screen.availWidth - 540},top=20`;
    copyOne(to ? () => window.open(to, '_blank', small) : () => alert('문자를 복사했습니다. 카카오 채널에서 학생을 찾아 붙여 넣으세요.'));
    return;
  }
  save();
  render();
});
