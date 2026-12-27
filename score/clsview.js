/* 반 화면 새 모양(2026-12-19): 반 머리(◀ 분기 ▶) → 진도 달력 → 누적모의·학평/분기(접힘) → 지난 기록(접힘).
   [시험 범위·진도]·[반 설정]은 뜨는 창(✕ · 바깥 누르기 · 뒤로가기로 창만 닫힘). */

/* ── 분기 ◀ ▶ ── */
function quarterNav(terms, months) {
  if (!months) return '';
  const keys = Object.keys(terms).sort(), i = keys.indexOf(view.term);
  const arrow = (k, t) => k ? `<button class="qa" data-term="${k}">${t}</button>` : `<button class="qa" disabled>${t}</button>`;
  return `<span class="qnav">${arrow(keys[i - 1], '◀')}<b>${esc(terms[view.term] || '')}</b>${arrow(keys[i + 1], '▶')}</span>`;
}

function classHead(c, t, terms, room) {
  const deep = deepTeachers(db, c);
  return `<h2>${esc(classLabel(c))}${daysTag(c.key)} <small>${t.group} · ${room}명</small></h2>
    <div class="chead">${quarterNav(terms, t.months)}<span class="who">담임 <b>${esc(c.teacher || '-')}</b>${deep.length ? ` · 심화 <b>${esc(deep.join(', '))}</b>` : ''}</span></div>
    <p class="cbtns"><button class="tomsg" data-tomsg="${esc(c.key)}">💬 문자 보내기</button> <button data-pop="range:${esc(c.key)}">📘 시험 범위·진도</button>${window.ME ? '' : ` <button data-pop="set:${esc(c.key)}">⚙ 반 설정</button>`}</p>`;
}

/* ── 진도 달력 ── */
const addDay = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const wdayOf = d => '일월화수목금토'[new Date(d + 'T00:00:00Z').getUTCDay()];

function calModel(c, term, months) {
  const first = term + '-01';
  const [y, m] = term.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + months, 0)).toISOString().slice(0, 10);
  const tests = testDays(c, term), tag = {};
  tests.forEach(([d, label]) => { (tag[d] = tag[d] || []).push(label); });
  const fam = planFam(c);
  if (!tests.length) {
    ['hl', 'bg'].forEach(kind => plansFor(c, kind).forEach(x => {
      const d = firstClassDay(c, x.from, x.to);
      if (d && d >= first && d <= last) (tag[d] = tag[d] || []).push(kind === 'hl' ? '학평' : '분기');
    }));
  }
  const open = ((window.ROSTER || {}).starts || {})[c.key];
  const start = open && open >= first && open <= last ? open : first;
  const end = (tests.find(x => x[1] === '종강') || [last])[0];
  const days = daysOf(c.key), num = {};
  let n = 0;
  /* 분기 첫 달 앞 주(12월 말)에 개강하는 반: 테스트 첫 날부터 센다 */
  const early = tests.length && tests[0][0] < first && tests[0][0] >= addDay(first, -7) ? tests[0][0] : '';
  for (let d = early || start; d <= end; d = addDay(d, 1)) {
    const off = offDay(d, fam) || (tag[d] || []).includes('휴강');
    if (days.includes(wdayOf(d)) && !off) num[d] = ++n;
  }
  if (open && start === open) (tag[open] = tag[open] || []).unshift('개강');
  OFF_DAYS.forEach(x => { for (let d = x.from; d <= x.to; d = addDay(d, 1)) if (d >= first && d <= last && offDay(d, fam) && !(tag[d] || []).includes('휴강')) (tag[d] = tag[d] || []).push('휴강'); });
  return { first, last, early, tag, num, total: n, lessons: datesOf(c.key).filter(d => d >= first && d <= last) };
}

