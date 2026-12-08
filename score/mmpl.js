/* 매번 학생마다 보내는 문자: 매쓰마일(MM)과 PL·단과·개별.
   보내는 기능은 없다. [카카오 발송] = 글 복사 + 그 학생의 카카오 채널 창 열기(붙여넣고 보내는 것은 선생님).
   저장: MSG().form[반||날짜] 공통, form[반||날짜||학생] 개별, MSG().kakao['keep||학생'] 채널 링크 */
const msgKind = c => /^(MM|BM)/.test(c.name) ? 'mm' : !/중대기|경시/.test(c.name) && !trackOf(db, c).months ? 'pl' : '';
const kakaoOf = id => (slot('kakao')['keep||' + id] || '').trim();
const isKakao = url => /^https:\/\/([a-z0-9-]+\.)*kakao\.com\//i.test(url);
const shortDay = date => `${+date.slice(5, 7)}/${+date.slice(8)}(${'일월화수목금토'[new Date(date + 'T00:00:00Z').getUTCDay()]})`;

/* 이 반(학생)에서 이 날 전에 마지막으로 쓴 것 */
function lastForm(cls, date, id) {
  const keys = Object.keys(slot('form')).filter(k => {
    const p = k.split('||');
    return p[0] === cls && p[1] < date && p[2] === id;
  }).sort();
  return keys.length ? slot('form')[keys[keys.length - 1]] : {};
}

function commonForm(k) {
  const saved = slot('form')[k];
  if (saved) return saved;
  const [cls, date] = k.split('||'), last = lastForm(cls, date);
  const l = [lessonOf(k, 'basic'), lessonOf(k, 'adv')].find(hasLesson) || {};
  const books = (last.books || [{ name: '' }]).map((b, i) => ({ name: b.name, p: i ? '' : l.progress || '', h: i ? '' : l.homework || '' }));
  return { books, testCourse: last.testCourse || '', testUnit: '', testMax: last.testMax || '' };
}

function ownForm(k, id) {
  const saved = slot('form')[k + '||' + id] || {};
  const [cls, date] = k.split('||'), last = lastForm(cls, date, id);
  const next = /^\d+$/.test(last.session || '') ? String(+last.session + 1) : '';
  return { course: last.course || '', session: next, progress: '', homework: '', testRange: '', score: '', max: last.max || '', grade: '', ...saved };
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
    const f = ownForm(k, s.id), last = lastForm(view.cls, view.date, s.id), url = kakaoOf(s.id), [n, all] = sentCount(cls, view.date);
    const fields = kind === 'mm' ? input('s', 'score', '일일TEST 점수', f.score)
      : `<div class="trio">${input('s', 'course', '과정', f.course, '중2 내신')}${input('s', 'session', '회차', f.session, '3')}</div>
        ${area('s', 'progress', 'L-Class 진도', f.progress, last.progress ? '지난번: ' + last.progress : '')}
        ${area('s', 'homework', '가정학습 과제', f.homework, last.homework ? '지난번: ' + last.homework : '')}
        ${input('s', 'testRange', '일일TEST 범위', f.testRange)}
        <div class="trio">${input('s', 'score', '점수', f.score)}${input('s', 'max', '만점', f.max)}${input('s', 'grade', '과제이행 등급', f.grade, 'A')}</div>`;
    done = `<small>${n}/${all}명 복사함</small>`;
    own = `<div class="compose">
      <div class="lesson"><h3>${esc(s.name)} <small>이 학생에게만</small></h3>${fields}
        <label><span>코멘트</span><textarea id="mnote" rows="6" placeholder="오늘 수업 내용, 칭찬, 주의할 점">${esc(MSG().note[k + '||' + s.id] || '')}</textarea></label></div>
      <div><h3>문자 미리보기 <small>여기서 바로 고칠 수 있습니다</small></h3><textarea id="mpreview" rows="18">${esc(shownText(s, room))}</textarea>
        <p id="medited" class="hint"${edited(s) === undefined ? ' hidden' : ''}>직접 고친 글입니다. 왼쪽 칸을 바꿔도 반영되지 않습니다. <button data-m="auto">자동 문구로 되돌리기</button></p>
        <p><button class="kakao" data-p="send">💬 카카오 발송</button> <button data-m="copy">복사만</button> <button data-m="next">다음 학생</button></p>
        <p class="hint">${url ? '채널 링크 연결됨' : '<b>채널 링크 없음</b>'} <button data-p="link">${url ? '링크 바꾸기' : '링크 넣기'}</button></p>
        ${studentMessages(s.id)}</div></div>`;
  }

  return `<h2>${esc(classLabel(cls))}${daysTag(cls.key)} <small>담임 ${esc(cls.teacher)} · ${kind === 'mm' ? '매쓰마일' : '학생별 문자'}</small></h2>
    <p><label>수업일 <input type="date" id="mdate" value="${view.date}"></label>
      ${dates.map(d => `<button data-m="date" data-d="${d}" class="${d === view.date ? 'on' : ''}">${+d.slice(5, 7)}/${+d.slice(8)}</button>`).join(' ')}</p>
    ${common}
    <h3>학생 ${done}</h3>
    <div class="chips">${room.map(x => `<button data-m="stu" data-id="${x.id}" class="chip ${view.mstu === x.id ? 'on' : ''}">${MSG().copied[k + '||' + x.id] ? '✓ ' : ''}${esc(x.name)}${kakaoOf(x.id) ? '' : ' <small>링크 없음</small>'}</button>`).join('')}</div>
    ${own || '<p class="empty">이 반에 학생이 없습니다.</p>'}`;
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
  } else if (t.dataset.p === 'link') {
    const url = prompt(`${s.name} 학생의 카카오 채널 채팅 주소를 붙여 넣으세요. (비우면 지움)`, kakaoOf(s.id));
    if (url === null) return;
    if (url.trim() && !isKakao(url.trim())) { alert('카카오 주소(https://…kakao.com/…)만 넣을 수 있습니다.'); return; }
    slot('kakao')['keep||' + s.id] = url.trim();
  } else if (t.dataset.p === 'send') {
    const url = kakaoOf(s.id);
    if (!isKakao(url)) { alert('채널 링크를 먼저 넣어 주세요.'); return; }
    copyOne(() => window.open(url, '_blank', 'noopener'));
    return;
  }
  save();
  render();
});
