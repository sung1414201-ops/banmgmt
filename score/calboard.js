/* 일정·공지 탭: 월간 일정 달력 + 공지. 홈 맨 위의 새 공지 띠. 2026-12-17
   일정 = schedule.js(학평·분기고사·클리닉·휴강·행사) + 월간일정.js(window.CAL: 학원·업무·중학교 시험·학사). 읽기만 한다.
   공지 = MSG().board (키 board||날짜||번호) · 읽음 = MSG().bread (키 board||날짜||번호||이름). 쓰는 사람: 실장·간부(FULL_VIEW). 선생님 쪽 저장은 문자 기록과 같은 길. */
const CAL_KIND = { o: '휴강', p: '학평·분기고사', c: '클리닉', a: '학원', w: '업무', e: '중학교 시험', s: '학사' };
const CAL_ORDER = 'opcawes';
/* 중학교 일정(e 시험·s 학사)은 처음엔 빼고, 체크하면 얹는다. 마지막 체크는 선생님별로 저장(care||_pref — 지워지지 않음) */
const calPrefKey = () => `care||_pref||cal||${boardMe()}`;
const calPref = () => Object.assign({ e: false, s: false, list: false, school: false }, slot('care')[calPrefKey()]);
const calShown = k => k === 'e' || k === 's' ? calPref()[k] : true;

