/* 담임반 › 학생 리포트(2026-12-20). 페이지 이름은 예전 그대로 'grow'.
   [리포트]  총 회차 · 출석(오늘까지 했어야 할 회차) · 특이사항 입력 · 분기별 기록(업무보고·문자·결석·출석부, 한 건 한 줄)
   [성적 분석] 성장 그래프(분기 ◀▶ 따라감 / 전체 누적) · 과정별 구멍 체크(분기와 상관없이 누적) · 시험별
   저장: MSG().care (반·날짜 대신 학생마다 문서 하나 score_tmsg_*_<학생>. 분기가 지나도 지우지 않는다)
     care||학생||m||번호   {d:날짜, k:분류, t:글, by:선생님}
     care||학생||done||항목  {d:보충 확인한 날, by}
   내신 세부 유형은 window.WEAK(약점기록.js, 데이터 파일에만) · 학원 시험 구멍은 지금 점수에서 그때그때 계산한다. */
const REP_LV = ['초3-1', '초3-2', '초4-1', '초4-2', '초5-1', '초5-2', '초6-1', '초6-2', '1-1', '1-2', '2-1', '2-2', '3-1', '3-2', '공수1', '공수2', '대수', '미적1', '미적2'];
const REP_CATS = ['학습', '태도', '상담', '과제', '건강'];
const REP_SRC = ['메모', '문자', '업무보고', '결석', '출석부'];
let repGraphNow = null;

const repCare = () => slot('care');
const repMd = d => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;

/* 범위 글자 → 과정. 초등(4~6학년 글자, 또는 초등 학생의 3-x)은 '초' 를 붙인다 */
function repLevel(text, grade) {
  const m = String(text || '').match(/(?:공통수학|공수)\s*(?:하|상)?\s*([12])|(대수)|미적분?\s*(?:I{1,2}|([12]))|(?:(초|중)\s*)?(?<!\d)([1-6])\s*-\s*([12])(?!\d)/);
  if (!m) return null;
  if (m[1]) return '공수' + m[1];
  if (m[2]) return '대수';
  if (m[0].startsWith('미')) return '미적' + (m[3] || (/II/.test(m[0]) ? 2 : 1));
  const elem = m[4] === '초' || +m[5] >= 4 || (m[4] !== '중' && grade >= 1 && grade <= 6 && +m[5] >= 3);
  const lv = (elem ? '초' : '') + m[5] + '-' + m[6];
  return REP_LV.includes(lv) ? lv : null;
}

/* 분기(반의 달 수에 맞춤) */
const repTermKey = (date, n) => termInfo(date, n).key;
function repShift(key, n, step) {
  const [y, m] = key.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 + step * n, 1));
  return termInfo(d.toISOString().slice(0, 10), n).key;
}

/* 총 회차 / 오늘까지 했어야 할 날 / 결석 */
function repAttend(c, s, term, n) {
  const model = calModel(c, term, n), now = today();
  const planned = Object.keys(model.num).sort(), due = planned.filter(d => d <= now);
  let absent = 0, unknown = 0, counted = 0;
  due.forEach(d => {
    const x = attCell(c.key, d, s.id);
    if (x.kind === 'none') { if (ATT()[attKey(c.key, d)]) return; unknown++; counted++; return; }   // 그날 반 학생이 아니었으면 뺀다
    counted++;
    if (x.kind !== 'o') absent++;
  });
  return { total: model.total, due: counted, ok: counted - absent, absent, unknown };
}

/* 문자 특이사항을 한 줄로: 인사말·링크를 빼고 첫 문장 */
function repShort(t) {
  const made = ((window.WEAK || {}).short || {})[t];
  if (made) return made;
  const clean = String(t).replace(/https?:\/\/\S+/g, '').replace(/안녕하세요[\^~!.\s]*|어머님[,\s^]*|아버님[,\s^]*|감사합니다[\^~!.\s]*|\^+|ㅠ+|ㅜ+/g, ' ').replace(/\s+/g, ' ').trim();
  const first = clean.split(/(?<=[.!?~])\s+/).find(x => x.length >= 8) || clean;
  return first.length > 42 ? first.slice(0, 41) + '…' : first;
}

