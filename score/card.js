/* 반별 성적표: 반 그래프 · 학생별 한마디 · 한 명씩/한 번에 받기. 안내 문구는 원본 엑셀 성적표의 구성(1~4번)을 따른다 */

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
  return list.map((d, i) => dayLabel(d, !i || d.slice(0, 7) !== list[i - 1].slice(0, 7))).join(', ');
}

const commonOf = ym => (((typeof db !== 'undefined' && db.courses) || {}).__common || {})[ym] || {};

function commonNotice(e) {
  const c = commonOf(e.date.slice(0, 7)), m = monthOf(e);
  const extra = String(c.extra || '').trim();
  if (e.kind !== 'hl' && e.kind !== 'bg') return extra;
  const k = KINDS[e.kind].label, days = e.cls ? daysOf(e.cls) : '';
  const lines = [`${k}는 100점 만점입니다. 석차백분율은 전체 인원을 100명이라고 했을 때, 학생의 석차입니다.`];
  if (e.kind === 'hl') {
    const clinic = datesFor(c.cFrom, c.cTo, days);
    const done = clinic && (c.cTo || c.cFrom) < today();
    lines.push((clinic ? `${m}월 학력평가 클리닉은 ${clinic}에 ${done ? '진행되었습니다' : '진행될 예정입니다'}. ` : '')
      + '틀린 문제에 대해서는 클리닉을 통해 확실히 알도록 지도하겠습니다.');
    const next = datesFor(c.bFrom, c.bTo, days);
    if (next) lines.push(`분기고사는 ${next}에 진행될 예정입니다.`);
  }
  if (extra) lines.push(extra);
  lines.push('과제는 본인의 성취력과 연관되는 과정이니 집에서 과제를 잘 해올 수 있도록 관심 부탁드립니다. 학원에서도 더욱 열심히 지도하겠습니다.');
  return `[${k}]\n` + lines.map((x, i) => `${i + 1}. ${x}`).join('\n');
}

/* ---------- 학생별 한마디(점수 상황에 맞춘 자동 문장) ---------- */
const SAY = {
  full: ['만점을 받았습니다. 집중해서 끝까지 잘 풀어낸 점을 칭찬해 주세요.', '모든 문제를 정확히 풀어 만점을 받았습니다. 아주 훌륭합니다.'],
  top: ['이번 시험에서 가장 높은 점수를 받았습니다. 그동안의 노력이 잘 나타났습니다.', '가장 좋은 성적을 거두었습니다. 꾸준히 공부한 결과가 보입니다.'],
  high: ['전체 평균을 크게 웃도는 우수한 점수를 받았습니다.', '평균보다 눈에 띄게 높은 점수로, 배운 내용을 잘 소화하고 있습니다.', '우수한 성적을 거두었습니다. 배운 내용을 탄탄하게 익히고 있습니다.'],
  near: ['만점에 가까운 좋은 점수를 받았습니다.', '대부분의 문제를 정확히 해결했습니다.'],
  above: ['전체 평균보다 높은 점수를 받았습니다.', '평균 이상의 안정적인 성적을 보여 주었습니다.', '평균을 웃도는 점수로 잘 따라오고 있습니다.'],
  mid: ['전체 평균과 비슷한 점수를 받았습니다.', '평균 수준의 성적으로, 한 단계 더 올라갈 여지가 충분합니다.'],
  below: ['전체 평균에는 조금 미치지 못했습니다.', '이번에는 평균보다 약간 아쉬운 점수였습니다.'],
  low: ['이번 시험에서는 어려워한 문제가 많았습니다.', '이번 범위에서 아직 익숙하지 않은 부분이 보였습니다.'],
  up: ['지난 {k}보다 평균 대비 성적이 눈에 띄게 올랐습니다.', '지난 {k}와 비교해 뚜렷하게 좋아졌습니다.'],
  down: ['지난 {k}에 비해서는 다소 주춤했는데, 원인을 함께 확인하겠습니다.', '지난 {k}보다 조금 내려가 틀린 유형을 다시 살펴보겠습니다.'],
  upLow: ['그래도 지난 {k}보다는 평균 대비 성적이 올랐습니다. 좋은 흐름입니다.'],
  keep: ['지난 {k}와 비슷한 흐름을 유지하고 있습니다.'],
  gap: ["'{a}' 부분은 잘 잡혀 있고, '{b}' 부분은 조금 더 보완하겠습니다.", "'{a}' 부분에 비해 '{b}' 부분은 연습이 더 필요합니다."],
  endHigh: ['지금의 흐름이 이어지도록 심화 문제까지 꼼꼼히 챙기겠습니다.', '앞으로 더 높은 수준의 문제에도 도전하도록 돕겠습니다.'],
  endMid: ['자주 틀리는 유형을 반복해서 한 단계 더 올리겠습니다.', '틀린 문제를 정확히 짚어 다음 시험에서 더 좋아지도록 지도하겠습니다.'],
  endLow: ['기본 개념과 과제를 꼼꼼히 확인하며 차근차근 지도하겠습니다.', '틀린 문제부터 다시 정리하면 충분히 올라갈 수 있습니다. 잘 챙기겠습니다.']
};

