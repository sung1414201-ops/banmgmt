/* 온라인판: 반관리와 같은 방식(구글 로그인 + Firestore).
   공개되는 파일에는 코드만 있고, 학생·점수·진도·영상 목록은 로그인한 허용 계정의 저장소에만 있다.
   저장 위치: banmgmt/score_meta, score_chunk_N(명단·설정), score_exam_<번호>(시험 하나씩), 문자 기록은 달별 score_log_YYYY-MM_N
   (반관리 문서 meta·chunk_N 은 건드리지 않는다) */
const FB_CDN = 'https://www.gstatic.com/firebasejs/10.12.2/';
const APP_SCRIPTS = ['logo.js', 'calc.js', 'report.js', 'mf.js', 'app.js', 'paper.js', 'cho.js', 'msg.js', 'export.js'];
const CHUNK = 200000;
const SYNC = { rev: 0, pending: false, busy: false, timer: null };
let FB = null;
let STATE = { data: null, db: null, log: {} };
/* 문자 기록은 계속 쌓이므로 달별 문서에 나눠 두고, 바뀐 달만 다시 저장한다 */
const dirty = new Set();
const monthKey = x => String(x.date || x.at || '').slice(0, 7) || 'etc';

/* ── 시험은 하나씩 따로, 점수는 학생 한 칸씩 저장한다. 여러 사람이 같이 넣어도 서로 지우지 않는다. ── */
const SENT = {};            // 저장소에 있다고 알고 있는 시험
let lastBlob = '', examTimer = null, writing = 0;
const copy = x => JSON.parse(JSON.stringify(x));
const same = (a, b) => canon(a) === canon(b);
const canon = x => Array.isArray(x) ? '[' + x.map(canon).join(',') + ']'
  : x && typeof x === 'object' ? '{' + Object.keys(x).sort().map(k => k + ':' + canon(x[k])).join(',') + '}' : JSON.stringify(x === undefined ? null : x);
const plainExam = d => { const e = copy(d); delete e.t; delete e.log; delete e.updatedAt; delete e.deleted; e.scores = e.scores || {}; e.extra = e.extra || []; return e; };
const examDoc = id => FB.store.collection('banmgmt').doc('score_exam_' + id);
const examQuery = () => FB.store.collection('banmgmt').where('t', '==', 'scoreExam');
const blobText = () => JSON.stringify({ data: STATE.data, db: STATE.db && Object.assign({}, STATE.db, { exams: [] }) });

function track(promise) {
  writing++;
  syncState('저장 중…');
  promise.then(() => { if (!--writing && !SYNC.pending) syncState('☁ 저장됨'); },
    () => { writing--; syncState('⚠ 저장 실패 (새로고침 후 확인)'); });
}

/* 한 학생의 점수 줄을 칸 단위로 합친다: 내가 바꾼 칸만 내 값, 나머지는 저장소 값 */
function mergeCells(base, mine, theirs) {
  if (!mine || !theirs) return mine;
  const n = Math.max(mine.length, theirs.length);
  return Array.from({ length: n }, (_, i) => {
    const changed = (mine[i] ?? null) !== ((base || [])[i] ?? null);
    return (changed ? mine[i] : theirs[i]) ?? null;
  });
}

/* 점수 저장: 저장소의 지금 값을 읽어 합친 뒤 쓴다. 인터넷이 끊겼으면 그냥 써 두고 나중에 올라간다 */
function writeScores(ref, change, cells) {
  if (!navigator.onLine) return ref.update(change);
  return FB.store.runTransaction(async tx => {
    const snap = await tx.get(ref), cur = (snap.data() || {}).scores || {};
    const out = Object.assign({}, change);
    cells.forEach(([id, base, mine]) => { if (mine !== undefined) out['scores.' + id] = mergeCells(base, mine, cur[id]); });
    tx.update(ref, out);
  }).catch(() => ref.update(change));
}

/* 새 시험: 같은 번호의 시험을 다른 사람이 먼저 만들었으면 덮지 않고 점수만 보탠다 */
function createExam(ref, now) {
  const doc = Object.assign({ t: 'scoreExam', updatedAt: Date.now() }, now);
  if (!navigator.onLine) return ref.set(doc);
  return FB.store.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.data().deleted) { tx.set(ref, doc); return; }
    const cur = snap.data().scores || {}, add = { updatedAt: Date.now() };
    Object.entries(now.scores).forEach(([id, v]) => { add['scores.' + id] = mergeCells([], v, cur[id]); });
    tx.update(ref, add);
  }).catch(() => ref.set(doc, { merge: true }));
}

