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
  const gone = new Set(Object.values(db.classes).filter(c => !c.hist && (names || []).includes(c.teacher)).map(c => c.key));   // 지난 분기 반(hist)은 지우지 않는다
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

/* 새 명단이 학년이 올라간 명단인가: '같은 번호'보다 '한 학년 위'로 맞는 학생이 더 많으면 그렇다 */
function isNewSchoolYear(db, present) {
  const there = new Set(Object.values(db.students).filter(s => s.status === '재원' && s.grade).map(s => s.name + '|' + s.grade));
  let same = 0, up = 0;
  present.forEach(key => {
    const p = parseKey(key);
    if (!p.grade) return;
    if (there.has(p.name + '|' + p.grade)) same++;
    if (there.has(p.name + '|' + (p.grade - 1))) up++;
  });
  return up >= 5 && up > same * 2;
}

/* 전원 한 학년 올림(기록은 학생에게 그대로 붙어 있다) */
function promoteGrades(db, at) {
  Object.values(db.students).forEach(s => {
    if (!s.grade) return;
    s.grade += 1;
    s.key = s.key.replace(/(\d{1,2})$/, String(s.grade));
  });
  (db.promotions = db.promotions || []).push(at);
}

/* 그 시험 뒤로 학년이 몇 번 올라갔는지 */
const yearsSince = (db, date) => (db.promotions || []).filter(at => at > date).length;
/* 학년별 모의고사: 명단의 학년이 몇 년도 학년인지(올리기 전 = 2026). 1월 시험은 학년을 올리기 전이라도 한 학년 위로 본다(실장 2026-12-29) */
const gradeYear = db => { const p = [...(db.promotions || [])].sort().pop(); return p ? +p.slice(0, 4) + (+p.slice(5, 7) >= 11 ? 1 : 0) : 2026; };
const examShift = (db, date) => gradeYear(db) - +date.slice(0, 4);