const seedOf = text => { let h = 2166136261; for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };

/* 평균 대비 차이(100점 환산). 응시가 3명 미만이면 평균과 견주지 않는다 */
function standing(e, sid) {
  const me = stats(e).of(sid);
  if (!me.has) return null;
  const subs = me.sub.map((v, i) => v.score == null ? null : {
    i, pct: v.score / e.subjects[i].max * 100,
    gap: v.avg == null || v.n < 3 ? null : (v.score - v.avg) / e.subjects[i].max * 100
  }).filter(Boolean);
  if (!subs.length) return null;
  const gaps = subs.map(x => x.gap).filter(x => x != null);
  return { me, subs, pct: mean(subs.map(x => x.pct)), gap: gaps.length ? mean(gaps) : null };
}

function suggestComment(db, e, s) {
  const now = standing(e, s.id);
  if (!now) return '';
  const seed = seedOf(s.id + '|' + e.id);
  let turn = 0;
  const say = (key, fill) => {
    const list = SAY[key], t = list[(seed >>> (turn++ * 3)) % list.length];
    return fill ? t.replace(/\{(\w)\}/g, (_, x) => fill[x]) : t;
  };
  const { me, subs, pct, gap } = now;
  const level = pct >= 99.9 ? 'full'
    : gap == null ? (pct >= 90 ? 'near' : pct >= 70 ? '' : 'low')
      : me.rank === 1 && me.n >= 5 ? 'top' : gap >= 12 ? 'high' : pct >= 90 ? 'near' : gap >= 4 ? 'above' : gap > -4 ? 'mid' : gap > -15 ? 'below' : 'low';
  const out = [level ? say(level) : `이번 ${KINDS[e.kind].label}에서 ${Math.round(pct)}점(100점 환산)을 받았습니다.`];

  const before = db.exams.filter(x => x.kind === e.kind && x.date < e.date && nums(x.scores[s.id] || []).length)
    .sort((a, b) => a.date < b.date ? 1 : -1)[0];
  const old = before && (dateOf(e.date) - dateOf(before.date)) / 864e5 <= 190 ? standing(before, s.id) : null;
  const move = old && old.gap != null && gap != null ? gap - old.gap : null;
  const k = KINDS[e.kind].label;
  const weak = ['below', 'low'].includes(level), fell = move != null && move <= -7;
  if (move != null && Math.abs(move) >= 7) out.push(say(fell ? 'down' : weak ? 'upLow' : 'up', { k }));

  /* 짧은 이름(기본·심화)을 쓰고, 이름이 '과목1' 같은 것이면 범위를 쓴다 */
  const label = i => { const x = e.subjects[i]; return /^과목/.test(x.name) && x.range ? x.range : x.name; };
  const ordered = subs.slice().sort((a, b) => (b.gap ?? b.pct) - (a.gap ?? a.pct));
  if (ordered.length > 1) {
    const a = ordered[0], b = ordered[ordered.length - 1];
    if ((a.gap ?? a.pct) - (b.gap ?? b.pct) >= 15 && b.pct < 90 && label(a.i) !== label(b.i)) out.push(say('gap', { a: label(a.i), b: label(b.i) }));
  }
  if (out.length === 1 && move != null && Math.abs(move) < 3) out.push(say('keep', { k }));
  if (out.length < 3 && level !== 'full' && !fell) out.push(say(['top', 'high', 'near'].includes(level) ? 'endHigh' : ['below', 'low'].includes(level) ? 'endLow' : 'endMid'));
  return out.join(' ');
}