function dayPanel(c, date, model) {
  if (!date) return '<p class="empty">날짜를 누르면 그날 진도·과제가 나옵니다.</p>';
  const k = c.key + '||' + date;
  const parts = PARTS.map(([part, label]) => {
    const l = lessonOf(k, part);
    if (!hasLesson(l)) return '';
    return `<div class="dpart ${part}"><b>${label}</b>${l.course ? ` <small>${esc(l.course)}</small>` : ''}
      ${l.progress ? `<p><i>진도</i> ${esc(l.progress)}</p>` : ''}${l.homework ? `<p><i>과제</i> ${esc(l.homework)}</p>` : ''}</div>`;
  }).join('');
  const tags = (model.tag[date] || []).map(x => `<em class="ctag">${esc(x)}</em>`).join('');
  return `<h4>${+date.slice(5, 7)}월 ${+date.slice(8)}일 (${wdayOf(date)}) ${model.num[date] ? `<small>${model.num[date]}회</small>` : ''} ${tags}</h4>
    ${parts || '<p class="empty">기록 없음</p>'}`;
}

function classCalendar(c, t) {
  if (!t.months || !view.term) return '';
  const model = calModel(c, view.term, t.months);
  const months = termMonths(view.term, t.months);
  if (view.calKey !== c.key + '|' + view.term) {
    view.calKey = c.key + '|' + view.term;
    const now = today();
    view.calm = months.includes(now.slice(0, 7)) ? now.slice(0, 7) : months[0];
    view.cday = model.lessons[0] || (now >= model.first && now <= model.last ? now : '');
    if (view.cday) view.calm = view.cday.slice(0, 7);
  }
  if (!months.includes(view.calm)) view.calm = months[0];
  const i = months.indexOf(view.calm), ym = view.calm;
  const [y, m] = ym.split('-').map(Number);
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const size = new Date(Date.UTC(y, m, 0)).getUTCDate();
  let cells = '';
  for (let n = 1 - lead; n <= size; n++) {
    const d = n > 0 ? `${ym}-${String(n).padStart(2, '0')}` : addDay(`${ym}-01`, n - 1);
    if (n <= 0 && !(i === 0 && model.early && d >= model.early)) { cells += '<span></span>'; continue; }
    const tags = model.tag[d] || [], num = model.num[d];
    const cls = ['cd', num ? 'has' : '', d === today() ? 'today' : '', d === view.cday ? 'on' : '', model.lessons.includes(d) ? 'rec' : '', tags.includes('휴강') ? 'off' : ''].filter(Boolean).join(' ');
    cells += `<button class="${cls}" data-cday="${d}"><b>${n > 0 ? n : +d.slice(5, 7) + '/' + +d.slice(8)}</b>${num ? `<small>${num}회</small>` : ''}${tags.map(x => `<em>${esc(x)}</em>`).join('')}</button>`;
  }
  const open = typeof isPhone === 'function' && isPhone() ? view.calOpen === c.key : view.calClosed !== c.key;
  return `<details class="fold ccal" data-fold="cal"${open ? ' open' : ''}><summary>📅 진도 달력 <small>총 ${model.total}회</small></summary>
    <div class="calwrap"><div class="calbox">
      <p class="calnav"><button data-calm="${months[i - 1] || ''}"${i ? '' : ' disabled'}>◀</button><b>${y}년 ${m}월</b><button data-calm="${months[i + 1] || ''}"${i < months.length - 1 ? '' : ' disabled'}>▶</button></p>
      <div class="calgrid">${[...'월화수목금토일'].map(w => `<span class="wh">${w}</span>`).join('')}${cells}</div></div>
      <div class="calday2">${dayPanel(c, view.cday, model)}</div></div></details>`;
}

/* ── 성적 접이식 ── */
function scoreFold(c, t, key, title, kinds, list) {
  if (!kinds.length) return '';
  const mine = list.filter(e => kinds.includes(e.kind));
  const done = mine.filter(e => scored(e));
  const rows = kinds.map(k => `<tr><th>${KINDS[k].label}</th><td>${mine.filter(e => e.kind === k).map(e => `<span class="slot">${openButton(e, md(e.date) + ' · ')}${levelTags(e)}</span>`).join(' ') || '<span class="empty">아직 없음</span>'}</td>
    <td class="add"><button class="primary" data-new="${k}">+ ${k === 'nm' ? '회차' : '새 시험'}</button></td></tr>`).join('');
  const table = done.length ? termBlock(c, done, key === 'nm' ? '누적모의고사 <small>기본 / 심화</small>' : '학력평가·분기고사 <small>기본 / 심화</small>', key !== 'nm') : '';
  const open = (view.cfold || {})[key] || (table && view.tedit && table.includes(`data-tedit="${esc(view.tedit)}"`));
  return `<details class="fold cscore" data-fold="${key}"${open ? ' open' : ''}><summary>${title} <small>${done.length ? done.length + '회 입력' : '아직 없음'}</small></summary>
    <table class="list slots">${rows}</table>${table}</details>`;
}

