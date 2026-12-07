/* 온라인판: 반관리와 같은 방식(구글 로그인 + Firestore).
   공개되는 파일에는 코드만 있고, 학생·점수·진도·영상 목록은 로그인한 허용 계정의 저장소에만 있다.
   저장 위치: banmgmt/score_meta, score_chunk_N, 문자 기록은 달별 score_log_YYYY-MM_N (반관리 문서 meta·chunk_N 은 건드리지 않는다) */
const FB_CDN = 'https://www.gstatic.com/firebasejs/10.12.2/';
const APP_SCRIPTS = ['logo.js', 'calc.js', 'report.js', 'app.js', 'msg.js', 'export.js'];
const CHUNK = 200000;
const SYNC = { rev: 0, pending: false, busy: false, timer: null };
let FB = null;
let STATE = { data: null, db: null, log: {} };
/* 문자 기록은 계속 쌓이므로 달별 문서에 나눠 두고, 바뀐 달만 다시 저장한다 */
const dirty = new Set();
const monthKey = x => String(x.date || x.at || '').slice(0, 7) || 'etc';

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
const syncState = t => { const e = document.getElementById('sync'); if (e) e.textContent = t; };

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
  const d = STATE.data;
  document.getElementById('made').textContent = d.made || '';
  window.ROSTER = d.roster; window.AUTO = d.auto; window.OLD = d.old; window.VIDEOS = d.videos; window.LESSONS = d.lessons;
  for (const f of APP_SCRIPTS) {
    await loadScript(f + '?v=' + BUILD_ID);
    if (f === 'calc.js') {
      Store.load = () => STATE.db;
      Store.save = db => { STATE.db = db; schedulePush(); };
    }
  }
  syncState('☁ 저장됨');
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
  const parts = cut(JSON.stringify({ data: STATE.data, db: STATE.db }));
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
      tx.set(FB.meta, { rev: cur + 1, n: parts.length, logs, updatedAt: Date.now() });
      return cur + 1;
    });
    if (!SYNC.pending) syncState('☁ 저장됨');
    return true;
  } catch (e) {
    months.forEach(m => dirty.add(m));
    if (e && e.conflict) {
      alert('다른 기기에서 먼저 고친 내용이 있습니다. 새로 불러옵니다. 방금 입력한 것은 다시 입력해 주세요.');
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

window.addEventListener('beforeunload', ev => { if (SYNC.pending || SYNC.busy) { ev.preventDefault(); ev.returnValue = ''; } });
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !FB || !STATE.data || SYNC.pending || SYNC.busy) return;
  const m = await FB.meta.get().catch(() => null);
  if (m && m.exists && m.data().rev > SYNC.rev && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) location.reload();
});

cloudInit();
