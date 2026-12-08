/* 개별 성적표(A4). 기존 엑셀 성적표의 구성과 색을 그대로 옮긴 것. */
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f1 = v => v == null ? '-' : (Math.round(v * 10) / 10).toFixed(1);
const f0 = v => v == null ? '-' : String(Math.round(v * 10) / 10);

function classLabel(c) { return c ? (SPECIAL[c.name] ? SPECIAL[c.name][0] : c.name) + (c.no > 1 ? ' (' + c.no + ')' : '') : ''; }
function studentClass(db, s, e) {
  if (e.cls) return classLabel(db.classes[e.cls]);
  return classLabel(mainClass(db, s));
}

const defaultNotice = e => commonNotice(e);   // card.js: 원본 성적표 구성 + 실장이 적은 일정

/* 선생님 한마디(선생님이 직접 쓴 글이 있을 때만) */
const sayBox = (db, e, s) => { const t = cardComment(db, e, s).trim(); return t ? `<div class="saybox"><b>선생님 한마디</b><p>${esc(t)}</p></div>` : ''; };

/* 막대그래프. groups: [{label, bars:[{v,color}]}] */
function barChart(groups, max, w, h, legend) {
  const L = 34, B = 20, T = legend ? 20 : 8, pw = w - L - 6, ph = h - B - T;
  let g = '';
  for (let i = 0; i <= 5; i++) {
    const y = T + ph - ph * i / 5;
    g += `<line x1="${L}" x2="${w - 6}" y1="${y}" y2="${y}" stroke="#e3e3e3"/><text x="${L - 5}" y="${y + 3}" text-anchor="end">${Math.round(max * i / 5)}</text>`;
  }
  const gw = pw / Math.max(groups.length, 1);
  groups.forEach((gr, i) => {
    const bw = Math.min(30, gw * 0.7 / gr.bars.length);
    const x0 = L + gw * i + (gw - bw * gr.bars.length) / 2;
    gr.bars.forEach((b, j) => {
      if (b.v == null) return;
      const bh = ph * Math.min(b.v, max) / max;
      g += `<rect x="${x0 + bw * j}" y="${T + ph - bh}" width="${bw - 1}" height="${bh}" fill="${b.color}"/>`;
    });
    g += `<text x="${L + gw * i + gw / 2}" y="${h - 5}" text-anchor="middle">${esc(gr.label)}</text>`;
  });
  if (legend) {
    let x = w - 6;
    [...legend].reverse().forEach(([name, color]) => {
      x -= name.length * 10 + 22;
      g += `<rect x="${x}" y="4" width="8" height="8" fill="${color}"/><text x="${x + 12}" y="12">${esc(name)}</text>`;
    });
  }
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" width="100%">${g}</svg>`;
}

const logo = () => `<img class="logo" src="${window.LOGO || ''}" alt="CREVERSE">`;
const row = (head, cells) => `<tr><th>${head}</th>${cells.map(c => `<td>${c}</td>`).join('')}</tr>`;

/* 학력평가·분기고사·초중등 모의 성적표(A4): 핵심 숫자 → 과목별 표 → 비교 그래프 → 추이 → 공지 */
function compareChart(names, me, max) {
  const w = 680, h = 205, L = 34, T = 28, B = 26, pw = w - L - 6, ph = h - T - B;
  const kinds = [['내 점수', 'var(--main)', x => x.score], ['전체 평균', '#b8c2cf', x => x.avg], ['최고 점수', '#dfe5ec', x => x.max]];
  let g = '';
  for (let i = 0; i <= 4; i++) {
    const y = T + ph - ph * i / 4;
    g += `<line x1="${L}" x2="${w - 6}" y1="${y}" y2="${y}" stroke="#eceff3"/><text x="${L - 6}" y="${y + 3}" text-anchor="end">${Math.round(max * i / 4)}</text>`;
  }
  const gw = pw / Math.max(names.length, 1), bw = Math.min(42, gw * 0.7 / 3);
  names.forEach((name, i) => {
    const x0 = L + gw * i + (gw - bw * 3) / 2;
    kinds.forEach(([, color, pick], j) => {
      const v = pick(me.sub[i]);
      if (v == null) return;
      const bh = ph * Math.min(v, max) / max, x = x0 + bw * j;
      g += `<rect x="${x + 1}" y="${T + ph - bh}" width="${bw - 3}" height="${bh}" rx="3" style="fill:${color}"/><text x="${x + bw / 2}" y="${T + ph - bh - 4}" text-anchor="middle"${j ? '' : ' font-weight="bold"'}>${f0(v)}</text>`;
    });
    g += `<text x="${L + gw * i + gw / 2}" y="${h - 8}" text-anchor="middle" font-weight="bold">${esc(name)}</text>`;
  });
  let x = w - 6;
  [...kinds].reverse().forEach(([name, color]) => {
    x -= name.length * 10 + 24;
    g += `<rect x="${x}" y="4" width="9" height="9" rx="2" style="fill:${color}"/><text x="${x + 13}" y="12">${name}</text>`;
  });
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" width="100%">${g}</svg>`;
}

