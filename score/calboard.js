/* 일정·공지 탭: 월간 일정 달력 + 공지. 홈 맨 위의 새 공지 띠. 2026-12-17
   일정 = schedule.js(학평·분기고사·클리닉·휴강·행사) + 월간일정.js(window.CAL: 학원·업무·중학교 시험·학사). 읽기만 한다.
   공지 = MSG().board (키 board||날짜||번호) · 읽음 = MSG().bread (키 board||날짜||번호||이름). 쓰는 사람: 실장·간부(FULL_VIEW). 선생님 쪽 저장은 문자 기록과 같은 길. */
const CAL_KIND = { o: '휴강', p: '학평·분기고사', c: '클리닉', a: '학원', w: '업무', e: '중학교 시험', s: '학사' };
const CAL_ORDER = 'opcawes';
const CAL_FILTERS = [['all', '전체'], ['aw', '학원·업무'], ['es', '중학교 시험·학사']];

function calAll() {
  const fams = teacher ? new Set(classList().map(planFam).filter(Boolean)) : null;
  const plan = allEvents().filter(x => !x.fam.length || !fams || [...fams].some(f => x.fam.includes(f)))
    .map(x => ({ f: x.from, t: x.to, n: x.label, k: x.off ? 'o' : /클리닉/.test(x.label) ? 'c' : /학력평가|분기고사/.test(x.label) ? 'p' : 'a' }));
  const extra = (window.CAL || []).map(x => ({ f: x.f, t: x.t, n: x.n, k: x.k, s: x.s }));
  return [...plan, ...extra];
}
const calMonth = () => view.cm || (view.cm = today().slice(0, 7));
const calShiftMonth = (ym, n) => { const d = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const calFilterOk = k => { const f = view.cf || 'all'; return f === 'all' || f.includes(k) || (f === 'aw' && ['o', 'p', 'c'].includes(k)); };

function viewCal() {
  const ym = calMonth(), now = today();
  const all = calAll().filter(x => calFilterOk(x.k));
  const dim = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5), 0)).getUTCDate();
  const w0 = new Date(ym + '-01T00:00:00Z').getUTCDay();
  const on = d => all.filter(x => x.f <= d && d <= x.t).sort((a, b) => CAL_ORDER.indexOf(a.k) - CAL_ORDER.indexOf(b.k));
  const cells = [];
  for (let i = 0; i < w0; i++) cells.push('<div class="calday empty"></div>');
  for (let n = 1; n <= dim; n++) {
    const d = ym + '-' + String(n).padStart(2, '0');
    const items = on(d).map(x => `<div class="ci ck-${x.k}" ${x.k === 'p' ? 'data-gopaper="1" title="누르면 시험지 범위표로 갑니다"' : ''}>${esc(x.n)}</div>`).join('');
    cells.push(`<div class="calday${d === now ? ' today' : ''}"><b>${n}</b>${items}</div>`);
  }
  const month = all.filter(x => x.t >= ym + '-01' && x.f <= ym + '-' + String(dim).padStart(2, '0')).sort((a, b) => a.f.localeCompare(b.f) || CAL_ORDER.indexOf(a.k) - CAL_ORDER.indexOf(b.k));
  const list = month.map(x => `<div class="trow"><span class="ci ck-${x.k}">${CAL_KIND[x.k]}</span> <b>${md(x.f)}${x.t !== x.f ? '~' + md(x.t) : ''}</b> ${x.k === 'p' ? `<a data-gopaper="1">${esc(x.n)}</a> <small>시험지 범위표 보기</small>` : esc(x.n)}</div>`).join('');
  return `<h2>월간 일정</h2>
    <p class="tabs">${CAL_FILTERS.map(([k, v]) => `<button data-cf="${k}" class="${(view.cf || 'all') === k ? 'on' : ''}">${v}</button>`).join('')}
      <span class="calnav"><button data-calmove="-1">◀</button> <b>${ym.slice(0, 4)}년 ${+ym.slice(5)}월</b> <button data-calmove="1">▶</button> <button data-calmove="0">오늘</button></span></p>
    <div class="calgrid">${'일월화수목금토'.split('').map(w => `<div class="calhead">${w}</div>`).join('')}${cells.join('')}</div>
    <p class="hint">학력평가·분기고사 글자를 누르면 시험지 범위표로 갑니다. 일정은 실장님이 월간 일정표를 받을 때 갱신합니다.</p>
    <h3>이 달 일정 목록</h3>${list || '<p class="empty">이 달에 표시할 일정이 없습니다.</p>'}`;
}

