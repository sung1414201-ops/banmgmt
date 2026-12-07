/* 온라인판: Firebase 로그인 + Firestore.
   실장은 구글 계정, 선생님은 이름+코드로 들어온다.
   공개되는 파일에는 코드만 있고, 학생·점수·진도·영상 목록은 로그인한 허용 계정의 저장소에만 있다.
   저장 위치: score/ (보안 규칙을 바꾸기 전에는 예전처럼 banmgmt/). 반관리 문서 meta·chunk_N 은 건드리지 않는다.
     score_meta·score_chunk_N 명단·설정 / score_exam_<번호> 시험 하나씩 / score_bundle·score_bundle_N 지난 시험 묶음
     score_tlog_* 복사한 문자 / score_tmsg_* 반·날짜별 문자 입력 / score_log_* 예전 문자 기록
   읽기 줄이기: 한 번 받은 것은 기기에 담아 두고, 다음부터는 서버 시각(st)이 그 뒤인 문서만 받는다. */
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
const plainExam = d => { const e = copy(d); delete e.t; delete e.st; delete e.log; delete e.updatedAt; delete e.deleted; e.scores = e.scores || {}; e.extra = e.extra || []; return e; };
const col = () => FB.store.collection(FB.col);
const examDoc = id => col().doc('score_exam_' + id);
const examQuery = () => col().where('t', '==', 'scoreExam');
const stamped = o => Object.assign(o, { st: firebase.firestore.FieldValue.serverTimestamp() });
/* 문자에 직접 넣은 내용(msg)은 따로 저장하므로, 명단 덩어리에는 불러올 때의 값만 둔다 */
const blobText = () => JSON.stringify({ data: STATE.data, db: STATE.db && Object.assign({}, STATE.db, { exams: [] }, STATE.db.msg ? { msg: MSG_SYNC.base || STATE.db.msg } : {}) });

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
  const doc = stamped(Object.assign({ t: 'scoreExam', updatedAt: Date.now() }, now));
  if (!navigator.onLine) return ref.set(doc);
  return FB.store.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.data().deleted) { tx.set(ref, doc); return; }
    const cur = snap.data().scores || {}, add = stamped({ updatedAt: Date.now() });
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
    stamped(change);
    track(cells.length ? writeScores(examDoc(e.id), change, cells) : examDoc(e.id).update(change));
  });
  /* 지운 시험은 표시만 해 둔다(되살릴 수 있게) */
  Object.keys(SENT).forEach(id => {
    if (here.has(id)) return;
    delete SENT[id];
    track(examDoc(id).update(stamped({ deleted: true, updatedAt: Date.now() })));
  });
}

