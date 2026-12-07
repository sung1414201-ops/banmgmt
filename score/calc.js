/* 저장·명단 병합·계산. 화면과 분리해 두어, 나중에 온라인 공유로 바꿀 때 Store 만 갈아 끼우면 된다. */
const Store = {
  KEY: 'seochoScore.v1',
  load() {
    try { return JSON.parse(localStorage.getItem(this.KEY)) || null; } catch (e) { return null; }
  },
  save(db) { localStorage.setItem(this.KEY, JSON.stringify(db)); }
};

const KINDS = {
  nm:   { label: '누적모의고사', by: 'class' },
  hl:   { label: '학력평가', by: 'class' },
  bg:   { label: '분기고사', by: 'class' },
  cho:  { label: '초등모의고사', by: 'grade', grades: [1, 2, 3, 4, 5, 6] },
  jung: { label: '중등모의고사', by: 'grade', grades: [7, 8, 9] }
};

const emptyDB = () => ({ students: {}, classes: {}, exams: [], rosterAt: '', applied: [], backupAt: '', seq: 1 });

const gradeLabel = g => !g ? '' : g <= 6 ? '초' + g : g <= 9 ? '중' + (g - 6) : '고' + (g - 9);

function parseKey(key) {
  const m = key.match(/^(.*?)-?(\d{1,2})(세)?$/);
  if (!m) return { name: key, grade: 0 };
  return { name: m[1], grade: m[3] ? 0 : +m[2] };
}

function addStudent(db, key, manual) {
  const found = Object.values(db.students).find(s => s.key === key);
  if (found) return found;
  const p = parseKey(key);
  const s = { id: 's' + (db.seq++), key, name: p.name, grade: p.grade, status: '재원', manual: !!manual, classes: [], past: [] };
  db.students[s.id] = s;
  return s;
}

/* 반 이름은 달(분기)마다 바뀌므로, 기록은 '학생 묶음 번호(gid)'를 따라간다.
   새 명단의 반마다 학생이 가장 많이 겹치는 지난 반의 번호를 물려받는다. */
const special = name => /PL|단과/.test(name);

function ensureGroups(db) {
  db.moves = db.moves || [];
  Object.values(db.classes).forEach(c => { if (!c.gid) c.gid = 'g' + (db.seq++); });
  db.exams.forEach(e => { if (e.cls && !e.gid && db.classes[e.cls]) e.gid = db.classes[e.cls].gid; });
}

function inheritGroups(db, before, rosterClasses, idsOf) {
  const pairs = [];
  rosterClasses.forEach(c => {
    const mine = idsOf(c);
    before.forEach(o => {
      if (o.block !== c.block || special(o.name) !== special(c.name)) return;
      const n = mine.filter(id => o.ids.has(id)).length;
      if (!n || n * 2 < Math.min(mine.length, o.ids.size)) return;
      pairs.push({ c, o, n, same: (o.key === c.key ? 4 : 0) + (o.name === c.name ? 2 : 0) + (o.teacher === c.teacher ? 1 : 0) });
    });
  });
  pairs.sort((a, b) => b.n - a.n || b.same - a.same);
  const from = {}, taken = new Set();
  pairs.forEach(p => { if (!from[p.c.key] && !taken.has(p.o.gid)) { from[p.c.key] = p.o; taken.add(p.o.gid); } });
  return from;
}

/* 개강명단 반영: 새 학생은 추가, 빠진 학생은 지우지 않고 '명단에 없음' 표시. 반 이동은 db.moves 에 남긴다. */
/* 넣지 않기로 한 담임의 반을 지운다. 그 반에만 있고 점수가 없는 학생도 함께 지운다. */
function dropTeachers(db, names) {
  const gone = new Set(Object.values(db.classes).filter(c => (names || []).includes(c.teacher)).map(c => c.key));
  if (!gone.size) return;
  const hasScore = id => db.exams.some(e => e.scores[id]);
  Object.values(db.students).forEach(s => {
    const mine = [...s.classes, ...s.past];
    if (!mine.some(k => gone.has(k))) return;
    s.classes = s.classes.filter(k => !gone.has(k));
    s.past = s.past.filter(k => !gone.has(k));
    if (!s.classes.length && !s.past.length && !hasScore(s.id)) delete db.students[s.id];
  });
  gone.forEach(k => delete db.classes[k]);
  const there = x => db.students[x.id || x];
  (db.moves || []).forEach(m => { m.moved = m.moved.filter(there); m.left = m.left.filter(there); m.added = m.added.filter(there); });
}

