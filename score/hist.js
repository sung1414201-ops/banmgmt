/* 분기별 반 이력: 개강명단에서 읽어 둔 분기(2달 단위)별 반·담임·학생(window.HIST, 반이력.js)과 성적 기록을 학생 기준으로 묶는다.
   기록은 학생 이름(id)에 붙어 있으므로 반이 바뀌어도 학생을 따라간다. 반 이름은 그 분기에 불린 이름으로 보여 준다. */
const histData = () => window.HIST && window.HIST.terms ? window.HIST : null;
const histTermLabel = key => `${key.slice(0, 4)}년 ${+key.slice(5)}~${+key.slice(5) + 1}월`;

/* 학생 한 명의 분기별 반: [{key, label, classes:[{name, teacher}]}] 새것부터 */
function histStudent(id) {
  const H = histData();
  if (!H || !H.by[id]) return [];
  return H.terms.map(t => {
    const list = (H.by[id][t.key] || []).map(i => t.classes[i]).filter(Boolean);
    return list.length ? { key: t.key, label: histTermLabel(t.key), classes: list } : null;
  }).filter(Boolean).reverse();
}

/* 그 분기에 이 학생이 본 시험 */
function histExams(db, s, key) {
  return db.exams.filter(e => nums(e.scores[s.id] || []).length && termInfo(e.date, 2).key === key)
    .sort((a, b) => a.date < b.date ? -1 : 1);
}

/* 상담용 등수: 그 시험(반 시험이면 반, 학년 시험이면 학년)을 본 사람 중 몇 등. 혼자 본 시험은 적지 않는다. 2026-12-19 */
const rankTag = v => v.rank && v.n > 1 ? ` <em class="rk2">${v.rank}/${v.n}등</em>` : '';
const scoreWithRank = (e, me) => me.sub.map((v, i) => v.score == null ? '' : `${esc(e.subjects[i].name)} <b>${f0(v.score)}</b>${rankTag(v)}${v.avg != null ? ` <small>(평균 ${f0(v.avg)})</small>` : ''}`).filter(Boolean).join(' · ');

/* 학생 화면: 분기별로 반 이름(그 분기 이름)과 그때 본 시험 */
function histStudentHtml(db, s) {
  const rows = histStudent(s.key);
  if (!rows.length) return '';
  const body = rows.map((r, i) => {
    const prev = rows[i + 1];
    const names = r.classes.map(c => `${esc(c.name)} <small>${esc(c.teacher)}</small>`).join(' · ');
    const moved = prev && prev.classes.map(c => c.name).join() !== r.classes.map(c => c.name).join() ? ' <span class="moved">반 변경</span>' : '';
    const ex = histExams(db, s, r.key).map(e => {
      return `${esc(e.date.slice(5))} ${esc(KINDS[e.kind].label)} — ${scoreWithRank(e, stats(e).of(s.id))}`;
    });
    return `<tr><td>${r.label}</td><td>${names}${moved}</td><td>${ex.length ? ex.join('<br>') : '<small>기록 없음</small>'}</td></tr>`;
  }).join('');
  return `<h3>분기별 반·기록 <small>개강명단 기준(서초)</small></h3><table class="list hist"><tr><th>분기</th><th>그때 반(담임)</th><th>그 분기 시험</th></tr>${body}</table>`;
}

/* 반 화면: 이 반의 지난 분기 이름 이어보기 (예: GS3-2 ← GS3-1 ← GS2-2) */
function histChain(c) {
  const H = histData();
  if (!H) return '';
  let ti = -1, hit = null;
  for (let i = H.terms.length - 1; i >= 0 && !hit; i--) {
    hit = H.terms[i].classes.find(x => x.name === c.name && x.teacher === c.teacher);
    if (hit) ti = i;
  }
  if (!hit) return '';
  const chain = [];
  let cur = hit;
  for (let i = ti; i > 0 && cur && cur.prev; i--) {
    const p = H.terms[i - 1].classes.find(x => x.name === cur.prev.name && x.teacher === cur.prev.teacher);
    chain.push(`${histTermLabel(H.terms[i - 1].key)} ${cur.prev.name}(${cur.prev.teacher}) <small>${cur.prev.n}/${cur.prev.of}명 이어짐</small>`);
    cur = p;
  }
  return chain.length ? `<p class="hint">지난 분기: ${chain.join(' ← ')}</p>` : '';
}