/* 업무보고에서 그 학생이 대상인 것만. 같은 이름이 여럿이면 자기 반 것만 */
function repReports(s, names) {
  const out = [], twin = names.filter(x => x === s.name).length > 1;
  Object.entries(MSG().auto || {}).forEach(([k, parts]) => {
    const [cls, date] = k.split('||');
    if (twin && !s.classes.includes(cls)) return;
    Object.values(parts).flat().forEach(x => {
      ['course', 'progress', 'homework'].forEach(f => String(x[f] || '').split(/[\n/]/).forEach(seg => {
        if (!seg.includes(s.name)) return;
        let t = seg;
        names.forEach(o => { if (o !== s.name && o.length >= 3 && !s.name.includes(o) && t.includes(o)) t = t.split(o).join(''); });
        t = t.replace(/\(\s*[,·]*\s*\)/g, '').replace(/\s+/g, ' ').replace(/^[\s\-_,·]+|[\s\-_,·]+$/g, '');
        if (t && t !== s.name) out.push({ d: date, src: '업무보고', t, by: x.teacher || '' });
      }));
    });
  });
  return out;
}

/* 결석 한 줄: 결석(사유) - 보강 … */
function repAbsences(s) {
  const out = [];
  s.classes.forEach(cls => attDates(cls).forEach(d => {
    const x = attCell(cls, d, s.id);
    if (x.kind !== 'x' && x.kind !== 'mk') return;
    const raw = rawAbsent(cls + '||' + d), m = raw.match(new RegExp(s.name + '\\s*(?:\\(([^)]*)\\)|[-:]\\s*([^,/]+))'));
    const why = m ? (m[1] || m[2] || '').trim() : '', mk = slot('mk')[cls + '||' + d + '||' + s.id];
    let plan = '보강 미정', note = why;
    if (x.kind === 'mk') plan = x.m.v ? '영상 보강' : `보강 ${attMd(x.m.d)}`;
    else if (mk && mk.t === 'direct' && mk.d) plan = `보강 ${attMd(mk.d)} 예정`;
    else if (/보강\s*완/.test(why)) { plan = '보강 완료'; note = ''; }
    else if (/이월|보강\s*없/.test(why)) { plan = '보강 없음(이월)'; note = ''; }
    else if (/보강\s*예정/.test(why)) { plan = why.match(/[^,()]*보강\s*예정/)[0].trim(); note = ''; }
    out.push({ d, src: '결석', t: `결석${note ? `(${note})` : ''} - ${plan}`, by: '' });
  }));
  return out;
}

function repEvents(s, names) {
  const out = [];
  Object.entries(MSG().note || {}).forEach(([k, v]) => {
    const [cls, date, sid] = k.split('||');
    if (sid !== s.id || !String(v || '').trim()) return;
    out.push({ d: date, src: '문자', t: repShort(v), full: v, by: (db.classes[cls] || {}).teacher || '' });
  });
  out.push(...repReports(s, names), ...repAbsences(s));
  s.classes.forEach(cls => {
    const pre = attKey(cls, 'memo') + '||';
    Object.entries(ATT()).forEach(([k, v]) => { if (k.startsWith(pre) && v && v.sid === s.id) out.push({ d: v.d, src: '출석부', t: v.t, by: '' }); });
  });
  const pre = `care||${s.id}||m||`;
  Object.entries(repCare()).forEach(([k, v]) => { if (k.startsWith(pre) && v) out.push({ d: v.d, src: '메모', t: v.t, k: v.k, by: v.by, id: k }); });
  const seen = new Set();
  return out.filter(x => { const key = x.id || x.d + x.src + x.t; return seen.has(key) ? false : seen.add(key); });
}

