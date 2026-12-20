/* 온라인판: Firebase 로그인 + Firestore.
   실장은 구글 계정, 선생님은 이름+코드로 들어온다.
   공개되는 파일에는 코드만 있고, 학생·점수·진도·영상 목록은 로그인한 허용 계정의 저장소에만 있다.
   저장 위치: score/ (보안 규칙을 바꾸기 전에는 예전처럼 banmgmt/). 반관리 문서 meta·chunk_N 은 건드리지 않는다.
     score_meta·score_chunk_N 명단·설정 / score_exam_<번호> 시험 하나씩 / score_bundle·score_bundle_N 지난 시험 묶음
     score_tlog_* 복사한 문자 / score_tmsg_* 반·날짜별 문자 입력 / score_log_* 예전 문자 기록
   읽기 줄이기: 한 번 받은 것은 기기에 담아 두고, 다음부터는 서버 시각(st)이 그 뒤인 문서만 받는다. */
const FB_CDN = 'https://www.gstatic.com/firebasejs/10.12.2/';
const APP_SCRIPTS = ['fonts.js', 'logo.js', 'calc.js', 'report.js', 'card.js', 'plan.js', 'paperq.js', 'schedule.js', 'hist.js', 'mf.js', 'app.js', 'paper.js', 'cho.js', 'mmpl.js', 'msg.js', 'clsview.js', 'att.js', 'rep.js', 'check.js', 'todo.js', 'calboard.js', 'allscore.js', 'compare.js', 'sort.js', 'grow.js', 'export.js', 'naesin.js'];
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
/* 저장은 [저장] 버튼으로 한다. 잊었을 때를 위해 이만큼 쉬면(idle), 계속 치는 중이라도 이만큼마다(max) 자동으로 보낸다 */
const SAVE = { idle: 5 * 60e3, max: 10 * 60e3, msgIdle: 5 * 60e3, msgMax: 10 * 60e3 };
let examSince = 0;
const CLIENT = Math.random().toString(36).slice(2, 8);   // 이 화면의 표시. 내 저장이 담긴 내용인지 알아본다
const FLY = {};             // '시험|학생' → 보내는 중인 점수 칸
let sent = 0;
const QUEUE = {};           // 시험마다 내 저장은 순서대로
const copy = x => JSON.parse(JSON.stringify(x));
const same = (a, b) => canon(a) === canon(b);
const canon = x => Array.isArray(x) ? '[' + x.map(canon).join(',') + ']'
  : x && typeof x === 'object' ? '{' + Object.keys(x).sort().map(k => k + ':' + canon(x[k])).join(',') + '}' : JSON.stringify(x === undefined ? null : x);
/* 시험 문서에서 학생마다 따로 저장하는 칸(미응시 표시·퇴원 표시). 통째로 덮으면 두 사람이 동시에 표시할 때 한쪽이 사라진다. 2026-12-19 */
const EXAM_MAPS = ['na', 'out'];
const plainExam = d => { const e = copy(d); EXAM_MAPS.forEach(k => { if (e[k] && !Object.keys(e[k]).length) delete e[k]; }); delete e.t; delete e.st; delete e.log; delete e.updatedAt; delete e.deleted; delete e.w; e.scores = e.scores || {}; e.extra = e.extra || []; return e; };
const col = () => FB.store.collection(FB.col);
const examDoc = id => col().doc('score_exam_' + id);
const examQuery = () => col().where('t', '==', 'scoreExam');
const stamped = o => Object.assign(o, { st: firebase.firestore.FieldValue.serverTimestamp() });
/* 문자에 직접 넣은 내용(msg)은 따로 저장하므로, 명단 덩어리에는 불러올 때의 값만 둔다 */
const blobText = () => JSON.stringify({ data: STATE.data, db: STATE.db && Object.assign({}, STATE.db, { exams: [] }, STATE.db.msg ? { msg: MSG_SYNC.base || STATE.db.msg } : {}) });