/* 고쳐 쓴 글은 문자 입력과 같은 길로 저장한다(선생님도 저장 가능). 빈 글 = 넣지 않음 */
const cardKey = (e, sid) => `card||${e.id}||${sid}`;
const cardStore = () => { const m = (db.msg = db.msg || { auto: {} }); return (m.card = m.card || {}); };
function cardComment(db, e, s) {
  const own = ((db.msg || {}).card || {})[cardKey(e, s.id)];
  return own != null ? own : suggestComment(db, e, s);
}

/* ---------- 반 화면 ---------- */
const cardMembers = (e, key) => roomOf(db, e).filter(s => e.cls || s.classes.includes(key)).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
function cardExams(key) {
  return db.exams.filter(e => {
    if (e.cls) return examInClass(db, e, key) && scored(e);
    return Object.keys(e.scores).some(id => nums(e.scores[id]).length && db.students[id] && db.students[id].classes.includes(key));
  }).sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
}
const examName = e => `${md(e.date)} ${KINDS[e.kind].label}`;
const fullMark = e => stats(e).useSum ? e.subjects.reduce((a, x) => a + x.max, 0) : e.subjects[0].max;

function scoreBars(e, list) {
  const st = stats(e), got = list.filter(s => st.of(s.id).value != null);
  if (!got.length) return '';
  const w = 680, h = 230, max = fullMark(e);
  const here = mean(got.map(s => st.of(s.id).value));
  const all = mean(Object.keys(e.scores).map(id => st.of(id).value).filter(v => v != null));
  const L = 34, T = 28, B = 28, pw = w - L - 6, ph = h - T - B, Y = v => T + ph - ph * Math.min(v, max) / max;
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
function classTrend(e, key) {
  const list = cardExams(key).filter(x => x.kind === e.kind && x.date <= e.date).slice(0, 8).reverse().map(x => {
    const st = stats(x), vals = cardMembers(x, key).map(s => st.of(s.id).value).filter(v => v != null);
    return vals.length ? { label: md(x.date), v: mean(vals) / fullMark(x) * 100 } : null;
  }).filter(Boolean);
  if (list.length < 2) return '';
  const w = 680, h = 150, L = 34, T = 20, B = 24, pw = w - L - 6, ph = h - T - B;
  const X = i => L + pw * (i + 0.5) / list.length, Y = v => T + ph - ph * v / 100;
  let g = '';
  [0, 50, 100].forEach(v => { g += `<line x1="${L}" x2="${w - 6}" y1="${Y(v)}" y2="${Y(v)}" stroke="#eceff3"/><text x="${L - 6}" y="${Y(v) + 3}" text-anchor="end">${v}</text>`; });
  g += `<polyline points="${list.map((p, i) => `${X(i)},${Y(p.v)}`).join(' ')}" fill="none" stroke="#1968b3" stroke-width="2.5"/>`;
  list.forEach((p, i) => { g += `<circle cx="${X(i)}" cy="${Y(p.v)}" r="4" fill="#1968b3"/><text x="${X(i)}" y="${Y(p.v) - 8}" text-anchor="middle" font-weight="bold">${Math.round(p.v)}</text><text x="${X(i)}" y="${h - 7}" text-anchor="middle">${p.label}</text>`; });
  return `<h2>반 평균 흐름 <small>${KINDS[e.kind].label} · 100점 환산</small></h2><svg class="chart" viewBox="0 0 ${w} ${h}" width="100%">${g}</svg>`;
}

function classSheet(e, key) {
  const c = db.classes[key], st = stats(e), list = cardMembers(e, key).filter(s => st.of(s.id).has);
  return `<section class="page rep-sum">
    <h1>${esc(classLabel(c))} 반 성적표 <small>${e.date} ${KINDS[e.kind].label} · 담임 ${esc(c.teacher)} · 응시 ${list.length}명</small></h1>
    ${scoreBars(e, list)}
    <table class="grid${list.length > 14 ? ' tight' : ''}"><tr><th>이름</th>${e.subjects.map(x => `<th>${esc([x.range, x.name].filter(Boolean).join(' '))}</th>`).join('')}<th>${st.useSum ? '총점' : '평균'}</th><th>석차</th></tr>
    ${list.map(s => { const m = st.of(s.id); return `<tr><td>${esc(s.name)}</td>${m.sub.map(x => `<td>${f0(x.score)}</td>`).join('')}<td><b>${f1(m.value)}</b></td><td>${m.rank ? m.rank + ' / ' + m.n : '-'}</td></tr>`; }).join('')}</table>
    ${list.length > 22 ? '' : classTrend(e, key)}
    ${logo()}
  </section>`;
}

function viewCard() {
  const cls = classList();
  if (view.cls && !cls.some(c => c.key === view.cls)) view.cls = null;
  if (!view.cls && cls.length && (limited() || teacher)) view.cls = cls[0].key;
  const group = {};
  cls.forEach(c => { group[c.key] = trackOf(db, c).group; });
  const left = GROUPS.map(g => {
    const mine = cls.filter(c => group[c.key] === g);
    return mine.length ? `<h3>${g}</h3>` + mine.map(c => `<button class="cls ${view.cls === c.key ? 'on' : ''}" data-cls="${esc(c.key)}">${esc(classLabel(c))}${daysTag(c.key)}<small>${esc(c.teacher)} · ${countIn(c.key)}명</small></button>`).join('') : '';
  }).join('');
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
    const own = cardStore()[cardKey(e, s.id)];
    return `<tr data-cs="${s.id}"><td><input type="checkbox" class="cpick" ${(view.cpick || {})[s.id] === false ? '' : 'checked'}></td><td>${esc(s.name)}</td><td><b>${f1(m.value)}</b><small>${m.rank ? m.rank + '/' + m.n + '등' : ''}</small></td>
      <td class="say"><textarea data-ccm="${s.id}" rows="3">${esc(cardComment(db, e, s))}</textarea>${own != null ? `<button data-cx="auto:${s.id}">자동 문장으로 되돌리기</button>` : ''}</td>
      <td class="act"><button data-cx="show:${s.id}">미리보기</button> <button data-cx="png:${s.id}">받기</button></td></tr>`;
  }).join('');
  return `${head}
    <p><label>시험 <select id="cexam">${exams.slice(0, 40).map(x => `<option value="${x.id}"${x.id === e.id ? ' selected' : ''}>${x.date} ${KINDS[x.kind].label}</option>`).join('')}</select></label></p>
    <div class="cardsum"><h3>${examName(e)} 반 그래프</h3>${scoreBars(e, have) || '<p class="empty">점수가 없습니다.</p>'}
      <p><button data-cx="sum">반 성적표 보기·인쇄</button> <button data-cx="sumpng">반 성적표 이미지 받기</button></p></div>
    <p class="hint">한마디는 점수에 맞춰 자동으로 적힌 것입니다. 고치면 [저장하기]를 누르세요. 비우면 성적표에 넣지 않습니다.</p>
    <table class="list cardlist"><tr><th><input type="checkbox" id="cpickall" checked></th><th>이름</th><th>점수</th><th>선생님 한마디</th><th></th></tr>${rows}</table>
    <div class="pickbar"><b>개인 성적표</b> <span id="cpicked">${have.filter(s => (view.cpick || {})[s.id] !== false).length}명</span>
      <button class="primary" data-cx="view">미리보기</button> <button data-cx="zip">이미지로 한 번에 받기</button> <button data-cx="print">PDF 저장·인쇄</button></div>
    ${cardSettings(e)}`;
}

