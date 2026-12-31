/* 담임반 › 학생 리포트(2026-12-20). 페이지 이름은 예전 그대로 'grow'.
   [리포트]  총 회차 · 출석(오늘까지 했어야 할 회차) · 특이사항 입력 · 분기별 기록(업무보고·문자·결석·출석부, 한 건 한 줄)
   [성적 분석] 누적 성적 그래프(분기 ◀▶ 따라감 / 전체 누적) · 과정별 구멍 체크(분기와 상관없이 누적) · 시험별
   저장: MSG().care (반·날짜 대신 학생마다 문서 하나 score_tmsg_*_<학생>. 분기가 지나도 지우지 않는다)
     care||학생||m||번호   {d:날짜, k:분류, t:글, by:선생님}
     care||학생||done||항목  {d:보충 확인한 날, by}
   내신 세부 유형은 window.WEAK(약점기록.js, 데이터 파일에만) · 지난 모의·일일은 window.PAST(지난모의기록.js) · 학원 시험 구멍은 지금 점수에서 그때그때 계산한다. */
const REP_LV = ['초1-1', '초1-2', '초2-1', '초2-2', '초3-1', '초3-2', '초4-1', '초4-2', '초5-1', '초5-2', '초6-1', '초6-2', '1-1', '1-2', '2-1', '2-2', '3-1', '3-2', '공수1', '공수2', '대수', '미적1', '미적2', '확통'];
const REP_CATS = ['학습', '태도', '상담', '과제', '건강'];
const REP_SRC = ['메모', '문자', '업무보고', '결석', '출석부', '진도'];
let repGraphNow = null;

const repCare = () => slot('care');
const repMd = d => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;

/* 범위 글자 → 과정(2026-12-31 실장: 단원명을 보고 정한다). 초등은 '초'라고 적혔거나 4-1 이상.
   1-1~3-2 만 적힌 시험은 단원명이 전부 중등이라 중등으로 본다. 학생의 지금 학년으로는 판단하지 않는다(초6이 중3을 배운다).
   지난 초등모의의 초1~초3 은 자료에 과정이 따로 적혀 있어 그대로 쓴다. */
function repLevel(text) {
  const t = String(text || '');
  const h = t.match(/(?:공통수학|공수)\s*(?:하|상)?\s*([12])/);
  if (h) return '공수' + h[1];
  if (/확통|확률과\s*통계/.test(t)) return /중등/.test(t) ? null : '확통';
  if (/(?<!중등\s*)대수(?!\s*기하)/.test(t)) return '대수';
  const c = t.match(/미적분?\s*(II|I|[12])?|(?<![가-힣])미\s*([12])(?![\d.])/);
  if (c) { const n = c[1] || c[2]; return '미적' + (n === 'II' || n === '2' ? 2 : 1); }
  const m = t.match(/(?:(초|중)\s*)?(?<!\d)([1-6])\s*-\s*([12])(?!\d)/);
  if (m) {
    let lv = (m[1] === '초' || +m[2] >= 4 ? '초' : '') + m[2] + '-' + m[3];
    if (lv === '1-2' && /지수법칙/.test(t)) lv = '2-1';        // 입력 오타로 확인된 것
    else if (lv === '1-1' && /도형/.test(t)) lv = '1-2';
    return REP_LV.includes(lv) ? lv : null;
  }
  if (/유리함수|무리함수/.test(t)) return '공수2';
  if (/다항식의\s*(?:사칙)?연산|나머지\s*정리/.test(t)) return '공수1';
  return null;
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
  const seen = new Set();   // 옮긴 반의 지난 결석도 학생을 따라온다
  [...s.classes, ...(s.past || [])].forEach(now => attDates(now).forEach(d => {
    const x = attCell(now, d, s.id);
    if (x.kind !== 'x' && x.kind !== 'mk') return;
    const cls = attKey(now, d).split('||')[1];
    if (seen.has(cls + '||' + d)) return;
    seen.add(cls + '||' + d);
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
    if ((sid !== s.id && !(sid === '전체' && s.classes.includes(cls))) || !String(v || '').trim()) return;
    out.push({ d: date, src: '문자', t: repShort(v), full: v, by: (db.classes[cls] || {}).teacher || '' });
  });
  out.push(...repReports(s, names), ...repAbsences(s));
  /* PL·단과·개별: 수업마다 적은 진도·과제(반을 옮겨도 학생 기준으로 이어짐) */
  Object.entries(slot('form')).forEach(([k, v]) => {
    const p = k.split('||'); if (p.length !== 3 || p[2] !== s.id || !v || !(v.progress || v.homework)) return;
    out.push({ d: p[1], src: '진도', t: [v.progress, v.homework ? '과제 ' + v.homework : ''].filter(Boolean).join(' / '), by: (db.classes[p[0]] || {}).teacher || '' });
  });
  [...new Set([...s.classes, ...(s.past || [])].flatMap(attSibs))].forEach(cls => {
    const pre = 'att||' + cls + '||memo||';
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
    const no = e.kind === 'nm' && e.cls ? termRounds(db, e).findIndex(q => q.id === e.id) + 1 : 0;
    const tag = e.kind === 'nm' ? `누적${no ? ' ' + no + '회' : ''}` : (KIND_SHORT[e.kind] || KINDS[e.kind].label);
    e.subjects.forEach((x, i) => {
      const v = scoreNum(sc[i]);
      if (v == null || !x.max) return;
      const range = x.range || x.name || '';
      const all = nums(Object.entries(e.scores).filter(([id]) => !isOutIn(e, id)).map(([, q]) => scoreNum(q[i])));
      rows.push({ d: e.date, kind: e.kind, name: x.name || '', range, v: Math.round(v / x.max * 100),
        a: all.length >= 3 ? Math.round(mean(all) / x.max * 100) : null,   // 3명 미만이면 평균과 견주지 않는다
        tag, deep: /심화/.test(x.name || ''), unit: repKey(range), lv: repLevel(range) });
    });
  });
  return rows.sort((a, b) => a.d.localeCompare(b.d));
}
const repUnit = r => String(r).replace(/^.*?\d\s*회차?/, '').replace(/^[\s~.]+/, '').replace(/\(쌍둥이\)/, '').trim() || r;
/* 같은 단원끼리 묶는 이름: 과정·회차·번호·(쌍둥이) 를 뗀다 */
const repKey = r => repUnit(r).replace(/\([^)]*\)?/g, ' ')
  .replace(/^\s*(?:중|초)?\s*[1-6]\s*-\s*[12](?!\d)/, '').replace(/^\s*(?:GS\S*\s*)?(?:공통수학|공수)\s*[12]?\s*(?:상|하)?(?:\s*-\s*[12])?/, '')
  .replace(/^\s*(?:대수|미적분?)\s*[12]?\s*(?:상|하)?/, '').replace(/^\s*\d+\s*회차?/, '').replace(/^[\d.\-_\s~·!:]+/, '')
  .replace(/유사|쌍둥이/g, '').replace(/\s+/g, ' ').trim() || '단원 표시 없음';

/* ── 읽어 주는 분석(2026-12-31 실장: 점수에 색만 칠하지 말고 뜻이 보이게) ──
   기준은 점수 자체가 아니라 '같은 시험을 본 학생 평균과의 차이'와 '지난번보다'. 시험 난이도에 덜 흔들린다. */
