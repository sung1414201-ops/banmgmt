/* 개별 성적표(A4). 기존 엑셀 성적표의 구성과 색을 그대로 옮긴 것. */
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f1 = v => v == null ? '-' : (Math.round(v * 10) / 10).toFixed(1);
const f0 = v => v == null ? '-' : String(Math.round(v * 10) / 10);

function classLabel(c) { return c ? c.name + (c.no > 1 ? ' (' + c.no + ')' : '') : ''; }
function studentClass(db, s, e) {
  if (e.cls) return classLabel(db.classes[e.cls]);
  const names = s.classes.map(k => db.classes[k]).filter(Boolean);
  return classLabel(names.find(c => c.block === '초·중등') || names[0]);
}

function defaultNotice(e) {
  const m = monthOf(e);
  if (e.kind === 'hl' || e.kind === 'bg') {
    const k = KINDS[e.kind].label;
    return '1. ' + k + '는 100점 만점입니다. 석차백분율은 전체인원을 100명이라고 했을 때, 학생의 석차입니다.\n'
      + '2. ' + m + '월 ' + k + ' 클리닉을 통해 틀린 문제를 확실히 알도록 지도하겠습니다.\n'
      + '3. 과제는 본인의 성취력과 연관되는 과정이니 집에서 과제를 잘 해올 수 있도록 관심 부탁드립니다.';
  }
  return '';
}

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

function reportExam(db, e, s) {
  const st = stats(e), me = st.of(s.id);
  const title = `${yearOf(e)}년 ${monthOf(e)}월 ${KINDS[e.kind].label} 개별 성적표`;
  const max = Math.max(...e.subjects.map(x => x.max));
  const notice = e.notice == null ? defaultNotice(e) : e.notice;
  return `<section class="page rep-teal">
    <h1>${title}</h1>
    <table class="who-box"><tr><th>반 명</th><td>${esc(studentClass(db, s, e))}</td></tr><tr><th>이 름</th><td>${esc(s.name)}</td></tr></table>
    <div class="split">
      <table class="grid">
        <tr><th>과 목</th>${e.subjects.map(x => `<th>${esc(x.name)}</th>`).join('')}</tr>
        ${row('내 점수', me.sub.map(x => f1(x.score)))}
        ${row('최고 점수', me.sub.map(x => f1(x.max)))}
        ${row('전체 평균', me.sub.map(x => f1(x.avg)))}
        ${row('과목 석차', me.sub.map(x => x.rank || '-'))}
        ${row('석차 백분율', me.sub.map(x => f1(x.pct)))}
      </table>
      <div class="side">
        <table class="grid"><tr><th>${st.useSum ? '총점' : '평균'}</th><th>석차</th></tr><tr><td>${f1(me.value)}</td><td>${me.rank ? me.rank + '등' : '-'}</td></tr></table>
        <table class="grid"><tr><th>전체 응시인원</th></tr><tr><td>${me.n}명</td></tr></table>
      </div>
    </div>
    ${barChart(e.subjects.map((x, i) => ({ label: x.name, bars: [{ v: me.sub[i].score, color: '#2ba9be' }, { v: me.sub[i].avg, color: '#bfbfbf' }] })), max, 680, 250, [['내 점수', '#2ba9be'], ['전체 평균', '#bfbfbf']])}
    <h2>공지사항</h2>
    <div class="notice">${esc(notice)}</div>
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
      ${barChart([{ label: sub.name, bars: [{ v: x.score, color: c[0] }, { v: x.avg, color: '#bfbfbf' }] }], max, 300, 190, [['내 점수', c[0]], ['평균', '#bfbfbf']])}
    </div>`;
  }).join('');
  /* 과목 이름이 회차마다 바뀔 수 있어, 칸 순서(1번째·2번째 과목)로 누적한다. */
  const cum = e.subjects.map((sub, i) => {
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
    ${barChart(groups, max, 680, 170, e.subjects.map((x, i) => [x.name, NM_COLORS[i % 3][0]]))}
    ${e.notice ? `<div class="notice">${esc(e.notice)}</div>` : ''}
    ${logo()}
  </section>`;
}

function reportGrade(db, e, s) {
  const st = stats(e), me = st.of(s.id);
  const max = Math.max(...e.subjects.map(x => x.max));
  const maxes = e.subjects.map(x => `${x.name} ${x.max}점`).join(' / ');
  return `<section class="page rep-navy"><div class="frame">
    <h1>${KINDS[e.kind].label.replace('모의고사', ' 모의고사')} 성적표</h1>
    <p class="when">${yearOf(e)}년 ${monthOf(e)}월</p>
    <table class="grid head"><tr><th>반명</th><th>이름</th><th>석차</th><th>응시인원</th></tr>
      <tr><td>${esc(studentClass(db, s, e))}</td><td>${esc(s.name)}</td><td>${me.rank ? me.rank + '등' : '-'}</td><td>${me.n}명</td></tr></table>
    <p class="maxes">${esc(maxes)} 만점</p>
    <table class="grid">
      ${row('과 목', e.subjects.map(x => esc(x.name)))}${row('범 위', e.subjects.map(x => esc(x.range) || '-'))}
      ${row('점 수', me.sub.map(x => `<b>${f0(x.score)}</b>`))}${row('평 균', me.sub.map(x => f1(x.avg)))}
      ${row('과목 석차', me.sub.map(x => x.rank || '-'))}${row('최고 점수', me.sub.map(x => f0(x.max)))}
      ${row('응시 인원', me.sub.map(x => x.n + '명'))}
    </table>
    ${barChart(e.subjects.map((x, i) => ({ label: x.name, bars: [{ v: me.sub[i].score, color: '#3366ff' }, { v: me.sub[i].avg, color: '#7f7f7f' }] })), max, 640, 300, [['내 점수', '#3366ff'], ['평균', '#7f7f7f']])}
    ${e.notice ? `<div class="notice">${esc(e.notice)}</div>` : ''}
    ${logo()}
  </div></section>`;
}

function reportFor(db, e, s) {
  if (e.kind === 'nm') return reportCumul(db, e, s);
  if (e.kind === 'cho' || e.kind === 'jung') return reportGrade(db, e, s);
  return reportExam(db, e, s);
}