function mergeRoster(db, roster) {
  ensureGroups(db);
  if (!roster || !roster.readAt || roster.readAt <= db.rosterAt) return null;
  const present = new Set(roster.classes.flatMap(c => c.members));
  const byKey = {};
  Object.values(db.students).forEach(s => { byKey[s.key] = s; });
  const first = !db.rosterAt;
  const before = Object.values(db.classes).filter(c => c.active).map(c => ({ ...c,
    ids: new Set(Object.values(db.students).filter(s => s.status === '재원' && s.classes.includes(c.key)).map(s => s.id)) }));
  const oldClasses = {};
  Object.values(db.students).forEach(s => { oldClasses[s.id] = s.status === '재원' ? [...s.classes] : []; });
  const oldInfo = {};
  Object.values(db.classes).forEach(c => { oldInfo[c.key] = { ...c }; });

  const now = {}, newIds = [];
  present.forEach(key => {
    let s = byKey[key];
    if (!s) {
      const p = parseKey(key);
      /* 해가 바뀌어 학년 숫자만 +1 된 학생은 같은 학생으로 잇는다(후보가 하나일 때만). */
      const old = Object.values(db.students).filter(x => x.name === p.name && x.grade === p.grade - 1 && !present.has(x.key));
      if (p.grade && old.length === 1) { s = old[0]; s.key = key; s.grade = p.grade; }
      else { s = addStudent(db, key); newIds.push(s.id); }
    }
    now[key] = s;
  });

  const from = inheritGroups(db, before, roster.classes, c => c.members.map(m => now[m].id));
  const classesOf = {};
  Object.values(db.classes).forEach(c => { c.active = false; });
  roster.classes.forEach(c => {
    const gid = from[c.key] ? from[c.key].gid : 'g' + (db.seq++);
    db.classes[c.key] = { key: c.key, block: c.block, name: c.name, no: c.no, teacher: c.teacher, active: true, gid };
    c.members.forEach(m => { (classesOf[now[m].id] = classesOf[now[m].id] || []).push(c.key); });
  });

  let gone = 0;
  const heir = {};
  Object.values(db.classes).forEach(c => { if (c.active) heir[c.gid] = c.key; });
  Object.values(db.students).forEach(s => {
    const cur = classesOf[s.id] || [];
    s.past = [...new Set([...s.past, ...s.classes.filter(k => !cur.includes(k))])].filter(k => !cur.includes(k));
    if (cur.length) { s.classes = cur; s.status = '재원'; s.manual = false; }
    else if (s.manual) {
      /* 직접 추가한 학생은 반을 따라 옮긴다 */
      s.classes = [...new Set(s.classes.map(k => (oldInfo[k] && heir[oldInfo[k].gid]) || k))];
    } else {
      if (s.status === '재원') gone++;
      s.classes = []; s.status = '명단에 없음';
    }
  });

  let result = null;
  if (!first) {
    const renamed = roster.classes.filter(c => from[c.key] && (from[c.key].name !== c.name || from[c.key].teacher !== c.teacher))
      .map(c => ({ from: from[c.key].name + ' · ' + from[c.key].teacher, to: c.name + ' · ' + c.teacher, n: c.members.length }));
    const label = (k, info) => (info[k] || {}).name || '';
    const moved = [], left = [];
    Object.values(db.students).forEach(s => {
      const was = oldClasses[s.id] || [];
      if (!was.length) return;
      if (s.status !== '재원') { left.push({ id: s.id, from: was.map(k => label(k, oldInfo)).join(', ') }); return; }
      /* 반 이름만 바뀐 것(같은 묶음)은 이동으로 치지 않는다 */
      const a = new Set(was.map(k => (oldInfo[k] || {}).gid)), b = new Set(s.classes.map(k => db.classes[k].gid));
      const out = was.filter(k => !b.has((oldInfo[k] || {}).gid)), into = s.classes.filter(k => !a.has(db.classes[k].gid));
      if (out.length || into.length) moved.push({ id: s.id, from: out.map(k => label(k, oldInfo)).join(', '), to: into.map(k => label(k, db.classes)).join(', ') });
    });
    result = { at: roster.readAt.slice(0, 10), tab: roster.tab, renamed, moved, added: newIds, left };
    if (renamed.length || moved.length || newIds.length || left.length) db.moves.push(result);
  }
  db.rosterAt = roster.readAt;
  return { added: newIds.length, gone, tab: roster.tab, renamed: result ? result.renamed.length : 0, moved: result ? result.moved.length : 0 };
}