/* 같은 종류 시험의 지난 흐름(100점 환산). 이번 시험까지 최근 6번 */
function trendChart(db, e, s) {
  const to100 = x => {
    const st = stats(x), me = st.of(s.id);
    if (!me.has) return null;
    const pct = key => mean(me.sub.map((v, i) => v.score == null || v[key] == null ? null : v[key] / x.subjects[i].max * 100).filter(v => v != null));
    return { label: `${String(yearOf(x)).slice(2)}.${monthOf(x)}`, mine: pct('score'), avg: pct('avg') };
  };
  const found = db.exams.filter(x => x.kind === e.kind && x.date <= e.date).sort((a, b) => a.date < b.date ? -1 : 1)
    .map(x => { const p = to100(x); return p && { ...p, at: x.date.slice(0, 7) }; }).filter(Boolean);
  /* 초등모의는 예전 성적표 기록(이름·그때 학년이 같은 것)도 잇는다 */
  if (e.kind === 'cho') {
    const have = new Set(found.map(p => p.at));
    ((typeof window !== 'undefined' && window.CHO) || []).forEach(g => {
      const at = `${g.y}-${String(g.m).padStart(2, '0')}`;
      if (have.has(at) || at >= e.date.slice(0, 7) || g.grade !== e.grade - (yearOf(e) - g.y)) return;
      const r = g.rows.find(row => row[0] === s.name);
      if (!r) return;
      const pct = v => mean(g.subjects.map((x, i) => v(i) == null ? null : v(i) / x.max * 100).filter(x => x != null));
      const avg = i => mean(g.rows.map(row => row[i + 1]).filter(x => x != null));
      found.push({ at, label: `${String(g.y).slice(2)}.${g.m}`, mine: pct(i => r[i + 1]), avg: pct(i => r[i + 1] == null ? null : avg(i)) });
      have.add(at);
    });
  }
  const list = found.filter(p => p.mine != null && p.avg != null).sort((a, b) => a.at < b.at ? -1 : 1).slice(-6);
  if (list.length < 2) return '';
  const w = 680, h = 150, L = 34, T = 20, B = 24, pw = w - L - 6, ph = h - T - B;
  const X = i => L + pw * (i + 0.5) / list.length, Y = v => T + ph - ph * v / 100;
  let g = '';
  [0, 50, 100].forEach(v => { g += `<line x1="${L}" x2="${w - 6}" y1="${Y(v)}" y2="${Y(v)}" stroke="#eceff3"/><text x="${L - 6}" y="${Y(v) + 3}" text-anchor="end">${v}</text>`; });
  const line = (key, color, dash) => `<polyline points="${list.map((p, i) => `${X(i)},${Y(p[key])}`).join(' ')}" style="fill:none;stroke:${color};stroke-width:2.5"${dash ? ' stroke-dasharray="5 4"' : ''}/>`;
  g += line('avg', '#b8c2cf', true) + line('mine', 'var(--main)');
  list.forEach((p, i) => {
    g += `<circle cx="${X(i)}" cy="${Y(p.mine)}" r="4" style="fill:var(--main)"/><text x="${X(i)}" y="${Y(p.mine) - 8}" text-anchor="middle" font-weight="bold">${Math.round(p.mine)}</text><text x="${X(i)}" y="${h - 7}" text-anchor="middle">${p.label}</text>`;
  });
  return `<h2>성적 흐름 <small>100점 환산 · 실선 내 점수, 점선 전체 평균</small></h2><svg class="chart" viewBox="0 0 ${w} ${h}" width="100%">${g}</svg>`;
}