function track(promise) {
  writing++;
  syncState('저장 중…');
  promise.then(() => { if (!--writing) { if (!SYNC.pending) idleState(); pullSoon(); } },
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

const pause = ms => new Promise(ok => setTimeout(ok, ms));
const whenOnline = () => navigator.onLine ? Promise.resolve() : new Promise(ok => window.addEventListener('online', ok, { once: true }));
function inOrder(ref, job) {
  const next = (QUEUE[ref.path] || Promise.resolve()).then(job);
  QUEUE[ref.path] = next.catch(() => {});
  return next;
}
/* 읽고-합치고-쓰기. 다른 사람과 부딪히거나 끊기면 쉬었다가 다시 한다. 남의 점수를 덮는 방식으로는 넘어가지 않는다 */
async function transact(fn) {
  for (let i = 0; ; i++) {
    await whenOnline();
    try { return await FB.store.runTransaction(fn); }
    catch (e) {
      if (i >= 40 || (e && ['permission-denied', 'not-found', 'invalid-argument'].includes(e.code))) throw e;
      await pause(Math.min(300 * (i + 1), 4000) * (0.5 + Math.random()));
    }
  }
}
/* 보내는 칸을 적어 둔다: 내 저장이 담기기 전의 내용이 들어와도 화면의 칸이 지워지지 않게 */
function flying(examId, cells) {
  const n = ++sent;
  cells.forEach(([id, base]) => { const k = examId + '|' + id; FLY[k] = { seq: n, at: Date.now(), base: FLY[k] ? FLY[k].base : base }; });
  return n;
}
const landed = (examId, cells, n) => cells.forEach(([id]) => { const k = examId + '|' + id; if (FLY[k] && FLY[k].seq <= n) delete FLY[k]; });

/* 점수 저장: 저장소의 지금 값을 읽어, 내가 바꾼 칸만 얹어 쓴다 */
function writeScores(ref, examId, change, cells) {
  const n = flying(examId, cells);
  change['w.' + CLIENT] = n;
  return inOrder(ref, () => transact(async tx => {
    const snap = await tx.get(ref), cur = (snap.data() || {}).scores || {};
    const out = Object.assign({}, change), over = [];
    cells.forEach(([id, base, mine]) => {
      if (mine === undefined) return;
      out['scores.' + id] = mergeCells(base, mine, cur[id]);
      (cur[id] || []).forEach((v, i) => {
        const was = (base || [])[i] ?? null, put = mine[i] ?? null;
        if (put !== was && (v ?? null) !== was && (v ?? null) !== put) over.push(`${((STATE.db.students || {})[id] || {}).name || ''}: ${v ?? '빈칸'} → ${put ?? '빈칸'}`);
      });
    });
    tx.update(ref, out);
    return over;
  })).then(over => { if (over && over.length && typeof showClash === 'function') showClash('다른 선생님이 먼저 넣은 값을 내 값으로 바꿔 저장했습니다.\n' + over.join('\n'), true); })
    .catch(e => { landed(examId, cells, n); throw e; });
}

/* 새 시험: 같은 번호의 시험을 다른 사람이 먼저 만들었으면 덮지 않고 점수만 보탠다 */
function createExam(ref, now) {
  const cells = Object.keys(now.scores).map(id => [id, []]);
  const n = flying(now.id, cells);
  const doc = stamped(Object.assign({ t: 'scoreExam', updatedAt: Date.now() }, now, { w: { [CLIENT]: n } }));
  return inOrder(ref, () => transact(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.data().deleted) { tx.set(ref, doc); return; }
    const cur = snap.data().scores || {}, add = stamped({ updatedAt: Date.now(), ['w.' + CLIENT]: n });
    Object.entries(now.scores).forEach(([id, v]) => { add['scores.' + id] = mergeCells([], v, cur[id]); });
    tx.update(ref, add);
  })).catch(e => { landed(now.id, cells, n); throw e; });
}

/* 아직 안 보낸 입력이 있는가 */
function unsaved() {
  if (!STATE.db) return false;
  const msg = STATE.db.msg, prev = MSG_SYNC.prev;
  if (msg && prev && MSG_FIELDS.some(f => !same(msg[f] || {}, prev[f] || {}))) return true;
  return STATE.db.exams.some(e => !SENT[e.id] || !same(plainExam(e), SENT[e.id])) || Object.keys(SENT).length !== STATE.db.exams.length;
}
function idleState() {
  const left = unsaved();
  syncState(left ? '저장하기' : '☁ 저장됨');
}

function queueSave() {
  const now = Date.now();
  clearTimeout(examTimer);
  examSince = examSince || now;
  examTimer = setTimeout(syncExams, Math.max(0, Math.min(SAVE.idle, examSince + SAVE.max - now)));
  clearTimeout(MSG_SYNC.timer);
  MSG_SYNC.since = MSG_SYNC.since || now;
  MSG_SYNC.timer = setTimeout(saveMsg, Math.max(0, Math.min(SAVE.msgIdle, MSG_SYNC.since + SAVE.msgMax - now)));
}

function syncExams() {
  clearTimeout(examTimer);
  examTimer = null;
  examSince = 0;
  const by = (FB.auth.currentUser || {}).email || '';
  const here = new Set();
  STATE.db.exams.forEach(e => {
    here.add(e.id);
    const now = plainExam(e), old = SENT[e.id];
    SENT[e.id] = now;
    if (!old) { track(createExam(examDoc(e.id), now)); return; }
    const change = {}, log = [], cells = [];
    Object.keys(now).forEach(k => { if (k !== 'scores' && !EXAM_MAPS.includes(k) && !same(now[k], old[k])) change[k] = now[k]; });
    EXAM_MAPS.forEach(k => {
      const a = now[k] || {}, b = old[k] || {};
      new Set([...Object.keys(a), ...Object.keys(b)]).forEach(id => {
        if (!same(a[id], b[id])) change[k + '.' + id] = a[id] === undefined ? firebase.firestore.FieldValue.delete() : a[id];
      });
    });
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
    const ref = examDoc(e.id);
    track(cells.length ? writeScores(ref, e.id, change, cells) : inOrder(ref, () => ref.update(change)));
  });
  /* 지운 시험은 표시만 해 둔다(되살릴 수 있게) */
  Object.keys(SENT).forEach(id => {
    if (here.has(id)) return;
    delete SENT[id];
    const ref = examDoc(id);
    track(inOrder(ref, () => ref.update(stamped({ deleted: true, updatedAt: Date.now() }))));
  });
  if (!writing && !SYNC.pending) idleState();
}

