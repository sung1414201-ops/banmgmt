/* 출석부: 업무보고의 결석생 칸(문자 화면의 결석 판정과 같음)으로 반·날짜별 출결을 만들고,
   결석 옆에 보강(날짜 / 영상)을 적어 A4 가로 한 장으로 인쇄(PDF)한다.
   업무보고는 최근 몇 주치만 사이트에 들어오므로, 본 날의 출결을 'att' 에 옮겨 적어 분기 전체를 남긴다.
   저장(MSG().att, 반마다 문서 하나 · 자동 삭제 안 함):
     att||반||날짜          {ids:[그날 반 학생], abs:[결석생]}
     att||반||날짜||학생    {d:'보강한 날', v:1(영상 보강)}
     att||반||memo||번호    {d:날짜, sid:학생, t:특이사항} */
const ATT = () => slot('att');
/* 분기가 바뀌어 반 이름이 바뀌어도(같은 gid) 지난 출결은 옛 반 키에 남아 있어 함께 읽고, 지난 날은 그 키에 고쳐 적는다 (2026-12-28) */
const attSibs = cls => { const c = db.classes[cls]; return c && c.gid ? [cls, ...Object.keys(db.classes).filter(k => k !== cls && !db.classes[k].active && db.classes[k].gid === c.gid)] : [cls]; };
const attKey = (cls, ...p) => {
  const key = k => ['att', k, ...p].join('||');
  const has = k => ATT()[key(k)] || (p.length > 1 && p[0] !== 'memo' && ATT()[['att', k, p[0]].join('||')]);
  return key(has(cls) ? cls : attSibs(cls).find(has) || cls);
};
const attWeek = d => '일월화수목금토'[new Date(d + 'T00:00:00Z').getUTCDay()];
const attMd = d => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;

/* 업무보고가 있는 날의 출결을 옮겨 적는다. 바뀐 것이 있으면 true */
function attSnap(cls) {
  const auto = Object.keys(MSG().auto || {}).filter(k => k.startsWith(cls + '||')).map(k => k.split('||')[1]);
  if (!auto.length) return false;
  const room = membersOf(cls), A = ATT();
  let changed = false;
  auto.forEach(date => {
    const k = cls + '||' + date, key = attKey(cls, date), old = A[key];
    /* 그날 반 학생은 처음 적을 때로 고정(나중에 들어온 학생이 지난 날에 출석으로 찍히지 않게) */
    const ids = old ? old.ids : room.map(s => s.id);
    const abs = ids.filter(id => {
      const s = db.students[id];
      if (!s || !room.includes(s)) return old ? old.abs.includes(id) : false;
      return isAbsent(k, s, room);
    });
    if (!old || old.abs.join() !== abs.join()) { A[key] = { ids, abs }; changed = true; }
  });
  return changed;
}

function attSnapAll() {
  let changed = false;
  Object.values(db.classes).filter(c => c.active).forEach(c => { if (attSnap(c.key)) changed = true; });
  return changed;
}

/* 이 반의 수업한 날(옮겨 적은 것 + 지금 업무보고) */
function attDates(cls) {
  const pres = attSibs(cls).map(k => 'att||' + k + '||');
  return [...new Set(Object.keys(ATT()).map(k => { const pre = pres.find(x => k.startsWith(x)); return pre ? k.slice(pre.length) : ''; })
    .filter(d => /^\d{4}-\d\d-\d\d$/.test(d)))].sort();
}