const repAvgOf = a => a.length ? Math.round(a.reduce((p, x) => p + x, 0) / a.length) : null;
const repSign = n => (n > 0 ? '+' : '') + n;
const repRel = list => repAvgOf(list.filter(r => r.a != null).map(r => r.v - r.a));
/* 단원·기본/심화별로 날짜마다 한 점 */
function repTracks(rows) {
  const g = {};
  rows.forEach(r => { const k = r.lv + '|' + r.unit + '|' + (r.deep ? 1 : 0); const t = g[k] = g[k] || { lv: r.lv, unit: r.unit, deep: r.deep, by: {} }; (t.by[r.d] = t.by[r.d] || []).push(r); });
  return Object.values(g).map(t => {
    const pts = Object.keys(t.by).sort().map(d => ({ d, v: repAvgOf(t.by[d].map(x => x.v)), a: repAvgOf(t.by[d].filter(x => x.a != null).map(x => x.a)), tag: t.by[d][0].tag, range: t.by[d][0].range }));
    return { ...t, pts, ...repState(pts) };
  });
}
function repState(pts) {
  const l = pts[pts.length - 1], p = pts[pts.length - 2], rel = x => x && x.a != null ? x.v - x.a : null;
  const now = rel(l), old = rel(p), last = l.d;
  const st = (k, w, say) => ({ k, w, say, last, now, old, l, p });
  if (now == null) return st('none', 0, '비교할 평균 없음');
  if (now <= -8 && old != null && old <= -8) return st('again', 3, '두 번 연속 평균 아래');
  if (old != null && now - old <= -10) return st('down', 2, '지난번보다 밀림');
  if (old != null && now - old >= 10) return st('up', 0, '지난번보다 올라옴');
  if (now <= -8) return st('low', 1, '평균보다 낮음');
  if (now >= 8) return st('good', 0, '강점');
  return st('mid', 0, '평균 수준');
}
const repName = t => `${t.lv || ''} ${t.unit}${t.deep ? ' (심화)' : ''}`.trim();
const repWhy = t => `${t.p ? `${t.p.v}→${t.l.v}점` : `${t.l.v}점`}${t.l.a != null ? `, 평균 ${t.l.a}점` : ''}`;
/* 접었다 펴는 칸. 연 상태는 화면을 다시 그려도 남는다 */
const repFold = (key, title, body, open) => `<details class="fold rfold" data-fold="${key}"${((view.rfold || {})[key] ?? open) ? ' open' : ''}><summary>${title}</summary><div class="rfbody">${body}</div></details>`;
document.addEventListener('click', e => { const s = e.target.closest && e.target.closest('.rfold > summary'); if (s) s.parentNode.classList.add('anim'); }, true);
document.addEventListener('toggle', e => { const k = e.target.dataset && e.target.dataset.fold; if (k) (view.rfold = view.rfold || {})[k] = e.target.open; }, true);
/* 마우스를 올리면(휴대폰은 누르면) 뜨는 근거: 날짜 · 시험 · 점수 · 평균 · 범위 */
const repTip = list => `<span class="rtip">${list.map(p => `<i><b>${p.d.slice(2).replace(/-/g, '.')}</b> ${esc(p.tag)} · ${p.v}점${p.a == null ? '' : ` (평균 ${p.a})`}<small>${esc(p.range)}</small></i>`).join('')}</span>`;
function repDiag(s, rows) {
  if (!rows.length) return '';
  const end = rows[rows.length - 1].d, from = new Date(end + 'T00:00:00');
  from.setDate(from.getDate() - 120);
  const tr = repTracks(rows).filter(t => t.last > from.toLocaleDateString('sv') && t.unit !== '단원 표시 없음');
  const pick = (f, sort) => tr.filter(f).sort(sort).slice(0, 3);
  const li = l => l.map(t => `<li class="rhas" tabindex="0">${esc(repName(t))} <small>${t.p ? `${t.p.v} → ` : ''}${t.l.v}점${t.l.a == null ? '' : ` / 평균 ${t.l.a}`} · ${esc(t.l.tag)} ${repMd(t.last)}</small>${repTip(t.pts)}</li>`).join('');
  const box = (cls, title, list) => `<div class="rdbox ${cls}"><h4>${title}</h4>${list.length ? `<ol>${li(list)}</ol>` : '<p>없음</p>'}</div>`;
  return `<div class="rcard rdiag">${repFold('diag', '잘하는 곳 · 좋아진 곳 · 다음에 볼 곳', `<div class="rdgrid">${box('g', '잘하는 곳', pick(t => t.now >= 8, (x, y) => y.now - x.now))}${box('u', '좋아진 곳', pick(t => t.k === 'up', (x, y) => (y.now - y.old) - (x.now - x.old)))}${box('t', '다음에 볼 곳', pick(t => t.w > 0, (x, y) => y.w - x.w || y.last.localeCompare(x.last) || x.now - y.now))}</div>`, false)}</div>`;
}
/* 고른 과정의 단원별 표 */
function repUnitTable(rows, lv) {
  const tr = repTracks(rows.filter(r => r.lv === lv));
  if (!tr.length) return '';
  const units = {};
  tr.forEach(t => (units[t.unit] = units[t.unit] || {})[t.deep ? 1 : 0] = t);
  const cell = t => !t ? '<td>-</td>' : `<td class="rhas" tabindex="0">${t.p ? `<small>${t.p.v} → </small>` : ''}<b>${t.l.v}</b>${t.l.a != null ? `<small> / 평균 ${t.l.a}</small>` : ''}<br><small class="rby">${esc(t.l.tag)} · ${repMd(t.last)}${t.pts.length > 1 ? ` 외 ${t.pts.length - 1}` : ''}</small>${repTip(t.pts)}</td>`;
  const list = Object.entries(units).map(([u, o]) => { const main = [o[0], o[1]].filter(Boolean).sort((x, y) => y.w - x.w || y.last.localeCompare(x.last))[0]; return { u, o, main }; })
    .sort((x, y) => y.main.w - x.main.w || y.main.last.localeCompare(x.main.last));
  return `<p class="hint">이전 → 최근 / 같은 시험 평균 · 점수에 마우스를 올리면(휴대폰은 누르면) 시험 날짜와 번호가 나옵니다.</p><table class="list runit"><tr><th>단원</th><th>기본</th><th>심화</th><th>읽기</th></tr>${list.map(({ u, o, main }) =>
    `<tr><td>${esc(u)}</td>${cell(o[0])}${cell(o[1])}<td>${[o[0], o[1]].filter(Boolean).map(t => `<span class="rtag ${t.k}">${t.deep ? '심화' : '기본'} · ${t.say}</span>`).join('<br>')}</td></tr>`).join('')}</table>`;
}

