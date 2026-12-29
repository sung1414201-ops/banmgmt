/* 반별 성적표: 공지사항 · 반 그래프 · 학생별 한마디(직접 쓰기) · 한 명씩/한 번에 받기. 공지는 원본 엑셀 성적표의 구성(1~4번)을 따른다 */

/* ---------- 공통 안내(공지) ---------- */
const WEEK = '일월화수목금토';
const dateOf = d => new Date(d + 'T00:00:00');
const dayLabel = (d, month = true) => { const x = dateOf(d); return `${month ? (x.getMonth() + 1) + '월 ' : ''}${x.getDate()}일(${WEEK[x.getDay()]})`; };

/* 기간 안에서 그 반 수업 요일만 골라 적는다(12월 14일(월), 16일(수)). 요일을 모르거나 많으면 'A ~ B' */
function datesFor(from, to, days) {
  if (!from) from = to;
  if (!from) return '';
  if (!to || to <= from) return dayLabel(from);
  const list = [];
  for (let x = dateOf(from), i = 0; i < 15; i++, x.setDate(x.getDate() + 1)) {
    const d = new Date(x - x.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
    if (d > to) break;
    if (days && days.includes(WEEK[x.getDay()])) list.push(d);
  }
  if (!list.length || list.length > 3) return `${dayLabel(from)} ~ ${dayLabel(to)}`;
  return joinDays(list);
}
const joinDays = list => list.map((d, i) => dayLabel(d, !i || d.slice(0, 7) !== list[i - 1].slice(0, 7))).join(', ');

const commonOf = ym => (((typeof db !== 'undefined' && db.courses) || {}).__common || {})[ym] || {};

/* pick: 이 시험 화면에서 고른 날짜 {c:[클리닉], b:[분기고사]}. 안 고른 것은 실장의 공통 일정을 쓴다 */
function commonNotice(e, pick = {}) {
  const c = commonOf(e.date.slice(0, 7)), m = monthOf(e);
  const extra = String(c.extra || '').trim();
  if (e.kind !== 'hl' && e.kind !== 'bg') return extra;
  const k = KINDS[e.kind].label, days = e.cls ? daysOf(e.cls) : '';
  const lines = [`${k}는 100점 만점입니다. 석차백분율은 전체 인원을 100명이라고 했을 때, 학생의 석차입니다.`];
  if (e.kind === 'hl') {
    const mine = key => (pick[key] || []).filter(Boolean).sort();
    const cs = mine('c'), bs = mine('b');
    /* 순서: 화면에서 고른 날짜 → 실장의 공통 일정 → 월간 일정표 */
    const plan = planAfter(e), own = c.cFrom || c.cTo;
    const cFrom = own ? c.cFrom : (plan.clinic || {}).from, cTo = own ? c.cTo : (plan.clinic || {}).to;
    const clinic = cs.length ? joinDays(cs) : datesFor(cFrom, cTo, days);
    const done = clinic && (cs.length ? cs[cs.length - 1] : cTo || cFrom) < today();
    lines.push((clinic ? `${m}월 학력평가 클리닉은 ${clinic}에 ${done ? '진행되었습니다' : '진행될 예정입니다'}. ` : '')
      + '틀린 문제에 대해서는 클리닉을 통해 확실히 알도록 지도하겠습니다.');
    const set = c.bFrom || c.bTo;
    const next = bs.length ? joinDays(bs) : datesFor(set ? c.bFrom : (plan.exam || {}).from, set ? c.bTo : (plan.exam || {}).to, days);
    if (next) lines.push(`분기고사는 ${next}에 진행될 예정입니다.`);
  }
  if (extra) lines.push(extra);
  lines.push('과제는 본인의 성취력과 연관되는 과정이니 집에서 과제를 잘 해올 수 있도록 관심 부탁드립니다. 학원에서도 더욱 열심히 지도하겠습니다.');
  return `[${k}]\n` + lines.map((x, i) => `${i + 1}. ${x}`).join('\n');
}

/* ---------- 학생별 한마디: 선생님이 직접 쓴 글만. 비어 있으면 성적표에 넣지 않는다 ---------- */
const cardKey = (e, sid) => `card||${e.id}||${sid}`;
const cardStore = () => { const m = (db.msg = db.msg || { auto: {} }); return (m.card = m.card || {}); };
const cardComment = (db, e, s) => ((db.msg || {}).card || {})[cardKey(e, s.id)] || '';

/* ---------- 반 화면 ---------- */
const cardMembers = (e, key) => roomOf(db, e).filter(s => e.cls || s.classes.includes(key)).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
function cardExams(key) {
  return db.exams.filter(e => {
    if (e.cls) return examInClass(db, e, key) && scored(e);
    return Object.keys(e.scores).some(id => nums(e.scores[id]).length && db.students[id] && db.students[id].classes.includes(key));
  }).sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
}
const examName = e => `${md(e.date)} ${KINDS[e.kind].label}`;
const fullMark = e => gradeExam(e) ? 100 : stats(e).useSum ? e.subjects.reduce((a, x) => a + x.max, 0) : e.subjects[0].max;

function scoreBars(e, list, h = 230) {
  const st = stats(e), got = list.filter(s => st.of(s.id).value != null);
  if (!got.length) return '';
  const w = 680, max = fullMark(e);
  const here = mean(got.map(s => st.of(s.id).value));
  const all = mean(Object.keys(e.scores).map(id => st.of(id).value).filter(v => v != null));
  const L = 34, T = 40, B = 28, pw = w - L - 6, ph = h - T - B, Y = v => T + ph - ph * Math.min(v, max) / max;
  let g = '';
  for (let i = 0; i <= 4; i++) g += `<line x1="${L}" x2="${w - 6}" y1="${Y(max * i / 4)}" y2="${Y(max * i / 4)}" stroke="#eceff3"/><text x="${L - 6}" y="${Y(max * i / 4) + 3}" text-anchor="end">${Math.round(max * i / 4)}</text>`;
  const gw = pw / got.length, bw = Math.min(44, gw * 0.66);
  got.forEach((s, i) => {
    const v = st.of(s.id).value, x = L + gw * i + (gw - bw) / 2;
    g += `<rect x="${x}" y="${Y(v)}" width="${bw}" height="${T + ph - Y(v)}" rx="3" fill="#1968b3"/><text x="${x + bw / 2}" y="${Y(v) - 4}" text-anchor="middle" font-weight="bold">${f0(v)}</text><text x="${x + bw / 2}" y="${h - 9}" text-anchor="middle"${got.length > 12 ? ' font-size="9"' : ''}>${esc(s.name)}</text>`;
  });
  const same = !e.cls ? false : Math.abs(here - all) < 0.05;
  const line = (v, color, dash) => `<line x1="${L}" x2="${w - 6}" y1="${Y(v)}" y2="${Y(v)}" stroke="${color}" stroke-width="2" stroke-dasharray="${dash}"/>`;
  g += line(here, '#e8833a', '6 4') + (same ? '' : line(all, '#7a8797', '2 3'));
  g += `<text x="${w - 6}" y="12" text-anchor="end">주황 점선 ${e.cls ? '반' : '우리 반'} 평균 ${f1(here)}${same ? '' : ` · 회색 점선 전체 평균 ${f1(all)}`}</text>`;
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" width="100%">${g}</svg>`;
}

/* 같은 종류 시험에서 반 평균의 흐름 */
function classTrend(e, key, h = 150) {
  const list = cardExams(key).filter(x => x.kind === e.kind && x.date <= e.date).slice(0, 8).reverse().map(x => {
    const st = stats(x), vals = cardMembers(x, key).map(s => st.of(s.id).value).filter(v => v != null);
    return vals.length ? { label: md(x.date), v: mean(vals) / fullMark(x) * 100 } : null;
  }).filter(Boolean);
  if (list.length < 2) return '';
  const w = 680, L = 34, T = 30, B = 24, pw = w - L - 6, ph = h - T - B;
  const X = i => L + pw * (i + 0.5) / list.length, Y = v => T + ph - ph * v / 100;
  let g = '';
  [0, 50, 100].forEach(v => { g += `<line x1="${L}" x2="${w - 6}" y1="${Y(v)}" y2="${Y(v)}" stroke="#eceff3"/><text x="${L - 6}" y="${Y(v) + 3}" text-anchor="end">${v}</text>`; });
  g += `<polyline points="${list.map((p, i) => `${X(i)},${Y(p.v)}`).join(' ')}" fill="none" stroke="#1968b3" stroke-width="2.5"/>`;
  list.forEach((p, i) => { g += `<circle cx="${X(i)}" cy="${Y(p.v)}" r="4" fill="#1968b3"/><text x="${X(i)}" y="${Y(p.v) - 8}" text-anchor="middle" font-weight="bold">${Math.round(p.v)}</text><text x="${X(i)}" y="${h - 7}" text-anchor="middle">${p.label}</text>`; });
  return `<h2>반 평균 흐름 <small>${KINDS[e.kind].label} · 100점 환산</small></h2><svg class="chart" viewBox="0 0 ${w} ${h}" width="100%">${g}</svg>`;
}

/* 반 성적표도 A4 한 장에 꽉 차게(report.js fitHtml) */
const classSheet = (e, key) => fitHtml(g => buildClassSheet(e, key, g));
function buildClassSheet(e, key, grow) {
  const c = db.classes[key], st = stats(e), list = cardMembers(e, key).filter(s => st.of(s.id).has);
  const trend = list.length > 22 ? '' : classTrend(e, key, Math.max(90, Math.round(150 + Math.min(grow, 120) * 0.35)));
  /* 남는 높이는 그래프(최대 330)에 먼저, 그래도 남으면 표 줄 높이에 나눠 준다 */
  const chartGrow = Math.min(grow, 160), rest = Math.max(0, grow - 160);
  const pad = Math.min(22, Math.round(rest / ((list.length + 1) * 2)));
  return `<section class="page rep-sum"><div class="pbody">
    <h1>${esc(classLabel(c))} 반 성적표 <small>${e.date} ${KINDS[e.kind].label} · 담임 ${esc(c.teacher)} · 응시 ${list.length}명</small></h1>
    ${scoreBars(e, list, Math.max(150, Math.round(230 + chartGrow * (trend ? 0.65 : 1))))}
    <table class="grid${list.length > 14 ? ' tight' : ''}" style="--pad:${pad}px"><tr><th>이름</th>${e.subjects.map(x => `<th>${esc([x.range, x.name].filter(Boolean).join(' '))}</th>`).join('')}<th>${avgName(e)}</th><th>석차</th></tr>
    ${list.map(s => { const m = st.of(s.id); return `<tr><td>${esc(s.name)}</td>${m.sub.map(x => `<td>${f0(x.score)}</td>`).join('')}<td><b>${f1(m.value)}</b></td><td>${m.rank ? m.rank + ' / ' + m.n : '-'}</td></tr>`; }).join('')}</table>
    ${trend}
    <div class="pfill"></div>
    ${logo()}
  </div></section>`;
}

function viewCard() {
  const cls = narrow(classList(), true).slice().sort((a, b) => !a.active - !b.active);   // 지난 반은 지난 성적표를 뽑을 수 있게 맨 아래에 남긴다(2026-12-29)
  if (view.cls && !cls.some(c => c.key === view.cls)) view.cls = null;
  if (!view.cls && cls.length && (limited() || teacher)) view.cls = cls[0].key;
  const group = {};
  cls.forEach(c => { group[c.key] = trackOf(db, c).group; });
  const btn = c => `<button class="cls${coCls(c)} ${view.cls === c.key ? 'on' : ''}" data-cls="${esc(c.key)}">${esc(classLabel(c))}${daysTag(c.key)}<small>${esc(c.teacher)} · ${c.active ? countIn(c.key) + '명' : '지난 반'}</small></button>`;
  const left = listTools(true) + (byMode() !== 'group' ? byPick(cls, btn) : GROUPS.map(g => {
    const mine = cls.filter(c => group[c.key] === g);
    return mine.length ? `<h3>${g}</h3>` + mine.map(btn).join('') : '';
  }).join(''));
  return `<div class="cols"><aside>${left}</aside><section>${view.cls ? cardClass(db.classes[view.cls]) : '<h2>반별 성적표</h2><p class="empty">왼쪽에서 반을 고르세요.</p>' + cardSettings()}</section></div>`;
}

function cardClass(c) {
  const exams = cardExams(c.key);
  const head = `<h2>${esc(classLabel(c))}${daysTag(c.key)} <small>${esc(c.teacher)} · 성적표</small></h2>`;
  if (!exams.length) return head + '<p class="empty">아직 점수가 들어온 시험이 없습니다. [반별 성적] 에서 점수를 넣으면 여기에 나옵니다.</p>' + cardSettings();
  if (!exams.some(e => e.id === view.cardExam)) view.cardExam = exams[0].id;
  const e = exams.find(x => x.id === view.cardExam), st = stats(e);
  const list = cardMembers(e, c.key);
  const have = list.filter(s => st.of(s.id).has);
  const rows = list.map(s => {
    const m = st.of(s.id);
    if (!m.has) return `<tr class="none"><td></td><td>${esc(s.name)}</td><td colspan="4">점수 없음</td></tr>`;
    return `<tr data-cs="${s.id}"><td><input type="checkbox" class="cpick" ${(view.cpick || {})[s.id] === false ? '' : 'checked'}></td><td>${esc(s.name)}</td><td><b>${f1(m.value)}</b><small>${m.rank ? m.rank + '/' + m.n + '등' : ''}</small></td>
      <td class="say"><textarea data-ccm="${s.id}" rows="2" placeholder="직접 쓰기 (비우면 성적표에 안 들어갑니다)">${esc(cardComment(db, e, s))}</textarea></td>
      <td class="act"><button data-cx="show:${s.id}">미리보기</button> <button data-cx="png:${s.id}">받기</button></td></tr>`;
  }).join('');
  return `${head}
    <p><label>시험 <select id="cexam">${exams.slice(0, 40).map(x => `<option value="${x.id}"${x.id === e.id ? ' selected' : ''}>${x.date} ${KINDS[x.kind].label}</option>`).join('')}</select></label></p>
    <div class="pickbar big"><b>학생 개별 성적표 <small>(보고서)</small></b> <span id="cpicked">${have.filter(s => (view.cpick || {})[s.id] !== false).length}명</span>
      <button class="primary" data-cx="view">미리보기</button> <button data-cx="zip">이미지로 한 번에 받기</button> <button data-cx="print">PDF 저장·인쇄</button></div>
    ${noticeBox(e)}
    <div class="cardsum"><h3>${examName(e)} 반 그래프</h3>${scoreBars(e, have) || '<p class="empty">점수가 없습니다.</p>'}
      <p><button data-cx="sum">반 성적표 보기·인쇄</button> <button data-cx="sumpng">반 성적표 이미지 받기</button></p></div>
    ${typeof compareHtml === 'function' ? compareHtml(e, c) : ''}
    <p class="hint">선생님 한마디는 필요한 학생만 직접 쓰고 [저장하기]를 누르세요.</p>
    <table class="list cardlist"><tr><th><input type="checkbox" id="cpickall" checked></th><th>이름</th><th>점수</th><th>선생님 한마디</th><th></th></tr>${rows}</table>
    <div class="pickbar xl"><b>엑셀로 꺼내기</b> <span>사이트에 넣은 이 시험 점수·석차를 예전 엑셀 성적입력 양식 그대로 내려받습니다</span>
      <button class="primary" data-xlsx data-eid="${e.id}">엑셀 성적표 꺼내기 (.xlsx)</button></div>
    ${cardSettings(e)}`;
}

/* 이 시험 성적표 모두에 똑같이 들어가는 공지. 날짜를 고르면 원본 4줄 규칙대로 다시 만든다 */
const noticeText = e => e.notice == null ? commonNotice(e) : e.notice;
function noticeBox(e) {
  const pick = (view.nd || {})[e.id] || {};
  const day = (k, i) => `<input type="date" data-nd="${k}${i}" value="${(pick[k] || [])[i] || ''}">`;
  const text = noticeText(e), hl = e.kind === 'hl';
  const lack = hl && e.notice == null && (!/클리닉은 /.test(text) || !/분기고사는 /.test(text));
  return `<div class="noticebox"><h3>📢 공지사항 <small>${e.cls ? '이 반' : '이 시험을 같이 본 반'} 성적표 모두에 똑같이 들어갑니다</small></h3>
    ${hl ? `<p class="nd"><span>클리닉 ${day('c', 0)} ${day('c', 1)}</span> <span>분기고사 ${day('b', 0)} ${day('b', 1)}</span></p>
    <p class="hint">월간 일정표에 있는 날짜는 아래 글에 자동으로 들어갑니다. 다르면 위에서 반 수업 날짜를 고르세요(하루면 한 칸만).</p>` : ''}
    ${lack ? '<p class="warn">클리닉·분기고사 날짜가 빠져 있습니다. 위에서 골라 주세요.</p>' : ''}
    <textarea id="cnotice" rows="${hl ? 8 : 5}">${esc(text)}</textarea>
    ${e.notice == null ? '' : '<p><button data-cx="notice">처음 문구로 되돌리기</button></p>'}</div>`;
}

/* 실장만: 모든 성적표 안내에 들어갈 일정. 달마다 따로 적어 지난 일정이 다음 달에 남지 않게 한다 */
function cardSettings(e) {
  if (window.ME) return '';
  const ym = view.cym || (e ? e.date.slice(0, 7) : today().slice(0, 7));
  const c = commonOf(ym);
  const day = (k, label) => `<label>${label} <input type="date" data-cset="${k}" value="${c[k] || ''}"></label>`;
  const sample = e && e.date.slice(0, 7) === ym ? (e.notice == null ? commonNotice(e) : e.notice) : '';
  return `<details class="fold"${view.csetOpen ? ' open' : ''} data-csetbox><summary>안내 문구 일정 설정</summary>
    <p><label>어느 달 시험 <input type="month" id="cym" value="${ym}"></label></p>
    <p>학력평가 클리닉 ${day('cFrom', '시작')} ${day('cTo', '끝')}</p>
    <p>다음 분기고사 ${day('bFrom', '시작')} ${day('bTo', '끝')}</p>
    <p><label>추가 안내 한 줄 (모든 반)<br><textarea data-cset="extra" rows="2">${esc(c.extra || '')}</textarea></label></p>
    <p class="hint">기간을 적으면 반마다 수업 요일에 맞춰 날짜가 적힙니다. 날짜를 비우면 그 줄은 빠집니다.</p>
    ${sample ? `<div class="notice">${esc(sample)}</div>` : ''}${e && e.notice != null ? '<p class="hint">이 시험은 공지를 직접 고쳐 둔 것이라 위 설정 대신 그 글이 들어갑니다.</p>' : ''}</details>`;
}

/* ---------- 누르기 ---------- */
const cardExam = () => db.exams.find(x => x.id === view.cardExam);
const cardChosen = () => [...document.querySelectorAll('.cardlist tr[data-cs]')].filter(tr => tr.querySelector('.cpick').checked).map(tr => tr.dataset.cs);

function showSheet(e, key) {
  $('#print').innerHTML = `<div class="printbar"><b>반 성적표</b>
    <button class="primary" data-doprint>인쇄 / PDF 저장</button> <button data-cx="sumpng">이미지 저장</button> <button data-closeprint>닫기</button>
    <span>인쇄 창에서 '대상: PDF로 저장', '배경 그래픽' 켜기</span></div>` + classSheet(e, key);
  document.title = `${classLabel(db.classes[key])} ${monthOf(e)}월 ${KINDS[e.kind].label} 반 성적표`;
  document.body.classList.add('previewing');
  window.scrollTo(0, 0);
}

document.addEventListener('click', ev => {
  const b = ev.target.closest('button[data-cx]');
  if (!b || view.page !== 'card') return;
  const e = cardExam(), [what, sid] = b.dataset.cx.split(':');
  if (!e) return;
  if (what === 'show') showReports([sid], e);
  else if (what === 'png') examImages(e, [sid], b);
  else if (what === 'notice') { e.notice = null; delete (view.nd || {})[e.id]; save(); render(); }
  else if (what === 'sum') showSheet(e, view.cls);
  else if (what === 'sumpng') {
    const was = b.textContent;
    b.disabled = true;
    b.textContent = '그림 만드는 중…';
    pagePng(classSheet(e, view.cls))
      .then(png => saveBlob(`${classLabel(db.classes[view.cls])} ${e.date} ${KINDS[e.kind].label} 반 성적표.png`, new Blob([png], { type: 'image/png' })))
      .catch(err => alert('그림을 만들지 못했습니다. ' + err.message))
      .finally(() => { b.disabled = false; b.textContent = was; });
  } else {
    const ids = cardChosen();
    if (!ids.length) { alert('성적표를 받을 학생을 체크해 주세요.'); return; }
    if (what === 'zip') examImages(e, ids, b);
    else { showReports(ids, e); if (what === 'print') window.print(); }
  }
});

document.addEventListener('input', ev => {
  const t = ev.target;
  if (t.id === 'cnotice') { cardExam().notice = t.value; save(); return; }
  if (!t.dataset || t.dataset.ccm === undefined) return;
  cardStore()[cardKey(cardExam(), t.dataset.ccm)] = t.value;
  save();
});

document.addEventListener('change', ev => {
  const t = ev.target;
  if (view.page !== 'card') return;
  if (t.id === 'cexam') { view.cardExam = t.value; view.cpick = {}; view.cym = ''; render(); }
  else if (t.id === 'cym' && t.value) { view.cym = t.value; view.csetOpen = true; render(); }
  else if (t.dataset.nd) {
    const e = cardExam();
    const pick = ((view.nd = view.nd || {})[e.id] = view.nd[e.id] || { c: [], b: [] });
    pick[t.dataset.nd[0]][+t.dataset.nd[1]] = t.value;
    e.notice = commonNotice(e, pick);
    save();
    render();
  } else if (t.dataset.cset) {
    const ym = $('#cym').value;
    db.courses = db.courses || {};
    const all = (db.courses.__common = db.courses.__common || {});
    (all[ym] = all[ym] || {})[t.dataset.cset] = t.value;
    view.cym = ym;
    view.csetOpen = true;
    save();
    render();
  } else if (t.matches('.cpick, #cpickall')) {
    view.cpick = view.cpick || {};
    const rows = [...document.querySelectorAll('.cardlist tr[data-cs]')];
    (t.id === 'cpickall' ? rows : [t.closest('tr')]).forEach(tr => { tr.querySelector('.cpick').checked = t.checked; view.cpick[tr.dataset.cs] = t.checked; });
    $('#cpicked').textContent = cardChosen().length + '명';
  }
});