/* 자동기록.js (매쏠로지 점수) 반영. 손으로 넣은 점수는 덮지 않는다. */
function applyAuto(db, list) {
  const out = { applied: 0, skipped: [] };
  (list || []).forEach(r => {
    if (db.applied.includes(r.id)) return;
    if (!db.classes[r.cls]) { out.skipped.push(r.id + ': 반을 찾지 못함'); return; }
    let e = db.exams.find(x => x.kind === 'nm' && x.cls === r.cls && x.date === r.date);
    if (!e) {
      e = newExam(db, 'nm', { cls: r.cls, date: r.date });
      e.subjects = r.subjects;
    }
    Object.entries(r.scores).forEach(([key, vals]) => {
      const s = Object.values(db.students).find(x => x.key === key);
      if (!s) { out.skipped.push(r.id + ': 명단에 없는 학생 ' + key); return; }
      const cur = e.scores[s.id] || [];
      e.scores[s.id] = e.subjects.map((sub, i) => cur[i] != null ? cur[i] : (vals[i] != null ? vals[i] : null));
    });
    db.applied.push(r.id);
    out.applied++;
  });
  return out;
}

/* 지난기록.js (예전 엑셀 성적) 반영. 이름으로 맞추며, 손으로 넣은 점수는 덮지 않는다. */
function applyOld(db, list) {
  const out = { applied: 0, skipped: [] };
  const plain = n => n.replace(/[A-Za-z]$/, '').trim();
  (list || []).forEach(r => {
    if (db.applied.includes(r.id)) return;
    const all = Object.values(db.students);
    const names = new Set(r.rows.map(p => plain(p.name)));
    let cls = null;
    if (r.kind !== 'cho') {
      /* 지금 반 가운데 이름이 가장 많이 겹치는 반(담임이 같으면 우선) */
      const found = Object.values(db.classes).filter(c => c.active && !special(c.name) && !/^\d부/.test(c.name)).map(c => {
        const mine = all.filter(s => s.status === '재원' && s.classes.includes(c.key));
        return { c, n: mine.filter(s => names.has(plain(s.name))).length, t: c.teacher === r.teacher ? 1 : 0 };
      }).filter(x => x.n).sort((a, b) => b.n - a.n || b.t - a.t)[0];
      if (!found || (found.n * 3 < names.size && !(found.t && found.n >= 3))) { out.skipped.push(r.file + ': 지금 반을 찾지 못함'); return; }
      cls = found.c.key;
    }
    const e = newExam(db, r.kind, { cls, date: r.date, grade: r.grade });
    e.subjects = r.subjects;
    const used = new Set();
    r.rows.forEach(p => {
      const same = all.filter(s => !used.has(s.id) && plain(s.name) === plain(p.name));
      let s = (cls && same.find(x => x.classes.includes(cls)))
        || same.find(x => x.name === p.name && x.grade === r.grade)
        || (same.length === 1 && (!r.grade || same[0].grade === r.grade) ? same[0] : null);
      if (!s) {
        s = addStudent(db, p.name + (r.grade ? '-' + r.grade : '-예전' + db.seq));
        if (s.classes.length === 0) { s.name = p.name; s.status = '명단에 없음'; }
      }
      used.add(s.id);
      e.scores[s.id] = p.scores;
    });
    db.applied.push(r.id);
    out.applied++;
  });
  return out;
}

const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };

function newExam(db, kind, init) {
  const date = init.date || today();
  const gid = init.cls ? db.classes[init.cls].gid : null;
  const prev = db.exams.filter(x => x.kind === kind && (!init.cls || x.gid === gid)).sort((a, b) => a.date < b.date ? 1 : -1)[0];
  const subjects = prev ? prev.subjects.map(s => ({ name: s.name, range: '', max: s.max }))
    : kind === 'cho' ? [{ name: '교과', range: '', max: 100 }, { name: '경시', range: '', max: 50 }]
    : kind === 'jung' ? [{ name: '1회', range: '', max: 100 }, { name: '2회', range: '', max: 100 }]
    : [{ name: '기본', range: '', max: 100 }, { name: '심화', range: '', max: 100 }];
  const e = {
    id: 'e' + (db.seq++), kind, date, cls: init.cls || null, gid, grade: init.grade || 0,
    subjects, notice: null, scores: {}, extra: []
  };
  db.exams.push(e);
  return e;
}

