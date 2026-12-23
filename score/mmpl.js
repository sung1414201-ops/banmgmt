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

function personalText(s, cls) {
  const k = keyNow(), f = ownForm(k, s.id), note = (MSG().note[k + '||' + s.id] || '').trim(), out = [];
  if (msgKind(cls) === 'mm') {
    const c = commonForm(k);
    out.push(shortDay(view.date) + ' 진도 및 과제 안내', '');
    [['p', '■ 진도'], ['h', '■ 과제']].forEach(([key, title]) => {
      const lines = c.books.filter(b => (b[key] || '').trim()).map(b => (b.name ? `[${b.name}] ` : '') + b[key].trim());
      if (lines.length) out.push(title, ...lines, '');
    });
    const test = [c.testCourse, c.testUnit, f.score && f.score + '점', f.score && c.testMax && c.testMax + '점 만점'].filter(Boolean);
    if (c.testUnit || f.score) out.push('■ 일일TEST', test.join(' / '), '');
    out.push(`오늘 ${s.name}학생의 MATHMILE는?`, note);
  } else {
    out.push(shortDay(view.date), `${s.name}학생의 ${[f.course, f.session && f.session + '회차'].filter(Boolean).join(' ')} 수업안내`.replace('  ', ' '), '');
    if (f.progress) out.push('■ L-Class진도', f.progress, '');
    if (f.homework) out.push('■ 가정학습 과제', f.homework, '');
    const lines = [f.grade && '* 과제이행 등급 : ' + f.grade, f.testRange && '* 일일TEST범위 : ' + f.testRange,
      f.score && `* 일테결과 : ${f.score}점${f.max ? ` / ${f.max}점 만점` : ''}`].filter(Boolean);
    if (lines.length) out.push(...lines, '');
    out.push(note);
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
    const parts = [f.progress ? `<b>${esc(f.progress)}</b>` : '', f.homework ? `<span class="hw">과제 ${esc(f.homework)}</span>` : '', f.score ? `<span class="sc">점수 ${esc(f.score)}${f.max ? '/' + esc(f.max) : ''}</span>` : ''].filter(Boolean).join(' · ');
    return `<li class="${i ? 'older' : 'latest'}"><small>${md(x.d)}</small> ${parts}${other ? ` <small class="from">(${esc(classLabel(other))} ${esc(other.teacher)})</small>` : ''}</li>`;
  };
  const cards = room.map(s => {
    const all = plHist(cls.key, s.id, 999), last = lastForm(cls.key, '9999-12-31', s.id), cur = F[kk + '||' + s.id] || {};
    const course = cur.course || last.course || '', no = cur.session || last.session || '';
    const sent = MSG().copied[kk + '||' + s.id];
    const go = mode === 'msg' ? `<button data-m="stu" data-id="${s.id}" class="${view.mstu === s.id ? 'on' : ''}">문자 쓰기</button>` : `<button data-plmsg="${esc(cls.key)}@@${esc(s.id)}">문자 쓰기</button>`;
    const rec = all.length ? `<ul class="plrec">${all.slice(0, 3).map(line).join('')}</ul>${all.length > 3 ? `<details class="plmore"><summary>더 보기 (${all.length - 3}건)</summary><ul class="plrec">${all.slice(3).map((x, i) => line(x, i + 1)).join('')}</ul></details>` : ''}` : '<p class="empty">기록 없음</p>';
    return `<div class="plcard"><div class="plhead"><button class="plname" data-plcare="${esc(cls.key)}@@${esc(s.id)}">${esc(s.name)}</button>${typeof attKidBtns === 'function' ? attKidBtns(cls.key, s.id, date) : ''}
      <small class="plmeta">${esc(course)}${no ? ' ' + esc(no) + '회' : ''}</small><span class="plgo">${sent ? '<span class="ok">✓ 보냄</span>' : ''} ${go}</span></div>${rec}</div>`;
  }).join('');
  const guests = typeof attPlGuests === 'function' ? attPlGuests(cls.key, date).filter(g => db.students[g.sid]) : [];
  const guestBox = guests.length ? `<div class="plguest"><b>🔔 ${typeof attMd === 'function' ? attMd(date) : ''} 보강 오는 학생</b> ${guests.map(g => { const st = db.students[g.sid], fc = db.classes[g.from]; return `<span class="chip">${esc(st.name)} <small>${fc ? esc(classLabel(fc)) + ' ' : ''}${g.f ? esc(g.f) + (g.t ? '~' + esc(g.t) : '') : '시간 미정'}</small></span>`; }).join(' ')}</div>` : '';
  return `<div class="plb">${guestBox}<h3>학생별 기록 <small>${typeof attMd === 'function' ? attMd(date) : ''} · 이름 옆 [출석][결석] · 이름을 누르면 전체 기록</small></h3><div class="plcards">${cards || '<p class="empty">학생이 없습니다</p>'}</div></div>`;
}