/* 다른 사람·다른 기기에서 넣은 시험을 화면에 합친다. 내가 아직 안 보낸 칸은 그대로 둔다. */
function applyExam(d) {
  const id = d.id, list = STATE.db.exams, i = list.findIndex(e => e.id === id);
  if (d.deleted) {
    if (i >= 0 && SENT[id] && !same(plainExam(list[i]), SENT[id]) && typeof showClash === 'function')
      showClash('입력하던 시험이 삭제되었습니다. 방금 친 내용은 저장되지 않았습니다. 실장에게 알려 주세요.', true);
    delete SENT[id];
    if (i < 0) return false;
    list.splice(i, 1);
    return true;
  }
  const remote = plainExam(d), old = SENT[id], seen = (d.w || {})[CLIENT] || 0;
  Object.keys(FLY).forEach(k => { if (k.startsWith(id + '|') && FLY[k].seq <= seen) delete FLY[k]; });
  if (old && same(old, remote)) return false;
  SENT[id] = copy(remote);
  if (i < 0) { list.push(remote); return true; }
  const mine = list[i];
  if (!old) {
    /* 내가 아직 안 보낸 새 시험을 다른 사람이 먼저 만든 경우: 설정은 그쪽, 내가 친 점수는 남긴다 */
    Object.keys(remote).forEach(k => { if (k !== 'scores') mine[k] = EXAM_MAPS.includes(k) ? { ...remote[k], ...mine[k] } : remote[k]; });
    Object.entries(remote.scores).forEach(([sid, v]) => { mine.scores[sid] = mine.scores[sid] ? mergeCells([], mine.scores[sid], v) : v.slice(); });
    return true;
  }
  Object.keys(remote).forEach(k => { if (k !== 'scores' && !EXAM_MAPS.includes(k) && same(mine[k], old[k])) mine[k] = remote[k]; });
  EXAM_MAPS.forEach(k => {
    const a = mine[k] || {}, b = old[k] || {}, c = remote[k] || {}, out = {};
    new Set([...Object.keys(a), ...Object.keys(b), ...Object.keys(c)]).forEach(id => {
      const v = same(a[id], b[id]) ? c[id] : a[id];   // 내가 안 바꾼 학생은 저장소 값, 바꾼 학생은 내 값
      if (v !== undefined) out[id] = v;
    });
    if (Object.keys(out).length) mine[k] = out; else delete mine[k];
  });
  new Set([...Object.keys(remote.scores), ...Object.keys(mine.scores)]).forEach(sid => {
    if (FLY[id + '|' + sid]) {
      /* 보내는 중: 들어온 내용에는 아직 내 저장이 없다. 화면은 그대로, 기준은 내가 마지막에 보낸 값
         (그래야 보내는 사이에 다시 고친 것도 다음 저장에 빠지지 않는다) */
      if (old.scores[sid] === undefined) delete SENT[id].scores[sid]; else SENT[id].scores[sid] = copy(old.scores[sid]);
      return;
    }
    if (!same(mine.scores[sid], old.scores[sid])) {
      /* 아직 안 보낸 칸은 두고, 다른 사람이 넣은 다른 과목 칸은 받아들인다 */
      (mine.scores[sid] || []).forEach((v, n) => {
        const was = (old.scores[sid] || [])[n] ?? null, now = (remote.scores[sid] || [])[n] ?? null;
        if (now !== was && (v ?? null) !== was && now !== (v ?? null) && typeof showClash === 'function')
          showClash(`${((STATE.db.students || {})[sid] || {}).name || ''} ${(mine.subjects[n] || {}).name || ''}: 다른 선생님이 ${now ?? '빈칸'} 으로 저장했습니다. [저장하기]를 누르면 내 값 ${v ?? '빈칸'} 으로 바뀝니다.`, true);
      });
      if (mine.scores[sid] && remote.scores[sid]) mine.scores[sid] = mergeCells(old.scores[sid], mine.scores[sid], remote.scores[sid]);
      return;
    }
    if (remote.scores[sid] === undefined) delete mine.scores[sid]; else mine.scores[sid] = copy(remote.scores[sid]);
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
  else if (view.page === 'msg' && typeof refreshMsg === 'function') refreshMsg(at);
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

/* 바뀐 것만 받기(실시간 연결 없이). 읽기를 아끼려고, 필요한 때에만 '마지막으로 받은 시각 이후에 바뀐 문서'를 한 번 가져온다.
   받는 때: 화면을 다시 볼 때(focus) · 반/시험을 열 때(nav) · 내가 저장한 직후(echo, 내 저장이 담긴 것을 확인) · 사용 중 10분마다(tick) · [새로 받기](manual).
   저장하는 쪽(writeScores 등)은 그대로다: 바뀐 칸만 저장소의 지금 값과 합쳐 쓰므로, 화면이 조금 늦어도 남의 점수를 덮지 않는다. */
const PULL = { busy: false, again: false, last: 0, okAt: 0, fail: 0, timer: null };
const PULL_GAP = { focus: 3 * 60e3, nav: 90e3, tick: 8 * 60e3, manual: 4e3, echo: 0 };
async function pullChanges(why) {
  if (!FB || (why !== 'start' && !SYNC.ready)) return false;
  const now = Date.now();
  if (why !== 'start' && now - PULL.last < (PULL_GAP[why] || 0)) return false;
  if (PULL.busy) { PULL.again = true; return false; }
  PULL.busy = true;
  PULL.last = now;
  let ok = false;
  try {
    const from = firebase.firestore.Timestamp.fromMillis(Math.max(0, CACHE.since - OVERLAP));
    /* 서버 것만 받는다(끊겨 있을 때 빈 사본이 "바뀐 것 없음"으로 보이지 않게) */
    const snap = await col().where('st', '>', from).get({ source: 'server' });
    if (snap.metadata && snap.metadata.fromCache) throw new Error('from cache');
    const fresh = [];
    snap.docs.forEach(x => { if (keepDoc(x.id, x.data())) fresh.push(x.id); });
    if (fresh.length) cacheSave();
    PULL.okAt = Date.now();
    PULL.fail = 0;
    ok = true;
    if (why !== 'start' && SYNC.ready) {
      applyDocs(fresh);
      /* 내 저장이 담겼는지 확인하는 표시가 오래 남아 있으면 정리한다(두 번째 안전장치) */
      if (!writing) Object.keys(FLY).forEach(k => { if (Date.now() - (FLY[k].at || 0) > 120e3) delete FLY[k]; });
    }
  } catch (e) {
    PULL.fail++;
    if (why === 'start') throw e;
  } finally {
    PULL.busy = false;
    /* 내 저장 확인용 받기가 실패하면(끊김 등) 잠시 뒤 다시: '보내는 중' 표시가 오래 남지 않게 */
    if (!ok && why === 'echo' && PULL.fail > 0 && PULL.fail < 8) { clearTimeout(PULL.timer); PULL.timer = setTimeout(() => pullChanges('echo'), Math.min(2000 * PULL.fail, 10000)); }
    if (PULL.again) { PULL.again = false; setTimeout(() => pullChanges('echo'), 300); }
    pullLabel();
  }
  return ok;
}
function pullSoon() {   // 저장이 끝난 직후: 내 저장이 담긴 내용을 받아 '보내는 중' 표시를 정리한다
  clearTimeout(PULL.timer);
  PULL.timer = setTimeout(() => pullChanges('echo'), 1200);
}
function pullLabel() {
  const e = document.getElementById('pulled');
  if (!e) return;
  const t = PULL.okAt ? new Date(PULL.okAt) : null;
  e.textContent = PULL.fail >= 2 ? '⚠ 새 내용을 받지 못했습니다(인터넷 확인)' : t ? `마지막으로 받은 시각 ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}` : '';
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
      const m = dayKey(x);
      (MINE.logs[m] = MINE.logs[m] || {})[x.id] = x;
      months.add(m);
    });
    months.forEach(writeLogDay);
    return Promise.resolve();
  },
  list() { return Object.values(STATE.log); }
};
const dayKey = x => String(x.date || x.at || '').slice(0, 10) || 'etc';
const logDocId = day => `score_tlog_${FB.auth.currentUser.uid}_${day}`;
function writeLogDay(day) {
  track(col().doc(logDocId(day)).set(stamped({ t: 'scoreTlog', data: JSON.stringify(Object.values(MINE.logs[day] || {})) })));
}
function readLog(id, d) {
  const mine = id.startsWith('score_tlog_' + FB.auth.currentUser.uid + '_');
  JSON.parse(d.data).forEach(x => {
    STATE.log[x.id] = x;
    if (mine) { const m = dayKey(x); (MINE.logs[m] = MINE.logs[m] || {})[x.id] = x; }
  });
}