function calAll() {
  const fams = teacher ? new Set(classList().map(planFam).filter(Boolean)) : null;
  const plan = allEvents().filter(x => !x.fam.length || !fams || [...fams].some(f => x.fam.includes(f)))
    .map(x => ({ f: x.from, t: x.to, n: x.label, k: x.off ? 'o' : /클리닉/.test(x.label) ? 'c' : /학력평가|분기고사/.test(x.label) ? 'p' : 'a' }));
  const extra = (window.CAL || []).map(x => ({ f: x.f, t: x.t, n: x.n, k: x.k, s: x.s }));
  return [...plan, ...extra];
}
const calMonth = () => view.cm || (view.cm = today().slice(0, 7));
const calShiftMonth = (ym, n) => { const d = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
/* 학교 일정은 한 줄씩 늘어놓지 않고 같은 일끼리 학교 이름만 묶는다. 자세한 것은 날짜를 누르면 아래에 */
function calCellItems(list) {
  const school = x => (x.k === 'e' || x.k === 's') && x.s;
  const chip = x => `<div class="ci ck-${x.k}" ${x.k === 'p' ? 'data-gopaper="1" title="누르면 시험범위로 갑니다"' : ''}>${esc(x.n)}</div>`;
  const groups = {};
  list.filter(school).forEach(x => { const what = x.n.replace(x.s, '').replace(/[\d·]+학년/, '').trim().replace(/\|/g, ''); (groups[x.k + '|' + what] = groups[x.k + '|' + what] || []).push(x.s); });
  return list.filter(x => !school(x)).map(chip).join('') + Object.entries(groups).map(([g, names]) => { const [k, what] = g.split('|'); return `<div class="ci cgroup ck-${k}"><b>${esc(what)}</b> ${esc([...new Set(names)].join('·'))}</div>`; }).join('');
}

/* 이 달 목록(버튼으로 펴고 접기, 마지막 상태는 선생님별 저장): 시작 날짜마다 한 줄, 학교 일정은 끝나는 날이 같은 것끼리 묶는다. 체크와 상관없이 전부 */
function calMonthList(every, ym, dim) {
  const first = ym + '-01', last = ym + '-' + String(dim).padStart(2, '0'), days = {};
  every.filter(x => x.t >= first && x.f <= last).forEach(x => {
    const till = x.t !== x.f ? ` (~${md(x.t)})` : '';
    (days[x.f] = days[x.f] || []).push(Object.assign({}, x, { n: x.n + till }));
  });
  const rows = Object.keys(days).sort().map(d => `<div class="mrow"><b>${md(d)} (${'일월화수목금토'[new Date(d + 'T00:00:00Z').getUTCDay()]})</b><div>${calCellItems(days[d].sort((a, b) => CAL_ORDER.indexOf(a.k) - CAL_ORDER.indexOf(b.k)))}</div></div>`).join('');
  return rows || '<p class="empty">이 달에 일정이 없습니다.</p>';
}

/* 학교별 한눈표: 보고 있는 달부터 석 달 */
function calSchoolTable(ym) {
  const from = ym + '-01', to = calShiftMonth(ym, 3) + '-01';
  const rows = {};
  (window.CAL || []).filter(x => (x.k === 'e' || x.k === 's') && x.s && x.t >= from && x.f < to).sort((a, b) => a.f.localeCompare(b.f))
    .forEach(x => { (rows[x.s] = rows[x.s] || { e: [], s: [] })[x.k].push(x); });
  const when = x => md(x.f) + (x.t !== x.f ? '~' + md(x.t) : '');
  const what = x => esc(x.n.replace(x.s, '').trim());
  const body = Object.entries(rows).sort((a, b) => ((a[1].e[0] || {}).f || '9').localeCompare((b[1].e[0] || {}).f || '9') || a[0].localeCompare(b[0], 'ko'))
    .map(([name, r]) => `<tr><th>${esc(name)}</th><td>${r.s.map(x => `<div><b>${when(x)}</b> ${what(x)}</div>`).join('') || '-'}</td><td>${r.e.map(x => `<div><b>${when(x)}</b> ${what(x)}${x.m ? ` <small>수학 ${md(x.m)}(추정)</small>` : ''}</div>`).join('') || '-'}</td></tr>`).join('');
  const open = calPref().school;
  const head = `<p><button data-cschool="1" class="cfold">학교별 시험·학사일정 (${+ym.slice(5)}월부터 석 달) ${open ? '접기 ▴' : '펴기 ▾'}</button></p>`;
  if (!open) return head;
  return head + `<div class="cschool">${body ? `<table><tr><th>학교</th><th>학사일정</th><th>시험</th></tr>${body}</table>` : '<p class="empty">이 기간에 학교 일정이 없습니다.</p>'}</div>`;
}

function viewCal() {
  const ym = calMonth(), now = today();
  const every = calAll(), all = every.filter(x => calShown(x.k));
  const pref = calPref();
  const dim = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5), 0)).getUTCDate();
  const w0 = new Date(ym + '-01T00:00:00Z').getUTCDay();
  const on = d => all.filter(x => x.f <= d && d <= x.t).sort((a, b) => CAL_ORDER.indexOf(a.k) - CAL_ORDER.indexOf(b.k));
  const cells = [];
  /* 아래 목록은 누른 날짜만(체크 안 한 학교 일정도 전부). 처음엔 이 달이면 오늘. 같은 날짜를 다시 누르면 끈다(view.cday === '') */
  const pick = view.cday === '' ? '' : view.cday && view.cday.startsWith(ym) ? view.cday : now.startsWith(ym) ? now : '';
  view.cpicked = pick;
  for (let i = 0; i < w0; i++) cells.push('<div class="calday empty"></div>');
  for (let n = 1; n <= dim; n++) {
    const d = ym + '-' + String(n).padStart(2, '0');
    const items = calCellItems(on(d));
    cells.push(`<div class="calday${d === now ? ' today' : ''}${d === pick ? ' pick' : ''}" data-cday="${d}"><b>${n}</b>${items}</div>`);
  }
  const day = every.filter(x => x.f <= pick && pick <= x.t).sort((a, b) => CAL_ORDER.indexOf(a.k) - CAL_ORDER.indexOf(b.k));
  const list = day.map(x => `<div class="trow"><span class="ci ck-${x.k}">${CAL_KIND[x.k]}</span> ${x.t !== x.f ? `<b>${md(x.f)}~${md(x.t)}</b> ` : ''}${x.k === 'p' ? `<a data-gopaper="1">${esc(x.n)}</a> <small>시험범위 보기</small>` : esc(x.n)}</div>`).join('');
  return `<h2>월간 일정</h2>
    <p class="tabs calpick">${[['e', '중학교 시험'], ['s', '중학교 학사일정']].map(([k, v]) => `<label><input type="checkbox" data-cshow="${k}" ${pref[k] ? 'checked' : ''}> ${v}</label>`).join('')}
      <span class="calnav"><button data-calmove="-1">◀</button> <b>${ym.slice(0, 4)}년 ${+ym.slice(5)}월</b> <button data-calmove="1">▶</button> <button data-calmove="0">오늘</button></span></p>
    <div class="calgrid">${'일월화수목금토'.split('').map(w => `<div class="calhead">${w}</div>`).join('')}${cells.join('')}</div>
    <p class="hint">날짜를 누르면 그날 일정이 아래에 나오고, 다시 누르면 닫힙니다. 학력평가·분기고사 글자를 누르면 시험범위로 갑니다.</p>
    ${pick ? `<h3>${md(pick)} (${'일월화수목금토'[new Date(pick + 'T00:00:00Z').getUTCDay()]}) 일정</h3>${list || '<p class="empty">이 날은 일정이 없습니다.</p>'}` : '<p class="empty">날짜를 누르면 그날 일정이 여기에 나옵니다.</p>'}
    <p><button data-clist="1" class="cfold">이 달 일정 목록 ${pref.list ? '접기 ▴' : '펴기 ▾'}</button></p>${pref.list ? calMonthList(every, ym, dim) : ''}
    ${calSchoolTable(ym)}`;
}