/* 학평·분기 표의 역대평균(서초+대치, 같은 과정)·대치평균(같은 달) 줄. 담임도 본다 */
function histRows(c, done) {
  if (typeof paperAvg !== 'function') return '';
  const line = (label, daechi) => {
    const vals = done.map(e => {
      const ver = examVer(e).ver;
      const per = e.subjects.map(x => { const r = paperAvg(Object.assign({}, e, { subjects: [x], ver }), c, daechi); return r ? r.avg : null; });
      return twoSlots(e, per);
    });
    if (!vals.some(v => v.some(x => x != null))) return '';
    return `<tr class="foot hist"><td>${label}</td>${vals.map((v, i) => `<td>${v.map((x, k) => x == null ? '' : `<span class="sv sv${/기본|심화/.test(done[i].subjects.map(s => s.name).join()) ? k : 0}">${f1(x)}</span>`).join('')}</td>`).join('')}<td></td></tr>`;
  };
  return line('역대평균<br><small>서초+대치</small>', false) + line('대치평균<br><small>같은 달</small>', true);
}

/* ── 뜨는 창 ── */
let pop = null;   // { kind, key, tab }
const POP_TABS = [['prog', '진도'], ['hw', '과제'], ['plan', '진도계획'], ['range', '테스트 범위']];

function popState() { return { v: JSON.parse(JSON.stringify(view)), t: teacher, n: navDepth }; }
function openPop(kind, key) {
  pop = { kind, key, tab: kind === 'range' ? (pop && pop.tab) || 'prog' : '' };
  history.replaceState(popState(), '');
  history.pushState(Object.assign(popState(), { pop: 1 }), '');
  paintPop();
  if (kind === 'range') {
    if ((window.PLAN || {}).config) planLoad().then(paintPop);
    if (typeof pqLoad === 'function') { pqLoad(); if (pqWait) pqWait.then(paintPop); }
  }
}
function dropPop() { pop = pop && { tab: pop.tab }; const el = document.getElementById('popwin'); if (el) el.remove(); document.body.classList.remove('popped'); }
function closePop() { if (history.state && history.state.pop) history.back(); else dropPop(); }

function historyTab(c, field, name) {
  const dates = datesOf(c.key).slice(0, 14);
  const rows = dates.map(d => {
    const got = PARTS.map(([part, label]) => [part, label, lessonOf(c.key + '||' + d, part)[field]]).filter(x => x[2]);
    return got.map(([part, label, text], i) => `<tr class="${i ? '' : 'first'}">${i ? '' : `<th rowspan="${got.length}">${dayLabel(d)}</th>`}<td class="pt ${part}">${label}</td><td>${esc(text)}</td></tr>`).join('');
  }).join('');
  return rows ? `<table class="list lessons">${rows}</table>` : `<p class="empty">업무보고에 ${name} 기록이 없습니다.</p>`;
}

