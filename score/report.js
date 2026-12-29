/* 개별 성적표(A4). 기존 엑셀 성적표의 구성과 색을 옮기되, 한 장에 꽉 차고 줄이 맞도록 다시 짠 것(2026-12-09).
   글꼴: 제목 아는체(Know), 본문 하는체(Do) — fonts.js */
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f1 = v => v == null ? '-' : (Math.round(v * 10) / 10).toFixed(1);
const f0 = v => v == null ? '-' : String(Math.round(v * 10) / 10);

function classLabel(c) { return c ? (SPECIAL[c.name] ? SPECIAL[c.name][0] : c.name) + (c.no > 1 ? ' (' + c.no + ')' : '') : ''; }
function studentClass(db, s, e) {
  if (e.cls) return classLabel(db.classes[e.cls]);
  return classLabel(mainClass(db, s));
}

const defaultNotice = e => e.kind === 'nm' ? '' : commonNotice(e);   // card.js: 원본 성적표 구성 + 실장이 적은 일정. 누적모의고사에는 멘트를 넣지 않는다

/* 선생님 한마디(선생님이 직접 쓴 글이 있을 때만) */
const sayBox = (db, e, s) => { const t = cardComment(db, e, s).trim(); return t ? `<div class="saybox"><b>선생님 한마디</b><p>${esc(t)}</p></div>` : ''; };

/* ── 이름 정리: 시험지 제목 그대로가 아니라 성적표끼리 통일된 이름으로 ── */
/* 범위 글: 공백·번호·물결표를 가지런히 */
function cleanRange(t) {
  return String(t || '').replace(/\s+/g, ' ').replace(/\s*~\s*/g, ' ~ ').replace(/(^|[\s,])\d\s*[.．]\s*(?=[가-힣A-Za-z])/g, '$1')
    .replace(/\(\s*\)/g, '').replace(/\s*,\s*/g, ', ').replace(/\s+/g, ' ').trim();
}
/* 과목 이름: 기본·심화는 같은 종류가 여럿이면 번호를 붙여(기본 1·기본 2) 통일한다 */
function subLabels(e) {
  const base = n => /심화/.test(n) ? '심화' : /기본/.test(n) ? '기본' : String(n).trim();
  const count = {};
  e.subjects.forEach(s => { count[base(s.name)] = (count[base(s.name)] || 0) + 1; });
  const seen = {};
  return e.subjects.map(s => {
    const b = base(s.name);
    seen[b] = (seen[b] || 0) + 1;
    return count[b] > 1 ? `${b} ${seen[b]}` : b;
  });
}
/* 종류별 색: 기본=파랑, 심화=주황 계열(같은 종류는 진하기만 다르게) */
const SUB_COLORS = { '기본': ['#3f78d1', '#dbe7fa'], '심화': ['#e8705a', '#fbe1db'], '기타': ['#3e9b72', '#dcefe5'] };
function subColors(e) {
  const kind = n => /심화/.test(n) ? '심화' : /기본/.test(n) ? '기본' : '기타', seen = {};
  return e.subjects.map(s => {
    const k = kind(s.name), i = seen[k] = (seen[k] || 0) + 1, c = SUB_COLORS[k];
    return { bar: i > 1 ? shade(c[0], 0.28) : c[0], tint: c[1] };
  });
}
function shade(hex, t) {   // 흰색 쪽으로 t 만큼 섞기
  const n = parseInt(hex.slice(1), 16), mix = v => Math.round(v + (255 - v) * t);
  return '#' + [n >> 16, (n >> 8) & 255, n & 255].map(v => mix(v).toString(16).padStart(2, '0')).join('');
}

/* 막대그래프. groups: [{label, bars:[{v,color}]}] */
function barChart(groups, max, w, h, legend) {
  const L = 36, B = 22, T = legend ? 50 : 22, pw = w - L - 8, ph = h - B - T;
  let g = '';
  for (let i = 0; i <= 5; i++) {
    const y = T + ph - ph * i / 5;
    g += `<line x1="${L}" x2="${w - 8}" y1="${y}" y2="${y}" stroke="${i ? '#e6e9ee' : '#b9c1cc'}"/><text x="${L - 6}" y="${y + 4}" text-anchor="end">${Math.round(max * i / 5)}</text>`;
  }
  const gw = pw / Math.max(groups.length, 1);
  groups.forEach((gr, i) => {
    /* 점수 없는 과목은 자리를 비우지 않는다(막대가 넓어져 숫자가 안 겹침). 그래도 좁으면 글씨를 줄이고 번갈아 높이를 달리한다 */
    const vis = gr.bars.filter(b => b.v != null);
    const bw = Math.min(34, gw * 0.8 / Math.max(vis.length, 1));
    const x0 = L + gw * i + (gw - bw * vis.length) / 2;
    const fs = Math.max(9, Math.min(12, bw / 1.6)), stag = bw - 1 < fs * 1.75;
    vis.forEach((b, j) => {
      const bh = ph * Math.min(b.v, max) / max, up = stag && j % 2 ? fs + 1 : 0;
      g += `<rect x="${x0 + bw * j}" y="${T + ph - bh}" width="${bw - 2}" height="${bh}" rx="2" fill="${b.color}"/><text x="${x0 + bw * j + (bw - 2) / 2}" y="${T + ph - bh - 4 - up}" text-anchor="middle" font-weight="bold"${fs < 12 ? ` font-size="${fs.toFixed(1)}"` : ''}>${f0(b.v)}</text>`;
    });
    g += `<text x="${L + gw * i + gw / 2}" y="${h - 6}" text-anchor="middle">${esc(gr.label)}</text>`;
  });
  if (legend) {
    let x = w - 8;
    [...legend].reverse().forEach(([name, color]) => {
      x -= name.length * 11 + 24;
      g += `<rect x="${x}" y="5" width="9" height="9" rx="2" fill="${color}"/><text x="${x + 13}" y="13">${esc(name)}</text>`;
    });
  }
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" width="100%">${g}</svg>`;
}