/* 실장만: 모든 성적표 안내에 들어갈 일정. 달마다 따로 적어 지난 일정이 다음 달에 남지 않게 한다 */
function cardSettings(e) {
  if (window.ME) return '';
  const ym = view.cym || (e ? e.date.slice(0, 7) : today().slice(0, 7));
  const c = commonOf(ym);
  const day = (k, label) => `<label>${label} <input type="date" data-cset="${k}" value="${c[k] || ''}"></label>`;
  const sample = e && e.date.slice(0, 7) === ym ? (e.notice == null ? commonNotice(e) : e.notice) : '';
  return `<details class="fold"${view.csetOpen ? ' open' : ''} data-csetbox><summary>안내 문구 일정 설정 <small>실장만 보입니다</small></summary>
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
  else if (what === 'auto') { delete cardStore()[cardKey(e, sid)]; save(); render(); }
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
  if (!t.dataset || t.dataset.ccm === undefined) return;
  cardStore()[cardKey(cardExam(), t.dataset.ccm)] = t.value;
  save();
});

document.addEventListener('change', ev => {
  const t = ev.target;
  if (view.page !== 'card') return;
  if (t.id === 'cexam') { view.cardExam = t.value; view.cpick = {}; view.cym = ''; render(); }
  else if (t.id === 'cym' && t.value) { view.cym = t.value; view.csetOpen = true; render(); }
  else if (t.dataset.cset) {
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