/* 범위의 마지막 단원이 진도(업무보고)·계획에 나오는지. 낱말 대조라 확실하지 않으면 '확인 필요' */
const flatUnit = t => squash(t).replace(/[,·ㆍ]/g, '');
function rangeMark(c, range, subject) {
  const deep = /심화/.test(subject), course = String(subject).replace(/심화|기본|\s/g, '');
  const tail = String(range).replace(/\([^)]*\)/g, ' ').split(/[~∼〜]/).pop().replace(/^\s*\d+\s*[.．]\s*/, '');
  const unit = squash(tail);
  if (unit.length < 2) return ['ask', '확인 필요'];
  const words = (UNIT_WORDS[unit] || [unit]).map(flatUnit);
  const hit = text => words.some(w => flatUnit(text).includes(w));
  const done = datesOf(c.key).some(d => d <= today() && PARTS.some(([part]) => (part === 'adv') === deep && hit(lessonOf(c.key + '||' + d, part).progress)))
    || (window.LESSONS || []).some(l => db.classes[l.cls] && db.classes[l.cls].gid === c.gid && l.date <= today() && (l.part === 'adv') === deep && hit(l.progress));
  if (done) return ['ok', '✓ 수업함'];
  if (!planData) return ['ask', '확인 필요'];
  /* 그 과정의 계획서가 있을 때만 '안 보임'을 말한다. 다른 과정 계획서로 판단하지 않는다 */
  const plans = plansOf(c).filter(p => course && planCourse(p.course).includes(course));
  if (plans.some(p => p.rows.some(r => hit(r[1])))) return ['due', '△ 계획에 있음'];
  return plans.length && UNIT_WORDS[unit] ? ['no', '✕ 계획에 안 보임'] : ['ask', '확인 필요'];
}

function markRanges(box, c) {
  const table = box.querySelector('table.rlist');
  if (!table) return;
  [...table.rows].forEach(tr => {
    if (tr.querySelector('.rmark') || tr.cells.length < 3) return;
    const [kind, mark] = rangeMark(c, tr.cells[2].textContent, tr.cells[1].textContent);
    tr.insertAdjacentHTML('beforeend', `<td><em class="rmark ${kind}">${mark}</em></td>`);
  });
}