const logo = () => `<img class="logo" src="${window.LOGO || ''}" alt="CREVERSE">`;
const row = (head, cells, cls) => `<tr${cls ? ` class="${cls}"` : ''}><th>${head}</th>${cells.map(c => `<td>${c}</td>`).join('')}</tr>`;

/* 한 장에 꽉 차게: 기본 크기로 만들어 남는 높이를 재고, 그만큼 그래프를 키워(또는 줄여) 다시 만든다. make(grow) → html */
function fitHtml(make) {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:-10000px;top:0;width:210mm;visibility:hidden';
  document.body.appendChild(box);
  let grow = 0, html = make(0);
  try {
    for (let i = 0; i < 4; i++) {
      box.innerHTML = html;
      const body = box.querySelector('.pbody'), fill = box.querySelector('.pfill');
      if (!body || !fill) break;
      const free = fill.offsetHeight - Math.max(0, body.scrollHeight - body.clientHeight) - 6;
      if (Math.abs(free) < 5) break;
      grow = Math.max(-110, grow + free);
      html = make(grow);
    }
  } finally { box.remove(); }
  return html;
}

/* 학력평가·분기고사·초중등 모의 성적표(A4): 핵심 숫자 → 과목별 표 → 비교 그래프 → 추이 → 공지 */
function compareChart(names, me, max, h) {
  const w = 680, L = 36, T = 44, B = 30, pw = w - L - 8, ph = h - T - B;
  const kinds = [['내 점수', 'var(--main)', x => x.score], ['전체 평균', '#f0a23b', x => x.avg], ['최고 점수', '#cdd5df', x => x.max]];
  let g = '';
  for (let i = 0; i <= 4; i++) {
    const y = T + ph - ph * i / 4;
    g += `<line x1="${L}" x2="${w - 8}" y1="${y}" y2="${y}" stroke="${i ? '#e6e9ee' : '#b9c1cc'}"/><text x="${L - 6}" y="${y + 4}" text-anchor="end">${Math.round(max * i / 4)}</text>`;
  }
  const gw = pw / Math.max(names.length, 1), bw = Math.min(46, gw * 0.7 / 3);
  names.forEach((name, i) => {
    const x0 = L + gw * i + (gw - bw * 3) / 2;
    kinds.forEach(([, color, pick], j) => {
      const v = pick(me.sub[i]);
      if (v == null) return;
      const bh = ph * Math.min(v, max) / max, x = x0 + bw * j;
      g += `<rect x="${x + 1}" y="${T + ph - bh}" width="${bw - 3}" height="${bh}" rx="3" style="fill:${color}"/><text x="${x + bw / 2}" y="${T + ph - bh - 5}" text-anchor="middle"${j ? '' : ' font-weight="bold"'}>${f0(v)}</text>`;
    });
    g += `<text x="${L + gw * i + gw / 2}" y="${h - 9}" text-anchor="middle" font-weight="bold">${esc(name)}</text>`;
  });
  let x = w - 8;
  [...kinds].reverse().forEach(([name, color]) => {
    x -= name.length * 11 + 26;
    g += `<rect x="${x}" y="6" width="10" height="10" rx="2" style="fill:${color}"/><text x="${x + 14}" y="15">${name}</text>`;
  });
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" width="100%">${g}</svg>`;
}