/* ---- 공지 ---- */
const boardMe = () => window.ME || '성우진';
const canPost = () => !window.ME || FULL_VIEW.includes(window.ME);
const boardAll = () => Object.entries(slot('board')).filter(([, v]) => v).map(([k, v]) => Object.assign({ k, d: k.split('||')[1], id: k.split('||')[2] }, v))
  .sort((a, b) => (b.pin ? 1 : 0) - (a.pin ? 1 : 0) || String(b.at).localeCompare(String(a.at)));
const boardReadKey = (b, who) => `${b.k}||${who}`;
const boardUnread = who => boardLive().filter(b => !slot('bread')[boardReadKey(b, who)]);
/* 공지가 끝나는 날: 글 쓸 때 고른 「게시 종료일」, 없으면 제목의 날짜(12/28~1/8). 둘 다 없으면 계속 남는다.
   끝난 날 뒤 2일까지는 그대로 보이고, 그다음부터 홈에서 빠져 공지 탭 아래 「지난 공지」로 간다. 지난 공지는 지우지 않는다(2028년 준비 기록) */
const BOARD_GRACE = 2;
function boardEnd(b) { if (b.until) return b.until; const sp = boardSpan(String(b.title || ''), b.d); return sp ? sp[1] : ''; }
function boardEnded(b) { const e = boardEnd(b); return !!e && checkShift(e, BOARD_GRACE) < today(); }
function boardLive() { return boardAll().filter(b => !boardEnded(b)); }
function boardNames() {
  const t = new Set(FULL_VIEW);
  Object.values(db.classes).filter(c => c.active && c.teacher).forEach(c => t.add(plainTeacher(c.teacher)));
  return [...t].sort((a, b) => a.localeCompare(b, 'ko'));
}