function syncExams() {
  clearTimeout(examTimer);
  examTimer = null;
  const by = (FB.auth.currentUser || {}).email || '';
  const here = new Set();
  STATE.db.exams.forEach(e => {
    here.add(e.id);
    const now = plainExam(e), old = SENT[e.id];
    SENT[e.id] = now;
    if (!old) { track(createExam(examDoc(e.id), now)); return; }
    const change = {}, log = [], cells = [];
    Object.keys(now).forEach(k => { if (k !== 'scores' && !same(now[k], old[k])) change[k] = now[k]; });
    new Set([...Object.keys(now.scores), ...Object.keys(old.scores)]).forEach(id => {
      if (same(now.scores[id], old.scores[id])) return;
      change['scores.' + id] = now.scores[id] === undefined ? firebase.firestore.FieldValue.delete() : now.scores[id];
      cells.push([id, old.scores[id], now.scores[id]]);
      log.push({ at: new Date().toISOString(), by, id, v: now.scores[id] || null });
    });
    if (!Object.keys(change).length) return;
    if (log.length) change.log = firebase.firestore.FieldValue.arrayUnion(...log);
    change.updatedAt = Date.now();
    track(cells.length ? writeScores(examDoc(e.id), change, cells) : examDoc(e.id).update(change));
  });
  /* 지운 시험은 표시만 해 둔다(되살릴 수 있게) */
  Object.keys(SENT).forEach(id => {
    if (here.has(id)) return;
    delete SENT[id];
    track(examDoc(id).update({ deleted: true, updatedAt: Date.now() }));
  });
}

/* 다른 사람·다른 기기에서 넣은 것을 화면에 합친다. 내가 아직 안 보낸 칸은 그대로 둔다. */
function receive(snap) {
  let changed = false;
  snap.docChanges().forEach(c => {
    if (c.doc.metadata.hasPendingWrites || c.type === 'removed') return;
    const d = c.doc.data(), id = d.id;
    const list = STATE.db.exams, i = list.findIndex(e => e.id === id);
    if (d.deleted) {
      delete SENT[id];
      if (i >= 0) { list.splice(i, 1); changed = true; }
      return;
    }
    const remote = plainExam(d), old = SENT[id];
    if (old && same(old, remote)) return;
    SENT[id] = copy(remote);
    changed = true;
    if (i < 0) { list.push(remote); return; }
    const mine = list[i];
    Object.keys(remote).forEach(k => { if (k !== 'scores' && (!old || same(mine[k], old[k]))) mine[k] = remote[k]; });
    new Set([...Object.keys(remote.scores), ...Object.keys(mine.scores)]).forEach(sid => {
      if (old && !same(mine.scores[sid], old.scores[sid])) {
        /* 아직 안 보낸 칸은 두고, 다른 사람이 넣은 다른 과목 칸은 받아들인다 */
        if (mine.scores[sid] && remote.scores[sid]) mine.scores[sid] = mergeCells(old.scores[sid], mine.scores[sid], remote.scores[sid]);
        return;
      }
      if (remote.scores[sid] === undefined) delete mine.scores[sid]; else mine.scores[sid] = remote.scores[sid];
    });
  });
  if (changed) redraw();
}

function redraw() {
  if (view.exam && !STATE.db.exams.some(e => e.id === view.exam)) view.exam = null;
  const at = document.activeElement;
  if (view.exam && view.page !== 'msg' && at && /INPUT|TEXTAREA/.test(at.tagName)) {
    /* 입력 중이면 다른 칸의 값만 바꾼다 */
    const e = STATE.db.exams.find(x => x.id === view.exam);
    document.querySelectorAll('tr[data-sid] input.score').forEach(box => {
      if (box === at) return;
      const v = (e.scores[box.closest('tr').dataset.sid] || [])[+box.dataset.i];
      box.value = v == null ? '' : v;
    });
    refresh();
  } else if (!at || !/INPUT|TEXTAREA/.test(at.tagName)) render();
}