/* 같은 종류 시험의 지난 흐름(100점 환산). 이번 시험까지 최근 6번 */
/* 만점이 잘못 저장된 옛 기록(예: 경시 만점 50인데 점수가 80) → 실제 점수에 맞춘 만점으로 환산해 100을 넘지 않게 */
const realMax = (max, vals) => { const top = Math.max(0, ...vals.map(Number).filter(v => !isNaN(v))); return top > max ? Math.ceil(top / 50) * 50 : max; };
/* 경시·중대기 반 시험(정규반과 따로 보는 기록) */
const sideExam = (db, x) => { const c = x && db.classes[x.cls]; return !!(c && /중대기|경시/.test(c.name)); };
function trendChart(db, e, s, h = 150) {
  const to100 = x => {
    const st = stats(x), me = st.of(s.id);
    if (!me.has) return null;
    const mx = x.subjects.map((sub, i) => realMax(sub.max, Object.values(x.scores).map(v => Array.isArray(v) ? v[i] : i ? null : v).filter(v => v != null)));
    const pct = key => mean(me.sub.map((v, i) => v.score == null || v[key] == null ? null : v[key] / mx[i] * 100).filter(v => v != null));
    return { label: `${String(yearOf(x)).slice(2)}.${monthOf(x)}`, mine: pct('score'), avg: pct('avg') };
  };
  const found = db.exams.filter(x => x.kind === e.kind && x.date <= e.date && sideExam(db, x) === sideExam(db, e)).sort(   // 경시·중대기는 정규반 흐름과 따로
(a, b) => a.date < b.date ? -1 : 1)
    .map(x => { const p = to100(x); return p && { ...p, at: x.date.slice(0, 7) }; }).filter(Boolean);
  /* 초등모의는 예전 성적표 기록(이름·그때 학년이 같은 것)도 잇는다 */
  if (e.kind === 'cho') {
    const have = new Set(found.map(p => p.at));
    ((typeof window !== 'undefined' && window.CHO) || []).forEach(g => {
      const at = `${g.y}-${String(g.m).padStart(2, '0')}`;
      if (have.has(at) || at >= e.date.slice(0, 7) || g.grade !== e.grade - (yearOf(e) - g.y)) return;
      const r = g.rows.find(row => row[0] === s.name);
      if (!r) return;
      const mx = g.subjects.map((x, i) => realMax(x.max, g.rows.map(row => row[i + 1]).filter(v => v != null)));
      const pct = v => mean(g.subjects.map((x, i) => v(i) == null ? null : v(i) / mx[i] * 100).filter(x => x != null));
      const avg = i => mean(g.rows.map(row => row[i + 1]).filter(x => x != null));
      found.push({ at, label: `${String(g.y).slice(2)}.${g.m}`, mine: pct(i => r[i + 1]), avg: pct(i => r[i + 1] == null ? null : avg(i)) });
      have.add(at);
    });
  }
  const list = found.filter(p => p.mine != null && p.avg != null).sort((a, b) => a.at < b.at ? -1 : 1).slice(-6);
  if (list.length < 2) return '';
  const w = 680, L = 36, T = 32, B = 26, pw = w - L - 8, ph = h - T - B;
  const X = i => L + pw * (i + 0.5) / list.length, Y = v => T + ph - ph * Math.min(v, 100) / 100;
  let g = '';
  [0, 50, 100].forEach(v => { g += `<line x1="${L}" x2="${w - 8}" y1="${Y(v)}" y2="${Y(v)}" stroke="${v ? '#e6e9ee' : '#b9c1cc'}"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`; });
  const line = (key, color, dash) => `<polyline points="${list.map((p, i) => `${X(i)},${Y(p[key])}`).join(' ')}" style="fill:none;stroke:${color};stroke-width:2.5"${dash ? ' stroke-dasharray="5 4"' : ''}/>`;
  g += line('avg', '#b8c2cf', true) + line('mine', 'var(--main)');
  list.forEach((p, i) => {
    g += `<circle cx="${X(i)}" cy="${Y(p.mine)}" r="4" style="fill:var(--main)"/><text x="${X(i)}" y="${Y(p.mine) - 9}" text-anchor="middle" font-weight="bold">${Math.round(p.mine)}</text><text x="${X(i)}" y="${h - 7}" text-anchor="middle">${p.label}</text>`;
  });
  return `<h2>성적 흐름 <small>100점 환산 · 실선 내 점수, 점선 전체 평균</small></h2><svg class="chart" viewBox="0 0 ${w} ${h}" width="100%">${g}</svg>`;
}

