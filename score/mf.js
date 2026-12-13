/* 매쏠로지 일일 TEST 가져오기 (실장 전용).
   시험에 남기는 것: e.mfw = {학습지번호: 과목칸 이름}, e.mf = {학생: [매쏠로지에서 마지막으로 가져온 값]}
   (w 라는 이름은 쓰지 않는다: 온라인 저장소(cloud.js)가 저장 표시로 쓰고 버린다)
   규칙: 빈 칸은 채운다 / 매쏠로지 값이 바뀌면 같이 바꾼다 / 사이트에서 손으로 고친 칸은 그대로 둔다. */
const MF_ORIGIN = 'https://teacher.mathflat.com';
const MF_GRADE = { '초': 0, '중': 6, '고': 9 };
const mfPlain = n => String(n).replace(/\s*[A-Za-z]$/, '').trim();
let mfPending = null;   // 가져와서 확인을 기다리는 목록
let mfDone = '';

function mfSubject(title) {
  const parts = title.split('/').map(p => p.trim()).filter(Boolean);
  const text = (parts.length > 1 ? parts.slice(1) : parts).join(' ');
  let name = /심화/.test(text) ? '심화' : /기본/.test(text) ? '기본' : '시험';
  const kind = text.match(/(대표|유사)/);
  if (kind) name += ' ' + kind[1];
  const range = text.replace(/\(?(기본|심화)\)?|(대표|유사)\s*(유형|문제)|[-:]\s*$/g, ' ')
    .replace(/\.(?=\s)|\s+/g, ' ').replace(/^[ .\-/]+|[ .\-/]+$/g, '').replace(/\s+/g, ' ');
  return { name, range };
}

function mfProgram(title) {
  const head = title.split('/')[0].replace(/ /g, '').toUpperCase();
  return ['특별', 'FIT', 'GS', 'MM', '중대기', '경시', 'PL'].find(k => head.includes(k)) || '';
}

/* 처음 한 번: 데이터 파일로 넣었던 매쏠로지 기록에 학습지 번호와 가져온 값을 적어 둔다 */
function mfBaseline(db, list) {
  let n = 0;
  (list || []).forEach(r => {
    if (!r.id.startsWith('mf-')) return;
    const e = db.exams.find(x => x.kind === 'nm' && x.cls === r.cls && x.date === r.date);
    if (!e || e.mfw) return;
    const ids = r.id.slice(3).split('-').slice(0, r.subjects.length);
    e.mfw = {};
    ids.forEach((id, j) => { e.mfw[id] = r.subjects[j].name; });
    n++;
    if (e.mf) return;   // 이미 저장된 '가져온 값'이 데이터 파일보다 새것이다: 덮지 않는다
    e.mf = {};
    Object.entries(r.scores).forEach(([key, vals]) => {
      const s = Object.values(db.students).find(x => x.key === key);
      if (s) e.mf[s.id] = e.subjects.map(sub => {
        const j = r.subjects.findIndex(x => x.name === sub.name);
        return j < 0 || vals[j] == null ? null : vals[j];
      });
    });
  });
  return n;
}