/* ── 문자에 직접 넣은 내용: 반·날짜마다 한 문서. 담임과 심화 선생님이 같이 보고, 바꾼 칸만 쓴다 ── */
const MSG_FIELDS = ['edit', 'note', 'absent', 'video', 'copied', 'exams', 'handName', 'handScore', 'text', 'card', 'form', 'kakao', 'ntc', 'ntcSent', 'sc', 'mk', 'att', 'done', 'board', 'bread', 'care'];
const MSG_SYNC = { base: null, prev: null, timer: null, since: 0 };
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
    msg[f] = msg[f] || {};
    if (prev && !same(msg[f][k], prev[f][k])) {         // 아직 안 보낸 내 입력은 둔다
      if (v !== null && !same(v, prev[f][k]) && !same(v, msg[f][k])) clash(f, v, msg[f][k]);
      return;
    }
    if (v === null) { if (k in msg[f]) { delete msg[f][k]; changed = true; } }
    else {
      const next = f === 'edit' || f === 'form' ? Object.assign({}, msg[f][k], v) : v;
      if (!same(msg[f][k], next)) { msg[f][k] = next; changed = true; }
    }
    if (prev) { if (v === null) delete prev[f][k]; else prev[f][k] = copy(msg[f][k]); }
  }));
  return changed;
}