/* 다른 사람·다른 기기에서 넣은 시험을 화면에 합친다. 내가 아직 안 보낸 칸은 그대로 둔다. */
function applyExam(d) {
  const id = d.id, list = STATE.db.exams, i = list.findIndex(e => e.id === id);
  if (d.deleted) {
    delete SENT[id];
    if (i < 0) return false;
    list.splice(i, 1);
    return true;
  }
  const remote = plainExam(d), old = SENT[id];
  if (old && same(old, remote)) return false;
  SENT[id] = copy(remote);
  if (i < 0) { list.push(remote); return true; }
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
  return true;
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

/* ── 기기에 담아 두기 ── */
const idb = (mode, fn) => new Promise((ok, no) => {
  const open = indexedDB.open('seochoScoreCache', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('kv');
  open.onerror = () => no(open.error);
  open.onsuccess = () => {
    const tx = open.result.transaction('kv', mode), req = fn(tx.objectStore('kv'));
    tx.oncomplete = () => { ok(req && req.result); open.result.close(); };
    tx.onerror = () => no(tx.error);
  };
});
const cacheRead = () => idb('readonly', s => s.get('c')).catch(() => null);
const cacheClear = () => idb('readwrite', s => s.delete('c')).catch(() => {});
const CACHE = { docs: {}, since: 0, blob: null, rev: 0, timer: null };
function cacheSave() {
  clearTimeout(CACHE.timer);
  CACHE.timer = setTimeout(() => {
    const u = FB.auth.currentUser;
    if (!u || !CACHE.blob) return;
    idb('readwrite', s => s.put({ uid: u.uid, col: FB.col, rev: CACHE.rev, blob: CACHE.blob, docs: CACHE.docs, since: CACHE.since }, 'c')).catch(() => {});
  }, 800);
}
const millis = v => v && v.toMillis ? v.toMillis() : v || 0;
const SLACK = 5 * 60 * 1000;   // 이 기기 시각으로 기준을 잡을 때의 여유
const OVERLAP = 10 * 1000;     // 서버 시각 기준: 거의 동시에 저장된 것을 놓치지 않을 만큼만 겹쳐 읽는다
const BUNDLE_AFTER = 60;       // 묶음 뒤에 바뀐 기록이 이만큼 쌓이면 실장 화면이 새로 묶는다

/* 저장소에서 확인된 문서 하나를 기기 사본에 넣는다. 새것이면 true */
function keepDoc(id, data) {
  const d = Object.assign({}, data);
  delete d.log;
  if (d.st) d.st = millis(d.st);
  const old = CACHE.docs[id];
  if (old && d.st && old.st === d.st) return false;
  CACHE.docs[id] = d;
  if (d.st > CACHE.since) CACHE.since = d.st;
  return true;
}

/* 하나씩 저장하는 문서 종류: 시험, 복사한 문자, 문자 입력 */
const DOC_TYPES = ['scoreExam', 'scoreTlog', 'scoreMsg'];

/* 처음 받는 기기: 묶음이 있으면 묶음(몇 번), 없으면 전부 */
async function firstDocs(full) {
  const info = full ? null : (await col().doc('score_bundle').get()).data();
  if (info) {
    const parts = await Promise.all(Array.from({ length: info.n }, (_, i) => col().doc('score_bundle_' + i).get()));
    Object.entries(JSON.parse(parts.map(p => p.data().data).join(''))).forEach(([id, d]) => { CACHE.docs[id] = d; });
    CACHE.since = info.at;
    return;
  }
  const started = Date.now();
  for (const type of DOC_TYPES) (await col().where('t', '==', type).get()).docs.forEach(x => keepDoc(x.id, x.data()));
  CACHE.since = CACHE.since || started - SLACK;
  if (!window.ME) SYNC.rebundle = true;
}

/* 바뀐 것만 받는 연결 하나. 첫 응답을 기다렸다가, 그 뒤로는 화면에 바로 반영 */
function listenChanges() {
  const from = firebase.firestore.Timestamp.fromMillis(Math.max(0, CACHE.since - OVERLAP));
  return new Promise((ok, no) => {
    let first = true;
    col().where('st', '>', from).onSnapshot({ includeMetadataChanges: true }, snap => {
      if (snap.metadata && snap.metadata.fromCache) return;
      const fresh = [];
      snap.docs.forEach(x => { if (!x.metadata.hasPendingWrites && keepDoc(x.id, x.data())) fresh.push(x.id); });
      if (fresh.length) cacheSave();
      if (first) { first = false; ok(); return; }
      if (SYNC.ready) applyDocs(fresh);
    }, e => { if (first) no(e); else syncState('⚠ 실시간 연결 끊김 (새로고침)'); });
  });
}

function applyDocs(ids) {
  let changed = false;
  ids.forEach(id => {
    const d = CACHE.docs[id];
    if (d.t === 'scoreExam') changed = applyExam(d) || changed;
    else if (d.t === 'scoreTlog') { readLog(id, d); changed = true; }
    else if (d.t === 'scoreMsg') changed = applyMsg(d) || changed;
  });
  if (changed) redraw();
}

/* 실장: 지난 기록을 묶어 둔다(새 기기가 몇 번만 읽도록) */
async function writeBundle() {
  const all = {};
  Object.entries(CACHE.docs).forEach(([id, d]) => { if (DOC_TYPES.includes(d.t) && !d.deleted) all[id] = d; });
  const parts = cutText(JSON.stringify(all));
  await Promise.all(parts.map((data, i) => col().doc('score_bundle_' + i).set({ i, data })));
  await col().doc('score_bundle').set({ n: parts.length, at: CACHE.since });
}

async function bundleIfNeeded() {
  if (window.ME) return;
  const info = (await col().doc('score_bundle').get()).data();
  const newer = info ? Object.values(CACHE.docs).filter(d => d.st > info.at).length : 0;
  if (SYNC.rebundle || !info || newer >= BUNDLE_AFTER) await writeBundle();
}

/* 예전 방식(한 덩어리)에 시험이 들어 있던 경우: 하나씩 옮긴다(원래 것은 백업 문서에 남긴다) */
async function splitOldExams() {
  if (!STATE.db || !(STATE.db.exams || []).length) return;
  await col().doc('score_backup_exams').set({ at: Date.now(), data: JSON.stringify(STATE.db.exams) });
  await Promise.all(STATE.db.exams.map(e => examDoc(e.id).set(stamped(Object.assign({ t: 'scoreExam', updatedAt: Date.now() }, plainExam(e))))));
  SYNC.migrate = true;
}

/* log.js 대신: 복사한 문자 기록. 사람·달별 문서에 쓴다 */
const MINE = { logs: {} };
const LEGACY = new Set();   // 예전 방식(score_log_*)에 있는 기록
const Log = {
  get all() { return STATE.log; },
  ready: Promise.resolve(),
  put(list) {
    const months = new Set();
    list.forEach(x => {
      STATE.log[x.id] = x;
      const m = monthKey(x);
      (MINE.logs[m] = MINE.logs[m] || {})[x.id] = x;
      months.add(m);
    });
    months.forEach(writeLogMonth);
    return Promise.resolve();
  },
  list() { return Object.values(STATE.log); }
};
const logDocId = month => `score_tlog_${FB.auth.currentUser.uid}_${month}`;
function writeLogMonth(month) {
  track(col().doc(logDocId(month)).set(stamped({ t: 'scoreTlog', data: JSON.stringify(Object.values(MINE.logs[month] || {})) })));
}
function readLog(id, d) {
  const mine = id.startsWith('score_tlog_' + FB.auth.currentUser.uid + '_');
  JSON.parse(d.data).forEach(x => {
    STATE.log[x.id] = x;
    if (mine) { const m = monthKey(x); (MINE.logs[m] = MINE.logs[m] || {})[x.id] = x; }
  });
}

/* ── 문자에 직접 넣은 내용: 반·날짜마다 한 문서. 담임과 심화 선생님이 같이 보고, 바꾼 칸만 쓴다 ── */
const MSG_FIELDS = ['edit', 'note', 'absent', 'video', 'copied', 'exams', 'handName', 'handScore', 'text'];
const MSG_SYNC = { base: null, prev: null, timer: null };
const classDay = key => key.split('||').slice(0, 2).join('||');
function msgDocId(day) {
  let h = 2166136261;
  for (const c of day) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return `score_tmsg_${(h >>> 0).toString(16)}_${day.split('||')[1]}`;
}
const msgFields = msg => { const o = {}; MSG_FIELDS.forEach(f => { o[f] = copy(msg[f] || {}); }); return o; };

function startMsg() {
  const msg = (STATE.db.msg = STATE.db.msg || { auto: {} });
  MSG_SYNC.base = copy(msg);
  MSG_FIELDS.forEach(f => { msg[f] = msg[f] || {}; });
  const pw = localStorage.getItem('seochoScore.pw');
  if (pw !== null) msg.pw = pw === '1';
}

function applyMsg(d) {
  const msg = STATE.db.msg, prev = MSG_SYNC.prev;
  let changed = false;
  Object.entries(d.m || {}).forEach(([f, list]) => Object.entries(list).forEach(([k, v]) => {
    if (prev && !same(msg[f][k], prev[f][k])) return;   // 아직 안 보낸 내 입력은 둔다
    if (v === null) { if (k in msg[f]) { delete msg[f][k]; changed = true; } }
    else {
      const next = f === 'edit' ? Object.assign({}, msg[f][k], v) : v;
      if (!same(msg[f][k], next)) { msg[f][k] = next; changed = true; }
    }
    if (prev) { if (v === null) delete prev[f][k]; else prev[f][k] = copy(msg[f][k]); }
  }));
  return changed;
}

function saveMsg() {
  clearTimeout(MSG_SYNC.timer);
  MSG_SYNC.timer = null;
  const msg = STATE.db.msg, prev = MSG_SYNC.prev;
  if (!msg || !prev) return;
  if (msg.pw !== undefined) localStorage.setItem('seochoScore.pw', msg.pw ? '1' : '0');
  const out = {};
  MSG_FIELDS.forEach(f => {
    new Set([...Object.keys(msg[f] || {}), ...Object.keys(prev[f] || {})]).forEach(k => {
      if (same((msg[f] || {})[k], (prev[f] || {})[k])) return;
      const day = classDay(k), m = (out[day] = out[day] || {});
      (m[f] = m[f] || {})[k] = (msg[f] || {})[k] === undefined ? null : msg[f][k];
    });
  });
  MSG_SYNC.prev = msgFields(msg);
  Object.entries(out).forEach(([day, m]) => track(col().doc(msgDocId(day)).set(stamped({ t: 'scoreMsg', day, m }), { merge: true })));
}

/* ── 문자 기록 폐기: 그 반의 새 분기가 시작되고 2주가 지나면 지운다. 성적은 건드리지 않는다 ── */
function expired(date, gid) {
  const c = Object.values(STATE.db.classes).find(x => x.gid === gid);
  const months = (c && trackOf(STATE.db, c).months) || 3;
  const d = new Date(Date.now() - 14 * 864e5);
  const before = new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  return date < before && termInfo(date, months).key !== termInfo(before, months).key;
}

async function dropOldMessages() {
  const gone = Object.values(STATE.log).filter(x => expired(x.date, x.gid));
  const goneIds = new Set(gone.map(x => x.id));
  goneIds.forEach(id => delete STATE.log[id]);
  if (window.ME) return;   // 지우는 것은 실장 화면에서. 선생님 화면에는 안 보이기만 한다
  if (gone.some(x => LEGACY.has(x.id))) { gone.forEach(x => dirty.add(monthKey(x))); schedulePush(); }
  for (const [id, d] of Object.entries(CACHE.docs)) {
    if (d.t === 'scoreTlog') {
      const list = JSON.parse(d.data), keep = list.filter(x => !goneIds.has(x.id) && !expired(x.date, x.gid));
      if (keep.length === list.length) continue;
      SYNC.rebundle = true;
      if (keep.length) { await col().doc(id).set(stamped({ t: 'scoreTlog', data: JSON.stringify(keep) })); CACHE.docs[id].data = JSON.stringify(keep); }
      else { await col().doc(id).delete(); delete CACHE.docs[id]; }
    } else if (d.t === 'scoreMsg') {
      const [cls, date] = d.day.split('||'), c = STATE.db.classes[cls];
      if (!expired(date, c && c.gid)) continue;
      SYNC.rebundle = true;
      await col().doc(id).delete();
      delete CACHE.docs[id];
    }
  }
  cacheSave();
}

/* ── 이름+코드 → 로그인 계정. 코드를 새로 만들면 계정도 새것이 된다 ── */
async function teacherLoginId(name, code) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(name + '|' + code));
  return 'score-' + Array.from(new Uint8Array(hash)).slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('') + '@example.com';
}