/* 공지 본문의 「■ 제목」마다 접는 칸(2026-12-29 실장). 제목에 날짜(12/29, 12/30~1/1)가 있으면 오늘 칸만 펼치고 지남·예정을 적는다 */
function boardSpan(head, posted) {
  const m = head.match(/(\d{1,2})\/(\d{1,2})(?:\s*\([^)]*\))?(?:\s*~\s*(?:(\d{1,2})\/)?(\d{1,2}))?/);
  if (!m) return null;
  const y = +posted.slice(0, 4), pm = +posted.slice(5, 7);
  const iso = (mo, d) => `${mo < pm - 6 ? y + 1 : y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const a = iso(+m[1], +m[2]);
  return [a, m[4] ? iso(+(m[3] || m[1]), +m[4]) : a];
}
function boardBody(b) {
  const html = t => esc(t).replace(/(https:\/\/[^\s<]+?)(?=\)|\s|<|$)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>').replace(/\n/g, '<br>');
  const parts = String(b.text || '').split(/^■\s*/m);
  if (parts.length < 2) return `<div class="ntext">${html(b.text || '')}</div>`;
  const lead = parts.shift().trim(), now = today();
  return (lead ? `<div class="ntext">${html(lead)}</div>` : '') + parts.map(p => {
    const [head, ...rest] = p.split('\n'), sp = boardSpan(head, b.d);
    const st = !sp ? '' : sp[1] < now ? 'past' : sp[0] > now ? 'next' : 'now';
    return `<details class="nsec ${st}"${st === 'now' ? ' open' : ''}><summary>${esc(head)}${st ? ` <em>${st === 'past' ? '지남' : st === 'next' ? '예정' : '지금'}</em>` : ''}</summary><div class="ntext">${html(rest.join('\n').trim())}</div></details>`;
  }).join('');
}

function viewBoard() {
  const me = boardMe(), list = boardLive(), done = boardAll().filter(boardEnded), fresh = new Set(boardUnread(me).map(b => b.k));
  if (fresh.size) { fresh.forEach(k => { slot('bread')[`${k}||${me}`] = 1; }); save(); }
  const names = boardNames();
  const form = canPost() ? `<div class="boardform"><h3>공지 쓰기 <small>모든 선생님에게 보입니다</small></h3>
      <input id="btitle" placeholder="제목" maxlength="80"><textarea id="btext" rows="4" placeholder="내용"></textarea>
      <p><label class="buntil">게시 종료일 <input type="date" id="buntil" min="${today()}"></label> <small>비워 두면 제목의 날짜까지, 날짜가 없으면 계속 보입니다. 끝나고 2일 뒤 「지난 공지」로 넘어갑니다</small></p>
      <p><button class="primary" data-bpost>공지 올리기</button></p></div>` : '';
  const note = (b, i, ended) => {
    const read = names.filter(n => slot('bread')[boardReadKey(b, n)]), left = names.filter(n => !read.includes(n));
    const mine = !window.ME || b.by === me;
    const status = canPost() ? `<details class="fold"><summary>읽음 ${read.length}/${names.length}명</summary><p><small>아직 안 읽음: ${left.map(esc).join(', ') || '없음'}</small></p></details>` : '';
    return `<details class="note${b.pin ? ' pin' : ''}${fresh.has(b.k) ? ' fresh' : ''}"${!ended && (!i || b.pin || fresh.has(b.k)) ? ' open' : ''}><summary><h4>${b.pin ? '📌 ' : ''}${esc(b.title || '(제목 없음)')}${fresh.has(b.k) ? ' <em>새 글</em>' : ''}</h4>
      <span class="meta">${md2(b.d)} · ${esc(b.by || '')}${boardEnd(b) ? ` · ${md(boardEnd(b))}까지` : ''}</span></summary>${boardBody(b)}${status}
      ${!ended && canPost() && mine ? `<p class="acts"><button data-bpin="${esc(b.k)}">${b.pin ? '고정 풀기' : '맨 위 고정'}</button> <button class="danger" data-bdel="${esc(b.k)}">삭제</button></p>` : ''}</details>`;
  };
  const items = list.map((b, i) => note(b, i, false)).join('');
  /* 지난 공지: 분기(두 달)별로 묶어 최근 분기부터 */
  const terms = {};
  done.forEach(b => { const t = termInfo(boardEnd(b), 2); (terms[t.key] = terms[t.key] || { label: t.label, list: [] }).list.push(b); });
  const old = done.length ? `<section class="bdone"><h3>지난 공지 <small>${done.length}건 · 분기별 기록</small></h3>${Object.keys(terms).sort().reverse().map(k => `<details class="fold"><summary>${terms[k].label} · ${terms[k].list.length}건</summary>${terms[k].list.sort((a, b) => b.d.localeCompare(a.d)).map((b, i) => note(b, i, true)).join('')}</details>`).join('')}</section>` : '';
  return `<h2>공지</h2>${form}${items || '<p class="empty">진행 중인 공지가 없습니다.</p>'}${old}`;
}

/* 홈 맨 위: 진행 중인 공지 요약(읽은 뒤에도 끝날 때까지 남는다) + 선생님 홈 */
/* 오늘에 해당하는 「■」칸 가운데 기간이 가장 짧은 것의 첫 줄들 */
function boardToday(b) {
  const now = today();
  const secs = String(b.text || '').split(/^■\s*/m).slice(1).map(p => { const [head, ...rest] = p.split('\n'); return { head: head.trim(), rest, sp: boardSpan(head, b.d) }; })
    .filter(x => x.sp && x.sp[0] <= now && now <= x.sp[1])
    .sort((x, y) => (Date.parse(x.sp[1]) - Date.parse(x.sp[0])) - (Date.parse(y.sp[1]) - Date.parse(y.sp[0])));
  if (!secs.length) return '';
  const lines = secs[0].rest.map(l => l.replace(/^\s*[·•\-]\s*/, '').replace(/https:\/\/\S+/g, '').trim()).filter(Boolean);
  return lines.slice(0, 2).join(' · ') + (lines.length > 2 ? ` 외 ${lines.length - 2}건` : '');
}
function boardBanner() {
  const list = boardLive();
  if (!list.length) return '';
  const fresh = new Set(boardUnread(boardMe()).map(b => b.k));
  const rows = list.slice(0, 3).map(b => { const t = boardToday(b); return `<button type="button" class="hnrow" data-page="board"><b>${esc(b.title || '(제목 없음)')}</b>${fresh.has(b.k) ? '<em>새 글</em>' : ''}${t ? `<small><i>오늘</i> ${esc(t)}</small>` : ''}</button>`; }).join('');
  return `<section class="hnotice${fresh.size ? ' fresh' : ''}"><header>📌 공지${list.length > 3 ? ` <small>${list.length}건 중 3건</small>` : ''}</header>${rows}</section>`;
}
const homeTop = () => boardBanner() + (typeof todoHtml === 'function' ? todoHtml() : '');

document.addEventListener('click', ev => {
  const t = ev.target.closest && ev.target.closest('[data-calmove],[data-cday],[data-clist],[data-cschool],[data-gopaper],[data-bpost],[data-bdel],[data-bpin]');
  if (!t) return;
  const d = t.dataset;
  if ('calmove' in d) { delete view.cday; view.cm = d.calmove === '0' ? today().slice(0, 7) : calShiftMonth(calMonth(), +d.calmove); render(); }
  else if ('clist' in d) { slot('care')[calPrefKey()] = Object.assign(calPref(), { list: !calPref().list }); save(); render(); }
  else if ('cschool' in d) { slot('care')[calPrefKey()] = Object.assign(calPref(), { school: !calPref().school }); save(); render(); }
  else if ('cday' in d) { view.cday = view.cpicked === d.cday ? '' : d.cday; render(); }
  else if ('gopaper' in d) { view = { ...view, page: 'paper', ps: 'range', exam: null, student: null }; render(); }
  else if ('bpost' in d) {
    const title = ($('#btitle').value || '').trim(), text = ($('#btext').value || '').trim();
    if (!title && !text) { alert('제목이나 내용을 적어 주세요.'); return; }
    const id = Date.now().toString(36);
    slot('board')[`board||${today()}||${id}`] = { title, text, by: boardMe(), at: new Date().toISOString(), pin: false, until: $('#buntil').value || '' };
    slot('bread')[`board||${today()}||${id}||${boardMe()}`] = 1;
    save(); render();
  } else if ('bdel' in d) { if (confirm('이 공지를 지울까요?')) { delete slot('board')[d.bdel]; save(); render(); } }
  else if ('bpin' in d) { const b = slot('board')[d.bpin]; if (b) { b.pin = !b.pin; save(); render(); } }
});
document.addEventListener('change', ev => {
  const k = ev.target.dataset && ev.target.dataset.cshow;
  if (!k) return;
  slot('care')[calPrefKey()] = Object.assign(calPref(), { [k]: ev.target.checked });
  save(); render();
});