function buildCard(db, e, s, grow) {
  const st = stats(e), me = st.of(s.id);
  const byGrade = KINDS[e.kind].by === 'grade';
  const label = byGrade ? KINDS[e.kind].label.replace('모의고사', ' 모의고사') : KINDS[e.kind].label;
  const max = Math.max(...e.subjects.map(x => x.max));
  const names = e.subjects.map(x => !x.range ? x.name : byGrade ? `${x.name} ${x.range}` : `${cleanRange(x.range)} ${x.name}`);
  const notice = e.notice == null ? defaultNotice(e) : e.notice;
  const overall = Object.keys(e.scores).filter(id => !isOutIn(e, id)).map(id => st.of(id).value).filter(v => v != null);
  const gap = me.value == null || !overall.length ? null : me.value - mean(overall);
  const signed = v => v == null ? '-' : (v > 0.05 ? '+' : '') + f1(v);
  const tone = v => v == null ? '' : v > 0.05 ? 'up' : v < -0.05 ? 'down' : '';
  const kpi = (title, value, unit, cls) => `<div class="kpi"><span>${title}</span><b class="${cls || ''}">${value}</b><em>${unit}</em></div>`;
  const total = !byGrade && e.cls && (e.kind === 'hl' || e.kind === 'bg') && typeof paperTotals === 'function' ? paperTotals(db.classes[e.cls], e) : null;
  const trend = trendChart(db, e, s, Math.max(90, Math.round(150 + grow * 0.35)));
  const ch = Math.max(130, Math.round(215 + grow * (trend ? 0.65 : 1)));
  return `<section class="page rep-card ${byGrade ? 'navy' : 'teal'}"><div class="pbody">
    <header>
      <div><p>CMS 서초센터</p><h1>${yearOf(e)}년 ${monthOf(e)}월 ${label}</h1><p>개별 성적표</p></div>
      <div class="who"><b>${esc(s.name)}</b><span>${esc(studentClass(db, s, e))}${byGrade ? ' · ' + gradeLabel(e.grade) : ''}</span></div>
    </header>
    <div class="kpis">
      ${kpi(avgName(e), f1(me.value), st.useSum ? `${e.subjects.reduce((a, x) => a + x.max, 0)}점 만점` : avgName(e) === '환산평균' ? '100점 환산' : '점')}
      ${kpi('석차', me.rank || '-', `/ ${me.n}명`)}
      ${kpi('석차 백분율', me.rank ? f1(me.rank / me.n * 100) : '-', '% (작을수록 앞)')}
      ${kpi('전체 평균 대비', signed(gap), '점', tone(gap))}
    </div>
    <table class="grid">
      <tr><th>과목</th>${names.map(x => `<th>${esc(x)}</th>`).join('')}</tr>
      <tr class="mine"><th>내 점수</th>${me.sub.map(x => `<td>${f0(x.score)}</td>`).join('')}</tr>
      ${row('전체 평균', me.sub.map(x => f1(x.avg)))}
      ${total ? row('시험지 전체 평균<br><small class="nw">서초+대치</small>', total.map(x => x ? f1(x.avg) : '-')) : ''}
      <tr><th>평균 대비</th>${me.sub.map(x => { const d = x.score == null || x.avg == null ? null : x.score - x.avg; return `<td class="${tone(d)}">${signed(d)}</td>`; }).join('')}</tr>
      ${row('최고 점수', me.sub.map(x => f0(x.max)))}
      ${row('과목 석차', me.sub.map(x => x.rank ? `${x.rank} / ${x.n}명` : '-'))}
      ${row('석차 백분율', me.sub.map(x => f1(x.pct)))}
    </table>
    ${compareChart(names, me, max, ch)}
    ${trend}
    ${sayBox(db, e, s)}
    <div class="pfill"></div>
    ${notice ? `<h2>공지사항</h2><div class="notice">${esc(notice)}</div>` : ''}
    ${logo()}
  </div></section>`;
}
const reportCard = (db, e, s) => fitHtml(g => buildCard(db, e, s, g));

/* 회차별 성장 그래프(누적모의고사): 기본·심화 두 줄(100점 환산, 그 회차 과목 평균), 옅은 점선 = 반 평균.
   아래에는 회차와 과정(2-2, 3-1 …)만 적는다 */