/* 두 사람이 같은 칸을 같이 쓴 경우: 나중에 저장한 글이 남으므로, 상대 글을 따로 보여 줘 잃지 않게 한다 */
function clash(field, theirs, mine) {
  const words = v => typeof v === 'string' ? v : v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v).filter(([n, x]) => !mine || mine[n] !== x).map(([, x]) => x).filter(x => typeof x === 'string').join('\n') : '';
  const text = words(theirs).trim();
  if (text && ['edit', 'note', 'text', 'handName', 'handScore', 'card', 'form', 'kakao'].includes(field) && typeof showClash === 'function') showClash(text);
}

function saveMsg() {
  clearTimeout(MSG_SYNC.timer);
  MSG_SYNC.timer = null;
  MSG_SYNC.since = 0;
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
  /* 블루매스에서 옮겨 온 기록(gid 'bm:…')은 보관본이라 지우지 않는다(블루매스 사이트는 1월쯤 없어질 예정) */
  if (String(gid || '').startsWith('bm:')) return false;
  const c = Object.values(STATE.db.classes).find(x => x.gid === gid);
  /* PL·단과·개별은 회차가 계속 쌓이므로 지우지 않는다 */
  if (c && typeof msgKind === 'function' && msgKind(c) === 'pl') return false;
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
      if (cls === 'card' || cls === 'keep' || cls === 'att' || cls === 'board' || cls === 'care' || !expired(date, c && c.gid)) continue;   // 성적표 한마디·출석부는 남긴다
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

/* async=false: 동적으로 만든 <script>는 기본이 비동기라 실행 순서가 안 보장되는데, 이걸 끄면
   "받기는 다 같이(병렬), 실행은 넣은 순서대로"가 된다 — 순서를 바꾸지 않고 느린 줄섬 로딩만 없앤다 */
const loadScript = src => new Promise((ok, no) => {
  const s = document.createElement('script');
  s.src = src; s.async = false; s.onload = ok; s.onerror = () => no(new Error('load ' + src));
  document.body.appendChild(s);
});

function gate(html) {
  const g = document.getElementById('gate');
  g.innerHTML = html ? `<div class="gatebox"><h2>CMS 반 관리 프로그램</h2>${html}</div>` : '';
  g.style.display = html ? 'flex' : 'none';
}
const syncState = t => { const e = document.getElementById('sync'); if (e) e.textContent = t; if (typeof saveBadge === 'function') saveBadge(t); };

/* ── 사용량 세기: 이 기기가 오늘 Firebase 를 몇 번 읽고 썼는지(화면 표시용, 저장소에는 쓰지 않는다) ──
   무료 한도는 하루 읽기 5만·쓰기 2만(전체 기기 합). 전체 합계는 Firebase 콘솔 → Firestore → 사용량에서 본다. */
const USE_KEY = 'seochoScore.use';
const USE = {
  load() { try { return JSON.parse(localStorage.getItem(USE_KEY)) || {}; } catch (e) { return {}; } },
  day() { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); },
  add(kind, n) {
    if (!n) return;
    const all = USE.load(), d = USE.day(), row = all[d] || { r: 0, w: 0 };
    row[kind] += n; all[d] = row;
    Object.keys(all).sort().slice(0, -14).forEach(k => delete all[k]);   // 14일만 남긴다
    clearTimeout(USE.t);
    USE.t = setTimeout(() => { try { localStorage.setItem(USE_KEY, JSON.stringify(all)); } catch (e) {} }, 1500);
    USE.mem = all;
  },
  wrap(proto, name, kind, count) {
    if (!proto || !proto[name] || proto[name].__use) return;
    const orig = proto[name];
    proto[name] = function () {
      const out = orig.apply(this, arguments);
      if (count && out && out.then) out.then(r => USE.add(kind, count(r)), () => {});
      else if (!count) USE.add(kind, 1);
      return out;
    };
    proto[name].__use = true;
  },
  start() {
    try {
      const f = firebase.firestore;
      USE.wrap(f.DocumentReference.prototype, 'get', 'r', () => 1);
      USE.wrap(f.Query.prototype, 'get', 'r', r => Math.max(1, (r && r.size) || 0));
      ['set', 'update', 'delete'].forEach(n => USE.wrap(f.DocumentReference.prototype, n, 'w'));
      USE.wrap(f.Transaction.prototype, 'get', 'r', () => 1);
      ['set', 'update', 'delete'].forEach(n => { USE.wrap(f.Transaction.prototype, n, 'w'); USE.wrap(f.WriteBatch.prototype, n, 'w'); });
    } catch (e) { /* 세기 실패는 앱 동작과 무관 */ }
  },
  html() {
    /* 화면에는 숨겨 둔다(세기만 한다). 볼 때: 주소창 F12 콘솔에 localStorage.setItem('seochoScore.showUse','1') 후 새로고침 */
    if (localStorage.getItem('seochoScore.showUse') !== '1') return '';
    const all = USE.mem || USE.load(), days = Object.keys(all).sort().reverse();
    if (!days.length) return '';
    const row = d => `<tr><td>${d}</td><td>${all[d].r.toLocaleString()}</td><td>${all[d].w.toLocaleString()}</td></tr>`;
    return `<details class="fold"><summary>📊 Firebase 사용량 <small>이 기기 기준 · 오늘 읽기 ${(all[USE.day()] || { r: 0 }).r.toLocaleString()} · 쓰기 ${(all[USE.day()] || { w: 0 }).w.toLocaleString()}</small></summary>
      <table class="list"><tr><th>날짜</th><th>읽기</th><th>쓰기</th></tr>${days.map(row).join('')}</table>
      <p class="hint">무료 한도는 하루 읽기 5만·쓰기 2만(모든 기기 합계)입니다. 전체 합계는 Firebase 콘솔 → Firestore → 사용량에서 확인하세요. 이 표는 이 컴퓨터에서 쓴 양만 셉니다.</p></details>`;
  }
};
window.usageHtml = () => USE.html();
async function cloudInit() {
  gate('<p class="hint">불러오는 중…</p>');
  try {
    if (!window.firebase) await Promise.all(['firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-firestore-compat.js'].map(f => loadScript(FB_CDN + f)));
    firebase.initializeApp(FIREBASE_CONFIG);
    const store = firebase.firestore();
    USE.start();
    FB = { auth: firebase.auth(), store, col: 'banmgmt', get meta() { return col().doc('score_meta'); }, chunk: i => col().doc('score_chunk_' + i),
      logDoc: (month, i) => col().doc(`score_log_${month}_${i}`) };
    FB.auth.onAuthStateChanged(u => { if (u) cloudStart(); else cloudLogin(); });
  } catch (e) {
    gate('<p>클라우드에 연결하지 못했습니다. 인터넷을 확인해 주세요.</p><button class="primary" onclick="location.reload()">다시 시도</button>');
  }
}