function popBody(c) {
  if (pop.kind === 'set') {
    const t = trackOf(db, c);
    return `<div class="course">
      <label>기본 <input data-course="basic" value="${esc(t.basic)}" placeholder="범위"></label>
      <label>심화 <input data-course="deep" value="${esc(t.deep)}" placeholder="없음"></label>
      <label>심화 담당 <input data-course="deepTeacher" value="${esc(deepTeachers(db, c).join(', '))}" placeholder="담임과 같으면 비움"></label>
      <label>분기 <select data-course="months">${[[2, '두 달'], [3, '석 달'], [0, '구분 없음']].map(([v, l]) => `<option value="${v}" ${v === t.months ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
      <p class="hint">반 이름·시간표에서 읽은 값입니다. 다르면 고쳐 주세요.</p>`;
  }
  const tabs = `<p class="tabs">${POP_TABS.map(([k, l]) => `<button data-ptab="${k}" class="${k === pop.tab ? 'on' : ''}">${l}</button>`).join('')}</p>`;
  let body = '';
  if (pop.tab === 'prog') body = historyTab(c, 'progress', '진도');
  else if (pop.tab === 'hw') body = historyTab(c, 'homework', '과제');
  else if (pop.tab === 'plan') body = (window.PLAN || {}).config ? planBody(c) : '<p class="empty">진도계획서는 온라인 화면에서 보입니다.</p>';
  else body = rangeBox(c) + '<p class="hint">✓·△·✕ 는 범위 마지막 단원 이름을 업무보고·진도계획서에서 찾은 것입니다. 참고용입니다.</p>';
  return tabs + body;
}

function paintPop() {
  if (!pop || !pop.kind) return;
  const c = db.classes[pop.key];
  if (!c) return dropPop();
  let el = document.getElementById('popwin');
  if (!el) {
    el = document.createElement('div');
    el.id = 'popwin';
    el.innerHTML = '<div class="popbox"><div class="pophead"><b></b><button data-popx aria-label="닫기">✕</button></div><div class="popbody"></div></div>';
    document.body.appendChild(el);
    document.body.classList.add('popped');
  }
  el.querySelector('.pophead b').textContent = classLabel(c) + (pop.kind === 'set' ? ' · 반 설정' : ' · 시험 범위·진도');
  const body = el.querySelector('.popbody');
  if (pop.kind === 'set' && body.contains(document.activeElement)) return;
  body.innerHTML = popBody(c);
  if (pop.tab === 'range') {
    markRanges(body, c);
    const box = body.querySelector('.rbox');
    if (!box || !box.textContent.trim()) body.insertAdjacentHTML('afterbegin', `<p class="empty">${typeof pqWait !== 'undefined' && pqWait ? '불러오는 중…' : '이 반의 시험 범위 자료가 없습니다.'}</p>`);
  }
}

document.addEventListener('click', ev => {
  const t = ev.target;
  if (!t.closest) return;
  if (t.id === 'popwin' || t.closest('[data-popx]')) return closePop();
  const open = t.closest('[data-pop]');
  if (open) { const [kind, ...k] = open.dataset.pop.split(':'); return openPop(kind, k.join(':')); }
  const tab = t.closest('[data-ptab]');
  if (tab && pop) { pop.tab = tab.dataset.ptab; return paintPop(); }
  /* 창 안에서 문항 분석으로 넘어가면 창을 닫는다 */
  if (t.closest('#popwin [data-pqopen]')) return dropPop();
  const day = t.closest('[data-cday]'), calm = t.closest('[data-calm]');
  if (day) { view.cday = day.dataset.cday; render(); }
  else if (calm && calm.dataset.calm) { view.calm = calm.dataset.calm; render(); }
});
addEventListener('popstate', ev => {
  if (ev.state && ev.state.pop && pop && pop.kind === undefined) return;
  if (!(ev.state && ev.state.pop)) dropPop();
});
addEventListener('keydown', ev => { if (ev.key === 'Escape' && document.getElementById('popwin')) closePop(); });
document.addEventListener('toggle', ev => {
  const box = ev.target;
  if (!box.dataset || !box.dataset.fold) return;
  if (box.dataset.fold === 'cal') { view.calClosed = box.open ? null : view.cls; view.calOpen = box.open ? view.cls : null; }
  else (view.cfold = view.cfold || {})[box.dataset.fold] = box.open;
}, true);
/* 반 설정을 고치면 창 안의 값도 새로 그린다 */
document.addEventListener('change', ev => { if (ev.target.closest && ev.target.closest('#popwin [data-course]')) setTimeout(paintPop, 50); });

/* 휴대폰(600px 미만): 반을 고른 뒤에는 반 목록을 [반 고르기] 버튼으로 접는다. 넓은 화면은 그대로. 2026-12-19 */
function foldClassList() {
  document.querySelectorAll('#app .cols').forEach(cols => {
    if (cols.previousElementSibling && cols.previousElementSibling.classList.contains('pickcls')) return;
    const on = cols.querySelector('aside button.on[data-cls], aside button.cls.on');
    if (!on) return;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'pickcls'; b.textContent = '☰ 반 고르기 ▾';
    b.onclick = ev => { ev.stopPropagation(); const open = cols.classList.toggle('listopen'); cols.classList.toggle('listfold', !open); b.textContent = open ? '☰ 반 목록 닫기 ▴' : '☰ 반 고르기 ▾'; };
    cols.classList.add('listfold');
    cols.before(b);
  });
}
/* 옆으로 넘치는 성적표에는 ◀ ▶ (마우스만 쓰는 컴퓨터에서 회차 넘기기) */
function tableArrows() {
  document.querySelectorAll('#app table.list.term').forEach(t => {
    const has = t.previousElementSibling && t.previousElementSibling.classList.contains('tarrows');
    const box = t.scrollWidth > t.clientWidth + 2 ? t : t.parentElement;
    const over = t.clientWidth > 0 && box.scrollWidth > box.clientWidth + 2;
    if (!over || has) return;
    const p = document.createElement('p');
    p.className = 'tarrows';
    [['◀ 앞 회차', -1], ['다음 회차 ▶', 1]].forEach(([label, dir]) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = label;
      b.onclick = ev => { ev.stopPropagation(); box.scrollBy({ left: dir * Math.max(160, box.clientWidth * .6), behavior: 'smooth' }); };
      p.append(b);
    });
    t.before(p);
  });
}
if (typeof document !== 'undefined') {
  let timer = 0;
  const later = () => { clearTimeout(timer); timer = setTimeout(() => { foldClassList(); tableArrows(); }, 30); };
  new MutationObserver(() => { foldClassList(); tableArrows(); }).observe(document.getElementById('app'), { childList: true, subtree: true });
  document.addEventListener('toggle', later, true);
  addEventListener('resize', later);
}