function growthChart(items, sid, h) {   // items: [{r: 시험, k: 반 회차 번호(0부터)}]
  const parts = [['기본', '#3f78d1', '#a9c1ea', false], ['심화', '#e5704f', '#f2b8a7', true]];
  const pts = items.map(({ r, k }) => {
    const st = stats(r), row = r.scores[sid] || [];
    const part = adv => {
      const idx = r.subjects.map((x, i) => i).filter(i => /심화/.test(r.subjects[i].name) === adv);
      const pc = (v, i) => v == null || !r.subjects[i].max ? null : v / r.subjects[i].max * 100;
      return { me: mean(idx.map(i => pc(row[i], i)).filter(v => v != null)), avg: mean(idx.map(i => pc(st.subs[i] && st.subs[i].avg, i)).filter(v => v != null)) };
    };
    const course = r.subjects.map(x => (String(x.range || '').match(/\d-\d/) || [''])[0]).filter(Boolean)[0] || '';   // 기본 과목의 과정 하나
    return { label: (k + 1) + '회', course, p: parts.map(([, , , adv]) => part(adv)) };
  });
  pts.forEach((x, i) => { x.show = x.course && (i === 0 || x.course !== pts[i - 1].course); });   // 과정은 바뀔 때만 적는다
  const used = parts.map((_, j) => pts.some(x => x.p[j].me != null));
  if (!used.some(Boolean)) return '';
  const w = 680, L = 36, T = 34, B = 40, pw = w - L - 8, ph = h - T - B;
  const X = i => L + pw * (i + 0.5) / pts.length, Y = v => T + ph - ph * Math.min(Math.max(v, 0), 100) / 100;
  let g = '';
  [0, 50, 100].forEach(v => { g += `<line x1="${L}" x2="${w - 8}" y1="${Y(v)}" y2="${Y(v)}" stroke="${v ? '#e6e9ee' : '#b9c1cc'}"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`; });
  const line = (j, key, color, dash, width) => {
    const p = pts.map((x, i) => [i, x.p[j][key]]).filter(x => x[1] != null);
    return p.length > 1 ? `<polyline points="${p.map(([i, v]) => `${X(i)},${Y(v)}`).join(' ')}" style="fill:none;stroke:${color};stroke-width:${width}"${dash ? ' stroke-dasharray="4 4"' : ''}/>` : '';
  };
  parts.forEach(([, , light], j) => { if (used[j]) g += line(j, 'avg', light, true, 1.6); });
  parts.forEach(([, color], j) => { if (used[j]) g += line(j, 'me', color, false, 2.5); });
  pts.forEach((x, i) => {
    const a = x.p[0].me, b = x.p[1].me, close = a != null && b != null && Math.abs(Y(a) - Y(b)) < 15;
    parts.forEach(([, color], j) => {
      const v = x.p[j].me;
      if (v == null) return;
      const same = close && Math.round(a) === Math.round(b);
      const below = close && (same ? j === 1 : v === Math.min(a, b));   // 두 점이 붙으면 낮은 쪽(같으면 심화) 숫자는 점 아래에
      g += `<circle cx="${X(i)}" cy="${Y(v)}" r="3.5" style="fill:${color}"/>`;
      if (same && j === 1) return;   // 같은 점수면 숫자는 한 번만
      g += `<text x="${X(i)}" y="${below ? Y(v) + 15 : Y(v) - 7}" text-anchor="middle" font-weight="bold" font-size="11">${Math.round(v)}</text>`;
    });
    g += `<text x="${X(i)}" y="${h - 22}" text-anchor="middle">${x.label}</text>${x.show ? `<text x="${X(i)}" y="${h - 7}" text-anchor="middle" font-size="10.5" font-weight="bold" fill="#4b5563">${esc(x.course)}</text>` : ''}`;
  });
  let lx = w - 8;
  [...parts].map((p, j) => [p, j]).filter(([, j]) => used[j]).reverse().forEach(([[name, color]]) => {
    lx -= name.length * 11 + 26;
    g += `<rect x="${lx}" y="6" width="10" height="10" rx="2" style="fill:${color}"/><text x="${lx + 14}" y="15">${name}</text>`;
  });
  g += `<text x="${L}" y="15" fill="#6b7685" font-size="10">100점 환산 · 실선 내 점수, 점선 반 평균</text>`;
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" width="100%">${g}</svg>`;
}