function repHoles(s, rows, lv) {
  const list = [], types = (((window.WEAK || {}).types || {})[s.id] || {})[lv] || [];
  types.forEach(([label, c, n]) => { if (n >= 2 && n - c >= 2 && c / n < 0.7) list.push({ id: `${lv}|내신|${label}`, src: '내신', t: label, v: `${Math.round(c / n * 100)}% (${c}/${n})` }); });
  repSheets(s.id).forEach(([, v]) => v.subs.filter(x => x.lv === lv).forEach(x => (x.types || []).forEach(([t, w, n]) => {
    if (w >= 2 && (n - w) / n < 0.7) list.push({ id: `${lv}|정오표|${v.d}|${x.name}|${t}`, src: '정오표', t, v: `${Math.round((n - w) / n * 100)}% (${n - w}/${n}, ${repMd(v.d)})` });
  })));
  /* 문항 정오표에서 남긴 약한 단원(2026-12-29): 분기가 지나 정오표가 안 보여도 여기 남는다 */
  db.exams.forEach(e => ((e.weak || {})[s.id] || []).forEach(w => {
    if (w.l === lv && w.n >= 2 && w.c / w.n < 0.7) list.push({ id: `${lv}|정오표|${e.date}|${w.t}`, src: '정오표', t: w.t, v: `${Math.round(w.c / w.n * 100)}% (${w.c}/${w.n}, ${repMd(e.date)})` });
  }));
  const last = {};
  rows.filter(r => r.lv === lv).forEach(r => {
    const deep = r.deep;
    if (r.kind === 'nm') last[(deep ? '심화' : '기본') + '|' + repUnit(r.range)] = r;
    else last[r.kind + '|' + r.d + '|' + r.name] = r;
  });
  Object.entries(last).forEach(([key, r]) => {
    if (r.a == null ? r.v >= 70 : r.v - r.a > -8) return;
    const src = r.kind === 'nm' ? key.split('|')[0] : (KIND_SHORT[r.kind] || KINDS[r.kind].label);
    list.push({ id: `${lv}|${src}|${repUnit(r.range)}${r.kind === 'nm' ? '' : '|' + r.d}`, src, t: repUnit(r.range), v: `${r.v}점${r.a == null ? '' : ` · 평균 ${r.a}`} (${repMd(r.d)})` });
  });
  return list;
}
/* ── 과정별 성취도(2026-12-21): 지금 시험 + 지난 모의·일일 기록(window.PAST, 데이터 파일에만) ── */
const repYm = d => d.slice(5) === '00' ? d.slice(2, 4) + '년' : d.slice(2, 4) + '.' + d.slice(5);
const REP_PK = { '초': '초등모의', '내': '내신모의', '일': '일일TEST' };
const repPast = sid => (window.PAST || {})[sid] || { c: [], x: [] };
const repPastPct = x => { const a = x[5]; if (a != null) return Math.round(a); const v = x[4].filter(q => !/경시/.test(q[0])).map(q => q[1]); return v.length ? Math.round(v.reduce((p, q) => p + q, 0) / v.length) : null; };
function repAch(s, rows, lv) {
  const list = rows.filter(r => r.lv === lv).map(r => ({ d: r.d.slice(0, 7), src: KIND_SHORT[r.kind] || KINDS[r.kind].label, name: repUnit(r.range), v: r.v }));
  const cho = new Set(rows.filter(r => r.kind === 'cho').map(r => r.d.slice(0, 7)));
  repPast(s.id).x.filter(x => x[3] === lv && !(x[1] === '초' && cho.has(x[0]))).forEach(x => { const v = repPastPct(x); if (v != null) list.push({ d: x[0], src: REP_PK[x[1]], name: x[4].map(q => q[0] + ' ' + q[1]).join(' · '), v, old: true }); });
  return list.sort((a, b) => b.d.localeCompare(a.d));
}
const repAchPct = list => list.length ? Math.round(list.reduce((p, x) => p + x.v, 0) / list.length) : null;
/* 과정별 평균은 누적모의 · 학력평가 · 분기고사를 따로, 전체 기록으로(2026-12-21) */
const REP_AV = [['nm', '누적', '누적모의'], ['hl', '학평', '학력평가'], ['bg', '분기', '분기고사']];
const repAvg = (rows, lv) => REP_AV.flatMap(([k, short, label]) => [false, true].map(deep => { const l = rows.filter(r => r.lv === lv && r.kind === k && r.deep === deep); return l.length ? { short, label: label + (deep ? ' 심화' : ''), deep, n: new Set(l.map(r => r.d)).size, p: repAchPct(l), rel: repRel(l) } : null; })).filter(Boolean);
const repHas = (s, rows, lv) => rows.some(r => r.lv === lv) || db.exams.some(e => ((e.weak || {})[s.id] || []).some(w => w.l === lv)) || repPast(s.id).x.some(x => x[3] === lv) || repSheets(s.id).some(([, v]) => v.subs.some(x => x.lv === lv)) || !!((((window.WEAK || {}).types || {})[s.id] || {})[lv] || []).length;

/* 학교 내신(본인 점수): 이름이 같고 그때 학년이 지금 학년과 맞는 기록만. 같은 시험에 학교가 둘이면(동명이인) 넣지 않는다. 2026-12-21
   과정 = 중학년-학기. 결과 { '2-1': [{ex:'중간', sc, y, sch}, …] } */
function repNaesin(s) {
  if (!window.NAESIN && !db.naesin) return {};
  const now = today(), year = +now.slice(0, 4) - (+now.slice(5, 7) < 3 ? 1 : 0), seen = {};
  naRows().filter(r => r.nm === s.name && r.sc != null && r.sc !== '' && r.g + (year - r.y) === s.grade - 6)
    .forEach(r => (seen[`${r.g}-${r.sem}|${r.ex}`] = seen[`${r.g}-${r.sem}|${r.ex}`] || []).push(r));
  const out = {};
  Object.keys(seen).sort().forEach(k => {
    const list = seen[k], [lv, ex] = k.split('|');
    if (new Set(list.map(r => r.sch)).size > 1) return;
    const r = list.sort((a, b) => b.y - a.y)[0];
    (out[lv] = out[lv] || []).push({ ex: NEX[+ex], sc: r.sc, y: r.y, sch: r.sch });
  });
  return out;
}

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

/* 누적 성적 그래프는 원하는 사람만: 버튼을 누르면 창으로 튀어나오고 그 안에서 고른다(view.rpop = 학생 id) */
function repGraph(s, c, term, n) {
  const btn = `<p class="rrow"><button class="primary" data-rpop="${s.id}">📈 누적 성적 그래프 보기</button></p>`;
  if (view.rpop !== s.id) { repGraphNow = null; return btn; }
  const fresh = view.rpopNew; view.rpopNew = false;
  return btn + `<div class="rpop${fresh ? ' in' : ''}"><div class="rpopbox"><p class="rpophead"><button data-rshut="1">닫기 ✕</button></p>${repGraphCard(s, c, term, n)}</div></div>`;
}
function repGraphCard(s, c, term, n) {
  const has = (k, sub) => growPoints(s.id, k, sub).length > 0;
  const kinds = GROW_KINDS.filter(k => has(k[0], 'avg'));
  repGraphNow = null;
  if (!kinds.length) return '<div class="rcard"><h3>📈 누적 성적 그래프</h3><p class="empty">아직 점수가 없습니다.</p></div>';
  const kind = kinds.some(k => k[0] === view.gk) ? view.gk : kinds[0][0];
  const subs = GROW_SUBS.filter(x => has(kind, x[0])), sub = subs.some(x => x[0] === view.gsub) ? view.gsub : 'avg';
  let sum = 0;
  const pts = growPoints(s.id, kind, sub).filter(p => view.rall || repTermKey(p.date, n) === term).map((p, i) => (sum += p.me, { ...p, cum: sum / (i + 1) }));
  const head = `<h3>📈 누적 성적 그래프 <small>${view.rall ? '전체 누적' : esc(termInfo(term + '-01', n).label)} · ${pts.length}회</small></h3>
    <p class="rpills"><button data-rall="" class="${view.rall ? '' : 'on'}">이번 분기</button><button data-rall="1" class="${view.rall ? 'on' : ''}">전체 누적</button></p>
    ${view.rall ? '' : `<p class="rrow rqnav"><button data-rq="-1" title="이전 분기">◀</button><b>${esc(termInfo(term + '-01', n).label)}</b><button data-rq="1" title="다음 분기">▶</button></p>`}
    <p class="rpills">${kinds.map(k => `<button data-rgk="${k[0]}" class="${k[0] === kind ? 'on' : ''}">${k[1]}</button>`).join('')}</p>
    ${subs.length > 1 ? `<p class="rpills">${subs.map(k => `<button data-rgsub="${k[0]}" class="${k[0] === sub ? 'on' : ''}">${k[1]}</button>`).join('')}</p>` : ''}`;
  if (!pts.length) return `<div class="rcard">${head}<p class="empty">이 분기에는 시험 기록이 없습니다. ◀▶ 로 분기를 옮기거나 전체 누적을 눌러 주세요.</p></div>`;
  repGraphNow = { s, c, pts, kind, sub };
  const sel = pts[view.rsel != null && view.rsel < pts.length ? view.rsel : pts.length - 1];
  const scores = sel.e.subjects.map((x, i) => {
    const v = scoreNum((sel.e.scores[s.id] || [])[i]);
    if (v == null || !x.max) return '';
    const others = nums(Object.entries(sel.e.scores).filter(([id]) => !isOutIn(sel.e, id)).map(([, r]) => scoreNum(r[i])));
    const lv = repLevel(x.range || x.name);
    return `<div class="rpr"><span>${esc(x.name)}</span><span class="rrg">${esc(x.range || '')}</span><b class="${v / x.max < 0.7 ? 'bad' : ''}">${Math.round(v / x.max * 100)}점</b><span class="rby">평균 ${f1(mean(others) / x.max * 100)}</span>${lv ? `<button data-rjump="${lv}">${lv} 약점 ▼</button>` : '<span></span>'}</div>`;
  }).join('');
  return `<div class="rcard">${head}<div class="growbox">${growDraw(repGraphNow, innerWidth < 700 ? 600 : 1000)}</div>
    <p class="rrow"><button data-rpng="1">🖼 이미지 저장</button></p>
    <p><b>${repMd(sel.date)} ${esc(sel.kind)}</b> <small class="rby">점을 누르면 그 시험이 여기에 나옵니다</small></p>${scores}</div>`;
}