/* rows = [{g:'초5', id, d:'2026-09-07', t:제목, s:[[이름, 매쏠로지ID, 점수|null]]}] */
function mfImport(db, rows) {
  const out = { sheets: 0, made: 0, filled: 0, changed: [], kept: [], unknown: {} };
  const students = Object.values(db.students).filter(s => s.status === '재원');
  const find = (name, grade) => {
    const same = students.filter(s => mfPlain(s.name) === mfPlain(name));
    const exact = same.filter(s => s.grade === grade);
    return exact.length ? exact.find(s => s.name === name) || exact[0] : same.length === 1 ? same[0] : null;
  };
  const sheets = new Map();
  rows.forEach(r => {
    const k = r.id + '|' + r.d;
    if (!sheets.has(k)) sheets.set(k, { id: String(r.id), date: r.d, title: r.t, s: new Map() });
    const grade = MF_GRADE[r.g[0]] + +r.g.slice(1);
    r.s.forEach(([name, sid, score]) => {
      const w = sheets.get(k).s, old = w.get(sid);
      w.set(sid, { name, grade, score: score != null ? score : (old ? old.score : null) });
    });
  });
  const order = x => ({ '기본': 0, '심화': 1, '시험': 2 })[mfSubject(x.title).name.split(' ')[0]];
  [...sheets.values()].sort((a, b) => a.date.localeCompare(b.date) || order(a) - order(b) || a.id - b.id).forEach(w => {
    const found = [];
    w.s.forEach(p => {
      const s = find(p.name, p.grade);
      if (s) found.push({ s, score: p.score });
      else out.unknown[p.name] = (out.unknown[p.name] || 0) + 1;
    });
    if (!found.length) return;
    out.sheets++;
    let e = db.exams.find(x => x.kind === 'nm' && x.date === w.date && x.mfw && x.mfw[w.id]);
    if (!e) {
      const count = {};
      found.forEach(f => f.s.classes.forEach(k => { if (db.classes[k] && db.classes[k].active) count[k] = (count[k] || 0) + 1; }));
      const prog = mfProgram(w.title).toUpperCase(), head = w.title.split('/')[0].replace(/ /g, '');
      const rank = k => {
        const name = db.classes[k].name.replace(/ /g, '');
        let same = 0;
        for (let i = 0; i < Math.min(name.length, head.length); i++) if (name[i] === head[i]) same++;
        return [prog && !name.toUpperCase().includes(prog) ? 0 : 1, count[k], same];
      };
      const cls = Object.keys(count).sort((a, b) => { const x = rank(a), y = rank(b); return y[0] - x[0] || y[1] - x[1] || y[2] - x[2]; })[0];
      if (!cls) return;
      e = db.exams.find(x => x.kind === 'nm' && x.cls === cls && x.date === w.date);
      /* 반을 옮긴 학생의 지난 시험: 같은 날 같은 범위의 시험이 이 학생들에게 이미 있으면 거기에 넣는다(두 번 만들지 않는다) */
      if (!e) {
        const range = mfSubject(w.title).range;
        e = db.exams.find(x => x.kind === 'nm' && x.date === w.date && x.subjects.some(s => s.range === range) && found.some(f => (x.scores[f.s.id] || []).some(v => v != null)));
      }
      if (!e) {
        e = newExam(db, 'nm', { cls, date: w.date });
        e.subjects = [];
        out.made++;
      }
    }
    e.mfw = e.mfw || {};
    e.mf = e.mf || {};
    const sub = mfSubject(w.title);
    let name = e.mfw[w.id];
    if (!name) {
      const used = new Set(Object.values(e.mfw));
      name = sub.name;
      for (let n = 2; used.has(name); n++) name = sub.name + ' ' + n;
      e.mfw[w.id] = name;
    }
    let i = e.subjects.findIndex(x => x.name === name);
    if (i < 0) i = e.subjects.push({ name, range: sub.range, max: 100 }) - 1;
    found.forEach(({ s, score }) => {
      const cur = e.subjects.map((x, j) => (e.scores[s.id] || [])[j] ?? null);
      const base = e.subjects.map((x, j) => (e.mf[s.id] || [])[j] ?? null);
      if (score != null && cur[i] !== score) {
        const where = { name: s.name, date: w.date, sub: name, from: cur[i], to: score };
        if (cur[i] == null) { cur[i] = score; out.filled++; }
        else if (cur[i] === base[i]) { cur[i] = score; out.changed.push(where); }
        else out.kept.push(where);
      }
      if (score != null) base[i] = score;
      e.scores[s.id] = cur;
      e.mf[s.id] = base;
    });
  });
  return out;
}

function mfBookmark() {
  const src = location.origin + location.pathname.replace(/[^/]*$/, '') + 'mf-collect.js';
  return `javascript:(function(){var s=document.createElement('script');s.src='${src}?'+Date.now();document.head.appendChild(s)})()`;
}