function buildCumul(db, e, s, grow) {
  const st = stats(e), me = st.of(s.id), cu = cumulative(db, e), mc = cu.of(s.id);
  /* 회차별 표·성장 그래프는 이 학생이 본 회차만(반 회차 번호는 그대로) */
  const took = cu.rounds.map((r, k) => ({ r, k })).filter(x => nums(x.r.scores[s.id] || []).length);
  const sts = took.map(({ r, k }) => ({ r, k, st: stats(r) }));
  const max = Math.max(...e.subjects.map(x => x.max));
  const names = subLabels(e), col = subColors(e), n = e.subjects.length;
  const mini = (t, a, r, cnt) => `<table class="mini"><tr><th colspan="3">${t}</th></tr><tr class="h"><td>평균</td><td>석차</td><td>정원</td></tr><tr><td>${f1(a)}</td><td>${r ? r + '등' : '-'}</td><td>${cnt}명</td></tr></table>`;
  /* 과목마다 한 칸(열)로 한 표에 모아, 줄 높이가 늘 같다 */
  const head = e.subjects.map((_, i) => `<th style="background:${col[i].tint}">${esc(names[i])}</th>`).join('');
  const cell = (f, cls) => e.subjects.map((sub, i) => `<td${cls ? ` class="${cls}"` : ''}>${f(sub, i, me.sub[i])}</td>`).join('');
  const subTable = `<table class="grid subjtab" style="--n:${n}">
      <tr><th class="lab">과목</th>${head}</tr>
      <tr><th class="lab">범위</th>${cell(sub => esc(cleanRange(sub.range)).replace(/ (?=\()/g, '&nbsp;') || '-', 'rng')}</tr>
      <tr class="score"><th class="lab">점수</th>${cell((sub, i, x) => `<b>${f0(x.score)}</b>`)}</tr>
      <tr><th class="lab">평균</th>${cell((sub, i, x) => f1(x.avg))}</tr>
      <tr><th class="lab">과목 석차</th>${cell((sub, i, x) => x.rank || '-')}</tr>
      <tr><th class="lab">최고 점수</th>${cell((sub, i, x) => f0(x.max))}</tr>
      <tr><th class="lab">응시 인원</th>${cell((sub, i, x) => x.n + '명')}</tr>
    </table>`;
  const h1 = Math.max(90, Math.round(125 + grow * 0.35)), h2 = Math.max(90, Math.round(135 + grow * 0.65));
  const cw = Math.round(540 / n);   // 칸 폭에 맞춰 그려야 글씨가 작아지지 않는다
  const charts = `<div class="subcharts" style="--n:${n}"><div class="sp"><span><i style="background:#3f78d1"></i>내 점수</span><span><i style="background:#c3c9d2"></i>평균</span></div>${e.subjects.map((sub, i) =>
    `<div>${barChart([{ label: names[i], bars: [{ v: me.sub[i].score, color: col[i].bar }, { v: me.sub[i].avg, color: '#c3c9d2' }] }], max, cw, h1)}</div>`).join('')}</div>`;
  /* 회차별 누적: 과목마다 점수·평균 두 줄, 회차가 열 */
  const many = took.length > 12;   // 회차가 많으면 글씨를 줄이고 평균은 정수로(칸 밖으로 안 나가게)
  const cum = `<table class="grid cum${many ? ' many' : ''}"><tr><th class="lab">과목</th>${took.map(({ k }) => `<th>${k + 1}회</th>`).join('')}</tr>${
    e.subjects.map((sub, i) => `<tr class="cs"><th class="lab" style="background:${col[i].tint}">${esc(names[i])}</th>${sts.map(({ r }) => `<td><b>${f0((r.scores[s.id] || [])[i])}</b></td>`).join('')}</tr>
      <tr class="ca"><th class="lab">평균</th>${sts.map(({ st }) => `<td>${(many ? f0 : f1)(st.subs[i] ? st.subs[i].avg : null)}</td>`).join('')}</tr>`).join('')}</table>`;
  const groups = took.map(({ r, k }) => ({ label: (k + 1) + '회', bars: e.subjects.map((_, i) => ({ v: (r.scores[s.id] || [])[i], color: col[i].bar })) }));
  return `<section class="page rep-blue"><div class="pbody">
    <h1>누적모의고사 성적표 <small>${termLabel(e)} · ${cu.rounds.length}회차 (${monthOf(e)}/${+e.date.slice(8)})</small></h1>
    <div class="minis">${mini('이번 회 성적', me.value, me.rank, me.n)}${mini('누적 성적', mc.avg, mc.rank, mc.n)}
      <table class="mini"><tr class="h"><td>반명</td><td>이름</td></tr><tr><td>${esc(studentClass(db, s, e))}</td><td>${esc(s.name)}</td></tr></table></div>
    ${subTable}
    ${charts}
    <h2>회차별 누적 성적</h2>
    ${cum}
    ${took.length > 1 ? `<h2>성장 그래프</h2>${growthChart(took, s.id, h2)}` : barChart(groups, max, 680, h2, e.subjects.map((x, i) => [names[i], col[i].bar]))}
    ${sayBox(db, e, s)}
    <div class="pfill"></div>
    ${logo()}
  </div></section>`;
}
const reportCumul = (db, e, s) => fitHtml(g => buildCumul(db, e, s, g));

function reportFor(db, e, s) {
  if (e.kind === 'nm') return reportCumul(db, e, s);
  return reportCard(db, e, s);
}


/* ───────── 학생 개인 성적표(사용자 요청 2026-12-11) ─────────
   반 화면에서 이름을 누르면: ① 이번 분기 성적표(그 분기에 본 정규 시험 전부) ② 전체 분기 누적 성적표(분기마다 한 줄 + 성장 그래프).
   경시·중대기 시험은 정규 기록과 섞지 않고 아래에 따로 적는다. */