function personalBody(cls) {
  const kind = msgKind(cls);
  if (view.msgCls !== view.cls) { view.msgCls = view.cls; view.date = today(); view.mstu = null; }
  const k = keyNow(), room = membersOf(view.cls);
  if (!room.some(s => s.id === view.mstu)) view.mstu = room.length ? room[0].id : null;
  const s = view.mstu && db.students[view.mstu];
  const dates = datesOf(view.cls).slice(0, 6);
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
    own = `<div class="compose">
      <div class="lesson"><h3>${esc(s.name)} <small>이 학생에게만</small></h3>${fields}
        ${kind !== 'mm' && showRec() ? recBox(s, k) : ''}
        <label><span>코멘트</span><textarea id="mnote" rows="6" placeholder="오늘 수업 내용, 칭찬, 주의할 점">${esc(MSG().note[k + '||' + s.id] || '')}</textarea></label></div>
      <div>${kind !== 'mm' && showRec() ? draftBox() : ''}<h3>문자 미리보기 <small>여기서 바로 고칠 수 있습니다</small></h3><textarea id="mpreview" rows="18">${esc(shownText(s, room))}</textarea>
        <p id="medited" class="hint"${edited(s) === undefined ? ' hidden' : ''}>직접 고친 글입니다. 왼쪽 칸을 바꿔도 반영되지 않습니다. <button data-m="auto">자동 문구로 되돌리기</button></p>
        ${noticeCheck(s)}
        <p><button class="kakao" data-p="send">💬 카카오 발송</button> <button data-m="copy">복사만</button> <button data-m="next">다음 학생</button></p>
        ${linkLine(s.id)}
        ${studentMessages(s.id)}</div></div>`;
  }

  return `<h2>${esc(classLabel(cls))}${daysTag(cls.key)} <small>담임 ${esc(cls.teacher)} · ${kind === 'mm' ? '매쓰마일' : '학생별 문자'}</small></h2>
    <p><label>수업일 <input type="date" id="mdate" value="${view.date}"></label>
      ${dates.map(d => `<button data-m="date" data-d="${d}" class="${d === view.date ? 'on' : ''}">${+d.slice(5, 7)}/${+d.slice(8)}</button>`).join(' ')}</p>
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
    copyOne(to ? () => window.open(to, '_blank', 'noopener') : () => alert('문자를 복사했습니다. 카카오 채널에서 학생을 찾아 붙여 넣으세요.'));
    return;
  }
  save();
  render();
});

/* ---- PL 수업 후 기록 → 매끄러운 코멘트 (2026-12-23 시범: 실장 로그인에서만 보임, PL·개별 문자만) ----
   선생님이 칸마다 짧게 적으면, 적힌 칸만 모아 문장으로 이어 준다(빈 칸은 빠짐, 누를 때마다 표현이 조금씩 달라짐).
   적지 않은 사실(점수·칭찬)은 만들어 넣지 않는다. 저장: MSG().rec[날짜키||학생] = {칸:글} */
const RECS = [['todo', '오늘 한 것', '4단원 약분과 통분 마무리'], ['good', '잘한 점', '개념 이해가 빠름'], ['hard', '어려워한 점·실수', '분수 연산, 계산 실수'],
  ['mood', '태도·컨디션', '집중력, 오늘은 피곤해 보임'], ['next', '다음 계획', '5단원 시작, 오답 복습'], ['ask', '가정에 부탁', '오답 다시 풀어보기']];
const showRec = () => false;   // 문장 만들기(멘트 구성)는 시범 중이라 화면에서 숨김(2026-12-23 실장님: 게시에서 제외)
const hasJong = t => {
  const ch = String(t).replace(/[\s.,!?~^)\]」』"'*]+$/g, '').slice(-1);
  if (/[0-9]/.test(ch)) return '013678'.includes(ch);
  const c = ch.charCodeAt(0) - 0xAC00;
  return c >= 0 && c <= 11171 && c % 28 !== 0;
};
const josa = (t, a, b) => (hasJong(t) ? a : b);                       // josa('책','을','를')
const callName = n => { const g = n.length >= 3 ? n.slice(-2) : n; return g + (hasJong(g) ? '이' : ''); };
const isSentence = x => /(다|요|죠|까)[.!?~^ ]*$/.test(x);
/* 짧은 말을 풀어 쓰기: …함 / …됨 / 빠름·좋음처럼 자주 쓰는 평가어만 어미를 바꾼다. 그 밖(명사)은 null → 명사 틀에 끼움 */
const NOM = [['빠름', '빠르'], ['느림', '느리'], ['좋음', '좋'], ['없음', '없'], ['있음', '있'], ['큼', '크'], ['작음', '작'], ['많음', '많'], ['적음', '적'],
  ['높음', '높'], ['낮음', '낮'], ['잦음', '잦'], ['어려움', '어렵'], ['쉬움', '쉽'], ['아쉬움', '아쉽'], ['부족', '부족하'], ['안정적임', '안정적이']];
function split(x) {
  if (isSentence(x)) return { sent: x.replace(/[ .]+$/, '') };
  if (/함$/.test(x)) return { ha: x.slice(0, -1) };
  if (/됨$/.test(x)) return { dwae: x.slice(0, -1) };
  for (const [nom, stem] of NOM) if (x.endsWith(nom) && (x.length === nom.length || /[\s가-힣]/.test(x[x.length - nom.length - 1]))) return { st: x.slice(0, -nom.length) + stem };
  return null;
}
const toneNow = () => (MSG().recTone === 'formal' ? 'formal' : 'soft');
/* 끝맺음: 정중하게(~습니다) / 부드럽게(~어요·~더라고요) */
function polite(x) {
  const w = split(x);
  if (!w) return null;
  if (w.sent) return w.sent;
  const soft = toneNow() === 'soft';
  if (w.ha != null) return w.ha + (soft ? pick(['했어요', '했어요', '하더라고요']) : '했습니다');
  if (w.dwae != null) return w.dwae + (soft ? '됐어요' : '되었습니다');
  const last = w.st.slice(-1), c = last.charCodeAt(0) - 0xAC00;
  if (soft) return w.st + pick(['네요', '더라고요']);
  return c >= 0 && c % 28 === 0 ? w.st.slice(0, -1) + String.fromCharCode(0xAC00 + c + 17) + '니다' : w.st + '습니다';
}
const pick = a => a[Math.floor(Math.random() * a.length)];
const tidy = x => String(x || '').trim().replace(/\s+/g, ' ').replace(/[.]+$/, '');
const KEYS = ['todo', 'good', 'hard', 'mood', 'next', 'ask'];
const LABEL = Object.fromEntries(RECS.map(r => [r[0], r[1]]));
/* 칸 하나 → 문장 하나(누를 때마다 표현이 조금씩 달라짐) */
function recLine(key, name, raw) {
  const n = callName(name), x = tidy(raw), soft = toneNow() === 'soft';
  if (!x) return '';
  const subj = t => t + josa(t, '이', '가'), obj = t => t + josa(t, '을', '를');
  const p = ['todo', 'next', 'ask'].includes(key) ? null : polite(x);
  if (isSentence(x)) return x.replace(/[ .]+$/, '') + '.';
  if (key === 'todo') return soft ? pick([`오늘은 ${n}랑 ${obj(x)} 공부했어요.`, `오늘은 ${obj(x)} 했어요.`, `이번 시간에는 ${obj(x)} 같이 봤어요.`])
    : pick([`오늘은 ${obj(x)} 중심으로 수업했습니다.`, `${n}와 오늘 ${obj(x)} 공부했습니다.`, `이번 시간에는 ${obj(x)} 진행했습니다.`]);
  if (key === 'good') return p ? pick([`${p}.`, `특히 ${p}.`]) : soft ? pick([`${subj(x)} 좋았어요.`, `${subj(x)} 특히 눈에 띄었어요.`]) : pick([`${subj(x)} 좋았습니다.`, `${subj(x)} 인상적이었습니다.`]);
  if (key === 'hard') return p ? pick([`다만 ${p}.`, `${p}.`]) : soft ? pick([`다만 ${x} 부분은 조금 헷갈려하더라구요.`, `다만 ${x} 부분은 조금 어려워하더라고요.`, `${x} 부분은 조금 더 연습하면 좋을 것 같아요.`])
    : pick([`다만 ${x} 부분은 조금 어려워했습니다.`, `${x} 부분은 아직 더 연습이 필요해 보입니다.`]);
  if (key === 'mood') return p ? p + '.' : soft ? pick([`오늘은 ${subj(x)} 돋보였어요.`, `${subj(x)} 눈에 띄었어요.`]) : pick([`오늘은 ${subj(x)} 돋보였습니다.`, `${subj(x)} 눈에 띄었습니다.`]);
  if (key === 'next') return soft ? pick([`다음 시간에는 ${obj(x)} 해보려고 해요.`, `다음 수업에서는 ${obj(x)} 이어서 할게요.`]) : pick([`다음 시간에는 ${obj(x)} 진행하려고 합니다.`, `다음 수업에서는 ${obj(x)} 이어서 하겠습니다.`]);
  return soft ? pick([`가정에서는 ${obj(x)} 부탁드려요.`, `${obj(x)} 가정에서도 한번 챙겨 주시면 감사하겠습니다.`]) : pick([`가정에서는 ${obj(x)} 부탁드립니다.`, `${obj(x)} 가정에서도 챙겨 주시면 감사하겠습니다.`]);
}
const LABELSMALL = '고치면 코멘트 칸에 바로 반영';
const OPENS = ['안녕하세요^^', '안녕하세요^^', '안녕하세요~'];
/* 마무리: 박수현·김효원·김유현 선생님 글의 공통 마무리(칭찬 부탁·편한 문의)를 섞은 기본형 */
const closeFor = n => pick([`오늘도 열심히 한 ${callName(n)}에게 칭찬 부탁드립니다^^`, `오늘 열심히 공부한 ${callName(n)}에게 칭찬 부탁드려요~`, '궁금하신 점은 편하게 말씀해 주세요^^']);
const compose = d => {
  const body = d.lines.filter(l => l.on !== false && l.text.trim()).map(l => l.text.trim());
  const mid = body.length > 3 ? body.slice(0, 2).join(' ') + '\n' + body.slice(2).join(' ') : body.join(' ');
  return [d.open.on === false ? '' : d.open.text, mid, d.close.on === false ? '' : d.close.text].filter(Boolean).join('\n');
};
/* 한 줄씩 확인할 수 있는 초안: {id, open, close, lines:[{k, text, on}]} (화면에만 있고 저장하지 않음. 코멘트 칸이 저장본) */
let recDraft = null;
const recId = () => keyNow() + '||' + view.mstu;
function makeDraft(name, r) {
  const lines = KEYS.map(k => ({ k, text: recLine(k, name, r[k]) })).filter(l => l.text);
  if (!lines.length) return null;
  return { id: recId(), name, r: { ...r }, open: { text: pick(OPENS) }, close: { text: closeFor(name) }, lines };
}
/* 기본정보(L-Class 진도·가정학습 과제)를 맞는 칸에 미리 채운다. 선생님이 한 번이라도 고치면(지워도) 그 값을 따른다 */
const flat = t => String(t || '').split(/\r?\n/).map(l => l.replace(/^\s*(?:[0-9]+[.)]|[①-⑩]|[·•▪▸\-*])\s*/, '').trim()).filter(Boolean).join(', ');
const recDefaults = f => ({ todo: flat(f.progress), ask: flat(f.homework) });
const recEff = (k, id) => { const r = recOf(k, id), d = recDefaults(ownForm(k, id)), o = {}; RECS.forEach(([key]) => { o[key] = r[key] !== undefined ? r[key] : (d[key] || ''); }); return o; };
const recOf = (k, id) => (slot('rec')[k + '||' + id] = slot('rec')[k + '||' + id] || {});
const recPrev = {};                                                  // 되돌리기용 직전 글(화면에서만)
function applyDraft() {
  const text = compose(recDraft);
  MSG().note[recDraft.id] = text;
  save();
  const el = $('#mnote'); if (el) el.value = text;
  preview();
}
function draftBox() {
  const d = recDraft && recDraft.id === recId() ? recDraft : null;
  if (!d) return '';
  const row = (i, tag, text, on) => `<div class="recln${on === false ? ' off' : ''}"><div class="rlh"><b>${esc(tag)}</b><span><button data-q="rl-re" data-i="${i}" title="이 줄만 다시 만들기">↻ 다시</button><button data-q="rl-x" data-i="${i}" title="${on === false ? '다시 넣기' : '이 줄 빼기'}">${on === false ? '＋ 넣기' : '✕ 빼기'}</button></span></div>
    <textarea data-rl="${i}" rows="${Math.max(2, Math.ceil(text.length / 17))}"${on === false ? ' disabled' : ''}>${esc(text)}</textarea></div>`;
  return `<div class="recdraft"><h3>✨ 한 줄씩 확인 <small>${esc(LABELSMALL)}</small></h3><p class="hint">어색한 줄은 ↻ 다시 · ✕ 빼기 · 직접 고치기${recPrev[d.id] !== undefined ? ' · <button data-q="rl-undo">되돌리기</button>' : ''}</p>
    ${row('open', '인사', d.open.text, d.open.on)}${d.lines.map((l, i) => row(i, LABEL[l.k], l.text, l.on)).join('')}${row('close', '마무리', d.close.text, d.close.on)}</div>`;
}
function recBox(s, k) {
  const r = recEff(k, s.id);
  return `<details class="fold" open><summary>✨ 수업 후 기록 정리 <small>시범 중 · 실장님 화면에만 보임</small></summary>
    <p class="hint">칸마다 짧게 적고 [문장으로 만들기]를 누르면 코멘트 칸에 글이 만들어집니다. 빈 칸은 빼고 이어 줍니다.</p>
    ${RECS.map(([key, label, hint]) => `<label><span>${label}</span><input data-rec="${key}" value="${esc(r[key] || '')}" placeholder="예: ${esc(hint)}"></label>`).join('')}
    <p class="hint">말투 <button data-q="tone-soft" class="${toneNow() === 'soft' ? 'on' : ''}">부드럽게</button> <button data-q="tone-formal" class="${toneNow() === 'formal' ? 'on' : ''}">정중하게</button></p>
    <p><button data-q="rec">✨ 문장으로 만들기</button> <button data-q="recclear">칸 비우기</button></p></details>`;
}
document.addEventListener('input', ev => {
  const t = ev.target;
  if (!t.dataset || !view.mstu) return;
  if (t.dataset.pf) {
    const r = recOf(keyNow(), view.mstu), d = recDefaults(ownForm(keyNow(), view.mstu));
    ['todo', 'ask'].forEach(key => { const el = document.querySelector('[data-rec="' + key + '"]'); if (el && r[key] === undefined) el.value = d[key] || ''; });
    return;
  }
  if (t.dataset.rec) { recOf(keyNow(), view.mstu)[t.dataset.rec] = t.value; save(); return; }
  if (t.dataset.rl !== undefined && recDraft && recDraft.id === recId()) {
    const l = t.dataset.rl === 'open' ? recDraft.open : t.dataset.rl === 'close' ? recDraft.close : recDraft.lines[+t.dataset.rl];
    l.text = t.value;
    applyDraft();
  }
});
document.addEventListener('click', ev => {
  const t = ev.target.closest('button[data-q]');
  if (!t || !view.mstu) return;
  const k = keyNow(), s = db.students[view.mstu], id = recId(), q = t.dataset.q;
  if (q === 'tone-soft' || q === 'tone-formal') { MSG().recTone = q === 'tone-formal' ? 'formal' : 'soft'; save(); render(); return; }
  if (q === 'recclear') { delete slot('rec')[id]; if (recDraft && recDraft.id === id) recDraft = null; save(); render(); return; }
  if (q === 'rec') {
    const d = makeDraft(s.name, recEff(k, s.id));
    if (!d) { alert('칸에 한 줄이라도 적어 주세요.'); return; }
    const cur = (MSG().note[id] || '').trim();
    if (cur && cur !== compose(d).trim() && !confirm('코멘트 칸에 이미 글이 있습니다. 새로 만든 글로 바꿀까요?\n(바꾼 뒤에도 [되돌리기]로 돌아갈 수 있습니다)')) return;
    recPrev[id] = MSG().note[id] || '';
    recDraft = d;
    applyDraft();
    render();
    return;
  }
  if (!recDraft || recDraft.id !== id) return;
  if (q === 'rl-undo') {
    MSG().note[id] = recPrev[id] || '';
    delete recPrev[id]; recDraft = null;
    save(); render();
    return;
  }
  const key = t.dataset.i, isSide = key === 'open' || key === 'close', line = key === 'open' ? recDraft.open : key === 'close' ? recDraft.close : recDraft.lines[+key];
  if (q === 'rl-x') line.on = line.on === false;
  else if (q === 'rl-re') {
    if (key === 'open') line.text = pick(OPENS); else if (key === 'close') line.text = closeFor(recDraft.name);
    else line.text = recLine(line.k, s.name, recDraft.r[line.k]) || line.text;
    line.on = true;
  }
  applyDraft();
  render();
});