/* 초등·중등모의(2026-12-31): 지금까지의 성적과 그때 학년·나이. 1월 시험은 한 학년 위로 본다(examShift) */
function repMock(s, kind) {
  const at = (date, g) => g || (s.grade ? s.grade - examShift(db, date) : 0);
  const who = g => g >= 1 && g <= 12 ? `${gradeLabel(g)} <small>${g + 7}살</small>` : '-';
  const list = db.exams.filter(e => e.kind === kind && tookExam(e, s.id)).map(e => {
    const me = stats(e).of(s.id);
    return { d: e.date, ym: e.date.slice(0, 7), g: at(e.date, e.grade), what: e.subjects.map(x => x.range || x.name).filter((v, i, a) => a.indexOf(v) === i).join(' · '),
      sc: stuScoreText(e, s.id), v: pct100(e, s.id), a: avg100(e), rank: me.rank ? `${me.rank} / ${me.n}` : '-' };
  });
  if (kind === 'cho') repPast(s.id).x.filter(x => x[1] === '초' && !list.some(q => q.ym === x[0])).forEach(x => {
    const d = x[0].slice(5) === '00' ? x[0].slice(0, 4) + '-03' : x[0];
    list.push({ d: x[0], ym: x[0], g: at(d + '-01', 0), what: `${x[2]}${x[3] ? ' · ' + x[3] : ''}`, sc: x[4].map(q => `${esc(q[0])} <b>${f0(q[1])}</b>`).join(' · '), v: repPastPct(x), a: null, rank: '-' });
  });
  list.sort((a, b) => b.d.localeCompare(a.d));
  const title = kind === 'cho' ? '초등모의고사' : '중등모의고사';
  if (!list.length) return `<div class="rcard"><h3>${title}</h3><p class="empty">${title} 기록이 없습니다.</p></div>`;
  return `<div class="rcard"><h3>${title} <small>${list.length}번 · 최근 것이 위</small></h3><table class="list rwrap"><tr><th>시기</th><th>그때 학년·나이</th><th>범위·반</th><th>점수</th><th>환산</th><th>평균</th><th>석차</th></tr>${list.map(q =>
    `<tr><td>${repYm(q.d.slice(0, 7))}</td><td>${who(q.g)}</td><td><small>${esc(q.what)}</small></td><td>${q.sc}</td><td><b>${q.v == null ? '-' : f0(q.v)}</b></td><td>${q.a == null ? '-' : f0(q.a)}</td><td>${q.rank}</td></tr>`).join('')}</table><p class="hint">환산은 100점 기준 평균입니다. 지난 성적표에서 옮긴 기록은 평균·석차가 없습니다.</p></div>`;
}