/* ── 약점 ── */
function repScores(s) {
  const rows = [];
  db.exams.forEach(e => {
    if (!KINDS[e.kind] || !e.date || isOutIn(e, s.id) || sideExam(db, e)) return;
    const sc = e.scores[s.id];
    if (!sc) return;
    e.subjects.forEach((x, i) => {
      const v = scoreNum(sc[i]);
      if (v == null || !x.max) return;
      const range = x.range || x.name || '';
      rows.push({ d: e.date, kind: e.kind, name: x.name || '', range, v: Math.round(v / x.max * 100), lv: repLevel(range, s.grade) });
    });
  });
  return rows.sort((a, b) => a.d.localeCompare(b.d));
}
const repUnit = r => String(r).replace(/^.*?\d\s*회차?/, '').replace(/^[\s~.]+/, '').replace(/\(쌍둥이\)/, '').trim() || r;

function repHoles(s, rows, lv) {
  const list = [], types = (((window.WEAK || {}).types || {})[s.id] || {})[lv] || [];
  types.forEach(([label, c, n]) => { if (n >= 2 && n - c >= 2 && c / n < 0.7) list.push({ id: `${lv}|내신|${label}`, src: '내신', t: label, v: `${Math.round(c / n * 100)}% (${c}/${n})` }); });
  const last = {};
  rows.filter(r => r.lv === lv).forEach(r => {
    const deep = /심화/.test(r.name);
    if (r.kind === 'nm') last[(deep ? '심화' : '기본') + '|' + repUnit(r.range)] = r;
    else last[r.kind + '|' + r.d + '|' + r.name] = r;
  });
  Object.entries(last).forEach(([key, r]) => {
    if (r.v >= 70) return;
    const src = r.kind === 'nm' ? key.split('|')[0] : (KIND_SHORT[r.kind] || KINDS[r.kind].label);
    list.push({ id: `${lv}|${src}|${repUnit(r.range)}${r.kind === 'nm' ? '' : '|' + r.d}`, src, t: repUnit(r.range), v: `${r.v}점 (${repMd(r.d)})` });
  });
  return list;
}
const repHas = (s, rows, lv) => rows.some(r => r.lv === lv) || !!((((window.WEAK || {}).types || {})[s.id] || {})[lv] || []).length;

/* ── 화면 ── */
function repCareView(s, c, term, n, names) {
  const a = repAttend(c, s, term, n);
  const all = repEvents(s, names).filter(x => repTermKey(x.d, n) === term).sort((x, y) => y.d.localeCompare(x.d));
  const f = view.rf || 'all', list = all.filter(x => f === 'all' || x.src === f), days = {};
  list.forEach(x => (days[x.d] = days[x.d] || []).push(x));
  const me = window.ME || '', mine = x => !me || FULL_VIEW.includes(me) || x.by === me;
  const tiles = `<div class="rtiles">
    <div><b>${a.total}회</b>총 회차</div>
    <div><b class="${a.absent ? 'bad' : ''}">${a.due ? a.ok + '/' + a.due : '-'}</b>출석 / 오늘까지
      <small class="${a.absent ? 'bad' : 'good'}">${!a.total ? '요일 정보 없음' : !a.due ? '수업 전' : a.absent ? a.absent + '회 결석' : '정상'}</small>
      ${a.unknown ? `<em>기록 없는 ${a.unknown}회는 출석으로 셈</em>` : ''}</div>
    <div><b>${all.filter(x => x.src !== '결석').length}</b>특이사항</div>
    <div><b>${all.filter(x => x.src === '메모').length}</b>선생님 메모</div></div>`;
  const cat = view.rcat || REP_CATS[0];
  const compose = `<div class="rcard"><h3>특이사항 남기기</h3>
    <p class="rpills">${REP_CATS.map(k => `<button data-rcat="${k}" class="${k === cat ? 'on' : ''}">${k}</button>`).join('')}</p>
    <textarea id="rmemo" rows="3" placeholder="${esc(s.name)} 학생에게 있었던 일을 적어 주세요">${esc(view.rdraft && view.rdraft.s === s.id ? view.rdraft.t : '')}</textarea>
    <p class="rrow"><input type="date" id="rdate" value="${esc((view.rdraft && view.rdraft.s === s.id && view.rdraft.d) || today())}"><button class="primary" data-radd="${s.id}">남기기</button></p></div>`;
  const rows = Object.entries(days).map(([d, l]) => `<div class="rday"><div class="rdh">${repMd(d)} <small>${attWeek(d)}</small></div><div class="rits">${l.map(x =>
    `<div class="rit s${REP_SRC.indexOf(x.src)}"><span class="rsrc">${x.src === '메모' ? '메모·' + esc(x.k || '') : x.src}</span>
      ${x.full ? `<details class="rtx"><summary>${esc(x.t)}</summary><p>${esc(x.full)}</p></details>` : `<span class="rtx">${esc(x.t)}</span>`}
      ${x.by ? `<span class="rby">${esc(x.by)}</span>` : ''}${x.id && mine(x) ? `<button data-rdel="${esc(x.id)}">지움</button>` : ''}</div>`).join('')}</div></div>`).join('');
  return `${tiles}${compose}<div class="rcard"><h3>${esc(termInfo(term + '-01', n).label)} 기록</h3>
    <p class="rpills">${['all', ...REP_SRC].map(k => `<button data-rf="${k}" class="${k === f ? 'on' : ''}">${k === 'all' ? '전체' : k} ${k === 'all' ? all.length : all.filter(x => x.src === k).length}</button>`).join('')}</p>
    ${rows || '<p class="empty">이 분기에는 아직 기록이 없습니다.</p>'}</div>`;
}