const scoreNum = v => v === '' || v == null || isNaN(+v) ? null : +v;
const tookExam = (e, sid) => (e.scores[sid] || []).some(v => scoreNum(v) != null);
function pct100(e, sid) {
  const row = e.scores[sid] || [];
  const v = e.subjects.map((x, i) => scoreNum(row[i]) == null || !x.max ? null : scoreNum(row[i]) / x.max * 100).filter(v => v != null);
  return v.length ? mean(v) : null;
}
function avg100(e) {
  const st = stats(e);
  const v = e.subjects.map((x, i) => st.subs[i] && st.subs[i].avg != null && x.max ? st.subs[i].avg / x.max * 100 : null).filter(v => v != null);
  return v.length ? mean(v) : null;
}
const KIND_SHORT = { nm: '누적', hl: '학평', bg: '분기', cho: '초등모의', jung: '중등모의' };
const courseOf = list => {
  const n = {};
  list.forEach(e => e.subjects.forEach(x => { const m = String(x.range || '').match(/\d-\d/); if (m) n[m[0]] = (n[m[0]] || 0) + 1; }));
  const top = Object.entries(n).sort((a, b) => b[1] - a[1])[0];
  return top ? top[0] : '';
};
/* 꺾은선: pts [{label, sub, me, avg}] */
function stuLine(pts, h) {
  if (pts.filter(p => p.me != null).length < 2) return '';
  const w = 680, L = 36, T = 40, B = 38, pw = w - L - 8, ph = h - T - B;
  const X = i => L + pw * (i + 0.5) / pts.length, Y = v => T + ph - ph * Math.min(Math.max(v, 0), 100) / 100;
  const fs = pts.length > 16 ? 9.5 : 11;
  let g = '';
  [0, 50, 100].forEach(v => { g += `<line x1="${L}" x2="${w - 8}" y1="${Y(v)}" y2="${Y(v)}" stroke="${v ? '#e6e9ee' : '#b9c1cc'}"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`; });
  const line = (key, style) => { const p = pts.map((x, i) => [i, x[key]]).filter(x => x[1] != null); return p.length > 1 ? `<polyline points="${p.map(([i, v]) => `${X(i)},${Y(v)}`).join(' ')}" style="${style}"/>` : ''; };
  g += line('avg', 'fill:none;stroke:#b8c2cf;stroke-width:2;stroke-dasharray:5 4') + line('me', 'fill:none;stroke:var(--main,#1968b3);stroke-width:2.5');
  pts.forEach((p, i) => {
    if (p.me != null) g += `<circle cx="${X(i)}" cy="${Y(p.me)}" r="3.5" style="fill:var(--main,#1968b3)"/><text x="${X(i)}" y="${Y(p.me) - 7}" text-anchor="middle" font-weight="bold" font-size="${fs}">${Math.round(p.me)}</text>`;
    g += `<text x="${X(i)}" y="${h - 21}" text-anchor="middle" font-size="${fs}">${esc(p.label)}</text>${p.sub ? `<text x="${X(i)}" y="${h - 7}" text-anchor="middle" font-size="${fs - 0.5}" font-weight="bold" fill="#4b5563">${esc(p.sub)}</text>` : ''}`;
  });
  g += `<text x="${L}" y="14" fill="#6b7685" font-size="10">100점 환산 · 실선 내 점수, 점선 평균</text>`;
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" width="100%">${g}</svg>`;
}
const stuScoreText = (e, sid) => e.subjects.map((x, i) => { const v = scoreNum((e.scores[sid] || [])[i]); return v == null ? '' : `${esc(x.name)} <b>${f0(v)}</b>`; }).filter(Boolean).join(' · ');
function stuSideTable(db, s, list) {
  if (!list.length) return '';
  return `<h2>경시·중대기 <small>정규 기록과 따로</small></h2><table class="grid stu"><tr><th>날짜</th><th>반</th><th>종류</th><th>점수</th><th>평균(100점)</th></tr>${list.map(e => {
    const c = db.classes[e.cls];
    return `<tr><td>${md(e.date)}</td><td>${c ? esc(classLabel(c)) : '-'}</td><td>${KINDS[e.kind].label}</td><td class="l">${stuScoreText(e, s.id)}</td><td>${f0(avg100(e))}</td></tr>`;
  }).join('')}</table>`;
}
const stuMine = (db, s) => db.exams.filter(e => KINDS[e.kind] && tookExam(e, s.id)).sort((a, b) => a.date < b.date ? -1 : 1);