function viewMf() {
  let check = '';
  if (mfPending) {
    const r = mfImport(JSON.parse(JSON.stringify(db)), mfPending);
    const list = (title, items) => items.length ? `<h3>${title} ${items.length}칸</h3><table class="list">${items.slice(0, 60).map(x => `<tr><td>${esc(x.name)}</td><td>${md(x.date)} ${esc(x.sub)}</td><td>${f0(x.from)} → 매쏠로지 ${f0(x.to)}</td></tr>`).join('')}</table>` : '';
    check = `<div class="banner">매쏠로지에서 학습지 ${r.sheets}장을 읽었습니다. 새 시험 <b>${r.made}</b>개, 새로 채울 칸 <b>${r.filled}</b>, 바뀐 점수 <b>${r.changed.length}</b>, 직접 고친 칸이라 그대로 둠 <b>${r.kept.length}</b></div>
      <p><button class="primary" data-mf="apply">반영하기</button> <button data-mf="cancel">취소</button></p>
      ${list('바뀌는 점수', r.changed)}${list('사이트 값을 그대로 두는 칸', r.kept)}
      ${Object.keys(r.unknown).length ? `<p class="empty">명단에 없어 넘긴 이름: ${esc(Object.keys(r.unknown).join(', '))}</p>` : ''}`;
  }
  return `<h2>매쏠로지 가져오기</h2>
    ${mfDone ? `<div class="banner">${esc(mfDone)}</div>` : ''}${check}
    <p>마지막으로 가져온 때: <b>${db.mfAt || '없음'}</b></p>
    <h3>처음 한 번</h3>
    <p>아래 파란 글자를 마우스로 끌어 즐겨찾기 모음에 놓으세요. (모음이 안 보이면 Ctrl+Shift+B)</p>
    <p><a class="bookmark" href="${esc(mfBookmark())}" onclick="return false">성적 가져오기</a></p>
    <h3>가져올 때</h3>
    <p>① 매쏠로지에 로그인 → ② 즐겨찾기 '성적 가져오기' 누르기 → ③ 다 모이면 '성적 사이트로 보내기' → ④ 여기서 '반영하기'</p>
    <p class="empty">최근 2주치(금요일은 4주치)를 다시 확인합니다. 빈 칸은 채우고, 매쏠로지에서 고친 점수는 바꿉니다. 사이트에서 직접 고친 칸은 덮지 않습니다.</p>
    <h3>보내기가 안 될 때</h3>
    <p>매쏠로지 화면에서 '복사'를 누르고 아래 칸에 붙여넣으세요.</p>
    <p><textarea data-mfpaste rows="3" placeholder="여기에 붙여넣기(Ctrl+V)"></textarea></p>`;
}

function mfReceive(rows) {
  if (!Array.isArray(rows) || !rows.length || !rows.every(r => r && r.g && r.id && r.d && Array.isArray(r.s))) return false;
  mfPending = rows;
  mfDone = '';
  view = { ...view, page: 'mf', exam: null, student: null };
  render();
  return true;
}

if (typeof document !== 'undefined') {
  window.addEventListener('message', ev => {
    if (ev.origin !== MF_ORIGIN || !ev.data || ev.data.type !== 'score-mf') return;
    if (typeof view === 'undefined') return;   // 사이트가 다 켜지기 전: 대답하지 않으면 매쏠로지 쪽이 다시 보낸다
    ev.source.postMessage({ type: 'score-mf-ack' }, MF_ORIGIN);
    if (!mfPending) mfReceive(ev.data.rows);
  });
  document.addEventListener('click', ev => {
    const b = ev.target.closest('button[data-mf]');   // 문자 탭 입력칸도 data-mf 를 쓴다(msg.js): 단추만 받는다
    if (!b) return;
    if (b.dataset.mf === 'apply' && mfPending) {
      const r = mfImport(db, mfPending);
      db.mfAt = new Date().toLocaleString('ko-KR');
      mfDone = `반영했습니다. 새 시험 ${r.made}개, 채운 칸 ${r.filled}, 바꾼 점수 ${r.changed.length}.`;
      save();
      if (typeof flushNow === 'function') flushNow();   // 온라인판: 5분 자동 저장을 기다리지 않고 바로 보낸다
    }
    mfPending = null;
    render();
  });
  document.addEventListener('input', ev => {
    if (!ev.target.matches('[data-mfpaste]')) return;
    let rows = null;
    try { rows = JSON.parse(ev.target.value); } catch (e) { return; }
    if (!mfReceive(rows)) alert('매쏠로지에서 복사한 내용이 아닙니다.');
  });
}