function repScoreView(s, c, term, n) {
  const wrong = `<div class="rcard"><h3>학평·분기 정오표 분석 <small>자세한 기록을 원하는 학생만 직접 입력</small></h3>
    <p class="rpills"><button class="primary" data-wropen="">✏️ 이 학생 정오표 입력</button><button data-wrall="1">👥 반 전체 입력</button></p>${repSheets(s.id).map(([key, v]) => `<details class="fold"><summary>${repMd(v.d)} ${esc(v.title)} <small>틀린 ${v.subs.reduce((a, x) => a + x.w.length, 0)}문항 · ${esc(v.by)}</small></summary>${repResult(v)}
      <p class="rrow"><button data-wropen="${esc(v.ex)}">고치기</button></p></details>`).join('')}</div>`;
  const sub = view.rsub || 'sum', rows = repScores(s);
  const tabs = wrong + `<p class="rpills">${[['sum', '종합평가'], ['nm', '누적 테스트'], ['gk', '학평·분기'], ['nae', '내신'], ['cho', '초등모의'], ['jung', '중등모의'], ...(repPast(s.id).x.length ? [['past', '지난 기록']] : [])].map(([k, v]) => `<button data-rsub="${k}" class="${k === sub ? 'on' : ''}">${v}</button>`).join('')}</p>`;
  if (sub === 'sum') {
    const nae = repNaesin(s);
    /* 학년별 줄. 기록이 있는 학년만 보인다 */
    const grp = v => v.startsWith('초') ? v.slice(0, 2) : /^\d/.test(v) ? '중' + v[0] : '고등';
    const has = v => repHas(s, rows, v) || !!(nae[v] || []).length;
    const shown = [...new Set(REP_LV.filter(has).map(grp))];
    const levels = REP_LV.filter(v => shown.includes(grp(v)) && (grp(v) !== '고등' || has(v)));
    const recent = [...rows].reverse().find(r => r.lv);
    const lv = levels.includes(view.rlv) ? view.rlv : (recent && levels.includes(recent.lv) ? recent.lv : levels.find(has) || '1-1');
    view.rlv = lv;
    const cell = v => { const k = repHas(s, rows, v) ? repHoles(s, rows, v).length : 0, av = [false, true].map(deep => { const l = rows.filter(r => r.lv === v && r.deep === deep); if (!l.length) return null; const rel = repRel(l); return `${deep ? '심화' : '기본'} ${repAchPct(l)}${rel == null ? '' : ` (${repSign(rel)})`}`; }).filter(Boolean);
      const own = (nae[v] || []).map(x => `${x.ex} ${x.sc}`), etc = av.length ? null : repAchPct(repAch(s, rows, v));
      const lines = [...av, ...(etc != null ? [`지난 기록 ${etc}`] : []), ...own.map(t => '내신 ' + t), ...(k ? [`다시 볼 곳 ${k}`] : [])];
      return `<button class="rlv ${!has(v) ? 'none' : k ? 'no' : 'ok'}${v === lv ? ' sel' : ''}" data-rlv="${v}"><b>${v}</b><span>${(lines.length ? lines : ['기록 없음']).map(t => `<small>${t}</small>`).join('')}</span></button>`; };
    const strip = [...shown].map(g => `<div class="rgrade"><h4>${g}</h4><div class="rstrip">${levels.filter(v => grp(v) === g).map(cell).join('')}</div></div>`).join('') || '<p class="empty">과정이 적힌 기록이 없습니다.</p>';
    const ach = repAch(s, rows, lv), holes = repHoles(s, rows, lv), types = (((window.WEAK || {}).types || {})[s.id] || {})[lv] || [];
    const body = holes.length ? `<table class="list rwrap"><tr><th>보충 완료</th><th>구분</th><th>약한 곳</th><th>근거</th></tr>${holes.map(h => {
      const key = `care||${s.id}||done||${h.id}`, done = repCare()[key];
      return `<tr class="${done ? 'rdone' : ''}"><td><input type="checkbox" data-rdone="${esc(key)}" ${done ? 'checked' : ''}> ${done ? `<small>${repMd(done.d)}</small>` : ''}</td><td>${esc(h.src)}</td><td>${esc(h.t)}</td><td class="bad">${esc(h.v)}</td></tr>`;
    }).join('')}</table>` : `<p class="empty">${repHas(s, rows, lv) ? '평균보다 크게 낮았던 곳이 없습니다.' : '이 과정의 기록이 아직 없습니다.'}</p>`;
    return `${tabs}${repDiag(s, rows)}${repGraph(s, c, term, n)}<div class="rcard" id="rhole"><h3>과정별 성취도 <small>분기와 상관없이 누적 · 괄호는 같은 시험 평균과의 차이</small></h3>${strip}
      <p class="rnav"><button data-rstep="-1">◀</button><b>${lv} 성취도</b><button data-rstep="1">▶</button></p>
      ${(nae[lv] || []).length ? `<p class="rpills ravg">${nae[lv].map(x => `<span class="chip">내신 ${x.ex} <b>${x.sc}점</b> <small>${x.y}년 ${esc(x.sch)}</small></span>`).join('')}</p>` : ''}
      ${repAvg(rows, lv).length ? `<p class="rpills ravg">${repAvg(rows, lv).map(x => `<span class="chip rhas" tabindex="0">${repTip(rows.filter(q => q.lv === lv && q.deep === x.deep && REP_AV.find(k => k[0] === q.kind && x.label === k[2] + (x.deep ? ' 심화' : ''))))}${x.label} <b>${x.p}점</b> <small>${x.rel == null ? '' : `평균 대비 ${repSign(x.rel)} · `}${x.n}회</small></span>`).join('')}</p>` : ''}${repAvg(rows, lv).length ? repFold('unit', '단원별 흐름', repUnitTable(rows, lv), true) : ''}${repFold('todo', `보충 확인 <small>${holes.length}곳 · 평균보다 8점 이상 낮았던 곳</small>`, body, false)}
      ${ach.length ? `<details class="fold rfold" data-fold="ach"${(view.rfold || {}).ach ? ' open' : ''}><summary>이 과정 시험 결과 <small>${ach.length}건 · 지난 모의·일일 포함</small></summary><table class="list rwrap">${ach.map(x => `<tr><td>${repYm(x.d)}</td><td>${esc(x.src)}</td><td>${esc(x.name)}</td><td class="${x.v < 70 ? 'bad' : ''}" style="white-space:nowrap;text-align:right"><b>${x.v}</b></td></tr>`).join('')}</table></details>` : ''}
      ${types.length ? `<details class="fold"><summary>내신 세부 유형 전체 <small>${types.length}</small></summary><table class="list rwrap">${types.map(([label, ok, all]) => `<tr><td>${esc(label)}</td><td class="${ok / all < 0.7 ? 'bad' : ''}">${Math.round(ok / all * 100)}% (${ok}/${all})</td></tr>`).join('')}</table></details>` : ''}</div>`;
  }
  if (sub === 'past') {
    const P = repPast(s.id), yrs = {};
    P.x.forEach(x => (yrs[x[0].slice(0, 4)] = yrs[x[0].slice(0, 4)] || []).push(x));
    const flow = P.c.length ? `<p class="rflow">${P.c.map(([a, b, n]) => `<span class="chip">${repYm(a)}${a === b ? '' : '~' + repYm(b)} <b>${esc(n)}</b></span>`).join(' → ')}</p>` : '';
    const sum = Object.keys(yrs).sort().map(y => { const v = yrs[y].map(repPastPct).filter(x => x != null); return { y, n: yrs[y].length, p: repAvgOf(v), lv: [...new Set(yrs[y].map(x => x[3]).filter(Boolean))].sort((p, q) => REP_LV.indexOf(p) - REP_LV.indexOf(q)) }; });
    const table = sum.length ? `<table class="list rwrap"><tr><th>해</th><th>본 시험</th><th>평균</th><th>전해보다</th><th>그해 배운 과정</th></tr>${sum.map((x, i) => `<tr><td>${x.y}</td><td>${x.n}번</td><td><b>${x.p == null ? '-' : x.p}</b></td><td>${i && x.p != null && sum[i - 1].p != null ? repSign(x.p - sum[i - 1].p) : '-'}</td><td>${x.lv.join(' → ') || '-'}</td></tr>`).join('')}</table><p class="hint">지난 기록에는 반 평균이 없어 점수의 흐름만 봅니다. 과정이 올라가면 점수가 그대로여도 더 어려운 내용을 한 것입니다.</p>` : '';
    return tabs + `<div class="rcard"><h3>지난 모의·일일 기록 <small>서초 성적표 파일 · 보기만</small></h3>${flow}${table}${Object.keys(yrs).sort().reverse().map((y, i) => `<details class="fold"${i ? '' : ' open'}><summary>${y}년 <small>${yrs[y].length}건</small></summary>
      <table class="list rwrap">${yrs[y].slice().reverse().map(x => { const v = repPastPct(x); return `<tr><td>${x[0].slice(5) === '00' ? '' : +x[0].slice(5) + '월'}<br><small>${REP_PK[x[1]]}</small></td><td>${esc(x[2])}<br><small>${x[4].map(q => esc(q[0]) + ' ' + q[1]).join(' · ')}</small></td><td class="${v != null && v < 70 ? 'bad' : ''}" style="white-space:nowrap;text-align:right"><b>${v == null ? '' : v}</b></td></tr>`; }).join('')}</table></details>`).join('')}</div>`;
  }
  if (sub === 'cho' || sub === 'jung') return tabs + repMock(s, sub);
  if (sub === 'nae') {
    const ex = (((window.WEAK || {}).ex || {})[s.id] || []).slice().reverse();
    const sc = Object.entries(repNaesin(s)).flatMap(([lv, l]) => l.map(x => ({ lv, ...x }))).sort((a, b) => a.y - b.y || a.lv.localeCompare(b.lv) || (a.ex === '기말') - (b.ex === '기말'));
    const school = `<div class="rcard"><h3>학교 내신 점수 <small>${sc.length}번</small></h3>${sc.length ? `<table class="list rwrap"><tr><th>과정</th><th>시험</th><th>점수</th><th>앞 시험보다</th><th>년도·학교</th></tr>${sc.map((x, i) => `<tr><td>${esc(x.lv)}</td><td>${x.ex}</td><td><b>${x.sc}</b></td><td>${i ? repSign(Math.round((x.sc - sc[i - 1].sc) * 10) / 10) : '-'}</td><td><small>${x.y} ${esc(x.sch)}</small></td></tr>`).reverse().join('')}</table>` : '<p class="empty">이름·학년이 맞는 학교 점수가 없습니다.</p>'}</div>`;
    return tabs + school + `<div class="rcard"><h3>내신 대비 시험 <small>26년 2학기 기말</small></h3>${ex.length ? ex.map(x => `<details class="fold"><summary>${repMd(x.d)} ${esc(x.t)} <small>${esc(x.s)}점 · 틀린 ${x.w.length}문항</small></summary>
      <table class="list rwrap">${x.w.map(w => `<tr><td>${esc(w[0])}번</td><td>${esc(w[1])}</td><td>${esc(w[2])}</td></tr>`).join('')}</table></details>`).join('') : '<p class="empty">채점 기록이 없습니다.</p>'}</div>`;
  }
  const mine = rows.filter(r => sub === 'nm' ? r.kind === 'nm' : r.kind === 'hl' || r.kind === 'bg'), months = {};
  const before = new Map(), seen = {};
  mine.forEach(r => { const k = r.lv + '|' + r.unit + '|' + r.deep; if (seen[k] != null) before.set(r, seen[k]); seen[k] = r.v; months[r.d.slice(0, 7)] = months[r.d.slice(0, 7)] || []; months[r.d.slice(0, 7)].push(r); });
  return tabs + `<div class="rcard">${Object.keys(months).sort().reverse().map((m, i) => { const rel = repRel(months[m]); return `<details class="fold"${i ? '' : ' open'}><summary>${m.slice(0, 4)}년 ${+m.slice(5)}월 <small>${months[m].length}건 · 평균 ${repAvgOf(months[m].map(r => r.v))}점${rel == null ? '' : ` · 같은 시험 평균보다 ${repSign(rel)}`}</small></summary>
    <table class="list rwrap"><tr><th>날짜</th><th>구분</th><th>단원</th><th>점수</th><th>평균 대비</th><th>같은 단원 지난번</th></tr>${months[m].slice().reverse().map(r => `<tr><td>${repMd(r.d)}</td><td>${esc(r.name)}</td><td>${esc(repUnit(r.range))}</td><td><b>${r.v}</b></td><td>${r.a == null ? '-' : repSign(r.v - r.a)}</td><td>${before.has(r) ? before.get(r) + '점' : '-'}</td></tr>`).join('')}</table></details>`; }).join('') || '<p class="empty">기록이 없습니다.</p>'}</div>`;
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
  const tab = view.rtab === 'care' ? 'care' : 'score';   // 처음엔 성적 분석
  return `${head}<p class="growkids">${kids.map(x => `<button class="chip ${x.id === s.id ? 'on' : ''}" data-rstu="${x.id}">${esc(x.name)}</button>`).join('')}</p>
    <div class="rhero"><span class="rav">${esc(s.name.slice(-2))}</span><div><h3>${esc(s.name)}</h3><small>${esc(gradeLabel(s.grade))} · ${esc(classLabel(c))}</small></div>
      <span class="rq"><button data-rq="-1">◀</button><b>${esc(termInfo(term + '-01', n).label)}</b><button data-rq="1">▶</button></span></div>
    <p class="rseg"><button data-rtab="score" class="${tab === 'score' ? 'on' : ''}">성적 분석</button><button data-rtab="care" class="${tab === 'care' ? 'on' : ''}">출결 및 특이사항</button></p>
    ${tab === 'care' ? repCareView(s, c, term, n, room.map(x => x.name)) : repScoreView(s, c, term, n)}`;
}