/* 실장 전용: 선생님코드.csv 를 고르면 계정을 만들고, 파일에서 빠진(해지) 사람은 못 들어오게 한다 */
async function makeAccounts(text) {
  const lines = text.replace(/^\ufeff/, '').split(/\r?\n/).filter(Boolean).map(l => l.split(','));
  const head = lines.shift() || [], iName = head.indexOf('이름'), iCode = head.indexOf('코드'), iState = head.indexOf('상태');
  if (iName < 0 || iCode < 0) { alert('선생님코드.csv 파일이 아닙니다.'); return; }
  const list = lines.map(c => ({ name: (c[iName] || '').trim(), code: (c[iCode] || '').trim().toLowerCase(), state: c[iState] || '' }))
    .filter(x => x.name && x.code && x.state !== '해지');
  if (!list.length || !confirm(`선생님 ${list.length}명의 로그인을 준비합니다. 파일에 없는 분은 들어올 수 없게 됩니다. 계속할까요?`)) return;
  const maker = firebase.apps.find(a => a.name === 'maker') || firebase.initializeApp(FIREBASE_CONFIG, 'maker');
  const auth = maker.auth();
  await auth.setPersistence(firebase.auth.Auth.Persistence.NONE);
  const users = FB.store.collection('scoreUsers'), keep = new Set(), failed = [];
  for (let i = 0; i < list.length; i++) {
    const { name, code } = list[i];
    gate(`<p class="hint">준비 중 ${i + 1}/${list.length}</p>`);
    try {
      const id = await teacherLoginId(name, code);
      let made;
      try { made = await auth.createUserWithEmailAndPassword(id, code); }
      catch (e) { if (e.code !== 'auth/email-already-in-use') throw e; made = await auth.signInWithEmailAndPassword(id, code); }
      await users.doc(made.user.uid).set({ name });
      keep.add(made.user.uid);
      await auth.signOut();
    } catch (e) { failed.push(`${name} (${e.code || e.message})`); }
  }
  /* 모두 성공했을 때만 파일에 없는 계정을 뺀다 */
  let removed = 0;
  if (!failed.length) {
    const all = await users.get();
    for (const doc of all.docs) if (!keep.has(doc.id)) { await users.doc(doc.id).delete(); removed++; }
  }
  gate('');
  alert(`준비 ${keep.size}명, 막은 계정 ${removed}개${failed.length ? '\n실패: ' + failed.join(', ') : ''}`);
}