/* ───────── 지난 분기 반을 '지난 반'(active:false)으로 되살려 기록이 학생·반 묶음(gid)을 따라가게 한다 ─────────
   반 이름은 분기마다 바뀌지만(3-2 ← 3-1 ← 2-2) 학생이 겹치는 반끼리 같은 묶음 번호(gid)를 물려받는다.
   실장 화면에서만 부른다(선생님은 읽기만). 여러 번 불려도 같은 결과(키가 분기·이름·담임·순서로 정해짐). */
const histLastTerm = H => H.terms[H.terms.length - 1].key;
const kindOf = name => /중대기|경시/.test(name) ? 'side' : /^\d부|맞춤|개별|중고등|^\d{1,2}-\d/.test(name) ? 'bu' : 'reg';   // 부수 수업·맞춤반은 정규 반 묶음과 섞지 않는다
const side = name => /중대기|경시/.test(name);   // 정규반 옆에서 따로 듣는 수업(독립 운영, 기록은 학생을 따라 정규반에서도 보임)
const histKey = (term, c, n) => `h${term}|${c.name}|${c.teacher}|${n}`;

function applyHist(db, H) {
  H = H || histData();
  if (!H) return null;
  const T = H.terms, last = T.length - 1;
  const kmap = T.map(t => t.classes.map(() => null));
  /* 이번 분기: 지금 반(active)과 이름·담임·순서로 맞춘다 */
  const seen = {};
  T[last].classes.forEach((c, ci) => {
    const k = c.name + '|' + c.teacher, n = seen[k] = (seen[k] || 0);
    seen[k]++;
    const mine = Object.values(db.classes).filter(x => x.active && x.name === c.name && x.teacher === c.teacher).sort((a, b) => (a.key < b.key ? -1 : 1));
    kmap[last][ci] = mine[n] ? mine[n].key : null;
  });
  let made = 0;
  for (let ti = last - 1; ti >= 0; ti--) {
    const counts = {}, items = [];
    T[ti].classes.forEach((c, ci) => {
      const k = c.name + '|' + c.teacher, n = counts[k] = (counts[k] || 0);
      counts[k]++;
      /* 다음 분기에서 이 반을 이은 반(이전 분기 표시가 같은 반 중 겹치는 학생이 가장 많은 반) */
      let best = null;
      T[ti + 1].classes.forEach((d, di) => {
        if (!d.prev || d.prev.name !== c.name || d.prev.teacher !== c.teacher || special(d.name) !== special(c.name) || kindOf(d.name) !== kindOf(c.name)) return;   // 중대기·경시는 독립 반
        const over = d.members.filter(m => c.members.includes(m)).length;
        /* 학생 수가 같으면 담임이 같은 반, 다음으로 반 계열(GSTOP·FIT·GS…)이 같은 반을 잇는다 */
        const tb = (d.teacher === c.teacher ? 2 : 0) + (String(d.name).replace(/[\d-].*$/, '') === String(c.name).replace(/[\d-].*$/, '') ? 1 : 0);
        if (over && (!best || over > best.over || (over === best.over && tb > best.tb))) best = { di, over, tb };
      });
      items.push({ c, ci, n, best });
    });
    const taken = new Set();
    items.slice().sort((a, b) => ((b.best || {}).over || 0) - ((a.best || {}).over || 0)).forEach(it => {
      const { c, ci, n, best } = it, hk = histKey(T[ti].key, c, n);
      const nextKey = best ? kmap[ti + 1][best.di] : null, next = nextKey ? db.classes[nextKey] : null;
      let cls = db.classes[hk];
      if (!cls) {
        const free = next && !taken.has(next.gid);
        cls = db.classes[hk] = { key: hk, block: (next && next.block) || '중등', name: c.name, no: 1, teacher: c.teacher, active: false,
          gid: free ? next.gid : 'g' + (db.seq++), term: T[ti].key, hist: true };
        made++;
      }
      if (next && cls.gid === next.gid) taken.add(next.gid);
      kmap[ti][ci] = hk;
    });
  }
  /* 학생마다 지난 분기 반을 '지난 반'에 넣는다(기록은 학생에게 붙어 있다) */
  const byKey = {};
  Object.values(db.students).forEach(s => { byKey[s.key] = s; });
  let linked = 0;
  Object.entries(H.by).forEach(([key, terms]) => {
    const s = byKey[key];
    if (!s) return;
    Object.entries(terms).forEach(([term, idxs]) => {
      const ti = T.findIndex(t => t.key === term);
      if (ti < 0 || ti === last) return;
      idxs.forEach(i => {
        const hk = kmap[ti][i];
        if (hk && !s.classes.includes(hk) && !s.past.includes(hk)) { s.past.push(hk); linked++; }
      });
    });
  });
  window.__histKmap = kmap;
  return { made, linked };
}