/* ① 이번 분기 성적표 */
function buildStuTerm(db, s, term, grow) {
  const all = stuMine(db, s).filter(e => termOf(e) === term);
  const list = all.filter(e => !sideExam(db, e)), side = all.filter(e => sideExam(db, e));
  const label = (list[0] || all[0]) ? termLabel(list[0] || all[0]) : term;
  const cls = [...new Set(list.map(e => e.cls && db.classes[e.cls] ? classLabel(db.classes[e.cls]) : '').filter(Boolean))].join(', ') || classLabel(mainClass(db, s));
  const kAvg = k => { const v = nums(list.filter(e => e.kind === k).map(e => pct100(e, s.id))); return v.length ? mean(v) : null; };
  const kpis = [['nm', '누적모의고사'], ['hl', '학력평가'], ['bg', '분기고사']].filter(([k]) => kAvg(k) != null);
  const rows = list.map(e => {
    const st = stats(e), me = st.of(s.id);
    const no = e.kind === 'nm' ? (termRounds(db, e).findIndex(r => r.id === e.id) + 1) + '회' : '';
    return `<tr><td>${md(e.date)}</td><td>${KINDS[e.kind].label}${no ? ' ' + no : ''}</td><td class="l">${esc([...new Set(e.subjects.map(x => cleanRange(x.range || '')).filter(Boolean))].join(' / ')) || '-'}</td><td class="sc">${stuScoreText(e, s.id)}</td><td>${f0(pct100(e, s.id))}</td><td>${f0(avg100(e))}</td><td>${me.rank ? me.rank + ' / ' + me.n : '-'}</td></tr>`;
  }).join('');
  const pts = list.map(e => ({ label: md(e.date), sub: KIND_SHORT[e.kind] || '', me: pct100(e, s.id), avg: avg100(e) }));
  const h = Math.min(300, Math.max(120, Math.round(190 + grow * 0.6)));
  return `<section class="page rep-blue rep-stu"><div class="pbody">
    <h1>학생 분기 성적표 <small>${esc(label)}</small></h1>
    <div class="minis"><table class="mini"><tr class="h"><td>이름</td><td>반</td><td>본 시험</td></tr><tr><td><b>${esc(s.name)}</b></td><td>${esc(cls)}</td><td>${list.length}번</td></tr></table>
      ${kpis.length ? `<table class="mini"><tr class="h">${kpis.map(([, t]) => `<td>${t}</td>`).join('')}</tr><tr>${kpis.map(([k]) => `<td><b>${f1(kAvg(k))}</b></td>`).join('')}</tr></table>` : ''}</div>
    ${list.length ? `<table class="grid stu${list.length > 14 ? ' many' : ''}"><tr><th>날짜</th><th>시험</th><th>범위</th><th>점수</th><th>100점 환산</th><th>평균</th><th>석차</th></tr>${rows}</table>` : '<p class="empty">이 분기 정규 시험 기록이 없습니다.</p>'}
    ${pts.length > 1 ? `<h2>이번 분기 흐름</h2>${stuLine(pts, h)}` : ''}
    ${stuSideTable(db, s, side)}
    <div class="pfill"></div>
    ${logo()}
  </div></section>`;
}
/* ② 전체 분기 누적 성적표 */
function buildStuAll(db, s, grow) {
  const mine = stuMine(db, s), reg = mine.filter(e => !sideExam(db, e)), side = mine.filter(e => sideExam(db, e));
  const by = {};
  reg.forEach(e => { (by[termOf(e)] = by[termOf(e)] || []).push(e); });
  const terms = Object.keys(by).sort();
  const kAvg = (list, k) => { const v = nums(list.filter(e => !k || e.kind === k).map(e => pct100(e, s.id))); return v.length ? mean(v) : null; };
  const kAvgCls = list => { const v = nums(list.map(e => avg100(e))); return v.length ? mean(v) : null; };
  const grade = s.grade || 0;
  const courseLabel = course => !course ? '' : (+course[0] >= 4 ? '초' : grade >= 4 ? '중' : '초') + course;   // 4-1 이상은 초등 과정, 1~3 은 초4 이상이면 중학 과정
  const rows = terms.map(t => {
    const list = by[t], c = [...new Set(list.map(e => e.cls && db.classes[e.cls] ? classLabel(db.classes[e.cls]) : '').filter(Boolean))].join(', ');
    const course = courseOf(list);
    return `<tr><td>${esc(termLabel(list[0]))}</td><td>${esc(c || '-')}</td><td>${course ? esc(courseLabel(course)) : '-'}</td><td>${f1(kAvg(list, 'nm'))}</td><td>${f1(kAvg(list, 'hl'))}</td><td>${f1(kAvg(list, 'bg'))}</td><td><b>${f1(kAvg(list))}</b></td><td>${list.length}</td></tr>`;
  }).join('');
  const pts = terms.map(t => {
    const list = by[t], course = courseOf(list), y = String(yearOf(list[0])).slice(2);
    return { label: course ? courseLabel(course) : `${y}.${monthOf(list[0])}`, sub: `${y}.${monthOf(list[0])}`, me: kAvg(list), avg: kAvgCls(list) };
  });
  const h = Math.min(300, Math.max(130, Math.round(210 + grow * 0.6)));
  return `<section class="page rep-blue rep-stu"><div class="pbody">
    <h1>학생 전체 누적 성적표 <small>${terms.length ? esc(termLabel(by[terms[0]][0])) + ' ~ ' + esc(termLabel(by[terms[terms.length - 1]][0])) : ''}</small></h1>
    <div class="minis"><table class="mini"><tr class="h"><td>이름</td><td>지금 반</td><td>분기</td><td>전체 평균</td></tr><tr><td><b>${esc(s.name)}</b></td><td>${esc(classLabel(mainClass(db, s)))}</td><td>${terms.length}개</td><td><b>${f1(kAvg(reg))}</b></td></tr></table></div>
    ${terms.length ? `<table class="grid stu"><tr><th>분기</th><th>그때 반</th><th>과정</th><th>누적모의</th><th>학력평가</th><th>분기고사</th><th>분기 평균</th><th>시험 수</th></tr>${rows}</table><p class="hint">점수는 모두 100점 환산 평균입니다.</p>` : '<p class="empty">정규 시험 기록이 없습니다.</p>'}
    ${pts.length > 1 ? `<h2>성장 그래프 <small>분기마다 · 아래는 과정</small></h2>${stuLine(pts, h)}` : ''}
    ${stuSideTable(db, s, side)}
    <div class="pfill"></div>
    ${logo()}
  </div></section>`;
}
const stuTermReport = (db, s, term) => fitHtml(g => buildStuTerm(db, s, term, g));
const stuAllReport = (db, s) => fitHtml(g => buildStuAll(db, s, g));