/* 예전 자리(banmgmt, 반관리와 같은 칸)에 있던 성적 자료를 score/ 로 복사한다. 원본은 지우지 않는다 */
async function moveToScore(meta) {
  gate('<p class="hint">성적 자료를 새 자리로 옮기는 중…</p>');
  const from = FB.store.collection('banmgmt'), to = FB.store.collection('score');
  const ids = [...Array.from({ length: meta.n }, (_, i) => 'score_chunk_' + i), 'score_backup_exams'];
  Object.entries(meta.logs || {}).forEach(([month, n]) => { for (let i = 0; i < n; i++) ids.push(`score_log_${month}_${i}`); });
  for (const id of ids) { const snap = await from.doc(id).get(); if (snap.exists) await to.doc(id).set(snap.data()); }
  for (const type of DOC_TYPES) {
    const got = await from.where('t', '==', type).get();
    for (let i = 0; i < got.docs.length; i += 100) await Promise.all(got.docs.slice(i, i + 100).map(x => to.doc(x.id).set(x.data())));
  }
  await to.doc('score_meta').set(meta);   // 맨 마지막: 이 문서가 있으면 옮기기가 끝난 것
}

/* 실장: 새 보안 규칙이 적용돼 있으면 score/, 아직이면 예전 자리를 그대로 쓴다 */
async function ownerPlace() {
  try {
    const now = await FB.store.collection('score').doc('score_meta').get();
    if (!now.exists) {
      const old = await FB.store.collection('banmgmt').doc('score_meta').get();
      if (old.exists) await moveToScore(old.data());
    }
    return 'score';
  } catch (e) {
    if (e && e.code === 'permission-denied') return 'banmgmt';
    throw e;
  }
}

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
    FB = { auth: firebase.auth(), store, col: 'banmgmt', get meta() { return col().doc('score_meta'); }, chunk: i => col().doc('score_chunk_' + i),
      logDoc: (month, i) => col().doc(`score_log_${month}_${i}`) };
    FB.auth.onAuthStateChanged(u => { if (u) cloudStart(); else cloudLogin(); });
  } catch (e) {
    gate('<p>클라우드에 연결하지 못했습니다. 인터넷을 확인해 주세요.</p><button class="primary" onclick="location.reload()">다시 시도</button>');
  }
}