async function loadExams(split) {
  if (!split && STATE.db && (STATE.db.exams || []).length) {
    /* 처음 한 번: 한 덩어리에 있던 시험을 하나씩 옮긴다(원래 것은 백업 문서에 남긴다) */
    await FB.store.collection('banmgmt').doc('score_backup_exams').set({ at: Date.now(), data: JSON.stringify(STATE.db.exams) });
    await Promise.all(STATE.db.exams.map(e => examDoc(e.id).set(Object.assign({ t: 'scoreExam', updatedAt: Date.now() }, plainExam(e)))));
    SYNC.migrate = true;
  }
  const got = await examQuery().get();
  const list = got.docs.map(x => x.data()).filter(d => !d.deleted).map(plainExam).sort((a, b) => a.date < b.date ? -1 : 1);
  list.forEach(e => { SENT[e.id] = copy(e); });
  if (STATE.db) STATE.db.exams = list;
}

/* log.js 대신: 복사한 문자 기록도 같은 저장소에 */
const Log = {
  get all() { return STATE.log; },
  ready: Promise.resolve(),
  put(list) { list.forEach(x => { STATE.log[x.id] = x; dirty.add(monthKey(x)); }); if (list.length) schedulePush(); return Promise.resolve(); },
  list() { return Object.values(STATE.log); }
};

const loadScript = src => new Promise((ok, no) => {
  const s = document.createElement('script');
  s.src = src; s.onload = ok; s.onerror = () => no(new Error('load ' + src));
  document.body.appendChild(s);
});

function gate(html) {
  const g = document.getElementById('gate');
  g.innerHTML = html ? `<div class="gatebox"><h2>서초 성적표</h2>${html}</div>` : '';
  g.style.display = html ? 'flex' : 'none';
}
const syncState = t => { const e = document.getElementById('sync'); if (e) e.textContent = t; if (typeof saveBadge === 'function') saveBadge(t); };

async function cloudInit() {
  gate('<p class="hint">불러오는 중…</p>');
  try {
    if (!window.firebase) for (const f of ['firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-firestore-compat.js']) await loadScript(FB_CDN + f);
    firebase.initializeApp(FIREBASE_CONFIG);
    const store = firebase.firestore();
    FB = { auth: firebase.auth(), store, meta: store.collection('banmgmt').doc('score_meta'), chunk: i => store.collection('banmgmt').doc('score_chunk_' + i),
      logDoc: (month, i) => store.collection('banmgmt').doc(`score_log_${month}_${i}`) };
    FB.auth.onAuthStateChanged(u => { if (u) cloudStart(); else cloudLogin(); });
  } catch (e) {
    gate('<p>클라우드에 연결하지 못했습니다. 인터넷을 확인해 주세요.</p><button class="primary" onclick="location.reload()">다시 시도</button>');
  }
}

function cloudLogin(msg) {
  gate(`<p class="hint">선생님 구글 계정으로 로그인해 주세요.</p><button class="primary" id="signin">Google로 로그인</button>${msg ? `<p class="hint">${msg}</p>` : ''}`);
  document.getElementById('signin').onclick = () => FB.auth.signInWithPopup(new firebase.auth.GoogleAuthProvider())
    .catch(e => cloudLogin('로그인하지 못했습니다 (' + (e.code || '') + ')'));
}

async function cloudStart() {
  try {
    const m = await FB.meta.get();
    if (m.exists) {
      const parts = await Promise.all(Array.from({ length: m.data().n }, (_, i) => FB.chunk(i).get()));
      STATE = JSON.parse(parts.map(p => p.data().data).join(''));
      STATE.log = STATE.log || {};
      Object.values(STATE.log).forEach(x => dirty.add(monthKey(x)));
      for (const [month, n] of Object.entries(m.data().logs || {})) {
        const got = await Promise.all(Array.from({ length: n }, (_, i) => FB.logDoc(month, i).get()));
        JSON.parse(got.map(p => p.data().data).join('')).forEach(x => { STATE.log[x.id] = x; });
      }
      SYNC.rev = m.data().rev;
      await loadExams(m.data().split);
    }
  } catch (e) {
    if (e && e.code === 'permission-denied') { await FB.auth.signOut(); cloudLogin('이 계정은 사용할 수 없습니다.'); }
    else gate('<p>저장된 내용을 읽지 못했습니다.</p><button class="primary" onclick="location.reload()">다시 시도</button>');
    return;
  }
  if (!STATE.data) {
    gate('<p>처음이시네요. <b>성적사이트_데이터.json</b> 파일을 골라 주세요.</p><input type="file" accept=".json" data-datafile>');
    return;
  }
  startApp();
}