function reportCard(db, e, s) {
  const st = stats(e), me = st.of(s.id);
  const byGrade = KINDS[e.kind].by === 'grade';
  const label = byGrade ? KINDS[e.kind].label.replace('모의고사', ' 모의고사') : KINDS[e.kind].label;
  const max = Math.max(...e.subjects.map(x => x.max));
  const names = e.subjects.map(x => !x.range ? x.name : byGrade ? `${x.name} ${x.range}` : `${x.range} ${x.name}`);
  const notice = e.notice == null ? defaultNotice(e) : e.notice;
  const overall = Object.keys(e.scores).map(id => st.of(id).value).filter(v => v != null);
  const gap = me.value == null || !overall.length ? null : me.value - mean(overall);
  const signed = v => v == null ? '-' : (v > 0.05 ? '+' : '') + f1(v);
  const tone = v => v == null ? '' : v > 0.05 ? 'up' : v < -0.05 ? 'down' : '';
  const kpi = (title, value, unit, cls) => `<div class="kpi"><span>${title}</span><b class="${cls || ''}">${value}</b><em>${unit}</em></div>`;
  return `<section class="page rep-card ${byGrade ? 'navy' : 'teal'}">
    <header>
      <div><p>CMS 서초센터</p><h1>${yearOf(e)}년 ${monthOf(e)}월 ${label}</h1><p>개별 성적표</p></div>
      <div class="who"><b>${esc(s.name)}</b><span>${esc(studentClass(db, s, e))}${byGrade ? ' · ' + gradeLabel(e.grade) : ''}</span></div>
    </header>
    <div class="kpis">
      ${kpi(st.useSum ? '총점' : '평균', f1(me.value), st.useSum ? `${e.subjects.reduce((a, x) => a + x.max, 0)}점 만점` : '점')}
      ${kpi('석차', me.rank || '-', `/ ${me.n}명`)}
      ${kpi('석차 백분율', me.rank ? f1(me.rank / me.n * 100) : '-', '% (작을수록 앞)')}
      ${kpi('전체 평균 대비', signed(gap), '점', tone(gap))}
    </div>
    <table class="grid">
      <tr><th>과목</th>${names.map(x => `<th>${esc(x)}</th>`).join('')}</tr>
      <tr class="mine"><th>내 점수</th>${me.sub.map(x => `<td>${f0(x.score)}</td>`).join('')}</tr>
      ${row('전체 평균', me.sub.map(x => f1(x.avg)))}
      <tr><th>평균 대비</th>${me.sub.map(x => { const d = x.score == null || x.avg == null ? null : x.score - x.avg; return `<td class="${tone(d)}">${signed(d)}</td>`; }).join('')}</tr>
      ${row('최고 점수', me.sub.map(x => f0(x.max)))}
      ${row('과목 석차', me.sub.map(x => x.rank ? `${x.rank} / ${x.n}명` : '-'))}
      ${row('석차 백분율', me.sub.map(x => f1(x.pct)))}
    </table>
    ${compareChart(names, me, max)}
    ${trendChart(db, e, s)}
    ${sayBox(db, e, s)}
    ${notice ? `<h2>공지사항</h2><div class="notice">${esc(notice)}</div>` : ''}
    ${logo()}
  </section>`;
}

const NM_COLORS = [['#5b8fd9', '#c5d9f6'], ['#f4846e', '#fbd9d1'], ['#74b58a', '#d5ecdc']];