const yearOf = e => +e.date.slice(0, 4);
const monthOf = e => +e.date.slice(5, 7);
/* 누적모의고사는 두 달(1~2월, 3~4월 …) 단위로 누적한다. */
const termOf = e => yearOf(e) + '-' + Math.floor((monthOf(e) - 1) / 2);
const termLabel = e => { const t = Math.floor((monthOf(e) - 1) / 2) * 2 + 1; return yearOf(e) + '년 ' + t + '~' + (t + 1) + '월'; };

function termRounds(db, e) {
  return db.exams.filter(x => x.kind === 'nm' && x.gid === e.gid && termOf(x) === termOf(e))
    .sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
}

const nums = a => a.filter(v => v != null && v !== '');
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const rankIn = (v, all) => v == null ? null : 1 + all.filter(x => x > v + 1e-9).length;

/* 반 화면에 보일 시험: 같은 학생 묶음의 것(예전 반 이름 포함). 묶음이 없어진 시험은 그 반 이름 아래에. */
const examInClass = (db, e, key) => !!e.cls && (e.gid === db.classes[key].gid
  || (e.cls === key && !Object.values(db.classes).some(c => c.active && c.gid === e.gid)));

/* 이 시험에 보여 줄 학생: 현재 반(학년) 학생 + 점수가 있는 학생 + 직접 추가한 학생 */
function roomOf(db, e) {
  const ids = new Set([...e.extra, ...Object.keys(e.scores).filter(id => nums(e.scores[id]).length)]);
  Object.values(db.students).forEach(s => {
    if (s.status !== '재원') return;
    if (e.cls ? s.classes.some(k => db.classes[k] && db.classes[k].gid === e.gid) : s.grade === e.grade) ids.add(s.id);
  });
  return [...ids].map(id => db.students[id]).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
}

/* 과목 만점이 서로 다르면(교과 100·경시 50) 평균 대신 총점으로 석차를 낸다. */
function stats(e) {
  const useSum = new Set(e.subjects.map(s => s.max)).size > 1;
  const subs = e.subjects.map((_, i) => {
    const all = nums(Object.values(e.scores).map(v => v[i]));
    return { all, avg: mean(all), max: all.length ? Math.max(...all) : null, n: all.length };
  });
  const overall = {};
  Object.entries(e.scores).forEach(([id, v]) => {
    const mine = nums(e.subjects.map((_, i) => v[i]));
    if (!mine.length) return;
    /* 총점 석차는 모든 과목을 본 학생끼리만 */
    if (useSum && mine.length < e.subjects.length) return;
    overall[id] = useSum ? mine.reduce((a, b) => a + b, 0) : mean(mine);
  });
  const allO = Object.values(overall);
  const of = id => {
    const v = e.scores[id] || [];
    return {
      has: nums(v).length > 0,
      sub: subs.map((s, i) => {
        const x = v[i] == null ? null : v[i];
        const r = rankIn(x, s.all);
        return { score: x, rank: r, pct: r ? r / s.n * 100 : null, avg: s.avg, max: s.max, n: s.n };
      }),
      value: overall[id] != null ? overall[id] : null,
      rank: overall[id] != null ? rankIn(overall[id], allO) : null,
      n: allO.length
    };
  };
  return { useSum, subs, of };
}

/* 누적: 이 회차까지 모든 점수의 평균과 석차 */
function cumulative(db, e) {
  const rounds = termRounds(db, e);
  const upto = rounds.slice(0, rounds.findIndex(r => r.id === e.id) + 1);
  const avg = {};
  const ids = new Set(upto.flatMap(r => Object.keys(r.scores)));
  ids.forEach(id => {
    const all = nums(upto.flatMap(r => r.scores[id] || []));
    if (all.length) avg[id] = mean(all);
  });
  const vals = Object.values(avg);
  return { rounds: upto, of: id => ({ avg: avg[id] != null ? avg[id] : null, rank: avg[id] != null ? rankIn(avg[id], vals) : null, n: vals.length }) };
}
