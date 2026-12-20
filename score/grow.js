/* 담임반 › 성장 그래프(2026-12-19): 학생 한 명씩 학력평가·분기고사 / 누적모의(일일테스트) / 전체를 합친 흐름.
   점수는 100점 환산, 선은 내 점수·시험 평균(그 시험을 본 사람)·누적 평균. 화면 그림 그대로 PNG 로 저장한다. */
const GROW_KINDS = [['all', '전체 (합친 흐름)', ['nm', 'hl', 'bg', 'cho', 'jung']], ['hl', '학력평가·분기고사', ['hl', 'bg']], ['nm', '누적모의고사(일일테스트)', ['nm']], ['mo', '초·중등 모의고사', ['cho', 'jung']]];
const GROW_SUBS = [['avg', '전체 평균', null], ['basic', '기본', /기본/], ['deep', '심화', /심화/]];

/* 시험 하나에서 고른 과목의 100점 환산 (내 것 / 본 사람 전체) */
function growValue(e, sid, re) {
  const row = e.scores[sid] || [];
  return mean(nums(e.subjects.map((x, i) => (re && !re.test(x.name)) || !x.max || scoreNum(row[i]) == null ? null : scoreNum(row[i]) / x.max * 100)));
}
function growPoints(sid, kind, sub) {
  const kinds = GROW_KINDS.find(k => k[0] === kind)[2], re = GROW_SUBS.find(k => k[0] === sub)[2];
  const list = db.exams.filter(e => kinds.includes(e.kind) && e.date && !sideExam(db, e) && !isOutIn(e, sid) && growValue(e, sid, re) != null)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  let sum = 0;
  return list.map((e, i) => {
    const me = growValue(e, sid, re);
    const all = nums(Object.keys(e.scores).filter(id => !isOutIn(e, id)).map(id => growValue(e, id, re)));
    sum += me;
    const lv = examLevels(e).filter(x => x.label && (!re || re.test(x.label)));
    return { e, date: e.date, kind: KIND_SHORT[e.kind] || KINDS[e.kind].label, lv: lv.length > 1 ? '기·심' : lv.length ? lv[0].label : '', unit: lv.map(x => `${x.label} ${x.units.join(', ')}`.trim()).join(' / ') || examLevels(e).map(x => x.units.join(', ')).join(' / '), me, avg: mean(all), cum: sum / (i + 1), rank: rankIn(me, all), n: all.length };
  });
}