function reportCumul(db, e, s) {
  const st = stats(e), me = st.of(s.id), cu = cumulative(db, e), mc = cu.of(s.id);
  const sts = cu.rounds.map(r => ({ r, st: stats(r) }));
  const max = Math.max(...e.subjects.map(x => x.max));
  const mini = (t, a, r, n) => `<table class="mini"><tr><th colspan="3">${t}</th></tr><tr class="h"><td>평균</td><td>석차</td><td>정원</td></tr><tr><td>${f1(a)}</td><td>${r ? r + '등' : '-'}</td><td>${n}명</td></tr></table>`;
  const blocks = e.subjects.map((sub, i) => {
    const x = me.sub[i], c = NM_COLORS[i % 3];
    return `<div class="sub-block">
      <table class="grid" style="--tint:${c[1]}">
        ${row('과 목', [esc(sub.name)])}${row('범 위', [esc(sub.range) || '-'])}${row('점 수', [`<b>${f0(x.score)}</b>`])}
        ${row('평 균', [f1(x.avg)])}${row('과목 석차', [x.rank || '-'])}${row('최고 점수', [f0(x.max)])}${row('응시 인원', [x.n + '명'])}
      </table>
      ${barChart([{ label: sub.name, bars: [{ v: x.score, color: c[0] }, { v: x.avg, color: '#bfbfbf' }] }], max, 300, 125, [['내 점수', c[0]], ['평균', '#bfbfbf']])}
    </div>`;
  }).join('');
  /* 과목 이름이 회차마다 바뀔 수 있어, 칸 순서(1번째·2번째 과목)로 누적한다. */
  /* 과목이 셋 이상이면 한 표에 모은다(A4 한 장에 들어가게) */
  const many = e.subjects.length > 2;
  const cum = many ? `<table class="grid cum" style="--tint:#e9eef8"><tr><th>과목</th>${cu.rounds.map((_, k) => `<th>${k + 1}회</th>`).join('')}</tr>${
    e.subjects.map((sub, i) => row(esc(sub.name), sts.map(({ r }) => `<b>${f0((r.scores[s.id] || [])[i])}</b>`))
      + row('<small>평균</small>', sts.map(({ st }) => f1(st.subs[i] ? st.subs[i].avg : null)))).join('')}</table>` : e.subjects.map((sub, i) => {
    const c = NM_COLORS[i % 3];
    const cells = sts.map(({ r, st }) => ({ v: (r.scores[s.id] || [])[i], a: st.subs[i] }));
    return `<table class="grid cum" style="--tint:${c[1]}">
      <tr><th>${esc(sub.name)}</th>${cu.rounds.map((_, k) => `<th>${k + 1}회</th>`).join('')}</tr>
      ${row('점 수', cells.map(x => f0(x.v)))}${row('평 균', cells.map(x => f1(x.a ? x.a.avg : null)))}
      ${row('최고 점수', cells.map(x => f0(x.a ? x.a.max : null)))}
    </table>`;
  }).join('');
  const groups = cu.rounds.map((r, k) => ({ label: (k + 1) + '회', bars: e.subjects.map((_, i) => ({ v: (r.scores[s.id] || [])[i], color: NM_COLORS[i % 3][0] })) }));
  return `<section class="page rep-blue">
    <h1>누적모의고사 성적표 <small>${termLabel(e)} · ${cu.rounds.length}회차 (${monthOf(e)}/${+e.date.slice(8)})</small></h1>
    <div class="minis">${mini('이번 회 성적', me.value, me.rank, me.n)}${mini('누적 성적', mc.avg, mc.rank, mc.n)}
      <table class="mini"><tr class="h"><td>반명</td><td>이름</td></tr><tr><td>${esc(studentClass(db, s, e))}</td><td>${esc(s.name)}</td></tr></table></div>
    <div class="subs">${blocks}</div>
    <h2>회차별 누적 성적</h2>
    ${cum}
    ${barChart(groups, max, 680, 115, e.subjects.map((x, i) => [x.name, NM_COLORS[i % 3][0]]))}
    ${sayBox(db, e, s)}
    ${(e.notice == null ? defaultNotice(e) : e.notice) ? `<div class="notice">${esc(e.notice == null ? defaultNotice(e) : e.notice)}</div>` : ''}
    ${logo()}
  </section>`;
}

function reportFor(db, e, s) {
  if (e.kind === 'nm') return reportCumul(db, e, s);
  return reportCard(db, e, s);
}