let loginNote = sessionStorage.getItem('seochoScore.out') || '';   // 로그아웃 직후 다시 그려져도 안내가 남게
sessionStorage.removeItem('seochoScore.out');
const KEPT = 'seochoScore.kept';   // 이 컴퓨터에만 저장하는 이름·코드 (선생님이 체크했을 때만, 2026-12-16)
function cloudLogin(msg = loginNote) {
  loginNote = '';
  gate(`<form id="tlogin" class="login"><p class="hint">선생님 이름과 받은 코드를 넣어 주세요.</p>
    <input id="lname" placeholder="이름" autocomplete="username" required>
    <input id="lcode" type="password" placeholder="코드" autocomplete="current-password" required>
    <label class="hint"><input type="checkbox" id="lkeep"> 이 컴퓨터에 이름·코드 저장 (본인 컴퓨터만)</label>
    <button class="primary">로그인</button></form>
    ${msg ? `<p class="hint warnline">${msg}</p>` : ''}<p class="hint"><button id="signin">실장 · Google 로그인</button></p>`);
  document.getElementById('signin').onclick = () => (localStorage.setItem(USED, Date.now()), FB.auth.signInWithPopup(new firebase.auth.GoogleAuthProvider())
    .catch(e => cloudLogin('로그인하지 못했습니다 (' + (e.code || '') + ')')));
  const keep = document.getElementById('lkeep');
  try {
    const saved = JSON.parse(localStorage.getItem(KEPT) || 'null');
    if (saved) { document.getElementById('lname').value = saved.name; document.getElementById('lcode').value = saved.code; keep.checked = true; }
  } catch (e) { localStorage.removeItem(KEPT); }
  keep.onchange = () => { if (!keep.checked) localStorage.removeItem(KEPT); };   // 체크를 끄면 바로 지운다
  document.getElementById('tlogin').onsubmit = async ev => {
    ev.preventDefault();
    localStorage.setItem(USED, Date.now());
    localStorage.removeItem(AWAY);
    const name = document.getElementById('lname').value.replace(/\s/g, ''), code = document.getElementById('lcode').value.trim().toLowerCase();
    const want = keep.checked;
    try {
      await FB.auth.signInWithEmailAndPassword(await teacherLoginId(name, code), code);
      if (want) localStorage.setItem(KEPT, JSON.stringify({ name, code })); else localStorage.removeItem(KEPT);
    }
    catch (e) { cloudLogin(e.code === 'auth/too-many-requests' ? '여러 번 틀렸습니다. 잠시 뒤 다시 해 주세요.' : '이름이나 코드가 맞지 않습니다.'); }
  };
}

const isTeacherUser = u => !!u && (u.providerData || []).some(p => p.providerId === 'password');