function repGraph(s, c, term, n) {
  const has = (k, sub) => growPoints(s.id, k, sub).length > 0;
  const kinds = GROW_KINDS.filter(k => has(k[0], 'avg'));
  repGraphNow = null;
  if (!kinds.length) return '<div class="rcard"><h3>📈 성장 그래프</h3><p class="empty">아직 점수가 없습니다.</p></div>';
  const kind = kinds.some(k => k[0] === view.gk) ? view.gk : kinds[0][0];
  const subs = GROW_SUBS.filter(x => has(kind, x[0])), sub = subs.some(x => x[0] === view.gsub) ? view.gsub : 'avg';
  let sum = 0;
  const pts = growPoints(s.id, kind, sub).filter(p => view.rall || repTermKey(p.date, n) === term).map((p, i) => (sum += p.me, { ...p, cum: sum / (i + 1) }));
  const head = `<h3>📈 성장 그래프 <small>${view.rall ? '전체 누적' : esc(termInfo(term + '-01', n).label)} · ${pts.length}회</small></h3>
    <p class="rpills"><button data-rall="" class="${view.rall ? '' : 'on'}">이번 분기</button><button data-rall="1" class="${view.rall ? 'on' : ''}">전체 누적</button></p>
    <p class="rpills">${kinds.map(k => `<button data-rgk="${k[0]}" class="${k[0] === kind ? 'on' : ''}">${k[1]}</button>`).join('')}</p>
    ${subs.length > 1 ? `<p class="rpills">${subs.map(k => `<button data-rgsub="${k[0]}" class="${k[0] === sub ? 'on' : ''}">${k[1]}</button>`).join('')}</p>` : ''}`;
  if (!pts.length) return `<div class="rcard">${head}<p class="empty">이 분기에는 시험 기록이 없습니다. ◀▶ 로 분기를 옮기거나 전체 누적을 눌러 주세요.</p></div>`;
  repGraphNow = { s, c, pts, kind, sub };
  const sel = pts[view.rsel != null && view.rsel < pts.length ? view.rsel : pts.length - 1];
  const scores = sel.e.subjects.map((x, i) => {
    const v = scoreNum((sel.e.scores[s.id] || [])[i]);
    if (v == null || !x.max) return '';
    const others = nums(Object.entries(sel.e.scores).filter(([id]) => !isOutIn(sel.e, id)).map(([, r]) => scoreNum(r[i])));
    const lv = repLevel(x.range || x.name, s.grade);
    return `<div class="rpr"><span>${esc(x.name)}</span><span class="rrg">${esc(x.range || '')}</span><b class="${v / x.max < 0.7 ? 'bad' : ''}">${Math.round(v / x.max * 100)}점</b><span class="rby">평균 ${f1(mean(others) / x.max * 100)}</span>${lv ? `<button data-rjump="${lv}">${lv} 약점 ▼</button>` : '<span></span>'}</div>`;
  }).join('');
  return `<div class="rcard">${head}<div class="growbox">${growDraw(repGraphNow, innerWidth < 700 ? 600 : 1000)}</div>
    <p class="rrow"><button data-rpng="1">🖼 이미지 저장</button></p>
    <p><b>${repMd(sel.date)} ${esc(sel.kind)}</b> <small class="rby">점을 누르면 그 시험이 여기에 나옵니다</small></p>${scores}</div>`;
}