async function startApp() {
  gate('');
  lastBlob = SYNC.migrate ? '' : blobText();
  const d = STATE.data;
  document.getElementById('made').textContent = d.made || '';
  window.ROSTER = d.roster; window.AUTO = d.auto; window.OLD = d.old; window.VIDEOS = d.videos; window.LESSONS = d.lessons; window.PAPERS = d.papers || []; window.CHO = d.cho || [];
  for (const f of APP_SCRIPTS) {
    await loadScript(f + '?v=' + BUILD_ID);
    if (f === 'calc.js') {
      Store.load = () => STATE.db;
      Store.save = db => {
        STATE.db = db;
        clearTimeout(examTimer);
        examTimer = setTimeout(syncExams, 700);
        if (blobText() !== lastBlob) schedulePush();
      };
    }
  }
  syncState('☁ 저장됨');
  if (SYNC.migrate) schedulePush();
  examQuery().onSnapshot(receive, () => syncState('⚠ 실시간 연결 끊김 (새로고침)'));
}

/* 새 자료(명단·업무보고·영상·점수) 불러오기: 입력한 점수와 문자 기록은 그대로 둔다 */
document.addEventListener('change', ev => {
  if (!ev.target.matches('[data-datafile]') || !ev.target.files[0]) return;
  ev.target.files[0].text().then(async txt => {
    let d = null;
    try { d = JSON.parse(txt); } catch (e) { /* 아래에서 알림 */ }
    if (!d || d.type !== 'seochoScoreData') { alert('성적사이트 데이터 파일이 아닙니다.'); return; }
    gate('<p class="hint">올리는 중…</p>');
    STATE.data = d;
    SYNC.pending = true;
    if (await push()) location.reload();
  });
});

function schedulePush() {
  SYNC.pending = true;
  syncState('저장 중…');
  clearTimeout(SYNC.timer);
  SYNC.timer = setTimeout(push, 1200);
}

async function push() {
  if (SYNC.busy) { SYNC.timer = setTimeout(push, 1000); return false; }
  SYNC.busy = true;
  SYNC.pending = false;
  const cut = s => {
    const parts = [];
    for (let i = 0; i < s.length;) {
      let e = Math.min(i + CHUNK, s.length);
      const c = s.charCodeAt(e - 1);
      if (e < s.length && c >= 0xD800 && c <= 0xDBFF) e--;
      parts.push(s.slice(i, e));
      i = e;
    }
    return parts;
  };
  const text = blobText();
  const parts = cut(text);
  const months = [...dirty];
  dirty.clear();
  const logParts = months.map(m => [m, cut(JSON.stringify(Object.values(STATE.log).filter(x => monthKey(x) === m)))]);
  try {
    SYNC.rev = await FB.store.runTransaction(async tx => {
      const m = await tx.get(FB.meta), cur = m.exists ? m.data().rev : 0, old = m.exists ? m.data().n : 0;
      if (cur !== SYNC.rev) { const e = new Error('conflict'); e.conflict = true; throw e; }
      parts.forEach((p, i) => tx.set(FB.chunk(i), { i, data: p }));
      for (let i = parts.length; i < old; i++) tx.delete(FB.chunk(i));
      const logs = Object.assign({}, m.exists ? m.data().logs : {});
      logParts.forEach(([month, list]) => { list.forEach((p, i) => tx.set(FB.logDoc(month, i), { i, data: p })); logs[month] = list.length; });
      tx.set(FB.meta, { rev: cur + 1, n: parts.length, logs, split: true, updatedAt: Date.now() });
      return cur + 1;
    });
    lastBlob = text;
    if (!SYNC.pending && !writing) syncState('☁ 저장됨');
    return true;
  } catch (e) {
    months.forEach(m => dirty.add(m));
    if (e && e.conflict) {
      alert("다른 기기에서 설정이 바뀌어 새로 불러옵니다. 점수는 저장돼 있습니다. 방금 '학생 추가'나 반 설정을 하셨다면 다시 해 주세요.");
      location.reload();
    } else {
      SYNC.pending = true;
      syncState('⚠ 저장 대기 (인터넷 확인)');
      SYNC.timer = setTimeout(push, 10000);
    }
    return false;
  } finally {
    SYNC.busy = false;
  }
}

window.addEventListener('beforeunload', ev => { if (examTimer) syncExams(); if (SYNC.pending || SYNC.busy || writing) { ev.preventDefault(); ev.returnValue = ''; } });
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !FB || !STATE.data || SYNC.pending || SYNC.busy) return;
  const m = await FB.meta.get().catch(() => null);
  if (m && m.exists && m.data().rev > SYNC.rev && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) location.reload();
});

cloudInit();