function viewRep() {
  const cls = narrow(classList().filter(c => c.active || countIn(c.key)), true);   // 학생이 다 옮겨 간 지난 반은 뺀다(기록은 새 반 학생 리포트에 따라온다, 2026-12-29)
  if (view.cls && !cls.some(c => c.key === view.cls)) view.cls = null;
  if (!view.cls && cls.length && (limited() || teacher)) view.cls = cls[0].key;
  const btn = c => `<button class="cls ${view.cls === c.key ? 'on' : ''}" data-cls="${esc(c.key)}">${esc(classLabel(c))}${daysTag(c.key)}<small>${esc(c.teacher)} · ${countIn(c.key)}명</small></button>`;
  const left = listTools(true) + (byMode() !== 'group' ? byPick(cls, btn) : GROUPS.map(gr => {
    const mine = cls.filter(c => trackOf(db, c).group === gr);
    return mine.length ? `<h3>${gr}</h3>` + mine.map(btn).join('') : '';
  }).join(''));
  return `<div class="cols"><aside>${left}</aside><section class="rep">${view.cls ? repBody(db.classes[view.cls]) : '<h2>학생 리포트</h2><p class="empty">왼쪽에서 반을 고르세요.</p>'}</section></div>`;
}

/* ── 학평·분기 정오표 직접 입력(2026-12-21) : 담임이 원하는 학생만. 저장 = care||학생||wr||시험 ── */
let repWr = null;   // 열려 있는 입력창 { sid, ex, subs:[{n, paper, w:Set}] }
const repSheets = sid => Object.entries(repCare()).filter(([k, v]) => v && v.subs && k.startsWith(`care||${sid}||wr||`)).sort((a, b) => b[1].d.localeCompare(a[1].d));
const repExams = s => db.exams.filter(e => (e.kind === 'hl' || e.kind === 'bg') && e.date && !isOutIn(e, s.id) && e.scores[s.id]).sort((a, b) => b.date.localeCompare(a.date));
const repExamName = e => `${repMd(e.date)} ${KIND_SHORT[e.kind] || KINDS[e.kind].label}`;
const repPaperKey = p => `${p.fam} ${p.course} ${p.subj} ${p.kind} V${p.ver}`;

/* 그 시험·과목에 맞을 수 있는 시험지(문항·유형 자료). 대수·미적처럼 자료가 없으면 빈 목록 → 번호만 기록 */
function repPapers(e, x) {
  const c = db.classes[e.cls], k = c && pqCourse(c.name);
  if (!PQ || !k) return [];
  const all = pqPapers({ fam: k[0], course: k[1] }).filter(p => p.kind === (e.kind === 'hl' ? '학평' : '분기'));
  const same = all.filter(p => p.subj.includes(x.name));
  return (same.length ? same : all).slice().sort((a, b) => b.ver - a.ver);
}

function repOpen(sid, exId) {
  const s = db.students[sid], list = repExams(s);
  if (!list.length) return alert('이 학생의 학력평가·분기고사 점수가 아직 없습니다.');
  const e = list.find(x => x.id === exId) || list[0], old = repCare()[`care||${sid}||wr||${e.id}`];
  const ver = examVer(e).ver;
  repWr = { sid, ex: e.id, old: !!old, saved: null, dirty: false, subs: e.subjects.map((x, i) => {
    const o = old && old.subs.find(y => y.i === i), papers = repPapers(e, x);
    const paper = o ? papers.find(p => repPaperKey(p) === o.paper) : papers.find(p => p.ver === ver) || papers[0];
    return { paper: paper ? repPaperKey(paper) : '', n: paper ? paper.q.length : (o ? o.n : 25), w: new Set(o ? o.w : []), skip: old ? !o : false };
  }) };
  repPaint();
}

function repResult(v) {
  return v.subs.map(x => `<div class="wrres"><p><b>${esc(x.name)}</b> <small class="rby">${esc(x.range || '')}</small> · ${x.n}문항 중 <b class="bad">${x.w.length}개</b> 틀림${x.w.length ? ` (${x.w.join(', ')}번)` : ''}</p>
    ${(x.types || []).some(t => t[1]) ? `<table class="list rwrap"><tr><th>유형</th><th>정답률</th></tr>${x.types.filter(t => t[1]).map(([t, w, n]) => `<tr><td>${esc(t)}</td><td class="${(n - w) / n < 0.7 ? 'bad' : ''}">${Math.round((n - w) / n * 100)}% (${n - w}/${n})</td></tr>`).join('')}</table>` : ''}
    ${(x.qs || []).length ? `<details><summary>틀린 문항 보기</summary>${x.qs.map(q => `<p class="wrq"><b>${q[0]}번</b> <small class="rby">${esc(q[1])}</small><br>${esc(q[2])}</p>`).join('')}</details>` : ''}</div>`).join('');
}

function repPaint() {
  let el = document.getElementById('wrwin');
  if (!repWr) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'wrwin'; document.body.appendChild(el); }
  if (repWr.batch) return repPaintAll(el);
  const s = db.students[repWr.sid], e = db.exams.find(x => x.id === repWr.ex), top = (el.querySelector('.wrbox') || {}).scrollTop || 0;
  if (repWr.saved) {
    el.innerHTML = `<div class="wrbox"><h3>${esc(s.name)} · ${esc(repExamName(e))} 분석</h3>${repResult(repWr.saved)}<p class="rrow"><button data-wrback="1">고치기</button><button class="primary" data-wrx="1">닫기</button></p></div>`;
    return;
  }
  const subs = e.subjects.map((x, i) => {
    const u = repWr.subs[i], papers = repPapers(e, x);
    const nums = Array.from({ length: u.n }, (_, k) => k + 1);
    return `<div class="wrsub"><p><label><input type="checkbox" data-wron="${i}" ${u.skip ? '' : 'checked'}> <b>${esc(x.name)}</b></label> <small class="rby">${esc(x.range || '')}</small></p>
      ${u.skip ? '' : `<p class="rrow wrleft">${papers.length ? `<select data-wrpaper="${i}">${papers.map(p => `<option value="${esc(repPaperKey(p))}" ${repPaperKey(p) === u.paper ? 'selected' : ''}>${esc(p.subj)} V${p.ver} 시험지 · ${p.q.length}문항</option>`).join('')}<option value="" ${u.paper ? '' : 'selected'}>시험지 모름(번호만 기록)</option></select>` : ''}
        ${u.paper ? '' : `문항 수 <input type="number" min="1" max="60" value="${u.n}" data-wrn="${i}">`}</p>
      <p class="wrgrid">${nums.map(n => `<button data-wrq="${i}:${n}" class="${u.w.has(n) ? 'no' : ''}">${n}</button>`).join('')}</p>
      <p><input type="text" inputmode="numeric" class="wrtext" data-wrtext="${i}" placeholder="틀린 번호 직접 입력 (예: 3, 7, 12)" value="${[...u.w].sort((a, b) => a - b).join(', ')}"></p>`}</div>`;
  }).join('');
  el.innerHTML = `<div class="wrbox"><h3>${esc(s.name)} 정오표 입력</h3>
    <p><select data-wrex="1">${repExams(s).map(x => `<option value="${esc(x.id)}" ${x.id === e.id ? 'selected' : ''}>${x.date.slice(0, 4)} ${esc(repExamName(x))} · ${esc(x.subjects.map(y => y.range).filter(Boolean).join('/'))}${repCare()[`care||${s.id}||wr||${x.id}`] ? ' ✓입력함' : ''}</option>`).join('')}</select></p>
    <p class="hint">틀린 번호를 눌러 주세요(빨강 = 틀림). ${PQ ? '' : pqState ? '시험지 문항 자료가 없어 번호만 기록합니다.' : '시험지 문항 자료를 불러오는 중입니다…'}</p>${subs}
    <p class="rrow">${repWr.old ? '<button data-wrdel="1">이 정오표 지우기</button>' : ''}<button data-wrx="1">닫기</button><button class="primary" data-wrsave="1">저장하고 분석 보기</button></p></div>`;
  el.querySelector('.wrbox').scrollTop = top;
}