function repScoreView(s, c, term, n) {
  const sub = view.rsub || 'sum', rows = repScores(s);
  const tabs = `<p class="rpills">${[['sum', '종합평가'], ['nm', '누적 테스트'], ['gk', '학평·분기'], ['nae', '내신']].map(([k, v]) => `<button data-rsub="${k}" class="${k === sub ? 'on' : ''}">${v}</button>`).join('')}</p>`;
  if (sub === 'sum') {
    const levels = REP_LV.filter(v => !v.startsWith('초') || repHas(s, rows, v));
    const lv = levels.includes(view.rlv) ? view.rlv : levels.find(v => repHoles(s, rows, v).length) || levels.find(v => repHas(s, rows, v)) || '1-1';
    view.rlv = lv;
    const strip = levels.map(v => { const k = repHas(s, rows, v) ? repHoles(s, rows, v).length : -1;
      return `<button class="rlv ${k < 0 ? 'none' : k ? 'no' : 'ok'}${v === lv ? ' sel' : ''}" data-rlv="${v}">${v}<small>${k < 0 ? '기록 없음' : k ? '구멍 ' + k : '양호'}</small></button>`; }).join('');
    const holes = repHoles(s, rows, lv), types = (((window.WEAK || {}).types || {})[s.id] || {})[lv] || [];
    const body = holes.length ? `<table class="list"><tr><th>보충 완료</th><th>구분</th><th>약한 곳</th><th>근거</th></tr>${holes.map(h => {
      const key = `care||${s.id}||done||${h.id}`, done = repCare()[key];
      return `<tr class="${done ? 'rdone' : ''}"><td><input type="checkbox" data-rdone="${esc(key)}" ${done ? 'checked' : ''}> ${done ? `<small>${repMd(done.d)}</small>` : ''}</td><td>${esc(h.src)}</td><td>${esc(h.t)}</td><td class="bad">${esc(h.v)}</td></tr>`;
    }).join('')}</table>` : `<p class="empty">${repHas(s, rows, lv) ? '70점(70%) 아래인 곳이 없습니다.' : '이 과정의 기록이 아직 없습니다.'}</p>`;
    return `${tabs}${repGraph(s, c, term, n)}<div class="rcard" id="rhole"><h3>과정별 구멍 체크 <small>분기와 상관없이 누적</small></h3><div class="rstrip">${strip}</div>
      <p class="rnav"><button data-rstep="-1">◀</button><b>${lv} 약점</b><button data-rstep="1">▶</button></p>${body}
      ${types.length ? `<details class="fold"><summary>내신 세부 유형 전체 <small>${types.length}</small></summary><table class="list">${types.map(([label, ok, all]) => `<tr><td>${esc(label)}</td><td class="${ok / all < 0.7 ? 'bad' : ''}">${Math.round(ok / all * 100)}% (${ok}/${all})</td></tr>`).join('')}</table></details>` : ''}</div>`;
  }
  if (sub === 'nae') {
    const ex = (((window.WEAK || {}).ex || {})[s.id] || []).slice().reverse();
    return tabs + `<div class="rcard"><h3>내신 대비 시험 <small>26년 2학기 기말</small></h3>${ex.length ? ex.map(x => `<details class="fold"><summary>${repMd(x.d)} ${esc(x.t)} <small>${esc(x.s)}점 · 틀린 ${x.w.length}문항</small></summary>
      <table class="list">${x.w.map(w => `<tr><td>${esc(w[0])}번</td><td>${esc(w[1])}</td><td>${esc(w[2])}</td></tr>`).join('')}</table></details>`).join('') : '<p class="empty">채점 기록이 없습니다.</p>'}</div>`;
  }
  const mine = rows.filter(r => sub === 'nm' ? r.kind === 'nm' : r.kind === 'hl' || r.kind === 'bg'), months = {};
  mine.forEach(r => (months[r.d.slice(0, 7)] = months[r.d.slice(0, 7)] || []).push(r));
  return tabs + `<div class="rcard">${Object.keys(months).sort().reverse().map((m, i) => `<details class="fold"${i ? '' : ' open'}><summary>${m.slice(0, 4)}년 ${+m.slice(5)}월 <small>${months[m].length}건</small></summary>
    <table class="list">${months[m].slice().reverse().map(r => `<tr><td>${repMd(r.d)}</td><td>${esc(r.name)}</td><td>${esc(repUnit(r.range))}</td><td class="${r.v < 70 ? 'bad' : ''}"><b>${r.v}</b></td></tr>`).join('')}</table></details>`).join('') || '<p class="empty">기록이 없습니다.</p>'}</div>`;
}