/* 그림 한 장(SVG). W 는 1000(컴퓨터·저장) 또는 600(휴대폰 화면) */
function growSvg(s, c, pts, kindName, subName, W) {
  const narrowW = W < 800, pad = narrowW ? 20 : 32, cols = narrowW ? 2 : 4;
  const t = (x, y, text, size, color, extra = '') => `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" ${extra}>${esc(String(text))}</text>`;
  const first = pts[0], last = pts[pts.length - 1];
  const mine = mean(pts.map(p => p.me)), classAvg = mean(nums(pts.map(p => p.avg)));
  const signed = v => (v > 0.05 ? '▲ ' : v < -0.05 ? '▼ ' : '― ') + f1(Math.abs(v));
  const tiles = [
    ['최근 점수', f1(last.me), `${md(last.date)} ${last.kind}`, '#14365c'],
    ['첫 시험보다', pts.length > 1 ? signed(last.me - first.me) : '―', pts.length > 1 ? `${md(first.date)} ${f1(first.me)}점에서` : '시험 1회', last.me - first.me > 0.05 ? '#0b7a4b' : last.me - first.me < -0.05 ? '#b0413a' : '#14365c'],
    ['내 평균', f1(mine), classAvg == null ? `${pts.length}회` : `시험 평균보다 ${signed(mine - classAvg)}`, '#14365c'],
    ['최근 등수', last.n > 1 ? `${last.rank}/${last.n}` : '―', '그 시험을 본 사람 중', '#14365c']];
  const tw = (W - pad * 2 - (cols - 1) * 12) / cols, th = 92, top = 92;
  const tileSvg = tiles.map(([label, big, small, color], i) => {
    const x = pad + (i % cols) * (tw + 12), y = top + Math.floor(i / cols) * (th + 12);
    return `<rect x="${x}" y="${y}" width="${tw}" height="${th}" rx="14" fill="#f3f6fb"/>${t(x + 16, y + 26, label, 15, '#5a6b82')}${t(x + 16, y + 60, big, 30, color, 'font-weight="700"')}${t(x + 16, y + 80, small, 13, '#7a879a')}`;
  }).join('');
  const legendY = top + Math.ceil(tiles.length / cols) * (th + 12) + 22;
  const legend = [['#2a78d6', '내 점수', ''], ['#8a94a6', '시험 평균', '6 5'], ['#1baf7a', '내 누적 평균', '2 4']]
    .map(([color, label, dash], i) => { const x = pad + i * (narrowW ? 160 : 170); return `<line x1="${x}" y1="${legendY - 5}" x2="${x + 28}" y2="${legendY - 5}" stroke="${color}" stroke-width="3.5"${dash ? ` stroke-dasharray="${dash}"` : ''}/>${t(x + 36, legendY, label, 15, '#33415a')}`; }).join('');
  const cy = legendY + 26, ch = narrowW ? 300 : 340, left = pad + 30, right = W - pad - 14;
  const low = Math.max(0, Math.floor((Math.min(...nums(pts.flatMap(p => [p.me, p.avg, p.cum]))) - 8) / 10) * 10);
  const X = i => pts.length === 1 ? (left + right) / 2 : left + 16 + i * (right - left - 32) / (pts.length - 1);
  const Y = v => cy + ch - (Math.min(v, 100) - low) / (100 - low || 1) * ch;
  const step = 100 - low > 50 ? 20 : 10;
  let grid = '';
  for (let v = low; v <= 100; v += step) grid += `<line x1="${left}" y1="${Y(v)}" x2="${right}" y2="${Y(v)}" stroke="#e3e8f0"/>${t(left - 8, Y(v) + 5, v, 13, '#8a94a6', 'text-anchor="end"')}`;
  const path = (key, color, dash, width) => {
    const p = pts.map((x, i) => [i, x[key]]).filter(x => x[1] != null);
    return p.length > 1 ? `<polyline points="${p.map(([i, v]) => `${X(i)},${Y(v)}`).join(' ')}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"${dash ? ` stroke-dasharray="${dash}"` : ''}/>` : '';
  };
  const room = Math.max(1, Math.floor((right - left) / 62)), every = Math.max(1, Math.ceil(pts.length / room));
  const hi = pts.reduce((a, p, i) => (p.me > pts[a].me ? i : a), 0), lo = pts.reduce((a, p, i) => (p.me < pts[a].me ? i : a), 0);
  const dots = pts.map((p, i) => {
    const shown = (pts.length - 1 - i) % every === 0;
    const value = pts.length <= (narrowW ? 8 : 14) || i === 0 || i === pts.length - 1 || i === hi || i === lo;
    return `<circle cx="${X(i)}" cy="${Y(p.me)}" r="6" fill="#2a78d6" stroke="#fff" stroke-width="2"><title>${esc(`${p.date} ${p.kind} · ${f1(p.me)}점 (평균 ${p.avg == null ? '-' : f1(p.avg)})${p.n > 1 ? ` · ${p.rank}/${p.n}등` : ''}${p.unit ? '\n' + p.unit : ''}`)}</title></circle>`
      + (value ? t(X(i), Y(p.me) - 13, f0(p.me), 15, '#14365c', 'text-anchor="middle" font-weight="700"') : '')
      + (shown ? t(X(i), cy + ch + 24, md(p.date), 13, '#33415a', 'text-anchor="middle"') + t(X(i), cy + ch + 42, p.kind, 12, '#8a94a6', 'text-anchor="middle"') + (p.lv ? t(X(i), cy + ch + 58, p.lv, 12, p.lv === '심화' ? '#b45f06' : '#1d5fae', 'text-anchor="middle" font-weight="700"') : '') : '');
  }).join('');
  const H = cy + ch + 96;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="'Malgun Gothic','Apple SD Gothic Neo',sans-serif" role="img" aria-label="${esc(s.name)} 성장 그래프">
    <rect width="${W}" height="${H}" rx="18" fill="#ffffff"/><rect x="${pad}" y="26" width="6" height="42" rx="3" fill="#2a78d6"/>
    ${t(pad + 18, 46, `${s.name} 성장 그래프`, 26, '#14365c', 'font-weight="700"')}
    ${t(pad + 18, 70, `${c ? classLabel(c) + (c.teacher ? ' · 담임 ' + c.teacher : '') + ' · ' : ''}${kindName}${subName === '전체 평균' ? '' : ' · ' + subName}`, 14, '#6b7a90')}
    ${tileSvg}${legend}${grid}${path('avg', '#8a94a6', '6 5', 2.5)}${path('cum', '#1baf7a', '2 4', 3)}${path('me', '#2a78d6', '', 3.5)}${dots}
    ${t(pad, H - 14, '100점 환산 · 시험 평균과 등수는 그 시험을 본 사람 기준 · CREVERSE CMS 서초', 12, '#9aa5b6')}
  </svg>`;
}

/* 지금 고른 학생·종류·과목 */
function growNow() {
  const s = db.students[view.gstu], c = view.cls ? db.classes[view.cls] : null;
  if (!s) return null;
  const has = (k, sub) => growPoints(s.id, k, sub).length > 0;
  const kinds = GROW_KINDS.filter(k => has(k[0], 'avg'));
  if (!kinds.length) return { s, c, kinds: [], subs: [], pts: [] };
  const kind = kinds.some(k => k[0] === view.gk) ? view.gk : kinds[0][0];
  const subs = GROW_SUBS.filter(x => has(kind, x[0]));
  const sub = subs.some(x => x[0] === view.gsub) ? view.gsub : 'avg';
  return { s, c, kinds, subs: subs.length > 1 ? subs : [], kind, sub, pts: growPoints(s.id, kind, sub) };
}
const growDraw = (g, W) => growSvg(g.s, g.c, g.pts, GROW_KINDS.find(k => k[0] === g.kind)[1], GROW_SUBS.find(k => k[0] === g.sub)[1], W);

function growBody(c) {
  const kids = Object.values(db.students).filter(s => s.status === '재원' && s.classes.includes(c.key)).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  if (!kids.some(s => s.id === view.gstu)) view.gstu = kids.length ? kids[0].id : null;
  const head = `<h2>${esc(classLabel(c))}${daysTag(c.key)} <small>${esc(c.teacher)} · 성장 그래프</small></h2>`;
  if (!kids.length) return head + '<p class="empty">이 반에 학생이 없습니다.</p>';
  const chips = `<p class="growkids">${kids.map(s => `<button class="chip ${s.id === view.gstu ? 'on' : ''}" data-gstu="${s.id}">${esc(s.name)}</button>`).join('')}</p>`;
  const g = growNow();
  if (!g.pts.length) return head + chips + '<p class="empty">아직 점수가 없어 그래프를 그릴 수 없습니다.</p>';
  const W = innerWidth < 700 ? 600 : 1000;
  const rows = g.pts.slice().reverse().map(p => `<tr><td>${p.date}</td><td>${esc(p.kind)}</td><td>${esc(p.unit || '')}</td><td><b>${f1(p.me)}</b></td><td>${p.avg == null ? '' : f1(p.avg)}</td><td>${p.n > 1 ? `${p.rank}/${p.n}` : ''}</td></tr>`).join('');
  return `${head}${chips}
    <p class="tabs">${g.kinds.map(k => `<button data-gk="${k[0]}" class="${k[0] === g.kind ? 'on' : ''}">${k[1]}</button>`).join('')}</p>
    ${g.subs.length ? `<p class="tabs">${g.subs.map(k => `<button data-gsub="${k[0]}" class="${k[0] === g.sub ? 'on' : ''}">${k[1]}</button>`).join('')}</p>` : ''}
    <div class="growbox">${growDraw(g, W)}</div>
    <p class="growbtns"><button class="primary" data-gpng="1">🖼 이미지 저장</button></p>
    <details class="fold"><summary>표로 보기 <small>${g.pts.length}회</small></summary><table class="list"><tr><th>날짜</th><th>시험</th><th>단원</th><th>내 점수</th><th>시험 평균</th><th>등수</th></tr>${rows}</table></details>`;
}

function viewGrow() {
  const cls = narrow(classList(), true);
  if (view.cls && !cls.some(c => c.key === view.cls)) view.cls = null;
  if (!view.cls && cls.length && (limited() || teacher)) view.cls = cls[0].key;
  const btn = c => `<button class="cls ${view.cls === c.key ? 'on' : ''}" data-cls="${esc(c.key)}">${esc(classLabel(c))}${daysTag(c.key)}<small>${esc(c.teacher)} · ${countIn(c.key)}명</small></button>`;
  const left = listTools(true) + (byMode() !== 'group' ? byPick(cls, btn) : GROUPS.map(gr => {
    const mine = cls.filter(c => trackOf(db, c).group === gr);
    return mine.length ? `<h3>${gr}</h3>` + mine.map(btn).join('') : '';
  }).join(''));
  return `<div class="cols"><aside>${left}</aside><section>${view.cls ? growBody(db.classes[view.cls]) : '<h2>성장 그래프</h2><p class="empty">왼쪽에서 반을 고르세요.</p>'}</section></div>`;
}

/* SVG 를 두 배 크기 PNG 로 */
function growPng() {
  const g = growNow();
  if (!g || !g.pts.length) return Promise.resolve();
  const svg = growDraw(g, 1000), h = +svg.match(/height="(\d+)"/)[1];
  return new Promise((ok, fail) => {
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement('canvas');
      cv.width = 2000; cv.height = h * 2;
      const x = cv.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height);
      x.drawImage(img, 0, 0, cv.width, cv.height);
      cv.toBlob(b => { if (!b) return fail(new Error('png')); saveBlob(`${g.c ? classLabel(g.c) + ' ' : ''}${g.s.name} 성장그래프.png`, b); ok(); }, 'image/png');
    };
    img.onerror = () => fail(new Error('svg'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', ev => {
    const b = ev.target.closest && ev.target.closest('button[data-gstu],button[data-gk],button[data-gsub],button[data-gpng],button[data-grow]');
    if (!b) return;
    const d = b.dataset;
    if (d.gpng) return void growPng().catch(() => alert('이미지를 만들지 못했습니다. 화면을 캡처해 주세요.'));
    if (d.grow) {   // 학생 성적표 창·학생별 기록에서 바로 그래프로
      const [sid, ckey] = d.grow.split(':'), s = db.students[sid];
      document.body.classList.remove('previewing'); $('#print').innerHTML = '';
      const key = ckey && db.classes[ckey] ? ckey : (s.classes || []).find(k => db.classes[k] && db.classes[k].active) || null;
      view = { ...view, page: 'grow', cls: key, gstu: sid, exam: null, student: null }; teacher = window.ME && limited() ? window.ME : '';
    } else if (d.gstu) view.gstu = d.gstu;
    else if (d.gk) view.gk = d.gk;
    else view.gsub = d.gsub;
    const y = scrollY; render(); scrollTo(0, y);
  });
}