function repSub(s, e, i, key, n, set) {
  const x = e.subjects[i], paper = repPapers(e, x).find(p => repPaperKey(p) === key), w = [...set].filter(q => q <= n).sort((a, b) => a - b), types = {};
  if (paper) paper.q.forEach(q => (q.t || []).forEach(t => { const o = types[t] || (types[t] = [0, 0]); o[1]++; if (set.has(q.n)) o[0]++; }));
  return { i, name: x.name || '', range: x.range || '', lv: repLevel(x.range || x.name) || '', n, w, paper: paper ? key : '',
    types: Object.entries(types).map(([t, [a, b]]) => [t, a, b]).sort((a, b) => b[1] / b[2] - a[1] / a[2]),
    qs: paper ? paper.q.filter(q => set.has(q.n)).map(q => [q.n, (q.t || []).join(' · '), String(q.s || '').slice(0, 90)]) : [] };
}
const repSheet = (e, subs) => ({ d: e.date, ex: e.id, title: repExamName(e).replace(/^\S+ /, ''), subs, by: window.ME || '실장' });
function repBuild() {
  const s = db.students[repWr.sid], e = db.exams.find(x => x.id === repWr.ex);
  return repSheet(e, e.subjects.map((x, i) => repWr.subs[i].skip ? null : repSub(s, e, i, repWr.subs[i].paper, repWr.subs[i].n, repWr.subs[i].w)).filter(Boolean));
}

/* ── 반 전체 입력: 학생 × 문항 표. 처음은 모두 O, 누르면 X. 건드렸거나 앞에 체크한 학생만 저장 ── */
const repKids = cls => Object.values(db.students).filter(s => s.status === '재원' && s.classes.includes(cls)).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
const repClassExams = cls => [...new Map(repKids(cls).flatMap(repExams).map(e => [e.id, e])).values()].sort((a, b) => b.date.localeCompare(a.date));

function repOpenAll(cls, exId, sub) {
  const list = repClassExams(cls);
  if (!list.length) return alert('이 반의 학력평가·분기고사 점수가 아직 없습니다.');
  const e = list.find(x => x.id === exId) || list[0], i = sub < e.subjects.length ? sub : 0;
  const papers = repPapers(e, e.subjects[i]), kids = repKids(cls).filter(s => e.scores[s.id] && !isOutIn(e, s.id));
  const olds = kids.map(s => { const v = repCare()[`care||${s.id}||wr||${e.id}`]; return v && v.subs.find(x => x.i === i); });
  const known = olds.find(Boolean), ver = examVer(e).ver;
  const paper = (known && papers.find(p => repPaperKey(p) === known.paper)) || papers.find(p => p.ver === ver) || papers[0];
  const rows = {};
  kids.forEach((s, k) => { const o = olds[k]; rows[s.id] = { w: new Set(o ? o.w : []), on: !!o, dirty: false }; });
  repWr = { batch: true, cls, ex: e.id, sub: i, paper: paper ? repPaperKey(paper) : '', n: paper ? paper.q.length : (known ? known.n : 25), rows };
  repPaint();
}

function repPaintAll(el) {
  const e = db.exams.find(x => x.id === repWr.ex), i = repWr.sub, papers = repPapers(e, e.subjects[i]);
  const nums = Array.from({ length: repWr.n }, (_, k) => k + 1), box = el.querySelector('.wrscroll'), pos = box ? [box.scrollLeft, box.scrollTop] : [0, 0];
  const count = Object.values(repWr.rows).filter(r => r.on).length;
  el.innerHTML = `<div class="wrbox wide"><h3>${esc(classLabel(db.classes[repWr.cls]))} 반 전체 입력</h3>
    <p class="rrow wrleft"><select data-wrex="1">${repClassExams(repWr.cls).map(x => `<option value="${esc(x.id)}" ${x.id === e.id ? 'selected' : ''}>${x.date.slice(0, 4)} ${esc(repExamName(x))} · ${esc(x.subjects.map(y => y.range).filter(Boolean).join('/'))}</option>`).join('')}</select>
      ${e.subjects.map((x, k) => `<button data-wrsub="${k}" class="${k === i ? 'on' : ''}">${esc(x.name)}</button>`).join('')}</p>
    <p class="rrow wrleft">${papers.length ? `<select data-wrpaper="0">${papers.map(p => `<option value="${esc(repPaperKey(p))}" ${repPaperKey(p) === repWr.paper ? 'selected' : ''}>${esc(p.subj)} V${p.ver} 시험지 · ${p.q.length}문항</option>`).join('')}<option value="" ${repWr.paper ? '' : 'selected'}>시험지 모름(번호만 기록)</option></select>` : ''}
      ${repWr.paper ? '' : `문항 수 <input type="number" min="1" max="60" value="${repWr.n}" data-wrn="0">`}</p>
    <p class="hint">칸을 누르면 O ↔ X. 누른 학생은 자동으로 체크됩니다. 다 맞은 학생은 이름 앞을 체크해 주세요. <b>체크한 학생만 저장</b>합니다.</p>
    <div class="wrscroll"><table class="wrox"><tr><th>학생</th>${nums.map(n => `<th>${n}</th>`).join('')}<th>틀림</th></tr>
    ${Object.entries(repWr.rows).map(([sid, r]) => `<tr class="${r.on ? 'on' : ''}"><th><label><input type="checkbox" data-wrpick="${sid}" ${r.on ? 'checked' : ''}> ${esc(db.students[sid].name)}</label></th>
      ${nums.map(n => `<td><button data-wrox="${sid}:${n}" class="${r.w.has(n) ? 'no' : ''}">${r.w.has(n) ? 'X' : 'O'}</button></td>`).join('')}<td class="bad">${r.w.size || ''}</td></tr>`).join('')}</table></div>
    <p class="rrow"><button data-wrx="1">닫기</button><button class="primary" data-wrsaveall="1">체크한 ${count}명 저장</button></p></div>`;
  const nb = el.querySelector('.wrscroll'); nb.scrollLeft = pos[0]; nb.scrollTop = pos[1];
}