function repBody(c) {
  const room = Object.values(db.students).filter(s => s.status === '재원');
  const kids = room.filter(s => s.classes.includes(c.key)).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  const head = `<h2>${esc(classLabel(c))}${daysTag(c.key)} <small>${esc(c.teacher)} · 학생 리포트</small></h2>`;
  if (!kids.length) return head + '<p class="empty">이 반에 학생이 없습니다.</p>';
  if (!kids.some(s => s.id === view.gstu)) view.gstu = kids[0].id;
  const s = db.students[view.gstu], n = attMonths(c);
  if (attSnap(c.key)) save();
  const term = view.rq && view.rq.c === c.key ? view.rq.t : repTermKey(today(), n);
  const tab = view.rtab === 'score' ? 'score' : 'care';
  return `${head}<p class="growkids">${kids.map(x => `<button class="chip ${x.id === s.id ? 'on' : ''}" data-rstu="${x.id}">${esc(x.name)}</button>`).join('')}</p>
    <div class="rhero"><span class="rav">${esc(s.name.slice(-2))}</span><div><h3>${esc(s.name)}</h3><small>${esc(gradeLabel(s.grade))} · ${esc(classLabel(c))}</small></div>
      <span class="rq"><button data-rq="-1">◀</button><b>${esc(termInfo(term + '-01', n).label)}</b><button data-rq="1">▶</button></span></div>
    <p class="rseg"><button data-rtab="care" class="${tab === 'care' ? 'on' : ''}">리포트</button><button data-rtab="score" class="${tab === 'score' ? 'on' : ''}">성적 분석</button></p>
    ${tab === 'care' ? repCareView(s, c, term, n, room.map(x => x.name)) : repScoreView(s, c, term, n)}`;
}

function viewRep() {
  const cls = narrow(classList(), true);
  if (view.cls && !cls.some(c => c.key === view.cls)) view.cls = null;
  if (!view.cls && cls.length && (limited() || teacher)) view.cls = cls[0].key;
  const btn = c => `<button class="cls ${view.cls === c.key ? 'on' : ''}" data-cls="${esc(c.key)}">${esc(classLabel(c))}${daysTag(c.key)}<small>${esc(c.teacher)} · ${countIn(c.key)}명</small></button>`;
  const left = listTools(true) + (byMode() !== 'group' ? byPick(cls, btn) : GROUPS.map(gr => {
    const mine = cls.filter(c => trackOf(db, c).group === gr);
    return mine.length ? `<h3>${gr}</h3>` + mine.map(btn).join('') : '';
  }).join(''));
  return `<div class="cols"><aside>${left}</aside><section class="rep">${view.cls ? repBody(db.classes[view.cls]) : '<h2>학생 리포트</h2><p class="empty">왼쪽에서 반을 고르세요.</p>'}</section></div>`;
}