/* 지난 분기에 본 시험이 그때의 반 이름으로 붙도록 반 키를 바꾼다(같은 묶음(gid)일 때만) */
function histRelabel(db, H) {
  H = H || histData();
  if (!H || !window.__histKmap) return 0;
  const T = H.terms, last = T.length - 1, kmap = window.__histKmap;
  const byId = {};
  Object.values(db.students).forEach(s => { byId[s.id] = s; });
  let n = 0;
  db.exams.forEach(e => {
    if (!e.cls || !db.classes[e.cls] || db.classes[e.cls].hist) return;
    const term = termInfo(e.date, 2).key; let ti = T.findIndex(t => t.key === term);
    const fitNov = term.slice(5) === '11' && +e.date.slice(5, 7) === 11 && /^(FIT|MM|BM)/.test(db.classes[e.cls].name);   // 1월 분기가 붙은 뒤에도 11월 FIT 는 9월 반
    if (fitNov) ti -= 1;
    if (ti < 0 || (ti >= last && !fitNov)) return;
    const tally = {};
    Object.entries(e.scores).forEach(([id, v]) => {
      const s = byId[id];
      if (!s || !nums(v || []).length) return;
      ((H.by[s.key] || {})[T[ti].key] || []).forEach(i => { const hk = kmap[ti][i]; if (hk && (!fitNov || /^(FIT|MM|BM)/.test(db.classes[hk].name))) tally[hk] = (tally[hk] || 0) + 1; });
    });
    const top = Object.entries(tally).sort((a, b) => b[1] - a[1])[0];
    if (!top || top[1] * 2 < Object.keys(e.scores).length) return;
    const to = db.classes[top[0]];
    if (to && to.gid === e.gid) { e.cls = top[0]; n++; }
  });
  return n;
}

/* 지난 성적표(엑셀) 한 장이 속한 그때 반.
   - 후보: 그 시험이 든 분기(2개월) 개강명단의 반. FIT 는 석 달인 반이 많아 5월·11월 시험(석 달째)은 앞 분기 명단도 본다.
     (FIT 중에도 3-2 처럼 두 달인 반이 있으므로 개월 수로 정하지 않고, 파일에 적힌 반 이름과 학생 겹침으로 고른다.)
   - 점수: 학생 겹침 수 + 파일의 반 표시(ban)와 이름이 같으면 크게 가산 + 담임 같으면 약간 + 시험이 든 분기 명단이면 약간. */