async function cloudStart() {
  try {
    const user = FB.auth.currentUser;
    if (!(user && !isTeacherUser(user)) && lastUsed() && Date.now() - lastUsed() > IDLE_OUT) {
      localStorage.removeItem(USED);
      await cacheClear();
      loginNote = '20분 넘게 사용이 없어 로그아웃했습니다. 다시 로그인해 주세요.';
      await FB.auth.signOut();
      return;
    }
    used();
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
      await pullChanges('start');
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
  window.ROSTER = d.roster; window.AUTO = d.auto; window.OLD = d.old; window.VIDEOS = d.videos; window.LESSONS = d.lessons; window.REPORTED = d.reported || null; window.PAPERS = d.papers || []; window.CHO = d.cho || []; window.PLAN = d.plan || null; window.HIST = d.hist || null; window.TIMETABLE = d.tt || null; window.NAESIN = d.naesin || null; window.CAL = d.cal || []; window.WEAK = d.weak || null; window.PAST = d.past || null;
  /* 받기는 한꺼번에(병렬), 실행 확인만 순서대로 기다린다 — 23개 파일을 하나씩 줄서서 받던 것을 없애 첫 화면을 더 빨리 띄운다 */
  const appScriptLoads = APP_SCRIPTS.map(f => loadScript(f + '?v=' + BUILD_ID));
  for (let si = 0; si < APP_SCRIPTS.length; si++) {
    const f = APP_SCRIPTS[si];
    await appScriptLoads[si];
    if (f === 'calc.js') {
      Store.load = () => STATE.db;
      Store.save = db => {
        STATE.db = db;
        queueSave();
        if (SYNC.ready && !writing && !SYNC.pending) idleState();
        if (!window.ME && blobText() !== lastBlob) schedulePush();
      };
    }
  }
  SYNC.ready = true;
  syncState('☁ 저장됨');
  if (window.naRestore) naRestore();
  accountRow();
  watchIdle();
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
    flushNow();
    if (writing && !navigator.onLine) { alert('인터넷이 끊겨 아직 저장되지 않은 내용이 있습니다. 연결된 뒤에 다시 눌러 주세요.'); return false; }
    while (writing) await pause(200);
    await FB.store.waitForPendingWrites();
    clearTimeout(CACHE.timer);
    await cacheClear();
    return true;
  };
  const again = document.createElement('button');
  again.textContent = '전체 새로 불러오기';
  again.onclick = async () => { if (!await flush()) return; sessionStorage.setItem('seochoScore.full', '1'); location.reload(); };
  const out = document.createElement('button');
  out.textContent = window.ME ? window.ME + ' 선생님 로그아웃' : '로그아웃';
  out.onclick = async () => { if (!await flush()) return; localStorage.removeItem(USED); localStorage.removeItem(AWAY); await FB.auth.signOut(); location.reload(); };
  const pull = document.createElement('button');
  pull.textContent = '🔄 새로 받기';
  pull.title = '다른 선생님이 저장한 내용을 지금 받습니다';
  pull.onclick = async () => { pull.disabled = true; await pullChanges('manual'); pullLabel(); setTimeout(() => { pull.disabled = false; }, 2000); };
  const pulled = document.createElement('small');
  pulled.id = 'pulled';
  row.append(' · ', pull, ' ', pulled, ' · ', again, ' ', out);
  pullLabel();
  if (!window.ME) row.append(' ', awayButton());
  if (!window.ME && FB.col === 'score') {
    const label = document.createElement('label');
    label.innerHTML = '선생님 로그인 준비(선생님코드.csv) <input type="file" accept=".csv">';
    label.querySelector('input').onchange = ev => {
      const f = ev.target.files[0];
      ev.target.value = '';
      if (f) f.text().then(makeAccounts).catch(e => { gate(''); alert('준비하지 못했습니다. ' + (e.code || e.message)); });
    };
    /* 어쩌다 한 번 쓰는 것이라 접어 둔다 */
    const fold = document.createElement('details');
    fold.style.cssText = 'display:inline-block;margin-left:8px;vertical-align:top';
    fold.innerHTML = '<summary style="cursor:pointer">⚙ 계정</summary>';
    fold.append(label);
    row.append(fold);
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
    if (window.naSaved) naSaved(text);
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

/* 기다리던 것을 지금 보낸다(창 닫기·다른 앱으로 넘어가기) */
function flushNow() {
  if (examTimer) syncExams();
  if (MSG_SYNC.timer) saveMsg();
}
/* [저장하기]를 누르면, 그리고 다른 화면으로 가거나 문자를 복사하면 바로 보낸다 */
document.addEventListener('click', ev => {
  const t = ev.target;
  if (!t || !t.closest) return;
  if (t.id === 'badge' || t.id === 'sync' || t.closest('[data-page], [data-back], [data-cls], [data-m="copy"]')) setTimeout(flushNow, 300);
});
/* 20분 동안 아무 동작이 없으면: 안 보낸 것을 저장하고 로그아웃 (같이 쓰는 PC) */
const IDLE_OUT = 20 * 60e3, IDLE_WARN = 3 * 60e3, USED = 'seochoScore.used';
const lastUsed = () => +localStorage.getItem(USED) || 0;
/* 외출 모드(실장 로그인만): 실장이 켜면 이 기기에서 오늘 밤 11시까지 자동 로그아웃을 쉰다. 11시에 저절로 원래대로 */
const AWAY = 'seochoScore.away';
const away = () => Date.now() < (+localStorage.getItem(AWAY) || 0);
function awayButton() {
  const b = document.createElement('button');
  const label = () => { b.textContent = away() ? '🚶 외출 모드 켜짐 (밤 11시까지) · 끄기' : '🚶 외출 모드'; };
  b.onclick = () => {
    if (away()) localStorage.removeItem(AWAY);
    else {
      const end = new Date();
      end.setHours(23, 0, 0, 0);
      if (Date.now() >= end) return alert('밤 11시가 지나 오늘은 켤 수 없습니다.');
      if (!confirm('외출 모드를 켤까요?\n\n오늘 밤 11시까지 이 컴퓨터에서 자동 로그아웃이 꺼집니다.\n그동안 이 컴퓨터를 쓰는 사람은 학생 자료를 볼 수 있습니다.')) return;
      localStorage.setItem(AWAY, +end);
    }
    used();
    label();
  };
  label();
  setInterval(label, 30e3);
  return b;
}
function used() { if (Date.now() - lastUsed() > 5000) localStorage.setItem(USED, Date.now()); }
async function idleLogout() {
  flushNow();
  /* 저장이 끝날 때까지 잠깐 기다린다(끊겨 있으면 15초만) */
  for (let i = 0; i < 75 && writing; i++) await pause(200);
  await Promise.race([FB.store.waitForPendingWrites(), pause(3000)]);
  clearTimeout(CACHE.timer);
  await cacheClear();
  sessionStorage.setItem('seochoScore.out', writing ? '20분 동안 사용이 없어 로그아웃했습니다. 인터넷이 끊겨 마지막 입력은 저장되지 않았을 수 있습니다.' : '20분 동안 사용이 없어 로그아웃했습니다. 입력한 내용은 저장했습니다.');
  localStorage.removeItem(USED);
  await FB.auth.signOut();
  writing = 0; SYNC.pending = false;
  location.reload();
}
/* 로그아웃 3분 전부터: 가운데 알림과 남은 시간. 아무 곳이나 누르면 다시 20분 */
let plainTitle = '';
function idleWarn(left) {
  let box = document.getElementById('idlewarn');
  if (left === null) {
    if (box) { box.remove(); document.title = plainTitle; }
    return;
  }
  if (!box) {
    plainTitle = document.title;
    box = document.createElement('div');
    box.id = 'idlewarn';
    box.innerHTML = '<div><h2>⏰ 곧 자동 로그아웃됩니다</h2><p><b></b> 남았습니다</p><button class="primary">계속 사용하기</button><p class="hint">상담 중이면 눌러 주세요.</p></div>';
    box.onclick = () => { localStorage.setItem(USED, Date.now()); idleWarn(null); };
    document.body.appendChild(box);
  }
  const s = Math.ceil(left / 1000);
  box.querySelector('b').textContent = `${Math.floor(s / 60)}분 ${String(s % 60).padStart(2, '0')}초`;
  document.title = s % 2 ? '⏰ 눌러 주세요' : plainTitle;
}

function watchIdle() {
  used();
  ['pointerdown', 'keydown', 'input', 'wheel', 'touchstart'].forEach(n => document.addEventListener(n, used, { passive: true, capture: true }));
  let leaving = false;
  const check = () => {
    if (leaving) return;
    if (!window.ME) return idleWarn(null);   // 실장(Google) 로그인은 자동 로그아웃 없음 (2026-12-15 실장 요청, 선생님은 그대로 20분)
    const quiet = Date.now() - lastUsed();
    if (quiet > IDLE_OUT) { leaving = true; idleWarn(null); idleLogout(); }
    else idleWarn(quiet > IDLE_OUT - IDLE_WARN ? IDLE_OUT - quiet : null);
  };
  setInterval(check, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
}

window.addEventListener('beforeunload', ev => { flushNow(); if (SYNC.pending || SYNC.busy || writing) { ev.preventDefault(); ev.returnValue = ''; } });
const OPENED = Date.now();
let checked = Date.now();
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) return;
  if (!FB || !STATE.data || SYNC.pending || SYNC.busy) return;
  const idle = !writing && !unsaved() && !/INPUT|TEXTAREA/.test(document.activeElement.tagName);
  if (idle && Date.now() - OPENED > 12 * 3600e3) { location.reload(); return; }   // 오래 켜 둔 화면: 새 버전·오늘 날짜로
  if (Date.now() - checked < 10 * 60e3) return;
  checked = Date.now();
  const m = await FB.meta.get().catch(() => null);
  if (m && m.exists && m.data().rev > SYNC.rev && idle) location.reload();
});

/* ── 바뀐 것 받기 시점 ── */
document.addEventListener('click', ev => {
  const t = ev.target;
  if (t && t.closest && t.closest('[data-page], [data-cls], [data-exam], [data-quarter], [data-back], [data-term], [data-tab]')) setTimeout(() => pullChanges('nav'), 500);
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) pullChanges('focus'); });
window.addEventListener('focus', () => pullChanges('focus'));
window.addEventListener('online', () => { PULL.last = 0; pullChanges('echo'); });
setInterval(() => { if (!document.hidden && Date.now() - lastUsed() < 5 * 60e3) pullChanges('tick'); }, 10 * 60e3);
cloudInit();