/* 점 누르기: 그래프를 그린 뒤 점마다 손가락으로 누를 수 있는 넓은 투명 원을 덧댄다 */
function repHits() {
  document.querySelectorAll('.rep .growbox circle').forEach((o, i) => {
    const h = o.cloneNode(false);
    h.setAttribute('r', 20); h.setAttribute('fill', 'transparent'); h.setAttribute('stroke', 'none');
    h.dataset.rpt = i; h.style.cursor = 'pointer';
    o.parentNode.appendChild(h);
  });
}

if (typeof document !== 'undefined') {
  const redrawRep = () => { const y = scrollY; render(); scrollTo(0, y); };
  document.addEventListener('input', ev => {   // 분류를 눌러 다시 그려도 쓰던 글·날짜가 남게
    if (ev.target.id === 'rmemo' || ev.target.id === 'rdate') view.rdraft = { s: view.gstu, t: ($('#rmemo') || {}).value || '', d: ($('#rdate') || {}).value || '' };
  });
  document.addEventListener('click', ev => {
    if (view.page !== 'grow') return;
    const pt = ev.target.dataset && ev.target.dataset.rpt;
    if (pt != null) { view.rsel = +pt; return redrawRep(); }
    const b = ev.target.closest && ev.target.closest('.rep button');
    if (!b) return;
    const d = b.dataset, c = db.classes[view.cls];
    if (d.rstu) { view.gstu = d.rstu; view.rsel = view.rlv = null; }
    else if (d.rtab) view.rtab = d.rtab;
    else if (d.rsub) view.rsub = d.rsub;
    else if (d.rf) view.rf = d.rf;
    else if (d.rcat) view.rcat = d.rcat;
    else if (d.rq) { const n = attMonths(c), now = view.rq && view.rq.c === c.key ? view.rq.t : repTermKey(today(), n); view.rq = { c: c.key, t: repShift(now, n, +d.rq) }; view.rsel = null; }
    else if (d.rall != null) { view.rall = !!d.rall; view.rsel = null; }
    else if (d.rgk) { view.gk = d.rgk; view.rsel = null; }
    else if (d.rgsub) { view.gsub = d.rgsub; view.rsel = null; }
    else if (d.rlv) view.rlv = d.rlv;
    else if (d.rstep) { const list = [...document.querySelectorAll('.rep [data-rlv]')].map(x => x.dataset.rlv); view.rlv = list[(list.indexOf(view.rlv) + +d.rstep + list.length) % list.length]; }
    else if (d.rjump) { view.rlv = d.rjump; redrawRep(); const el = document.getElementById('rhole'); if (el) el.scrollIntoView(); return; }
    else if (d.rpng) return void growPng(repGraphNow).catch(() => alert('이미지를 만들지 못했습니다. 화면을 캡처해 주세요.'));
    else if (d.radd) {
      const t = $('#rmemo').value.trim(), day = $('#rdate').value || today();
      if (!t) return;
      repCare()[`care||${d.radd}||m||${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`] = { d: day, k: view.rcat || REP_CATS[0], t, by: window.ME || '실장' };
      view.rdraft = null; view.rf = 'all';
      view.rq = { c: c.key, t: repTermKey(day, attMonths(c)) };
      save(); if (typeof flushNow === 'function') flushNow();
    } else if (d.rdel) {
      if (!confirm('이 메모를 지울까요?')) return;
      delete repCare()[d.rdel];
      save(); if (typeof flushNow === 'function') flushNow();
    } else return;
    redrawRep();
  });
  document.addEventListener('change', ev => {
    const key = ev.target.dataset && ev.target.dataset.rdone;
    if (!key) return;
    if (ev.target.checked) repCare()[key] = { d: today(), by: window.ME || '실장' };
    else delete repCare()[key];
    save(); if (typeof flushNow === 'function') flushNow();
    ev.target.blur(); redrawRep();
  });
}