function histClassOf(db, r) {
  const H = histData();
  if (!H || !window.__histKmap) return null;
  const term = termInfo(r.date, 2).key; let ti = H.terms.findIndex(t => t.key === term);
  const novFit = term.slice(5) === '11' && +r.date.slice(5, 7) === 11 && r.rows.some(p => /^(FIT|MM|BM)/.test(String(p.ban || '')));
  if (novFit) ti -= 1;   // FIT 는 9월 개강 분기가 11월까지(12월 개강 전)
  if (ti < 0 || (ti >= H.terms.length - 1 && !novFit)) return null;
  const names = new Set(r.rows.map(p => plainName(p.name)));
  const tally = {};
  r.rows.forEach(p => { const b = String(p.ban || '').replace(/\(.*$/, '').trim(); if (b) tally[b] = (tally[b] || 0) + 1; });
  const ban = (Object.entries(tally).sort((a, b) => b[1] - a[1])[0] || [''])[0];
  const month = +r.date.slice(5, 7), tis = [ti];
  if (month === 5 && ti > 0) tis.push(ti - 1);
  const cands = [];
  tis.forEach(k => H.terms[k].classes.forEach((c, ci) => {
    const hk = window.__histKmap[k][ci];
    if (!hk || special(c.name)) return;
    const n = c.members.filter(m => names.has(plainName(m.replace(/\d+$/, '')))).length;
    if (!n) return;
    const same = ban && c.name.replace(/\(.*$/, '').trim() === ban;
    if (k !== ti && !/^(FIT|MM|BM)/.test(c.name)) return;
    cands.push({ hk, n, score: n + (same ? 1000 : 0) + (c.teacher === r.teacher ? 2 : 0) + (k === ti ? 1 : 0), t: c.teacher === r.teacher ? 1 : 0 });
  }));
  const found = cands.sort((a, b) => b.score - a.score)[0];
  if (!found) return null;
  return { cls: found.hk, bad: found.n * 3 < names.size && !(found.t && found.n >= 3) };
}
/* 개강명단에 없는 반(김도욱·그만두신 선생님 반 등)의 지난 성적표: 파일에 적힌 반·담임으로 '그때 반'을 만들어 붙인다.
   기록 묶음(gid)은 그 학생들이 지금 있는 반을 따라간다(담임이 바뀐 선생님이 그 기록을 볼 수 있게). */
function histFromFile(db, r) {
  if (!r.rows.length || ['김재헌', '김효상'].includes(r.teacher)) return null;   // 고등 3명 중 둘은 정리 대상이 아니다(김도욱은 정리)
  const tally = {};
  r.rows.forEach(p => { const b = String(p.ban || '').replace(/\(.*$/, '').trim(); if (b) tally[b] = (tally[b] || 0) + 1; });
  const ban0 = (Object.entries(tally).sort((a, b) => b[1] - a[1])[0] || [''])[0] || String(r.file || '').replace(/^\d+_/, '').split(/[ (_]/)[0];
  if (!ban0) return null;
  const ban = ban0.replace(/\s+/g, '').replace(/^(FIT|GS)중/, '$1');   // 'FIT 중 2-1' → 'FIT2-1'
  const term = termInfo(r.date, 2).key, key = `hf|${term}|${ban}|${r.teacher || ''}`;
  if (!db.classes[key]) {
    const names = new Set(r.rows.map(p => plainName(p.name))), gids = {};
    Object.values(db.students).forEach(s => {
      if (!names.has(plainName(s.name))) return;
      s.classes.forEach(k => { const c = db.classes[k]; if (c && c.active) gids[c.gid] = (gids[c.gid] || 0) + 1; });
    });
    const top = Object.entries(gids).sort((a, b) => b[1] - a[1])[0];
    db.classes[key] = { key, block: /공수|미적|대수|확통|기하/.test(ban) ? '고등' : '중등', name: ban, no: 1, teacher: r.teacher || '', active: false,
      gid: top && top[1] >= 2 ? top[0] : 'g' + (db.seq++), term, hist: true, fromFile: true };
  }
  return { cls: key, bad: false };
}

/* ───────── 반 화면: 분기 탭을 누르면 그때 반 이름, 아래에는 '지금 이 반 학생'의 지난 분기 기록 ─────────
   기준은 담임이 아니라 반·학생이다. 지금 이 반을 맡은 선생님이 그 학생들의 과거를 이어받아 본다. */
function histTermNote(c, months) {
  if (!months || typeof view === 'undefined' || !view.term) return '';
  const set = new Set();
  db.exams.forEach(e => {
    if (!examInClass(db, e, c.key) || termInfo(e.date, months).key !== view.term) return;
    const k = db.classes[e.cls];
    if (k && k.hist) set.add(`${k.name}${k.teacher ? ' (' + k.teacher + ')' : ''}`);
  });
  if (!set.size) return '';
  return `<p class="hint hist-note">이 분기(${esc(termInfo(view.term + '-01', months).label)})에는 <b>${[...set].map(esc).join(', ')}</b> 반이었습니다.</p>`;
}

function histPastHtml(db, c) {
  const mine = Object.values(db.students).filter(s => s.classes.includes(c.key));
  if (!mine.length) return '';
  const ids = new Set(mine.map(s => s.id)), rows = {};
  db.exams.forEach(e => {
    if (examInClass(db, e, c.key)) return;                 // 위 분기 탭에서 이미 보이는 것
    const k = db.classes[e.cls];
    if (!k || !(k.hist || side(k.name))) return;   // 지난 반, 또는 함께 듣는 중대기·경시
    const vals = Object.entries(e.scores).filter(([id, v]) => ids.has(id) && nums(v || []).length).map(([, v]) => mean(nums(v)));
    if (!vals.length) return;
    const t = termInfo(e.date, e.months || 2), key = t.key + '|' + k.key;
    (rows[key] = rows[key] || { t, k, list: [] }).list.push({ e, n: vals.length, avg: mean(vals) });
  });
  const keys = Object.keys(rows).sort().reverse();
  if (!keys.length) return '';
  const body = keys.map(key => {
    const r = rows[key];
    r.list.sort((a, b) => (a.e.date < b.e.date ? -1 : 1));
    return `<tr><td>${esc(r.t.label)}</td><td>${esc(r.k.name)}${r.k.teacher ? ' <small>' + esc(r.k.teacher) + '</small>' : ''}${side(r.k.name) ? ' <small class="moved">독립 반</small>' : ''}</td><td>${r.list.map(x => `${md(x.e.date)} ${esc(KINDS[x.e.kind].label)} <b>${f1(x.avg)}</b>점(${x.n}명)`).join(' · ')}</td></tr>`;
  }).join('');
  return `<details class="fold"><summary>지난 분기·함께 듣는 수업 기록 <small>지금 이 반 학생 ${mine.length}명 기준 · 그때 반·담임이 달라도, 중대기·경시도 이어서 봅니다</small></summary><table class="list hist"><tr><th>분기</th><th>그때 반</th><th>시험 평균(이 반 학생)</th></tr>${body}</table></details>`;
}

/* ───────── 반 화면: 우리 반 학생 지난 기록(학생 한 명씩) ─────────
   지금 이 반 학생마다 지난 분기별 그때 반·담임(개강명단)과 그 분기에 본 시험 전부(어느 반에 붙은 시험이든).
   새로 온 학생의 이전을 지금 담임이 조사하는 용도. 반은 섞여 보일 수 있다(학생 기준).
   분기도 시험도 최신이 위. 시험은 분기·학평·일테·모의로 묶는다(2026-12-29 실장) */
const KID_GROUPS = [['bg', '분기'], ['hl', '학평'], ['nm', '일테'], ['', '모의']];
function histKidsHtml(db, c) {
  const kids = Object.values(db.students).filter(s => s.status === '재원' && s.classes.includes(c.key))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  if (!kids.length) return '';
  const nowKey = termInfo(termDay(), 2).key;
  const ids = new Set(kids.map(s => s.id)), took = {};
  db.exams.forEach(e => {
    if (!KINDS[e.kind] || !e.date || termInfo(e.date, 2).key > nowKey) return;
    Object.keys(e.scores).forEach(id => { if (ids.has(id) && nums(e.scores[id] || []).length) (took[id] = took[id] || []).push(e); });
  });
  const who = x => `${esc(x.name)}${x.teacher ? `(${esc(x.teacher)})` : ''}`;
  let fresh = 0;
  const rows = kids.map(s => {
    const terms = {};
    histStudent(s.key).forEach(t => { if (t.key < nowKey) terms[t.key] = { names: t.classes.map(who), exams: [] }; });
    (took[s.id] || []).forEach(e => {
      const k = termInfo(e.date, 2).key, x = db.classes[e.cls];
      const t = terms[k] = terms[k] || { names: [], exams: [] };
      t.exams.push(e);
      if (x && !t.names.includes(who({ name: classLabel(x), teacher: x.teacher }))) t.extra = [...(t.extra || []), who({ name: classLabel(x), teacher: x.teacher })];
    });
    if (terms[nowKey] && !terms[nowKey].names.length) terms[nowKey].names = s.classes.map(k => db.classes[k]).filter(Boolean).map(x => who({ name: classLabel(x), teacher: x.teacher }));
    const keys = Object.keys(terms).sort().reverse(), before = keys.filter(k => k < nowKey);
    /* 이름 옆 요약: 분기마다 그때 반, 같은 반이 이어지면 한 번만 */
    const chain = [];
    before.forEach(k => { const n = (terms[k].names.length ? terms[k].names : terms[k].extra || []).join('·'); if (n && chain[chain.length - 1] !== n) chain.push(n); });
    const past = (s.past || []).map(k => db.classes[k]).filter(Boolean);
    const isNew = before.length && !past.some(x => x.gid === c.gid);
    if (isNew) fresh++;
    const body = keys.map(k => {
      const t = terms[k], label = histTermLabel(k).replace(/^\d{4}년 /, '');
      const sorted = [...t.exams].sort((a, b) => b.date.localeCompare(a.date));
      const list = KID_GROUPS.map(([kind, label]) => {
        const items = sorted.filter(e => kind ? e.kind === kind : !['bg', 'hl', 'nm'].includes(e.kind)).map(e => {
          const me = stats(e).of(s.id), x = db.classes[e.cls];
          return `<li>${md(e.date)} ${kind ? '' : esc(KINDS[e.kind].label) + ' '}${x ? `<small>(${esc(classLabel(x))}${x.teacher ? ' ' + esc(x.teacher) : ''})</small> ` : ''}— ${scoreWithRank(e, me)}</li>`;
        });
        /* 사이트에 일테 가 없는 예전 분기는 성적표 파일의 일일테ST 기록(월 단위) */
        if (kind === 'nm' && !items.length) (((window.PAST || {})[s.id] || {}).x || []).filter(x => x[1] === '일' && x[0].slice(5) !== '00' && termInfo(x[0] + '-01', 2).key === k)
          .sort((a, b) => b[0].localeCompare(a[0])).forEach(x => items.push(`<li>${+x[0].slice(5)}월 <small>(${esc(x[2])})</small> — ${x[4].map(q => `${esc(q[0])} <b>${q[1]}</b>`).join(' · ')}</li>`));
        return items.length ? `<div class="kidg"><b>${label}</b><ul class="kidex">${items.join('')}</ul></div>` : '';
      }).join('');
      const names = t.names.length ? t.names.join(' · ') : (t.extra || []).join(' · ') + ' <small>(시험 기준)</small>';
      return `<tr><td>${label}<br><small>${k.slice(0, 4)}</small></td><td>${names || '-'}</td><td>${list || '<small>시험 기록 없음</small>'}</td></tr>`;
    }).join('');
    return `<details class="kid"><summary><b>${esc(s.name)}</b>${typeof attKidBtns === 'function' ? attKidBtns(c.key, s.id) : ''}${isNew ? ' <span class="moved">새로 옴</span>' : ''} <small>${chain.length ? chain.slice(0, 4).join(' ← ') + (chain.length > 4 ? ' …' : '') : '지난 기록 없음'}</small></summary>${body ? `<table class="list hist"><tr><th>분기</th><th>그때 반(담임)</th><th>그 분기 시험·점수</th></tr>${body}</table>` : '<p class="empty">지난 분기 기록이 없습니다.</p>'}</details>`;
  }).join('');
  return `<details class="fold kids"${view.kidsOpen !== false ? ' open' : ''} data-kids="1"><summary>👥 우리 반 학생 · 오늘 출결 <small>${typeof today === 'function' ? attMd(today()) : ''} 이름 옆 [출석][결석] 버튼 · ${kids.length}명${fresh ? ` · 새로 온 학생 ${fresh}명` : ''} · 이름을 누르면 분기별 그때 반·시험 점수·등수</small></summary>${rows}</details>`;
}

/* 펼친 상태는 다시 그려도 그대로 */
document.addEventListener('toggle', ev => { if (ev.target.dataset && ev.target.dataset.kids) view.kidsOpen = ev.target.open; }, true);

/* ───────── 지난 분기 보기: 그 분기에 있던 반(그때 이름·그때 담임)으로 보여 준다 ─────────
   한 줄 = 반 묶음(gid). 그 분기의 '지난 반'(개강명단으로 되살린 반) + 그 분기에 시험이 있는 반.
   rep = 누르면 갈 반(지금 이어지는 반, 없으면 그때 반). now = 지금 이어지는 반(없으면 null). */
const histAddM = (k, n) => { const [y, m] = k.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
function histUnits(db, prog, sel, months) {
  /* 그 분기 명단: 분기 첫 달~마지막 달 전 달에 시작한 개강명단(GS 는 그 분기 명단 하나, FIT 3~5월은 3월 명단·6~8월은 7월 명단).
     마지막 달에 시작한 명단은 다음 분기 반이다. 그 분기 시험이 붙은 반은 아래에서 따로 더한다 */
  const end = histAddM(sel, months), lastStart = histAddM(sel, months - 1), units = {};
  const unit = gid => units[gid] = units[gid] || { gid, hk: [], names: new Set(), then: new Set(), en: new Set(), et: new Set(), exams: [] };
  Object.values(db.classes).forEach(c => {
    if (!c.hist || !c.term || c.term < sel || c.term >= (months > 2 ? lastStart : end) || progOf(c) !== prog) return;
    const u = unit(c.gid);
    u.hk.push(c.key); u.names.add(classLabel(c)); if (c.teacher) u.then.add(c.teacher);
  });
  db.exams.forEach(e => {
    if (!['nm', 'hl', 'bg'].includes(e.kind) || !e.gid || termInfo(e.date, months).key !== sel) return;
    const c = db.classes[e.cls];
    if (!c || progOf(c) !== prog) return;
    const u = unit(e.gid);
    u.exams.push(e); u.en.add(classLabel(c)); if (c.teacher) u.et.add(c.teacher);
  });
  const active = {};
  Object.values(db.classes).forEach(c => { if (c.active && !active[c.gid]) active[c.gid] = c; });
  return Object.values(units).map(u => {
    if (!u.hk.length) { u.names = u.en; u.then = u.et; }   // 개강명단에 없던 반: 시험이 붙은 반 이름 그대로
    const now = active[u.gid] || null;
    const last = u.hk.map(k => db.classes[k]).sort((a, b) => (a.term < b.term ? 1 : -1))[0];
    const rep = now || last || db.classes[u.exams[0].cls];
    const hks = new Set(u.hk);
    const room = hks.size ? Object.values(db.students).filter(s => (s.past || []).some(k => hks.has(k)) || s.classes.some(k => hks.has(k))).length : 0;
    return { gid: u.gid, hk: u.hk, names: [...u.names], then: [...u.then], exams: u.exams, rep, now, room };
  }).reduce((list, u) => {   // 같은 이름·담임·이어지는 반인데 기록이 둘로 갈라진 것(개강명단 반 + 파일로 만든 반)은 한 줄로
    const key = u.names.join() + '|' + u.then.join() + '|' + (u.now ? u.now.key : '');
    const same = list.find(x => x.key === key);
    if (!same) list.push({ ...u, key });
    else {
      if (!u.now && u.exams.length > same.exams.length) same.rep = u.rep;   // 지금 이어지는 반이 없으면 시험이 더 많은 쪽으로 간다
      same.hk.push(...u.hk); same.exams.push(...u.exams); same.room = Math.max(same.room, u.room);
    }
    return list;
  }, []).sort((a, b) => a.names[0].localeCompare(b.names[0], 'ko', { numeric: true }));
}
/* 이 선생님이 볼 줄: 그때 담임이었거나, 지금 이어받은 반을 맡고 있으면 */
const histUnitFor = (db, u, t) => !t || u.then.includes(t) || (u.now && teaches(db, u.now, t));

/* ───────── 선생님별 '이어받은 반' 보기(홈 화면) ─────────
   내 반의 학생들이 지난 분기에 어느 반(어느 담임)이었는지를 분기마다 보여 준다. A반이던 학생이 B반이 되면 B반 담임이 A반 때 기록을 이어서 본다. */
function histTeacherHtml(db, teacher) {
  const H = histData();
  if (!H) return '';
  const T = H.terms, last = T.length - 1, byS = {};
  Object.values(db.students).forEach(s => { s.classes.forEach(k => { (byS[k] = byS[k] || []).push(s); }); });
  const mineOf = t => Object.values(db.classes).filter(c => c.active && (byS[c.key] || []).length && teaches(db, c, t))
    .sort((a, b) => a.block.localeCompare(b.block, 'ko') || a.name.localeCompare(b.name, 'ko', { numeric: true }));
  const block = t => {
    const lines = mineOf(t).map(c => {
      const per = {};
      (byS[c.key] || []).forEach(s => {
        const rec = H.by[s.key] || {};
        Object.entries(rec).forEach(([term, idxs]) => {
          const ti = T.findIndex(x => x.key === term);
          if (ti < 0 || ti >= last) return;
          idxs.forEach(i => { const k = T[ti].classes[i]; if (!k || special(k.name) || /^\d부|맞춤|중고등|개별|누적모의|^\d{1,2}-\d/.test(k.name)) return; const g = (per[term] = per[term] || {}); const nm = k.name + (k.teacher ? '(' + k.teacher + ')' : ''); g[nm] = (g[nm] || 0) + 1; });
        });
      });
      const rows = Object.keys(per).sort().reverse().map(term => `<li><b>${esc(histTermLabel(term))}</b> ${Object.entries(per[term]).sort((a, b) => b[1] - a[1]).map(([n, v]) => `${esc(n)} ${v}명`).join(' · ')}</li>`).join('');
      return `<details class="fold"><summary>${esc(classLabel(c))} <small>${esc(c.teacher)} · ${(byS[c.key] || []).length}명</small></summary>${rows ? `<ul class="histlist">${rows}</ul>` : '<p class="empty">개강명단에서 찾은 지난 분기 반이 없습니다.</p>'}</details>`;
    }).join('');
    return lines ? `<h4>${esc(t)} 선생님 반</h4>${lines}` : '';
  };
  const ts = teacher ? [teacher] : [...new Set(Object.values(db.classes).filter(c => c.active).map(c => c.teacher).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));
  const body = ts.map(block).join('');
  if (!body) return '';
  return `<details class="fold"><summary>🔁 이어받은 반 · 지난 분기 기록 <small>내 반 학생들이 지난 분기에 있던 반(담임이 달라도)</small></summary>${body}</details>`;
}