function mergeRoster(db, roster) {
  ensureGroups(db);
  if (!roster || !roster.readAt || roster.readAt <= db.rosterAt) return null;
  const present = new Set(roster.classes.flatMap(c => c.members));
  const promoted = isNewSchoolYear(db, present);
  if (promoted) promoteGrades(db, roster.readAt.slice(0, 10));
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
      else { s = addStudent(db, key); newIds.push(s.id); if (!first) s.joined = roster.readAt.slice(0, 10); }
    }
    now[key] = s;
  });

  const from = inheritGroups(db, before, roster.classes, c => c.members.map(m => now[m].id));
  const classesOf = {};
  Object.values(db.classes).forEach(c => { c.active = false; });
  /* 같은 이름·담임의 반을 다른 학생 묶음이 쓰게 되면(새 분기·새 해), 예전 반 기록은 덮지 않고 옛 이름으로 옮겨 둔다(2026-12-10) */
  const keep = (from0, to) => {
    db.classes[to] = { ...db.classes[from0], key: to, active: false };
    oldInfo[to] = oldInfo[from0];
    db.exams.forEach(e => { if (e.cls === from0) e.cls = to; });
    Object.values(db.students).forEach(s => {
      s.classes = s.classes.map(k => (k === from0 ? to : k));
      s.past = s.past.map(k => (k === from0 ? to : k));
    });
    Object.values(oldClasses).forEach(a => a.forEach((k, i) => { if (k === from0) a[i] = to; }));
  };
  roster.classes.forEach(c => {
    const gid = from[c.key] ? from[c.key].gid : 'g' + (db.seq++);
    const was = db.classes[c.key];
    if (was && !was.hist && was.gid !== gid) keep(c.key, `${c.key}|~${roster.readAt.slice(0, 10)}`);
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
  return { promoted, added: newIds.length, gone, tab: roster.tab, renamed: result ? result.renamed.length : 0, moved: result ? result.moved.length : 0 };
}

/* 자동기록.js (매쏠로지 점수) 반영. 손으로 넣은 점수는 덮지 않는다. */
function applyAuto(db, list) {
  const out = { applied: 0, skipped: [] };
  (list || []).forEach(r => {
    const seen = db.applied.includes(r.id);
    /* 학년이 올라간 뒤에는 지난해 기록의 이름·학년 번호가 달라졌으므로 다시 채우지 않는다 */
    if (seen && yearsSince(db, r.date)) return;
    if (!db.classes[r.cls]) { if (!seen) out.skipped.push(r.id + ': 반을 찾지 못함'); return; }
    let e = db.exams.find(x => x.kind === 'nm' && x.cls === r.cls && x.date === r.date);
    /* 이미 넣었던 기록을 지운 경우는 다시 만들지 않는다. 남아 있으면 빈 칸만 채운다. */
    if (!e && seen) return;
    if (!e) {
      e = newExam(db, 'nm', { cls: r.cls, date: r.date });
      e.subjects = r.subjects.map(s => ({ ...s }));
    }
    /* 과목은 이름으로 맞춘다(나중에 학습지가 하나 늘어도 칸이 밀리지 않게). */
    const at = r.subjects.map(s => {
      let i = e.subjects.findIndex(x => x.name === s.name);
      if (i < 0) i = e.subjects.push({ ...s }) - 1;
      return i;
    });
    let filled = 0;
    Object.entries(r.scores).forEach(([key, vals]) => {
      const s = Object.values(db.students).find(x => x.key === key);
      if (!s) { if (!seen) out.skipped.push(r.id + ': 명단에 없는 학생 ' + key); return; }
      const cur = e.scores[s.id] || [];
      const next = e.subjects.map((sub, i) => cur[i] != null ? cur[i] : null);
      at.forEach((i, j) => { if (next[i] == null && vals[j] != null) { next[i] = vals[j]; filled++; } });
      e.scores[s.id] = next;
    });
    if (!seen) db.applied.push(r.id);
    if (!seen || filled) out.applied++;
  });
  return out;
}

/* 지난기록.js (예전 엑셀 성적) 반영. 이름으로 맞추며, 손으로 넣은 점수는 덮지 않는다. */
const plainName = n => String(n).replace(/[A-Za-z]$/, '').trim();

/* 지난 성적표 파일이 속한 지금 반(이름이 가장 많이 겹치는 반, 담임이 같으면 우선). 못 찾으면 null */
function oldClassOf(db, r) {
  /* 지난 분기 성적표는 그때 반(개강명단 이력)에 붙인다 */
  const hc = r.kind !== 'cho' && typeof histClassOf === 'function' ? histClassOf(db, r) : null;
  if (hc && !hc.bad) return hc;
  const all = Object.values(db.students);
  const names = new Set(r.rows.map(p => plainName(p.name)));
  const found = Object.values(db.classes).filter(c => c.active && !special(c.name) && !/^\d부/.test(c.name)).map(c => {
    const mine = all.filter(s => s.status === '재원' && s.classes.includes(c.key));
    return { c, n: mine.filter(s => names.has(plainName(s.name))).length, t: c.teacher === r.teacher ? 1 : 0 };
  }).filter(x => x.n).sort((a, b) => b.n - a.n || b.t - a.t)[0];
  const ok = found && !(found.n * 3 < names.size && !(found.t && found.n >= 3));
  if (!ok) { const hf = typeof histFromFile === 'function' ? histFromFile(db, r) : null; if (hf) return hf; }
  if (!found) return { cls: null, bad: true };
  return { cls: found.c.key, bad: found.n * 3 < names.size && !(found.t && found.n >= 3) };
}

/* 성적표 파일 한 장에는 서초·대치 여러 반이 섞여 있을 수 있다(반 표시 ban 이 다르다).
   이 반 학생이 들어 있는 반 표시의 줄만 이 반 점수로 쓴다. 대치 학생은 총학 평균 쪽(시험지 평균)에만 쓰인다. */
function oldRowsFor(db, r, cls) {
  if (r.kind === 'cho' || !cls) return r.rows;
  const gid = db.classes[cls].gid;
  const all = Object.values(db.students);
  const mine = p => all.some(s => plainName(s.name) === plainName(p.name) && s.status === '재원'
    && s.classes.some(k => db.classes[k] && db.classes[k].gid === gid));
  const bans = new Set(r.rows.filter(mine).map(p => p.ban || ''));
  return bans.size ? r.rows.filter(p => bans.has(p.ban || '')) : r.rows;
}

/* 파일 한 장에 든 모든 줄(서초+대치)의 과목별 인원·합: 시험지 총학 평균 계산에 쓴다. 이 반 줄만 있을 때는 필요 없다. */
function poolOf(r, keepN) {
  if (r.rows.length <= keepN) return null;
  const n = r.subjects.map((_, i) => r.rows.filter(p => p.scores[i] != null).length);
  const sum = r.subjects.map((_, i) => r.rows.reduce((a, p) => a + (p.scores[i] != null ? p.scores[i] : 0), 0));
  return { n, sum };
}

/* 예전 버전이 다른 반(대치 등) 학생을 이 반 점수로 넣어 둔 것을 걷어낸다. 여러 번 불려도 안전하다. */
function cleanOldMix(db, list) {
  let removed = 0;
  (list || []).forEach(r => {
    if (r.kind === 'cho' || !db.applied.includes(r.id)) return;
    const { cls, bad } = oldClassOf(db, r);
    if (!cls || bad) return;
    const e = db.exams.find(x => x.kind === r.kind && x.cls === cls && x.date === r.date);
    if (!e) return;
    const keep = new Set(oldRowsFor(db, r, cls));
    const gid = db.classes[cls].gid;
    if (!e.pool) { const pool = poolOf(r, keep.size); if (pool) e.pool = pool; }
    r.rows.filter(p => !keep.has(p)).forEach(p => {
      Object.values(db.students).filter(s => plainName(s.name) === plainName(p.name)
        && !s.classes.some(k => db.classes[k] && db.classes[k].gid === gid)).forEach(s => {
        if (e.scores[s.id] !== undefined) { delete e.scores[s.id]; removed++; }
        e.extra = (e.extra || []).filter(id => id !== s.id);
        /* 이 시험 때문에만 생긴 '명단에 없음' 학생은 지운다 */
        if (s.status === '명단에 없음' && !s.classes.length && !s.past.length && !db.exams.some(x => x.scores[s.id])) delete db.students[s.id];
      });
    });
  });
  return removed;
}

function applyOld(db, list) {
  const out = { applied: 0, skipped: [] };
  /* 처음 판에서 학년을 모르는 학생에게 번호가 학년으로 들어간 것 바로잡기 */
  Object.values(db.students).forEach(s => { if (/-예전\d+$/.test(s.key)) s.grade = 0; });
  const plain = plainName;
  (list || []).forEach(r => {
    if (db.applied.includes(r.id)) return;
    const all = Object.values(db.students);
    let cls = null;
    if (r.kind !== 'cho') {
      const f = oldClassOf(db, r);
      if (!f.cls || f.bad) { out.skipped.push(r.file + ': 지금 반을 찾지 못함'); return; }
      cls = f.cls;
    }
    const e = newExam(db, r.kind, { cls, date: r.date, grade: r.grade });
    e.subjects = r.subjects;
    const used = new Set();
    const rowsHere = oldRowsFor(db, r, cls), pool = poolOf(r, rowsHere.length);
    if (pool) e.pool = pool;
    rowsHere.forEach(p => {
      const same = all.filter(s => !used.has(s.id) && plain(s.name) === plain(p.name));
      let s = (cls && same.find(x => x.classes.includes(cls)))
        || same.find(x => x.name === p.name && x.grade === r.grade)
        || (same.length === 1 && (!r.grade || same[0].grade === r.grade) ? same[0] : null);
      if (!s) {
        s = addStudent(db, p.name + (r.grade ? '-' + r.grade : '-예전' + db.seq));
        if (s.classes.length === 0) { s.name = p.name; s.grade = r.grade || 0; s.status = '명단에 없음'; }
      }
      used.add(s.id);
      if (cls && db.classes[cls].hist && !s.classes.includes(cls) && !s.past.includes(cls)) s.past.push(cls);   // 그때 반에 있던 학생으로 남긴다
      e.scores[s.id] = p.scores;
    });
    db.applied.push(r.id);
    out.applied++;
  });
  return out;
}

/* 9월 G·GS 반은 학력평가 달: 파일 이름이 '분기고사'라 분기고사로 들어간 지난 성적표(날짜 그 달 15일)를 학력평가로 바꾼다.
   FIT·MM·BM 은 그대로. 실장 확인 2026-12-10. 몇 번 불려도 같은 결과 */
function fixSepKind(db) {
  let n = 0;
  db.exams.forEach(e => {
    const c = db.classes[e.cls];
    if (e.kind !== 'bg' || e.date !== '2026-09-15' || !c || /^(FIT|MM|BM)/.test(c.name)) return;
    e.kind = 'hl'; n++;
  });
  return n;
}

const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };

/* 학년별 모의는 '종류-달-학년'으로 번호를 정해, 두 사람이 동시에 만들어도 하나가 된다 */
function examId(db, kind, init, date) {
  /* 두 사람이 동시에 만들어도 하나가 되도록: 모의는 달·학년, 반 시험은 반·날짜로 번호를 정한다 */
  const fixed = init.cls ? `c-${kind}-${db.classes[init.cls].gid}-${date}`
    : init.grade && (kind === 'cho' || kind === 'jung') ? `m-${kind}-${date.slice(0, 7)}-${init.grade}` : '';
  if (fixed && !db.exams.some(e => e.id === fixed)) return fixed;
  return 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

/* 학력평가·분기고사의 기본 시험일은 월간 일정표(schedule.js) 기준 */
const planDay = (db, kind, cls) => cls && (kind === 'hl' || kind === 'bg') && typeof scheduledDay === 'function' ? scheduledDay(db.classes[cls], kind) : '';

function newExam(db, kind, init) {
  const date = init.date || planDay(db, kind, init.cls) || today();
  const gid = init.cls ? db.classes[init.cls].gid : null;
  const before = db.exams.filter(x => x.kind === kind && (!init.cls || x.gid === gid)).sort((a, b) => a.date < b.date ? 1 : -1);
  const prev = before.find(x => init.cls || !init.grade || x.grade === init.grade) || before[0];
  const track = init.cls ? trackOf(db, db.classes[init.cls]) : null;
  const months = (track && track.months) || 2;
  /* 반 과정이 있으면 과목·범위를 채워 준다. 같은 분기에 직접 고친 범위가 있으면 그것을 따른다. */
  const old = name => prev && prev.subjects.find(s => s.name === name);
  const same = prev && termInfo(prev.date, months).key === termInfo(date, months).key;
  const subjects = track && track.subjects.length
    ? track.subjects.map(s => ({ name: s.name, range: (same && old(s.name) && old(s.name).range) || s.range, max: old(s.name) ? old(s.name).max : s.max }))
    : prev ? prev.subjects.map(s => ({ name: s.name, range: '', max: s.max }))
    : kind === 'cho' ? [{ name: '교과', range: '', max: 100 }, { name: '경시', range: '', max: 50 }]
    : kind === 'jung' ? [{ name: '1회', range: '', max: 100 }, { name: '2회', range: '', max: 100 }]
    : [{ name: '기본', range: '', max: 100 }, { name: '심화', range: '', max: 100 }];
  const e = {
    /* 여러 사람이 동시에 만들어도 겹치지 않는 번호 */
    id: examId(db, kind, init, date), kind, date, months, cls: init.cls || null, gid, grade: init.grade || 0,
    subjects, notice: null, scores: {}, extra: []
  };
  /* 같은 분기에 이미 퇴원 표시한 학생은 새 시험에도 이어 간다 */
  if (init.cls) {
    const key = termInfo(date, months).key, outs = {};
    db.exams.filter(x => x.gid === gid && x.out && termInfo(x.date, x.months || months).key === key).forEach(x => Object.assign(outs, x.out));
    if (Object.keys(outs).length) e.out = outs;
  }
  db.exams.push(e);
  return e;
}

/* CHO(엑셀로 모은 초등모의 지난 기록, window.CHO) 점수를 '시험 입력'(db.exams)에 채워 넣는다.
   이미 있는 시험·이미 채워진 칸은 건드리지 않고 빈 칸만 채운다. 이름이 명단에 없거나 동명이인이면 건너뛰고 보고한다(사람이 확인). */
function fillChoExams(db, groups, month) {
  const date = month + '-15';
  let made = 0, filled = 0, already = 0;
  const unmatched = [], ambiguous = [], subjMiss = new Set();
  groups.forEach(g => {
    let e = db.exams.find(x => x.kind === 'cho' && x.grade === g.grade && x.date.slice(0, 7) === month);
    if (!e) { e = newExam(db, 'cho', { grade: g.grade, date }); e.subjects = g.subjects.map(s => ({ name: s.name, range: s.range || '', max: s.max })); made++; }
    const subIdx = g.subjects.map(s => e.subjects.findIndex(x => x.name === s.name));
    g.rows.forEach(row => {
      const name = row[0];
      const cand = Object.values(db.students).filter(s => s.name === name && s.grade - examShift(db, date) === g.grade);
      if (!cand.length) { unmatched.push(name); return; }
      if (cand.length > 1) { ambiguous.push(name); return; }
      const arr = e.scores[cand[0].id] = e.scores[cand[0].id] || [];
      subIdx.forEach((k, j) => {
        if (k < 0) { subjMiss.add(`${g.subjects[j].name}(${gradeLabel(g.grade)})`); return; }
        const v = row[j + 1];
        if (v == null) return;
        if (arr[k] == null) { arr[k] = v; filled++; } else already++;
      });
    });
  });
  const parts = [`시험 ${made}개 새로 만듦`, `점수 ${filled}칸 채움`];
  if (already) parts.push(`이미 있던 점수 ${already}칸은 그대로 둠`);
  if (unmatched.length) parts.push(`명단에 없는 이름 ${[...new Set(unmatched)].length}명: ${[...new Set(unmatched)].slice(0, 15).join(', ')}${unmatched.length > 15 ? ' 외' : ''}`);
  if (ambiguous.length) parts.push(`동명이인이라 건너뜀: ${[...new Set(ambiguous)].join(', ')}`);
  if (subjMiss.size) parts.push(`과목 이름이 안 맞아 못 채움: ${[...subjMiss].join(', ')}`);
  return parts.join('\n');
}

/* ── 반 묶음·과정·분기 ──
   GS 는 두 달(1~2, 3~4 …), FIT·MM 은 석 달(12~2, 3~5, 6~8, 9~11). 과정은 반 이름에서 추측하고 반 화면에서 고칠 수 있다. */
const GROUPS = ['GS 고등', 'GS 중등', 'GS 초등', 'FIT 중등', 'FIT 초등', '매쓰마일', '단과·개별·PL', '중대기·경시', '프리미엄관'];
const HIGH_PREV = { '공수1상': '3-2', '공수1하': '공수1상', '공수2상': '공수1상', '공수2하': '공수1하', '대수상': '공수2', '대수하': '공수2하',
  '미적1상': '대수상', '미적1하': '대수하', '미적2상': '미적1상', '미적2하': '미적1하' };

function prevSemester(n, s, elementary) {
  if (s === 2) return n + '-1';
  return !elementary && n === 1 ? '6-2' : (n - 1) + '-2';
}

/* 이름만으로는 개별반처럼 보이지만 정규 GS 중등으로 다루는 중1 특별반: [화면 이름, 과정] */
const SPECIAL = { '중1현행': ['중1특별(현행)', '현행'], '중 2-1': ['중1특별(2-1)', '2-1'], '중 3-1': ['중1특별(3-1)', '3-1'] };

function guessTrack(name) {
  if (SPECIAL[name]) return { group: 'GS 중등', months: 2, basic: SPECIAL[name][1], deep: '' };
  const etc = { group: '단과·개별·PL', months: 0, basic: '', deep: '' };
  if (/중대기|경시/.test(name)) return { ...etc, group: '중대기·경시' };
  if (/PL|단과|개진|개별|맞춤|현행|\d부|^\d|^중 /.test(name)) return etc;
  const m = name.replace(/^GST(?!OP)/, 'GSTOP').match(/^(GSTOP|GS|G|FIT|MM|BM)\s*(.+)$/);
  if (!m) return etc;
  const [, head, rest] = m;
  const sem = rest.match(/^(\d)-(\d)/);
  const fit = head === 'FIT' || head === 'MM' || head === 'BM';
  const months = fit ? 3 : 2;
  if (head === 'MM' || head === 'BM') return { group: '매쓰마일', months, basic: sem ? sem[0] : '', deep: '' };
  if (sem) {
    const n = +sem[1], elementary = head === 'G' || n >= 4;
    const group = fit ? (elementary ? 'FIT 초등' : 'FIT 중등') : (elementary ? 'GS 초등' : 'GS 중등');
    return { group, months, basic: sem[0], deep: prevSemester(n, +sem[2], elementary) };
  }
  const course = rest.replace(/[A-Z]$/, '').trim();
  return { group: fit ? 'FIT 중등' : 'GS 고등', months, basic: course, deep: HIGH_PREV[course] || '' };
}

/* 시간표에서 읽은 반 정보(명단에 같이 담긴다): { basic, basicBy, deep, deepBy } */
const rosterOf = key => ((typeof window !== 'undefined' && window.ROSTER) || { classes: [] }).classes.find(x => x.key === key);
const timetableOf = key => (rosterOf(key) || {}).tt || null;

/* 심화 담당: 반 화면에서 적은 것 → 시간표 → 업무보고에서 심화를 적은 선생님 순서 (담임 제외) */
function deepTeachers(db, c) {
  const set = ((db.courses || {})[c.gid] || {}).deepTeacher;
  if (set != null) return set.split(/[,·\s]+/).filter(Boolean);
  const tt = timetableOf(c.key);
  if (tt) return tt.deepBy.filter(t => t !== c.teacher);
  const found = ((typeof window !== 'undefined' && window.LESSONS) || [])
    .filter(l => l.part === 'adv' && db.classes[l.cls] && db.classes[l.cls].gid === c.gid)
    .map(l => String(l.teacher).replace(/[A-Z]$/, ''));
  return [...new Set(found)].filter(t => t && t !== c.teacher);
}
/* 담임이 아닌 선생님이 기본을 맡는 반도 있다(시간표 기준) */
const basicTeachers = c => (timetableOf(c.key) || { basicBy: [] }).basicBy;
/* 조교 계정: 화·목 개별진도반(1부·2부·3부·맞춤·개별·중고등PL 등)만 본다(사용자 지시 2026-12-11).
   요일은 개강명단 기준(daysOf). 다른 화면(시험지·초등/중등 모의)은 nav 에서 숨긴다(ROLE_PAGES) */
const PL_CLASS = /^\d부|맞춤|개별|중고등|^\d{1,2}-\d/;
const ROLE_VIEW = { '조교': c => PL_CLASS.test(String(c.name || '')) && /[화목]/.test(daysOf(c.key)) };
/* 조교는 지난 성적·학생 기록은 안 보고, 개별진도반 문자(그날 특이사항·점수·성취도 입력)만 쓴다(사용자 지시 2026-12-11) */
/* 2026-12-12 사용자 "답지는 조교도 보게해줘" → 정규 빠른정답(ans) 추가 */
const ROLE_PAGES = { '조교': ['msg', 'ans'] };
/* 서로 합을 맞추는 반 묶음(2026-12-27): 한 반을 맡은 선생님은 묶음의 다른 반 수업·성적도 함께 본다. 열쇠 앞부분(구분|반 이름|)으로 적는다 */
const LINKED = [['1|중2-2|', '1|중 3-1|', '1|중 3-2|']];
const ownClass = (db, c, name) => c.teacher === name || deepTeachers(db, c).includes(name) || basicTeachers(c).includes(name);
/* 분기가 바뀌어 반 이름이 바뀌어도 같은 묶음(gid)의 옛 열쇠가 맞으면 계속 연계한다(2026-12-29) */
const linkedIn = (db, c, g) => Object.values(db.classes).some(o => (o === c || (c.gid && o.gid === c.gid)) && g.some(k => String(o.key).startsWith(k)));
const linkedClass = (db, c, name) => LINKED.some(g => linkedIn(db, c, g)
  && Object.values(db.classes).some(o => o.active && ownClass(db, o, name) && linkedIn(db, o, g)));
const teaches = (db, c, name) => ROLE_VIEW[name] ? ROLE_VIEW[name](c) : ownClass(db, c, name) || linkedClass(db, c, name);

/* 반 이름 옆에 적는 수업요일(개강명단 기준) */
const daysOf = key => (rosterOf(key) || {}).days || '';
const daysTag = key => daysOf(key) ? ` <em class="days">${daysOf(key)}</em>` : '';

/* 학년별 시험에서 학생이 속한 대표 반: 정규반 먼저, 그다음 구분·반 이름 순 */
const classRank = (db, c) => [c.block !== '초·중등' ? 2 : SPECIAL[c.name] ? 1 : 0, GROUPS.indexOf(trackOf(db, c).group), c.name];
const compareClass = (db, a, b) => {
  if (!a || !b) return (a ? 0 : 1) - (b ? 0 : 1);
  const x = classRank(db, a), y = classRank(db, b);
  return x[0] - y[0] || x[1] - y[1] || x[2].localeCompare(y[2], 'ko', { numeric: true });
};
const mainClass = (db, s) => s.classes.map(k => db.classes[k]).filter(Boolean).sort((a, b) => compareClass(db, a, b))[0] || null;

/* 프리미엄관 반인지: 그 반이 프리미엄관이거나, 같은 묶음(gid)에 프리미엄관 반이 있으면(지난 분기 반) */
let premCache = { n: -1, set: null };
function premiumGid(db, c) {
  if (c.block === '프리미엄관') return true;
  const n = Object.keys(db.classes || {}).length;
  if (premCache.n !== n || premCache.db !== db) {
    premCache = { n, db, set: new Set(Object.values(db.classes || {}).filter(x => x.block === '프리미엄관' && x.gid).map(x => x.gid)) };
  }
  return !!c.gid && premCache.set.has(c.gid);
}
/* 프리미엄관 시험은 3개월 분기로 묶는다(시험은 옮기지 않고 분기 기준만) */
function fixPremiumMonths(db) {
  let n = 0;
  db.exams.forEach(e => {
    const c = e.cls && db.classes[e.cls];
    if (c && premiumGid(db, c) && trackOf(db, c).months === 3 && e.months !== 3) { e.months = 3; n++; }
  });
  return n;
}
function trackOf(db, c) {
  const guess = guessTrack(c.name), tt = timetableOf(c.key);
  /* 과정 이름은 반 이름 추측이 더 자세하면(대수 → 대수상) 그대로 두고, 시간표와 다르면 시간표를 따른다 */
  if (tt && guess.months) ['basic', 'deep'].forEach(k => { if (tt[k] && !String(guess[k]).startsWith(tt[k])) guess[k] = tt[k]; });
  const t = Object.assign(guess, (db.courses || {})[c.gid]);
  /* 프리미엄관(2026-12-11 실장): GS 도 FIT 처럼 3개월 분기. 지난 분기 반(같은 묶음 gid)도 같이 */
  const prem = premiumGid(db, c);
  if (prem && t.months) t.months = 3;
  t.program = !t.months ? 'etc' : t.months === 3 || /^(FIT|MM|BM)/.test(c.name) ? 'fit' : 'gs';
  if (prem) t.group = '프리미엄관';
  /* GS·FIT 모두 학력평가와 분기고사가 번갈아 있다(공용 폴더 성적표 기준) */
  t.kinds = /중대기/.test(c.name) ? ['hl', 'bg'] : ['nm', 'hl', 'bg'];   // 중대기는 누적 TEST 를 보지 않는다
  t.subjects = [['기본', t.basic], ['심화', t.deep]].filter(x => x[1]).map(([name, range]) => ({ name, range, max: 100 }));
  return t;
}

/* 2027년 1월 분기는 개강 주(2026-12-28)부터. 반 편성은 12-24에 미리 넘겨 「이번 분기」 표시도 그날부터 새 분기(termDay) — 2026-12-25 */
function termInfo(date, months) {
  if (months !== 3 && date >= '2026-12-28' && date < '2027-01-01') date = '2027-01-01';
  let y = +date.slice(0, 4);
  const m = +date.slice(5, 7);
  let from;
  if (months === 3) {
    from = m === 12 || m <= 2 ? 12 : m - m % 3;
    if (m <= 2) y--;
  } else from = m - (m - 1) % 2;
  const label = months !== 3 ? `${y}년 ${from}~${from + 1}월` : from === 12 ? `${y}년 12월~${y + 1}년 2월` : `${y}년 ${from}~${from + 2}월`;
  return { key: y + '-' + String(from).padStart(2, '0'), label };
}

const yearOf = e => +e.date.slice(0, 4);
const termDay = () => { const d = today(); return d >= '2026-12-24' && d < '2026-12-28' ? '2026-12-28' : d; };
const monthOf = e => +e.date.slice(5, 7);
/* 누적모의고사는 그 반의 분기(GS 두 달, FIT 석 달) 단위로 누적한다. */
const termOf = e => termInfo(e.date, e.months || 2).key;
const termLabel = e => termInfo(e.date, e.months || 2).label;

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

/* ── 퇴원·신입 ──
   퇴원은 시험 문서(e.out = { 학생번호: 날짜 })에 적는다. 선생님도 시험은 저장할 수 있기 때문이다.
   퇴원 표시된 학생은 그 시험의 평균·석차·인원에서 빠지고, 점수 기록은 그대로 남는다. 되돌릴 수 있다. */
const isOutIn = (e, id) => !!(e.out && e.out[id]);
const isNewIn = (s, e) => !!s.joined && s.joined >= termInfo(e.date, e.months || 2).key + '-01';

function setOut(db, s, on) {
  const at = today();
  const gids = new Set([...s.classes, ...s.past].map(k => db.classes[k] && db.classes[k].gid).filter(Boolean));
  let n = 0;
  db.exams.forEach(e => {
    if (!e.cls || !gids.has(e.gid)) return;
    /* 이번 분기와 그 뒤 시험만. 이미 끝난 지난 분기의 평균은 건드리지 않는다 */
    if (on && termInfo(e.date, e.months || 2).key < termInfo(at, e.months || 2).key) return;
    if (on) { (e.out = e.out || {})[s.id] = at; n++; }
    else if (e.out && e.out[s.id]) { delete e.out[s.id]; if (!Object.keys(e.out).length) delete e.out; n++; }
  });
  return n;
}

/* 이 시험에 보여 줄 학생: 현재 반(학년) 학생 + 점수가 있는 학생 + 직접 추가한 학생. 퇴원 표시는 withOut 일 때만 */
function roomOf(db, e, withOut) {
  const ids = new Set([...e.extra, ...Object.keys(e.scores).filter(id => nums(e.scores[id]).length)]);
  if (!withOut) ids.forEach(id => { if (isOutIn(e, id)) ids.delete(id); });
  const years = e.cls ? 0 : examShift(db, e.date);
  /* 프로그램(G·GS)별로 시험지가 다른 모의고사(e.prog)는 본 학생만 */
  if (!e.cls && e.prog) return [...ids].map(id => db.students[id]).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  Object.values(db.students).forEach(s => {
    if (s.status !== '재원' || (!withOut && isOutIn(e, s.id))) return;
    if (e.cls ? s.classes.some(k => db.classes[k] && db.classes[k].gid === e.gid) : s.grade && s.grade - years === e.grade) ids.add(s.id);
  });
  return [...ids].map(id => db.students[id]).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
}

/* 초·중등 모의고사는 과목마다 100점으로 환산한 평균(교과 100·경시 50 → (교과 + 경시×2) ÷ 2)으로 석차를 낸다(실장 2026-12-29).
   그 밖의 시험은 과목 만점이 서로 다르면 평균 대신 총점으로 석차를 낸다. */
const gradeExam = e => e.kind === 'cho' || e.kind === 'jung';
const avgName = e => gradeExam(e) ? (new Set(e.subjects.map(s => s.max)).size > 1 ? '환산평균' : '평균') : new Set(e.subjects.map(s => s.max)).size > 1 ? '총점' : '평균';
function stats(e) {
  const useSum = !gradeExam(e) && new Set(e.subjects.map(s => s.max)).size > 1;
  /* 퇴원 표시된 학생은 평균·석차·인원에서 뺀다(기록은 남음) */
  const live = Object.entries(e.scores).filter(([id]) => !isOutIn(e, id));
  const subs = e.subjects.map((_, i) => {
    const all = nums(live.map(([, v]) => v[i]));
    return { all, avg: mean(all), max: all.length ? Math.max(...all) : null, n: all.length };
  });
  const overall = {};
  /* 모의고사: 누군가 본 과목을 모두 본 학생끼리만 석차 */
  const cols = subs.map((s, i) => s.n ? i : -1).filter(i => i >= 0);
  live.forEach(([id, v]) => {
    const mine = nums(e.subjects.map((_, i) => v[i]));
    if (!mine.length) return;
    /* 총점 석차는 모든 과목을 본 학생끼리만 */
    if (useSum && mine.length < e.subjects.length) return;
    if (gradeExam(e)) {
      if (cols.every(i => v[i] != null && v[i] !== '')) overall[id] = mean(cols.map(i => +v[i] / (e.subjects[i].max || 100) * 100));
      return;
    }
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