let loginNote = '';   // 로그아웃 직후 다시 그려져도 안내가 남게
function cloudLogin(msg = loginNote) {
  loginNote = '';
  gate(`<form id="tlogin" class="login"><p class="hint">선생님 이름과 받은 코드를 넣어 주세요.</p>
    <input id="lname" placeholder="이름" autocomplete="username" required>
    <input id="lcode" type="password" placeholder="코드" autocomplete="current-password" required>
    <button class="primary">로그인</button></form>
    ${msg ? `<p class="hint warnline">${msg}</p>` : ''}<p class="hint"><button id="signin">실장 · Google 로그인</button></p>`);
  document.getElementById('signin').onclick = () => FB.auth.signInWithPopup(new firebase.auth.GoogleAuthProvider())
    .catch(e => cloudLogin('로그인하지 못했습니다 (' + (e.code || '') + ')'));
  document.getElementById('tlogin').onsubmit = async ev => {
    ev.preventDefault();
    const name = document.getElementById('lname').value.replace(/\s/g, ''), code = document.getElementById('lcode').value.trim().toLowerCase();
    try { await FB.auth.signInWithEmailAndPassword(await teacherLoginId(name, code), code); }
    catch (e) { cloudLogin(e.code === 'auth/too-many-requests' ? '여러 번 틀렸습니다. 잠시 뒤 다시 해 주세요.' : '이름이나 코드가 맞지 않습니다.'); }
  };
}