/* ---- 공지 ---- */
const boardMe = () => window.ME || '성우진';
const canPost = () => !window.ME || FULL_VIEW.includes(window.ME);
const boardAll = () => Object.entries(slot('board')).filter(([, v]) => v).map(([k, v]) => Object.assign({ k, d: k.split('||')[1], id: k.split('||')[2] }, v))
  .sort((a, b) => (b.pin ? 1 : 0) - (a.pin ? 1 : 0) || String(b.at).localeCompare(String(a.at)));
const boardReadKey = (b, who) => `${b.k}||${who}`;
const boardUnread = who => boardAll().filter(b => !slot('bread')[boardReadKey(b, who)]);
function boardNames() {
  const t = new Set(FULL_VIEW);
  Object.values(db.classes).filter(c => c.active && c.teacher).forEach(c => t.add(plainTeacher(c.teacher)));
  return [...t].sort((a, b) => a.localeCompare(b, 'ko'));
}

function viewBoard() {
  const me = boardMe(), list = boardAll(), fresh = new Set(boardUnread(me).map(b => b.k));
  if (fresh.size) { fresh.forEach(k => { slot('bread')[`${k}||${me}`] = 1; }); save(); }
  const names = boardNames();
  const form = canPost() ? `<div class="boardform"><h3>공지 쓰기 <small>모든 선생님에게 보입니다</small></h3>
      <input id="btitle" placeholder="제목" maxlength="80"><textarea id="btext" rows="4" placeholder="내용"></textarea>
      <p><button class="primary" data-bpost>공지 올리기</button></p></div>` : '';
  const items = list.map(b => {
    const read = names.filter(n => slot('bread')[boardReadKey(b, n)]), left = names.filter(n => !read.includes(n));
    const mine = !window.ME || b.by === me;
    const status = canPost() ? `<details class="fold"><summary>읽음 ${read.length}/${names.length}명</summary><p><small>아직 안 읽음: ${left.map(esc).join(', ') || '없음'}</small></p></details>` : '';
    return `<article class="note${b.pin ? ' pin' : ''}${fresh.has(b.k) ? ' fresh' : ''}"><h4>${b.pin ? '📌 ' : ''}${esc(b.title || '(제목 없음)')}${fresh.has(b.k) ? ' <em>새 글</em>' : ''}</h4>
      <p class="meta">${md2(b.d)} · ${esc(b.by || '')}</p><div class="ntext">${esc(b.text || '').replace(/\n/g, '<br>')}</div>${status}
      ${canPost() && mine ? `<p class="acts"><button data-bpin="${esc(b.k)}">${b.pin ? '고정 풀기' : '맨 위 고정'}</button> <button class="danger" data-bdel="${esc(b.k)}">삭제</button></p>` : ''}</article>`;
  }).join('');
  return `<h2>공지</h2>${form}${items || '<p class="empty">공지가 없습니다.</p>'}`;
}

/* 홈 맨 위: 새 공지 띠 + 선생님 홈 */
function boardBanner() {
  const un = boardUnread(boardMe());
  if (!un.length) return '';
  return `<div class="evbar"><button class="evchip notice" data-page="board"><b>📌 새 공지 ${un.length}건</b> <small>${esc(un[0].title || '')} · 누르면 읽습니다</small></button></div>`;
}
const homeTop = () => boardBanner() + (typeof todoHtml === 'function' ? todoHtml() : '');

document.addEventListener('click', ev => {
  const t = ev.target.closest && ev.target.closest('[data-calmove],[data-cf],[data-gopaper],[data-bpost],[data-bdel],[data-bpin]');
  if (!t) return;
  const d = t.dataset;
  if ('calmove' in d) { view.cm = d.calmove === '0' ? today().slice(0, 7) : calShiftMonth(calMonth(), +d.calmove); render(); }
  else if ('cf' in d) { view.cf = d.cf; render(); }
  else if ('gopaper' in d) { view = { ...view, page: 'paper', ps: 'range', exam: null, student: null }; render(); }
  else if ('bpost' in d) {
    const title = ($('#btitle').value || '').trim(), text = ($('#btext').value || '').trim();
    if (!title && !text) { alert('제목이나 내용을 적어 주세요.'); return; }
    const id = Date.now().toString(36);
    slot('board')[`board||${today()}||${id}`] = { title, text, by: boardMe(), at: new Date().toISOString(), pin: false };
    slot('bread')[`board||${today()}||${id}||${boardMe()}`] = 1;
    save(); render();
  } else if ('bdel' in d) { if (confirm('이 공지를 지울까요?')) { delete slot('board')[d.bdel]; save(); render(); } }
  else if ('bpin' in d) { const b = slot('board')[d.bpin]; if (b) { b.pin = !b.pin; save(); render(); } }
});