const attMonths = c => (trackOf(db, c).months) || 3;
function termMonths(key, n) {
  const out = []; let [y, m] = key.split('-').map(Number);
  for (let i = 0; i < n; i++) { out.push(`${y}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; y++; } }
  return out;
}

/* 고른 범위(달 하나 또는 분기 전체)의 날짜 */
function attRange(c) {
  const dates = attDates(c.key), n = attMonths(c);
  const terms = [...new Set(dates.map(d => termInfo(d, n).key))].sort().reverse();
  if (!terms.length) terms.push(termInfo(today(), n).key);
  if (!terms.includes(view.aterm)) view.aterm = terms.includes(termInfo(today(), n).key) ? termInfo(today(), n).key : terms[0];
  const months = termMonths(view.aterm, n);
  if (view.amonth !== 'all' && !months.includes(view.amonth)) view.amonth = months.includes(today().slice(0, 7)) ? today().slice(0, 7) : months[0];
  const inTerm = dates.filter(d => termInfo(d, n).key === view.aterm);
  const shown = view.amonth === 'all' ? inTerm : inTerm.filter(d => d.startsWith(view.amonth));
  return { terms, months, inTerm, shown, label: termInfo(view.aterm + '-01', n).label };
}

/* 칸 하나: '' (그날 반 아님) / O / X(보강 전 결석) / 결+보강 */
function attCell(cls, date, sid) {
  const r = ATT()[attKey(cls, date)];
  if (!r || !r.ids.includes(sid)) return { kind: 'none' };
  if (!r.abs.includes(sid)) return { kind: 'o' };
  const m = ATT()[attKey(cls, date, sid)] || {};
  if (m.v) return { kind: 'mk', sub: '영상', m };
  if (m.d) return { kind: 'mk', sub: attMd(m.d), m };
  return { kind: 'x', m };
}

function attStudents(cls, dates) {
  const ids = new Set();
  dates.forEach(d => { const r = ATT()[attKey(cls, d)]; if (r) r.ids.forEach(id => ids.add(id)); });
  if (!dates.length) membersOf(cls).forEach(s => ids.add(s.id));
  return [...ids].map(id => db.students[id]).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
}

function attMemos(cls, dates) {
  const pres = attSibs(cls).map(k => 'att||' + k + '||memo||'), set = new Set(dates);
  const lo = dates[0] || '', hi = dates[dates.length - 1] || '';
  return Object.entries(ATT()).map(([k, v]) => { const pre = pres.find(x => k.startsWith(x)); return pre && v ? { id: k.slice(pre.length), ...v } : null; })
    .filter(v => v && (set.has(v.d) || (v.d >= lo && v.d <= hi))).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
}

const cellHtml = (x, click) => {
  const tag = click ? 'button' : 'span';
  if (x.kind === 'none') return '<span class="an">·</span>';
  if (x.kind === 'o') return '<span class="ao">O</span>';
  if (x.kind === 'x') return `<${tag} class="ax" ${click || ''}>X</${tag}>`;
  return `<${tag} class="amk" ${click || ''}><b>결</b><small>${esc(x.sub)}</small></${tag}>`;
};

/* 학생 한 명의 출결 수: 출석(O)·결석(보강 전)·보강·영상 보강·수업 수 */
function attCount(cls, sid, dates) {
  const r = { o: 0, x: 0, mk: 0, v: 0, n: 0 };
  dates.forEach(d => {
    const c = attCell(cls, d, sid);
    if (c.kind === 'none') return;
    r.n++;
    if (c.kind === 'o') r.o++; else if (c.kind === 'x') r.x++; else { r.mk++; if (c.m && c.m.v) r.v++; }
  });
  return r;
}
const attFrac = q => q.n ? `${q.o}/${q.n}` : '-';

/* 표(화면·인쇄 같이 씀). sums: 오른쪽 끝 작은 칸 [{label, dates}] — 출석일수/수업 수 */
function attTable(c, dates, editable, sums) {
  const studs = attStudents(c.key, dates.concat(...sums.map(x => x.dates)));
  const cols = `<colgroup><col class="cn"><col class="cname"><col class="cg">${dates.map(() => '<col class="cd">').join('')}${sums.map(() => '<col class="cs">').join('')}</colgroup>`;
  const head = dates.map((d, i) => `<th><b>${i + 1}회</b><small>${attMd(d)}(${attWeek(d)})</small></th>`).join('');
  const sumHead = sums.map(x => `<th class="sumh">${x.label}</th>`).join('');
  const rows = studs.map((s, n) => {
    const cells = dates.map(d => {
      const v = attCell(c.key, d, s.id);
      const click = editable && v.kind !== 'none' && v.kind !== 'o' ? `data-amk="${esc(d)}||${esc(s.id)}"` : '';
      const on = editable && view.amk === d + '||' + s.id ? ' class="sel"' : '';
      return `<td${on}>${cellHtml(v, click)}</td>`;
    }).join('');
    const sum = sums.map(x => `<td class="sum">${attFrac(attCount(c.key, s.id, x.dates))}</td>`).join('');
    return `<tr><td>${n + 1}</td><td class="nm">${esc(s.name)}</td><td>${esc(gradeLabel(s.grade))}</td>${cells}${sum}</tr>`;
  }).join('');
  const dense = dates.length > 13 ? ' dense' : '';
  return `<table class="atable${dense}">${cols}<thead><tr><th>번호</th><th>이름</th><th>학년</th>${head}${sumHead}</tr></thead><tbody>${rows || `<tr><td colspan="${dates.length + sums.length + 3}">학생 없음</td></tr>`}</tbody></table>`;
}

/* 분기 합계 표: 달마다 출석일수 + 총 출석·결석(보강 전)·보강·영상 */
function attSummary(c, r) {
  const months = r.months.map(m => ({ m, dates: r.inTerm.filter(d => d.startsWith(m)) })).filter(x => x.dates.length);
  const studs = attStudents(c.key, r.inTerm);
  const cols = `<colgroup><col class="cn"><col class="cname"><col class="cg">${months.map(() => '<col class="cm">').join('')}<col class="cm"><col class="cm"><col class="cm"><col class="cm"></colgroup>`;
  const rows = studs.map((s, n) => {
    const all = attCount(c.key, s.id, r.inTerm);
    return `<tr><td>${n + 1}</td><td class="nm">${esc(s.name)}</td><td>${esc(gradeLabel(s.grade))}</td>${months.map(x => `<td>${attFrac(attCount(c.key, s.id, x.dates))}</td>`).join('')}
      <td class="tot">${attFrac(all)}</td><td>${all.x || ''}</td><td>${all.mk - all.v || ''}</td><td>${all.v || ''}</td></tr>`;
  }).join('');
  return `<table class="atable asum">${cols}<thead><tr><th>번호</th><th>이름</th><th>학년</th>${months.map(x => `<th>${+x.m.slice(5)}월 출석<small>${x.dates.length}회</small></th>`).join('')}
    <th>총 출석<small>${r.inTerm.length}회</small></th><th>결석<small>보강 전</small></th><th>보강</th><th>영상 보강</th></tr></thead><tbody>${rows}</tbody></table>`;
}

const attLegend = '<p class="alegend"><span class="ao">O</span> 출석 <span class="ax">X</span> 결석(보강 전) <span class="amk"><b>결</b><small>12/14</small></span> 보강한 날 <span class="amk"><b>결</b><small>영상</small></span> 영상 보강 · 출석칸은 출석일수/수업 수 · 출결은 업무보고 결석생 기준</p>';

function attClasses() {
  return msgClasses().filter(c => !c.hist);
}

/* 이 달까지의 분기 누적 날짜 */
const attUpTo = (r, m) => r.inTerm.filter(d => d.slice(0, 7) <= m);

/* 출석 체크 작업 상태: 반·날짜가 바뀌면 저장된 기록(없으면 전원 출석)에서 다시 시작 */
function attChk(c) {
  const d = (view.achk && view.achk.cls === c.key && view.achk.d) || today();
  if (!view.achk || view.achk.cls !== c.key || view.achk.d !== d) {
    const old = ATT()[attKey(c.key, d)];
    view.achk = { cls: c.key, d, ids: old ? old.ids.slice() : membersOf(c.key).map(s => s.id), abs: old ? old.abs.slice() : [], saved: !!old };
  }
  return view.achk;
}

/* PL 시간 보강: 보강 칸에 PL 반·시간을 적으면 그 PL 반 화면(한눈에 표 위)에 '보강 오는 학생'으로 뜬다 */
function attPlOptions(sel) {
  return Object.values(db.classes).filter(c => c.active && typeof msgKind === 'function' && msgKind(c) === 'pl')
    .sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }))
    .map(c => `<option value="${esc(c.key)}" ${c.key === sel ? 'selected' : ''}>${esc(classLabel(c))}${rosterOf(c.key) && rosterOf(c.key).days ? ' ' + esc(rosterOf(c.key).days) : ''} · ${esc(c.teacher)}</option>`).join('');
}
function attPlGuests(clsKey, date) {
  const out = [];
  Object.entries(ATT()).forEach(([k, v]) => {
    const p = k.split('||');
    if (p.length === 4 && p[0] === 'att' && v && v.pl && v.pl.c === clsKey && v.d === date) out.push({ sid: p[3], from: p[1], absDate: p[2], f: v.pl.f, t: v.pl.t });
  });
  return out;
}

function viewAtt() {
  const list = attClasses();
  if (!list.some(c => c.key === view.acls)) view.acls = list.length ? list[0].key : null;
  const left = list.map(c => `<button class="cls${coCls(c)} ${view.acls === c.key ? 'on' : ''}" data-acls="${esc(c.key)}">${esc(classLabel(c))}<small>${esc(c.teacher)}${rosterOf(c.key) && rosterOf(c.key).days ? ' · ' + esc(rosterOf(c.key).days) : ''}</small></button>`).join('');
  if (!view.acls) return '<p class="empty">반이 없습니다.</p>';
  const c = db.classes[view.acls];
  if (attSnap(c.key)) save();
  const r = attRange(c);
  const studs = attStudents(c.key, r.shown);
  const pick = `<p class="tabs">${r.months.map(m => `<button data-amonth="${m}" class="${view.amonth === m ? 'on' : ''}">${+m.slice(5)}월</button>`).join('')}
    <button data-amonth="all" class="${view.amonth === 'all' ? 'on' : ''}">분기 전체</button>
    ${r.terms.length > 1 ? `<select data-aterm>${r.terms.map(t => `<option value="${t}" ${t === view.aterm ? 'selected' : ''}>${esc(termInfo(t + '-01', attMonths(c)).label)}</option>`).join('')}</select>` : ''}
    <span class="adown"><button class="primary" data-aprint>PDF 다운</button> <button data-axlsx>엑셀 다운</button></span></p>`;
  let edit = '';
  if (view.amk) {
    const [d, sid] = view.amk.split('||'), s = db.students[sid], m = ATT()[attKey(c.key, d, sid)] || {};
    if (s && r.shown.includes(d)) edit = `<div class="abox"><b>${esc(s.name)}</b> · ${attMd(d)}(${attWeek(d)}) 결석 보강
      <label>보강한 날 <input type="date" id="amkd" value="${esc(m.d || '')}"></label>
      <label><input type="checkbox" id="amkv" ${m.v ? 'checked' : ''}> 영상 보강</label>
      <span class="amkpl"><label>PL 시간에 보강 <select id="amkpl"><option value="">안 함</option>${attPlOptions((m.pl || {}).c)}</select></label>
        <input type="time" id="amkf" value="${esc((m.pl || {}).f || '')}"> ~ <input type="time" id="amkt" value="${esc((m.pl || {}).t || '')}"> <small>고른 PL 반 선생님 화면에 '보강 오는 학생'으로 뜹니다</small></span>
      <button class="primary" data-amksave>저장</button> <button data-amkdel>보강 지우기</button> <button data-amkclose>닫기</button></div>`;
  }
  /* 출석 체크: 날짜를 고르고 이름을 눌러 결석을 표시 → 저장하면 출석부·문자 화면의 결석 표시에 같이 반영 */
  const ck = attChk(c);
  const chkBox = `<div class="abox achk"><h3>출석 체크 <small>이름을 누르면 결석(빨강) · 다시 누르면 출석 · 저장해야 반영됩니다</small></h3>
    <p><input type="date" id="achkd" value="${esc(ck.d)}"> <span class="hint">${ck.saved ? '이 날은 이미 기록됨(고쳐서 다시 저장 가능)' : '아직 기록 없음'}</span></p>
    <p class="achips">${ck.ids.map(id => { const s = db.students[id]; return s ? `<button data-achk="${esc(id)}" class="chip ${ck.abs.includes(id) ? 'absent on' : ''}">${ck.abs.includes(id) ? '결석 ' : '✓ '}${esc(s.name)}</button>` : ''; }).join('') || '<span class="empty">학생이 없습니다</span>'}</p>
    <p><button class="primary" data-achksave>출석 저장 <small>(출석 ${ck.ids.length - ck.abs.length} · 결석 ${ck.abs.length})</small></button></p></div>`;
  const memos = attMemos(c.key, r.shown);
  const memoBox = `<h3>특이사항 <small>지각·조퇴 등 · 인쇄 아래칸에 나옵니다</small></h3>
    ${memos.map(x => `<p class="amemo">${attMd(x.d)} <b>${esc((db.students[x.sid] || {}).name || '')}</b> ${esc(x.t)} <button data-amemodel="${esc(x.id)}">지우기</button></p>`).join('') || '<p class="empty">없음</p>'}
    <p class="amemoadd"><input type="date" id="amd" value="${esc(r.shown[r.shown.length - 1] || today())}">
      <select id="ams"><option value="">학생</option>${studs.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select>
      <input id="amt" placeholder="예: 20분 지각, 조퇴(병원)" style="flex:1">
      <button data-amemoadd>더하기</button></p>`;
  const table = view.amonth === 'all'
    ? `<h3>분기 합계</h3><div class="awrap">${attSummary(c, r)}</div><h3>전체 회차</h3><div class="awrap">${attTable(c, r.inTerm, true, [{ label: '총 출석', dates: r.inTerm }])}</div>`
    : `<div class="awrap">${attTable(c, r.shown, true, [{ label: '이달<br>출석', dates: r.shown }, { label: '누적<br>출석', dates: attUpTo(r, view.amonth) }])}</div>`;
  return `<div class="cols"><aside><h3>반</h3>${left}</aside><section>
    <h2>${esc(classLabel(c))} 출석부 <small>${esc(c.teacher)} · ${esc(r.label)}</small></h2>
    ${chkBox}${pick}${attLegend}<p class="hint">X 나 결석 칸을 누르면 보강한 날·영상 보강을 적습니다. 결석 자체는 업무보고(문자 화면의 결석 표시)를 따릅니다.</p>
    ${table}${edit}${memoBox}</section></div>`;
}

/* 인쇄: A4 가로, 모든 장 같은 글씨·칸 크기(10pt). 분기 전체 = 달마다 한 장 + 분기 합계 한 장 */
function attPrint() {
  const c = db.classes[view.acls]; if (!c) return;
  const r = attRange(c), tt = window.TIMETABLE && TIMETABLE.classes && TIMETABLE.classes[c.key];
  const time = tt ? [...new Set(Object.values(tt))].join(' · ') : '';
  const days = (rosterOf(c.key) || {}).days || '';
  const head = title => `<div class="ahead"><div class="acls">${esc(classLabel(c))}</div><div class="atitle">출석부<small>${esc(title)}</small></div>
    <div class="ainfo">${days ? `<span>${esc(days)}${time ? ' ' + esc(time) : ''}</span>` : ''}<span>담임 <b>${esc(c.teacher)}</b> Tr</span></div></div>`;
  const foot = '<div class="afoot">CMS 서초센터 · ' + esc(today()) + ' 출력</div>';
  const monthPage = m => {
    const dates = r.inTerm.filter(d => d.startsWith(m)), memos = attMemos(c.key, dates), blank = Math.max(0, 3 - memos.length);
    return `<section class="page land att-page">${head(`${m.slice(0, 4)}년 ${+m.slice(5)}월`)}
      ${attTable(c, dates, false, [{ label: '이달<br>출석', dates }, { label: '누적<br>출석', dates: attUpTo(r, m) }])}${attLegend}
      <table class="amemos"><colgroup><col class="cmd"><col class="cmn"><col></colgroup><thead><tr><th>날짜</th><th>이름</th><th>특이사항</th></tr></thead><tbody>
        ${memos.map(x => `<tr><td>${attMd(x.d)}(${attWeek(x.d)})</td><td>${esc((db.students[x.sid] || {}).name || '')}</td><td class="l">${esc(x.t)}</td></tr>`).join('')}
        ${'<tr><td>&nbsp;</td><td></td><td></td></tr>'.repeat(blank)}</tbody></table>${foot}</section>`;
  };
  const sumPage = () => `<section class="page land att-page">${head(r.label + ' 분기 합계')}${attSummary(c, r)}
    <p class="alegend">출석 = 출석일수/수업 수 · 결석(보강 전)은 보강 기록이 없는 결석 · 보강·영상 보강은 결석 뒤 보강한 횟수</p>${foot}</section>`;
  const pages = view.amonth === 'all'
    ? r.months.filter(m => r.inTerm.some(d => d.startsWith(m))).map(monthPage).join('') + sumPage()
    : monthPage(view.amonth);
  $('#print').innerHTML = `<div class="printbar"><b>출석부 · ${esc(classLabel(c))}</b> <button class="primary" data-doprint>PDF로 저장</button> <button data-closeprint>닫기</button>
    <span>다음 창에서 대상을 'PDF로 저장'으로 고르고 [저장] → 받은 PDF를 흑백으로 인쇄하세요 (용지 A4 가로)</span></div>${pages}`;
  document.body.classList.add('previewing');
  document.title = `출석부_${classLabel(c)}_${view.amonth === 'all' ? view.aterm + '분기' : view.amonth}`;
  window.scrollTo(0, 0);
}

/* 엑셀(.xlsx) 내려받기: 화면 표와 같은 내용(달: 이달·누적 출석 / 분기 전체: 달별·총 출석), A4 가로, 흑백 */
function attXlsx() {
  const c = db.classes[view.acls]; if (!c) return;
  const r = attRange(c), all = view.amonth === 'all', dates = all ? r.inTerm : r.shown;
  const sums = all
    ? [...r.months.map(m => ({ label: `${+m.slice(5)}월 출석`, dates: r.inTerm.filter(d => d.startsWith(m)) })).filter(x => x.dates.length), { label: '총 출석', dates: r.inTerm }]
    : [{ label: '이달 출석', dates }, { label: '누적 출석', dates: attUpTo(r, view.amonth) }];
  const studs = attStudents(c.key, dates);
  const tt = window.TIMETABLE && TIMETABLE.classes && TIMETABLE.classes[c.key];
  const time = tt ? [...new Set(Object.values(tt))].join(' · ') : '', days = (rosterOf(c.key) || {}).days || '';
  const title = all ? r.label + ' 분기 전체' : `${view.amonth.slice(0, 4)}년 ${+view.amonth.slice(5)}월`;
  const H = v => ({ v, fill: 'D9D9D9' }), C = v => ({ v });
  const end = colName(2 + dates.length + sums.length);
  const rows = [[{ v: `${classLabel(c)} 출석부  (${title})`, title: true }],
    [C(`${days}${time ? ' ' + time : ''}   담임 ${c.teacher} Tr`)],
    [H('번호'), H('이름'), H('학년'), ...dates.map((d, i) => H(`${i + 1}회\n${attMd(d)}(${attWeek(d)})`)), ...sums.map(x => H(x.label))]];
  studs.forEach((s, n) => {
    const cells = dates.map(d => {
      const v = attCell(c.key, d, s.id);
      return C(v.kind === 'o' ? 'O' : v.kind === 'x' ? 'X' : v.kind === 'mk' ? '결 ' + v.sub : '');
    });
    rows.push([C(n + 1), C(s.name), C(gradeLabel(s.grade)), ...cells, ...sums.map(x => C(attFrac(attCount(c.key, s.id, x.dates))))]);
  });
  rows.push([C('O 출석 · X 결석(보강 전) · 결 12/14 = 보강한 날 · 결 영상 = 영상 보강 · 출석칸 = 출석일수/수업 수')], [H('날짜'), H('이름'), H('특이사항')]);
  const merges = [`A1:${end}1`, `A2:${end}2`, `A${studs.length + 4}:${end}${studs.length + 4}`, `C${studs.length + 5}:${end}${studs.length + 5}`];
  const memos = attMemos(c.key, dates), blank = Math.max(0, 3 - memos.length);
  [...memos.map(m => [`${attMd(m.d)}(${attWeek(m.d)})`, (db.students[m.sid] || {}).name || '', m.t]), ...Array(blank).fill(['', '', ''])].forEach(m => {
    rows.push([C(m[0]), C(m[1]), C(m[2])]);
    merges.push(`C${rows.length}:${end}${rows.length}`);
  });
  saveBlob(`출석부_${classLabel(c)}_${all ? view.aterm + ' 분기' : view.amonth}.xlsx`,
    xlsx('출석부', rows, [5, 9, 6, ...dates.map(() => 7.5), ...sums.map(() => 9)], merges, [30, 20, 32], true));
}

/* 이름 옆 오늘 출결 버튼(반 화면): 누른 쪽이 켜지고, 다시 누르면 지움. 업무보고가 없는 반(PL 등)도 여기서 직접 체크 */
function attMarkOf(cls, sid, date) {
  const r = ATT()[attKey(cls, date)];
  return r && r.ids.includes(sid) ? (r.abs.includes(sid) ? 'x' : 'o') : null;
}
function attKidBtns(cls, sid, date, shown) {
  date = date || today();
  const m = shown !== undefined ? shown : attMarkOf(cls, sid, date);
  return ` <span class="kmk"><button data-kmark="${esc(sid)}|o|${date}" class="${m === 'o' ? 'on o' : ''}">출석</button><button data-kmark="${esc(sid)}|x|${date}" class="${m === 'x' ? 'on x' : ''}">결석</button></span>`;
}
/* 출석 한 칸 저장(v: 'o' 출석 · 'x' 결석 · null 지움). 출석부·문자 화면의 결석 표시가 같이 바뀐다 */
function attSet(cls, date, sid, v) {
  const key = attKey(cls, date), k = cls + '||' + date, old = ATT()[key] || { ids: [], abs: [] };
  const ids = old.ids.filter(x => x !== sid), abs = old.abs.filter(x => x !== sid);
  if (v) { ids.push(sid); if (v === 'x') abs.push(sid); MSG().absent[k + '||' + sid] = v === 'x'; } else delete MSG().absent[k + '||' + sid];
  if (ids.length) ATT()[key] = { ids, abs }; else delete ATT()[key];
}
document.addEventListener('click', ev => {
  const b = ev.target.closest && ev.target.closest('[data-kmark]');
  if (!b) return;
  ev.preventDefault(); ev.stopPropagation();
  const cls = view.cls; if (!cls || !db.classes[cls]) return;
  const [sid, v, dt] = b.dataset.kmark.split('|'), date = dt || today();
  attSet(cls, date, sid, attMarkOf(cls, sid, date) === v ? null : v);
  save(); render();
}, true);
document.addEventListener('click', ev => {
  const t = ev.target.closest && ev.target.closest('[data-acls],[data-amonth],[data-aprint],[data-axlsx],[data-amk],[data-amksave],[data-amkdel],[data-amkclose],[data-amemoadd],[data-amemodel],[data-achk],[data-achksave]');
  if (!t || view.page !== 'att') return;
  const d = t.dataset, c = db.classes[view.acls];
  if (d.acls) { view.acls = d.acls; view.amk = null; view.amonth = null; view.aterm = null; }
  else if (d.amonth) { view.amonth = d.amonth; view.amk = null; }
  else if ('aprint' in d) return attPrint();
  else if ('axlsx' in d) return attXlsx();
  else if (d.achk) { const ck = attChk(c), i = ck.abs.indexOf(d.achk); if (i < 0) ck.abs.push(d.achk); else ck.abs.splice(i, 1); }
  else if ('achksave' in d) {
    const ck = attChk(c), k = c.key + '||' + ck.d;
    ATT()[attKey(c.key, ck.d)] = { ids: ck.ids.slice(), abs: ck.abs.filter(id => ck.ids.includes(id)) };
    ck.ids.forEach(id => { MSG().absent[k + '||' + id] = ck.abs.includes(id); });   // 문자 화면의 결석 표시와 같은 값
    ck.saved = true; view.amonth = view.amonth || null; save();
  }
  else if (d.amk) view.amk = view.amk === d.amk ? null : d.amk;
  else if ('amkclose' in d) view.amk = null;
  else if ('amksave' in d || 'amkdel' in d) {
    const [date, sid] = view.amk.split('||'), k = attKey(c.key, date, sid);
    const dv = ($('#amkd') || {}).value || '', vv = !!($('#amkv') || {}).checked;
    const pc = ($('#amkpl') || {}).value || '', pf = ($('#amkf') || {}).value || '', pt = ($('#amkt') || {}).value || '';
    if (pc && !dv) { alert('PL 시간에 보강하려면 보강한 날을 먼저 적어 주세요.'); return; }
    if ('amkdel' in d || (!dv && !vv && !pc)) delete ATT()[k];
    else ATT()[k] = Object.assign({}, dv ? { d: dv } : {}, vv ? { v: 1 } : {}, pc ? { pl: { c: pc, f: pf, t: pt } } : {});
    view.amk = null; save();
  }
  else if ('amemoadd' in d) {
    const dd = $('#amd').value, sid = $('#ams').value, tx = $('#amt').value.trim();
    if (!dd || !tx) { alert('날짜와 특이사항을 적어 주세요.'); return; }
    ATT()[attKey(c.key, 'memo', Date.now().toString(36))] = { d: dd, sid, t: tx };
    save();
  }
  else if (d.amemodel) { delete ATT()[attKey(c.key, 'memo', d.amemodel)]; save(); }
  render();
});
document.addEventListener('change', ev => {
  if (view.page === 'att' && ev.target.id === 'achkd' && ev.target.value) { view.achk = { cls: view.acls, d: ev.target.value }; render(); return; }
  if (view.page === 'att' && ev.target.matches('[data-aterm]')) { view.aterm = ev.target.value; view.amonth = null; view.amk = null; render(); }
});

/* 실장 화면: 켤 때마다 모든 반의 업무보고 출결을 옮겨 적는다(업무보고는 최근 3주치만 들어오므로) */
setTimeout(function attBoot() {
  if (window.ME || typeof db === 'undefined' || !db.classes) return;
  if (typeof MSG_SYNC !== 'undefined' && !MSG_SYNC.prev) return setTimeout(attBoot, 4000);
  if (attSnapAll()) save();
}, 6000);