const isTeacherUser = u => !!u && (u.providerData || []).some(p => p.providerId === 'password');

async function cloudStart() {
  try {
    const user = FB.auth.currentUser;
    if (isTeacherUser(user)) {
      const who = await FB.store.collection('scoreUsers').doc(user.uid).get();
      if (!who.exists) { await cacheClear(); loginNote = '지금은 사용할 수 없는 코드입니다. 실장에게 문의해 주세요.'; await FB.auth.signOut(); return; }
      window.ME = who.data().name;
      FB.col = 'score';
    } else FB.col = await ownerPlace();
    const m = await FB.meta.get();
    if (m.exists) {
      let cached = await cacheRead();
      if (cached && (cached.uid !== user.uid || cached.col !== FB.col)) cached = null;
      const full = sessionStorage.getItem('seochoScore.full') === '1';
      if (full) cached = null;
      SYNC.rev = CACHE.rev = m.data().rev;
      /* 명단·설정: 바뀐 적이 없으면 담아 둔 것을 쓴다 */
      if (cached && cached.rev === m.data().rev) CACHE.blob = cached.blob;
      else {
        const parts = await Promise.all(Array.from({ length: m.data().n }, (_, i) => FB.chunk(i).get()));
        const state = JSON.parse(parts.map(p => p.data().data).join(''));
        state.log = state.log || {};
        for (const [month, n] of Object.entries(m.data().logs || {})) {
          const got = await Promise.all(Array.from({ length: n }, (_, i) => FB.logDoc(month, i).get()));
          JSON.parse(got.map(p => p.data().data).join('')).forEach(x => { state.log[x.id] = x; });
        }
        CACHE.blob = JSON.stringify(state);
      }
      STATE = JSON.parse(CACHE.blob);
      STATE.log = STATE.log || {};
      Object.keys(STATE.log).forEach(id => LEGACY.add(id));
      if (!m.data().split && !window.ME) await splitOldExams();
      if (cached) { CACHE.docs = cached.docs; CACHE.since = cached.since; }
      else await firstDocs(full);
      await listenChanges();
      sessionStorage.removeItem('seochoScore.full');
      if (STATE.db) {
        const exams = Object.values(CACHE.docs).filter(d => d.t === 'scoreExam' && !d.deleted).map(plainExam).sort((a, b) => a.date < b.date ? -1 : 1);
        exams.forEach(e => { SENT[e.id] = copy(e); });
        STATE.db.exams = exams;
        startMsg();
        Object.entries(CACHE.docs).forEach(([id, d]) => { if (d.t === 'scoreTlog') readLog(id, d); else if (d.t === 'scoreMsg') applyMsg(d); });
        MSG_SYNC.prev = msgFields(STATE.db.msg);
      }
      cacheSave();
    }
  } catch (e) {
    if (e && e.code === 'permission-denied') { await cacheClear(); loginNote = '이 계정은 사용할 수 없습니다.'; await FB.auth.signOut(); }
    else gate('<p>저장된 내용을 읽지 못했습니다.</p><button class="primary" onclick="location.reload()">다시 시도</button>');
    return;
  }
  if (!STATE.data && window.ME) { gate('<p>아직 준비 중입니다. 실장에게 알려 주세요.</p>'); return; }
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
        clearTimeout(MSG_SYNC.timer);
        MSG_SYNC.timer = setTimeout(saveMsg, 1000);
        if (!window.ME && blobText() !== lastBlob) schedulePush();
      };
    }
  }
  SYNC.ready = true;
  syncState('☁ 저장됨');
  accountRow();
  /* 문자 바로가기: 주소 끝에 ?tab=msg */
  if (new URLSearchParams(location.search).get('tab') === 'msg') { view.page = 'msg'; render(); }
  if (SYNC.migrate) schedulePush();
  dropOldMessages().then(render).then(bundleIfNeeded).catch(() => {});
}