function repSaveAll() {
  const e = db.exams.find(x => x.id === repWr.ex), i = repWr.sub;
  let n = 0;
  Object.entries(repWr.rows).forEach(([sid, r]) => {
    if (!r.on) return;
    const key = `care||${sid}||wr||${e.id}`, old = repCare()[key];
    const subs = (old ? old.subs.filter(x => x.i !== i) : []).concat(repSub(db.students[sid], e, i, repWr.paper, repWr.n, r.w)).sort((a, b) => a.i - b.i);
    repCare()[key] = repSheet(e, subs); r.dirty = false; n++;
  });
  if (!n) return alert('저장할 학생에 체크해 주세요.');
  save(); if (typeof flushNow === 'function') flushNow();
  render(); repPaint();
  alert(`${e.subjects[i].name} ${n}명 저장했습니다.` + (e.subjects.length > 1 ? ' 다른 과목은 위의 과목 단추를 눌러 이어서 입력하세요.' : ''));
}
const repDirty = () => !!repWr && (repWr.batch ? Object.values(repWr.rows).some(r => r.dirty) : !!repWr.dirty);
const repLose = () => !repDirty() || confirm('저장하지 않은 표시가 있습니다. 그대로 넘어갈까요?');

function repWrClick(t) {
  const b = t.closest('button');
  if (t.id === 'wrwin') return;   // 바깥을 눌러도 닫지 않는다(입력하던 것이 날아가지 않게)
  if (!b) return;
  const d = b.dataset, keep = () => { save(); if (typeof flushNow === 'function') flushNow(); };
  if (d.wrx) { if (!repLose()) return; repWr = null; }
  else if (d.wrox) { const [sid, n] = d.wrox.split(':'), r = repWr.rows[sid], q = +n; r.w.has(q) ? r.w.delete(q) : r.w.add(q); r.on = r.dirty = true; }
  else if (d.wrsub != null) { if (repLose()) repOpenAll(repWr.cls, repWr.ex, +d.wrsub); return; }
  else if (d.wrsaveall) return repSaveAll();
  else if (d.wrq) { const [i, n] = d.wrq.split(':').map(Number), w = repWr.subs[i].w; w.has(n) ? w.delete(n) : w.add(n); repWr.dirty = true; }
  else if (d.wrback) { repWr.saved = null; }
  else if (d.wrsave) {
    const v = repBuild();
    if (!v.subs.length) return alert('입력할 과목에 체크해 주세요.');
    repCare()[`care||${repWr.sid}||wr||${repWr.ex}`] = v; keep(); repWr.saved = v; repWr.old = true; repWr.dirty = false; render();
  } else if (d.wrdel) {
    if (!confirm('이 시험의 정오표를 지울까요?')) return;
    delete repCare()[`care||${repWr.sid}||wr||${repWr.ex}`]; keep(); repWr = null; render();
  } else return;
  repPaint();
}

function repWrChange(t) {
  const d = t.dataset;
  if (repWr.batch) {
    if (d.wrex) { if (repLose()) repOpenAll(repWr.cls, t.value, 0); else repPaint(); return; }
    if (d.wrpick) { repWr.rows[d.wrpick].on = t.checked; repWr.rows[d.wrpick].dirty = t.checked; }
    else if (d.wrpaper != null) { const e = db.exams.find(x => x.id === repWr.ex), p = repPapers(e, e.subjects[repWr.sub]).find(x => repPaperKey(x) === t.value); repWr.paper = t.value; if (p) repWr.n = p.q.length; }
    else if (d.wrn != null) repWr.n = Math.min(60, Math.max(1, +t.value || 25));
    else return;
    return repPaint();
  }
  if (d.wrex) { if (repLose()) repOpen(repWr.sid, t.value); else repPaint(); return; }
  if (d.wron != null) repWr.subs[+d.wron].skip = !t.checked;
  else if (d.wrpaper != null) { const i = +d.wrpaper, e = db.exams.find(x => x.id === repWr.ex), p = repPapers(e, e.subjects[i]).find(x => repPaperKey(x) === t.value); repWr.subs[i].paper = t.value; if (p) repWr.subs[i].n = p.q.length; }
  else if (d.wrn != null) repWr.subs[+d.wrn].n = Math.min(60, Math.max(1, +t.value || 25));
  else if (d.wrtext != null) { const u = repWr.subs[+d.wrtext]; u.w = new Set((t.value.match(/\d+/g) || []).map(Number).filter(n => n >= 1 && n <= u.n)); }
  else return;
  repWr.dirty = true;
  repPaint();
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
  const redrawRep = () => { const y = scrollY, box = document.querySelector('.rpopbox'), in_ = box ? box.scrollTop : 0; render(); scrollTo(0, y); const nb = document.querySelector('.rpopbox'); if (nb) nb.scrollTop = in_; };
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && view.page === 'grow' && view.rpop) { view.rpop = null; redrawRep(); } });
  document.addEventListener('input', ev => {   // 분류를 눌러 다시 그려도 쓰던 글·날짜가 남게
    if (ev.target.id === 'rmemo' || ev.target.id === 'rdate') view.rdraft = { s: view.gstu, t: ($('#rmemo') || {}).value || '', d: ($('#rdate') || {}).value || '' };
  });
  document.addEventListener('click', ev => {
    if (repWr && ev.target.closest && ev.target.closest('#wrwin')) return repWrClick(ev.target);
    if (view.page !== 'grow') { if (repWr) { repWr = null; repPaint(); } return; }
    const pt = ev.target.dataset && ev.target.dataset.rpt;
    if (pt != null) { view.rsel = +pt; return redrawRep(); }
    if (ev.target.classList && ev.target.classList.contains('rpop')) { view.rpop = null; return redrawRep(); }   // 창 바깥을 누르면 닫기
    const b = ev.target.closest && ev.target.closest('.rep button');
    if (!b) return;
    const d = b.dataset, c = db.classes[view.cls];
    if (d.wrall) {
      repOpenAll(view.cls);
      if (!PQ && repWr) { pqLoad(); if (pqWait) pqWait.then(() => { if (repWr && repWr.batch && !repDirty()) repOpenAll(repWr.cls, repWr.ex, repWr.sub); }); }
      return;
    }
    if (d.wropen != null) {
      repOpen(view.gstu, d.wropen);
      if (!PQ && repWr) { pqLoad(); if (pqWait) pqWait.then(() => { if (repWr && !repWr.saved && !repWr.subs.some(u => u.w.size)) repOpen(repWr.sid, repWr.ex); else repPaint(); }); }
      return;
    }
    if (d.rstu) { view.gstu = d.rstu; view.rsel = view.rlv = null; }
    else if (d.rtab) view.rtab = d.rtab;
    else if (d.rpop) { view.rpop = d.rpop; view.rpopNew = true; }
    else if (d.rshut) view.rpop = null;
    else if (d.rsub) view.rsub = d.rsub;
    else if (d.rf) view.rf = d.rf;
    else if (d.rcat) view.rcat = d.rcat;
    else if (d.rq) { const n = attMonths(c), now = view.rq && view.rq.c === c.key ? view.rq.t : repTermKey(today(), n); view.rq = { c: c.key, t: repShift(now, n, +d.rq) }; view.rsel = null; }
    else if (d.rall != null) { view.rall = !!d.rall; view.rsel = null; }
    else if (d.rgk) { view.gk = d.rgk; view.rsel = null; }
    else if (d.rgsub) { view.gsub = d.rgsub; view.rsel = null; }
    else if (d.rlv) view.rlv = d.rlv;
    else if (d.rstep) { const list = [...document.querySelectorAll('.rep [data-rlv]')].map(x => x.dataset.rlv); view.rlv = list[(list.indexOf(view.rlv) + +d.rstep + list.length) % list.length]; }
    else if (d.rjump) { view.rlv = d.rjump; view.rpop = null; redrawRep(); const el = document.getElementById('rhole'); if (el) el.scrollIntoView(); return; }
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
  addEventListener('popstate', () => { if (repWr) { repWr = null; repPaint(); } });
  document.addEventListener('change', ev => {
    if (repWr && ev.target.closest && ev.target.closest('#wrwin')) return repWrChange(ev.target);
    const key = ev.target.dataset && ev.target.dataset.rdone;
    if (!key) return;
    if (ev.target.checked) repCare()[key] = { d: today(), by: window.ME || '실장' };
    else delete repCare()[key];
    save(); if (typeof flushNow === 'function') flushNow();
    ev.target.blur(); redrawRep();
  });
}