/* 맨 아래 줄: 로그아웃(같이 쓰는 PC), 선생님은 자료 올리기 없음, 실장은 선생님 로그인 준비 */
function accountRow() {
  const row = document.querySelector('.datarow');
  const file = row.querySelector('[data-datafile]');
  if (window.ME) {
    file.previousSibling.textContent = file.previousSibling.textContent.replace(' · 새 자료 불러오기 ', ' ');
    file.remove();
  }
  const flush = async () => {
    if (examTimer) syncExams();
    if (MSG_SYNC.timer) saveMsg();
    await FB.store.waitForPendingWrites();
    clearTimeout(CACHE.timer);
    await cacheClear();
  };
  const again = document.createElement('button');
  again.textContent = '전체 새로 불러오기';
  again.onclick = async () => { await flush(); sessionStorage.setItem('seochoScore.full', '1'); location.reload(); };
  const out = document.createElement('button');
  out.textContent = window.ME ? window.ME + ' 선생님 로그아웃' : '로그아웃';
  out.onclick = async () => { await flush(); await FB.auth.signOut(); location.reload(); };
  row.append(' · ', again, ' ', out);
  if (!window.ME && FB.col === 'score') {
    const label = document.createElement('label');
    label.innerHTML = ' · 선생님 로그인 준비(선생님코드.csv) <input type="file" accept=".csv">';
    label.querySelector('input').onchange = ev => {
      const f = ev.target.files[0];
      ev.target.value = '';
      if (f) f.text().then(makeAccounts).catch(e => { gate(''); alert('준비하지 못했습니다. ' + (e.code || e.message)); });
    };
    row.append(label);
  }
}

/* 새 자료(명단·업무보고·영상·점수) 불러오기: 입력한 점수와 문자 기록은 그대로 둔다 */
document.addEventListener('change', ev => {
  if (window.ME || !ev.target.matches('[data-datafile]') || !ev.target.files[0]) return;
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
  if (window.ME) return;
  SYNC.pending = true;
  syncState('저장 중…');
  clearTimeout(SYNC.timer);
  SYNC.timer = setTimeout(push, 1200);
}

function cutText(s) {
  const parts = [];
  for (let i = 0; i < s.length;) {
    let e = Math.min(i + CHUNK, s.length);
    const c = s.charCodeAt(e - 1);
    if (e < s.length && c >= 0xD800 && c <= 0xDBFF) e--;
    parts.push(s.slice(i, e));
    i = e;
  }
  return parts;
}

async function push() {
  if (SYNC.busy) { SYNC.timer = setTimeout(push, 1000); return false; }
  SYNC.busy = true;
  SYNC.pending = false;
  const text = blobText();
  const parts = cutText(text);
  const months = [...dirty];
  dirty.clear();
  const logParts = months.map(m => [m, cutText(JSON.stringify(Object.values(STATE.log).filter(x => LEGACY.has(x.id) && monthKey(x) === m)))]);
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
    CACHE.rev = SYNC.rev;
    CACHE.blob = JSON.stringify(Object.assign(JSON.parse(text), { log: Object.fromEntries(Object.entries(STATE.log).filter(([id]) => LEGACY.has(id))) }));
    cacheSave();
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

window.addEventListener('beforeunload', ev => { if (examTimer) syncExams(); if (MSG_SYNC.timer) saveMsg(); if (SYNC.pending || SYNC.busy || writing) { ev.preventDefault(); ev.returnValue = ''; } });
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !FB || !STATE.data || SYNC.pending || SYNC.busy) return;
  const m = await FB.meta.get().catch(() => null);
  if (m && m.exists && m.data().rev > SYNC.rev && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) location.reload();
});

cloudInit();
