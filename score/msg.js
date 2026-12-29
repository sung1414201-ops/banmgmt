/* 문자 만들기: 업무보고(진도·과제·결석) + 성적 + 특이사항(수기) + 결석생 CMS 영상.
   보내는 기능은 없다. 복사해서 선생님이 직접 보낸다. */
const MSG = () => db.msg || (db.msg = { auto: {}, edit: {}, note: {}, absent: {}, video: {}, copied: {}, exams: {}, handName: {}, handScore: {}, sc: {}, mk: {} });
const slot = name => (MSG()[name] = MSG()[name] || {});
const PARTS = [['basic', '기본'], ['adv', '심화']];
const FIELDS = [['teacher', '선생님'], ['course', '과정'], ['progress', '진도'], ['homework', '과제']];

/* 업무기록.js 반영: 파일에 들어 있는 날짜는 새 내용으로 갈고, 손으로 고친 칸(edit)은 그대로 둔다. */
(function loadLessons() {
  const list = window.LESSONS || [], m = MSG(), days = new Set(list.map(x => x.date));
  Object.keys(m.auto).forEach(k => { if (days.has(k.split('||')[1])) delete m.auto[k]; });
  list.forEach(x => {
    const k = x.cls + '||' + x.date;
    const slot = (m.auto[k] = m.auto[k] || {});
    (slot[x.part] = slot[x.part] || []).push(x);
  });
  save();
})();

const isTest = t => /누적\s*(테스트|TEST)/i.test(t || '');
const join = a => [...new Set(a.filter(Boolean))].join(' / ');

function lessonOf(k, part) {
  const auto = (MSG().auto[k] || {})[part] || [];
  const edit = MSG().edit[k + '||' + part] || {};
  const out = { auto, edited: {} };
  FIELDS.forEach(([f]) => {
    out.edited[f] = edit[f] !== undefined;
    /* 같은 날 누적테스트를 따로 적은 칸이 있으면 '과정' 이름에서는 뺀다. */
    const rows = f === 'course' && auto.some(x => !isTest(x.course)) ? auto.filter(x => !isTest(x.course)) : auto;
    out[f] = edit[f] !== undefined ? edit[f] : join(rows.map(x => x[f]));
  });
  return out;
}

const hasLesson = l => !!(l.progress || l.homework);
const keyNow = () => view.cls + '||' + view.date;

function datesOf(cls) {
  const m = MSG();
  const all = [...Object.keys(m.auto), ...[...Object.keys(m.edit), ...Object.keys(m.form || {})].map(k => k.split('||').slice(0, 2).join('||'))];
  return [...new Set(all.filter(k => k.startsWith(cls + '||')).map(k => k.split('||')[1]))].sort().reverse();
}

/* 개강 전이라 이 반에서 같이 듣는 다른 반(수업일 기준) */
const guestsOf = cls => ((window.ROSTER || {}).guests || []).filter(g => g.to === cls && view.date < g.before).map(g => g.from);

function membersOf(cls) {
  const keys = [cls, ...guestsOf(cls)];
  return Object.values(db.students).filter(s => s.status === '재원' && s.classes.some(k => keys.includes(k)))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
}

/* 결석: 업무보고의 결석생 칸에 이름(또는 반에서 하나뿐인 이름 두 글자)이 있으면. 화면에서 바꿀 수 있다. */
const rawAbsent = k => join(PARTS.flatMap(([p]) => ((MSG().auto[k] || {})[p] || []).map(x => x.absent)));
function isAbsent(k, s, room) {
  const set = MSG().absent[k + '||' + s.id];
  if (set !== undefined) return set;
  const raw = rawAbsent(k);
  if (raw.includes(s.name)) return true;
  const given = s.name.length === 3 ? s.name.slice(1) : null;
  return !!given && raw.includes(given) && room.filter(x => x.name.slice(1) === given).length === 1
    && !room.some(x => x !== s && raw.includes(x.name) && x.name.includes(given));
}

/* ---- 진도 → CMS 자체교재 영상 (고등 공수1·2 + 중등 심화·챌린지. 중등 기본은 영상 없음) ---- */
const UNIT_WORDS = {
  '다항식의연산': ['다항식의연산', '다항식연산'], '항등식과나머지정리': ['항등식', '나머지정리'], '인수분해': ['인수분해'], '복소수': ['복소수'],
  '이차방정식과이차함수': ['이차방정식과이차함수', '이차방정식과함수', '이차함수'], '이차방정식': ['이차방정식'],
  '여러가지방정식': ['여러가지방정식', '고차방정식', '연립방정식'], '여러가지부등식': ['여러가지부등식', '이차부등식', '연립부등식', '연립이차부등식'],
  '경우의수': ['경우의수'], '순열': ['순열'], '조합': ['조합'],
  '평면좌표': ['평면좌표', '점과직선'], '직선의방정식': ['직선의방정식', '점과직선'], '점과직선': ['점과직선', '평면좌표', '직선의방정식'],
  '원의방정식': ['원의방정식', '원과직선'], '도형의이동': ['도형의이동', '평행이동', '대칭이동'],
  '집합': ['집합'], '집합의연산': ['집합의연산', '집합연산'], '명제': ['명제'], '절대부등식': ['절대부등식'], '함수': ['함수'],
  '합성함수와역함수': ['합성함수', '역함수'], '유리식과유리함수': ['유리함수', '유리식'], '무리식과무리함수': ['무리함수', '무리식'],
  /* 중등 심화 */
  '자연수의성질': ['자연수의성질', '소인수분해', '최대공약수', '최소공배수'], '정수와유리수': ['정수와유리수', '정수'], '문자와식': ['문자와식', '문자의사용', '일차식'],
  '일차방정식': ['일차방정식'], '좌표평면과그래프': ['좌표평면', '좌표와그래프'], '정비례와반비례': ['정비례', '반비례'],
  '기본도형': ['기본도형'], '작도와합동': ['작도', '합동'], '작도와 합동': ['작도', '합동'], '다각형': ['다각형'], '원과부채꼴': ['원과부채꼴', '부채꼴'],
  '다면체와회전체': ['다면체', '회전체'], '입체도형의겉넓이와부피': ['겉넓이', '부피'],
  '유리수와순환소수': ['순환소수'], '지수법칙': ['지수법칙'], '식의계산': ['식의계산'], '일차부등식': ['일차부등식'],
  '연립방정식풀이': ['연립방정식풀이', '연립방정식의풀이', '연립방정식', '연립일차방정식'], '연립방정식활용': ['연립방정식활용', '연립방정식의활용'],
  '일차함수와그그래프': ['일차함수와그', '일차함수와그래프', '일차함수'], '일차함수와방정식의관계': ['일차함수와방정식', '일차함수와일차방정식'],
  '이등변삼각형과직각삼각형': ['이등변삼각형', '직각삼각형'], '삼각형의외심,내심': ['외심', '내심'], '평행사변형': ['평행사변형'], '여러가지사각형': ['여러가지사각형'],
  '도형의닮음': ['도형의닮음', '닮음'], '닮음의활용': ['닮음의활용', '닮음활용', '평행선과선분', '무게중심'], '피타고라스정리': ['피타고라스'],
  '제곱근과실수': ['제곱근과실수', '제곱근'], '근호를포함한식의계산': ['근호'], '곱셈공식': ['곱셈공식'],
  '이차방정식의풀이': ['이차방정식의풀이', '이차방정식풀이', '이차방정식'], '이차방정식의활용': ['이차방정식의활용', '이차방정식활용'], '이차함수와그래프': ['이차함수'],
  '삼각비': ['삼각비'], '삼각비의활용': ['삼각비의활용', '삼각비활용'], '원과직선': ['원과직선'], '원주각': ['원주각'],
  '자료의정리와해석': ['자료의정리', '도수분포', '줄기와잎'], '확률': ['확률'], '대푯값과산포도와상관관계': ['대푯값', '산포도', '상관관계']
};
const squash = s => String(s || '').replace(/\s+/g, '');

/* 어느 교재(영상 묶음)를 볼지. 반환: 묶음 이름 목록 (없으면 빈 목록) */
function booksOf(lesson, level, cls) {
  const course = squash(lesson.course);
  for (const t of [course, squash(lesson.progress), squash(cls.name)]) {
    const m = t.match(/공수([12])/);
    if (m) return ['공수' + m[1]];
    if (/대수|미적|중대기/.test(t)) return [];
    if (t !== course) continue;
    if (/[1-6]-[12]/.test(t)) break;
  }
  /* 여기부터 중등: 심화(챌린지) 수업만. 에이급 같은 시중교재는 제외 */
  if (!(level === '심화' || /심화|챌린지/.test(course)) || /기본|연산|에이급|A급|쎈|블랙라벨/i.test(course)) return [];
  if (/MM|BM|초|^G[4-6]/.test(cls.name)) return [];
  const m = (course.match(/([1-6])-([12])/) || squash(lesson.progress).match(/([1-3])-([12])/));
  if (m) {
    if (+m[1] > 3) return [];
    const book = m[1] + '-' + m[2];
    return m[2] === '2' ? [book, '확통'] : [book];
  }
  /* 과정에 학기가 없으면 단원 이름으로 중등 전체에서 찾는다 */
  return ['1-1', '1-2', '2-1', '2-2', '3-1', '3-2', '확통'];
}

function unitsIn(segment, pool) {
  let text = squash(segment);
  const words = pool.flatMap(v => (UNIT_WORDS[squash(v.unit)] || [squash(v.unit)]).map(w => ({ w, u: v.book + '|' + v.unit })));
  const units = new Set();
  [...new Set(words.map(x => x.w.length))].sort((a, b) => b - a).forEach(n => {
    const used = [];
    words.filter(x => x.w.length === n).forEach(x => {
      const hit = x.w === '함수' ? /(^|[^차리성역])함수/.test(text) : text.includes(x.w);
      if (hit) { units.add(x.u); used.push(x.w); }
    });
    used.forEach(w => { text = text.split(w).join('·'); });
  });
  return units;
}

function matchVideos(lesson, level, cls) {
  const books = booksOf(lesson, level, cls);
  if (!books.length) return [];
  const high = books[0].startsWith('공수');
  /* 공수는 과정에 적힌 기본/심화를 따르고, 안 적혀 있으면 칸(기본/심화)대로 보되 단원이 없으면 다른 쪽에서 찾는다 */
  const written = /심화/.test(lesson.course) ? '심화' : /기본/.test(lesson.course) ? '기본' : null;
  const of = lv => (window.VIDEOS || []).filter(v => books.includes(v.book) && v.level === lv);
  let pool = of(high ? written || level : '심화');
  if (high && !written && !unitsIn(lesson.progress, pool).size) pool = of(level === '심화' ? '기본' : '심화');
  const out = [], seen = new Set();
  /* 진도를 '/' 나 '+' 로 나눠, 단원마다 그 칸에 적힌 STEP 을 따른다. 누적테스트 칸은 진도로 치지 않는다. */
  String(lesson.progress).split(/\s\/\s|\n|\s\+\s/).filter(x => !isTest(x)).forEach(p => {
    const units = unitsIn(p, pool);
    if (!units.size) return;
    const steps = [];
    (p.match(/[ABC](\s*[,·~]?\s*[ABC])*\s*-?\s*(step|스텝)/gi) || []).forEach(m => steps.push(...m.replace(/step|스텝/i, '').match(/[ABC]/gi).map(x => x.toUpperCase())));
    (p.match(/step\s*[1-3ABC]/gi) || []).forEach(m => steps.push(m.slice(-1).toUpperCase()));
    const list = pool.filter(v => units.has(v.book + '|' + v.unit));
    const want = v => steps.length ? v.steps.some(x => steps.includes(x)) : /개념/.test(p) ? v.concept : true;
    const any = list.some(want);
    list.forEach(v => {
      if (seen.has(v.url)) return;
      seen.add(v.url);
      out.push({ ...v, on: any ? want(v) : true });
    });
  });
  return out;
}

function videosOf(k) {
  const cls = db.classes[view.cls], seen = new Set(), out = [];
  PARTS.forEach(([part, label]) => {
    const l = lessonOf(k, part);
    if (!hasLesson(l)) return;
    matchVideos(l, label, cls).forEach(v => {
      if (seen.has(v.url)) return;
      seen.add(v.url);
      const set = MSG().video[k + '||' + v.url];
      out.push({ ...v, on: set !== undefined ? set : v.on });
    });
  });
  return out;
}

/* ---- 문자 글 ---- */
/* 성적은 자동으로 넣지 않고, 화면에서 고른 시험만 넣는다. */
function examChoices() {
  const room = membersOf(view.cls);
  return db.exams.filter(e => e.cls ? [view.cls, ...guestsOf(view.cls)].some(k => examInClass(db, e, k)) : room.some(s => nums(e.scores[s.id] || []).length))
    .filter(e => room.some(s => nums(e.scores[s.id] || []).length))
    .sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 8);
}

const chosen = () => (MSG().exams || {})[keyNow()] || [];

/* 성적 넣기: 켬·끔과 탭은 반·수업일 단위라 다음 학생에게 이어진다. 한 번도 안 고른 날은 고른 것이 있으면 켬 */
function scoreState(k) {
  const set = slot('sc')[k] || {};
  const used = !!((MSG().exams || {})[k] || []).length || Object.entries(slot('handScore')).some(([key, v]) => key.startsWith(k + '||') && String(v).trim());
  return { on: set.on !== undefined ? set.on : used, tab: set.tab === 'hand' ? 'hand' : 'exam' };
}

/* 개별 성적 그래프(2026-12-28): 성적 넣기에서 고른 시험을 그 학생 것만 그림 한 장으로. 다른 학생 이름·점수는 넣지 않는다 */
const graphExams = s => !scoreState(keyNow()).on ? [] : chosen().map(id => db.exams.find(e => e.id === id))
  .filter(e => e && stats(e).of(s.id).sub.some(x => x.score != null)).sort((a, b) => a.date < b.date ? -1 : 1);

function graphCanvas(s, exams) {
  const W = 680, H = 360, S = 2, cv = document.createElement('canvas');
  cv.width = W * S; cv.height = H * exams.length * S;
  const g = cv.getContext('2d'), fam = getComputedStyle(document.body).fontFamily;
  g.scale(S, S);
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H * exams.length);
  const text = (t, x, y, size, color, align, bold) => { g.font = `${bold ? 'bold ' : ''}${size}px ${fam}`; g.fillStyle = color; g.textAlign = align || 'left'; g.fillText(t, x, y); };
  exams.forEach((e, n) => {
    const me = stats(e).of(s.id), top = n * H, L = 44, T = top + 84, ph = H - 84 - 44, pw = W - L - 16;
    const kinds = [['내 점수', '#15808f', x => x.score], [e.cls ? '반 평균' : '전체 평균', '#f0a23b', x => x.avg], ['최고 점수', '#cdd5df', x => x.max]];
    const subs = e.subjects.map((x, i) => ({ name: x.name, v: me.sub[i] })).filter(x => x.v.score != null);
    const max = Math.max(100, ...e.subjects.map(x => +x.max || 0), ...subs.map(x => +x.v.max || 0));
    text(`${s.name} · ${KINDS[e.kind].label} (${+e.date.slice(5, 7)}/${+e.date.slice(8)})`, 16, top + 32, 18, '#14365c', 'left', true);
    let lx = W - 16;
    [...kinds].reverse().forEach(([name, color]) => {
      g.font = `13px ${fam}`; lx -= g.measureText(name).width;
      text(name, lx, top + 58, 13, '#333');
      g.fillStyle = color; g.fillRect(lx - 18, top + 47, 12, 12); lx -= 34;
    });
    for (let i = 0; i <= 4; i++) {
      const y = T + ph - ph * i / 4;
      g.fillStyle = i ? '#e6e9ee' : '#b9c1cc'; g.fillRect(L, y, pw, 1);
      text(String(Math.round(max * i / 4)), L - 8, y + 4, 11, '#6b7685', 'right');
    }
    const gw = pw / subs.length, bw = Math.min(56, gw * 0.75 / 3);
    subs.forEach((sub, i) => {
      const x0 = L + gw * i + (gw - bw * 3) / 2;
      kinds.forEach(([, color, pick], j) => {
        const v = pick(sub.v);
        if (v == null) return;
        const bh = ph * Math.min(v, max) / max;
        g.fillStyle = color; g.fillRect(x0 + bw * j + 1, T + ph - bh, bw - 3, bh);
        text(String(Math.round(v * 10) / 10), x0 + bw * j + bw / 2, T + ph - bh - 6, 13, '#222', 'center', !j);
      });
      text(sub.name, L + gw * i + gw / 2, T + ph + 24, 13, '#222', 'center', true);
    });
  });
  return cv;
}

/* 일테 분기 누적 그래프(2026-12-29 실장): 누적은 일일테스트만, 수업일이 속한 분기 것만(지난 분기 없음). 학평·분기는 이번 시험 그래프만.
   막대 = 그 시험 내 점수, 점선 = 평균, 실선 = 분기 누적 평균(100점 환산). 많으면 최근 20회 */
const graphTerm = () => termInfo(view.date, (trackOf(db, db.classes[view.cls]) || {}).months || 2);
function graphPoints(s) {
  if (!scoreState(keyNow()).on) return [];
  const term = graphTerm(), months = (trackOf(db, db.classes[view.cls]) || {}).months || 2;
  const fit = e => e.kind === 'nm' && termInfo(e.date, months).key === term.key && e.date <= view.date;
  const pts = db.exams.filter(fit).map(e => {
    const sub = stats(e).of(s.id).sub;
    const pct = key => mean(e.subjects.map((x, i) => sub[i].score == null || sub[i][key] == null || !x.max ? null : sub[i][key] / realMax(+x.max, [sub[i].score, sub[i].max]) * 100).filter(v => v != null));
    return { e, me: pct('score'), avg: pct('avg') };
  }).filter(p => p.me != null).sort((a, b) => a.e.date < b.e.date ? -1 : 1);
  let sum = 0;
  pts.forEach((p, i) => { sum += p.me; p.cum = sum / (i + 1); });
  return pts.slice(-20);
}

function lineCanvas(s, pts, title) {
  const W = 680, H = 400, S = 2, L = 44, T = 118, ph = H - T - 56, pw = W - L - 24, cv = document.createElement('canvas');
  cv.width = W * S; cv.height = H * S;
  const g = cv.getContext('2d'), fam = getComputedStyle(document.body).fontFamily;
  g.scale(S, S);
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  const text = (t, x, y, size, color, align, bold) => { g.font = `${bold ? 'bold ' : ''}${size}px ${fam}`; g.fillStyle = color; g.textAlign = align || 'left'; g.fillText(t, x, y); };
  const last = pts[pts.length - 1];
  text(`${s.name} · ${title}`, 16, 32, 18, '#14365c', 'left', true);
  text(`${graphTerm().label} · ${pts.length}회 · 100점 환산`, 16, 56, 12, '#6b7685');
  text(`누적 평균 ${Math.round(last.cum * 10) / 10}점`, W - 16, 34, 17, '#14365c', 'right', true);
  let lx = W - 16;
  [['누적 평균', '#1d4f9c', 'line'], ['전체 평균', '#f0a23b', 'dash'], ['내 점수', '#7cc3cc', 'bar']].forEach(([name, color, type]) => {
    g.font = `13px ${fam}`; lx -= g.measureText(name).width;
    text(name, lx, 82, 13, '#333');
    g.fillStyle = color; g.strokeStyle = color; g.lineWidth = 3;
    if (type === 'bar') g.fillRect(lx - 18, 71, 12, 12);
    else { g.setLineDash(type === 'dash' ? [5, 4] : []); g.beginPath(); g.moveTo(lx - 28, 77); g.lineTo(lx - 6, 77); g.stroke(); g.setLineDash([]); }
    lx -= type === 'bar' ? 34 : 44;
  });
  for (let i = 0; i <= 4; i++) {
    const y = T + ph - ph * i / 4;
    g.fillStyle = i ? '#e6e9ee' : '#b9c1cc'; g.fillRect(L, y, pw, 1);
    text(String(i * 25), L - 8, y + 4, 11, '#6b7685', 'right');
  }
  const gw = pw / pts.length, bw = Math.min(54, gw * 0.6);
  const x = i => L + gw * (i + .5), y = v => T + ph - ph * Math.min(v, 100) / 100;
  pts.forEach((p, i) => {
    g.fillStyle = '#7cc3cc'; g.fillRect(x(i) - bw / 2, y(p.me), bw, T + ph - y(p.me));
    /* 점수는 막대 안 아래쪽: 선과 겹치지 않게 */
    text(String(Math.round(p.me)), x(i), T + ph - 8, bw < 24 ? 11 : 13, '#0d3f47', 'center', true);
    text(`${+p.e.date.slice(5, 7)}/${+p.e.date.slice(8)}`, x(i), T + ph + 20, 11, '#333', 'center');
    if (pts.length <= 10) text(p.e.kind === 'nm' ? '일테' : KINDS[p.e.kind].label.replace('고사', ''), x(i), T + ph + 36, 10, '#8a94a3', 'center');
  });
  [['avg', '#f0a23b', [6, 5], 2], ['cum', '#1d4f9c', [], 3]].forEach(([key, color, dash, width]) => {
    const on = pts.map((p, i) => [p[key], i]).filter(a => a[0] != null);
    g.strokeStyle = color; g.fillStyle = color; g.lineWidth = width; g.setLineDash(dash); g.beginPath();
    on.forEach(([v, i], n) => n ? g.lineTo(x(i), y(v)) : g.moveTo(x(i), y(v)));
    g.stroke(); g.setLineDash([]);
    on.forEach(([v, i]) => { g.beginPath(); g.arc(x(i), y(v), key === 'cum' ? 4.5 : 3.5, 0, 7); g.fill(); });
  });
  pts.forEach((p, i) => { if (pts.length <= 12 || i === pts.length - 1) text(String(Math.round(p.cum)), x(i), y(p.cum) - 10, 12, '#1d4f9c', 'center', true); });
  return cv;
}

/* 그래프 그림: 한 장에는 그 학생 것만. 파일 이름 = 반_학생_종류_수업일 (2026-12-29 실장) */
const GRAPHS = [['one', '이번 시험', '성적'], ['day', '일테 누적', '일테누적']];
const graphData = (s, mode) => mode === 'one' ? graphExams(s) : graphPoints(s);
function graphFile(s, mode) {
  const data = graphData(s, mode);
  if (!data.length) return null;
  const cv = mode === 'one' ? graphCanvas(s, data) : lineCanvas(s, data, '일테 분기 누적');
  const kind = GRAPHS.find(g => g[0] === mode)[2];
  const name = [classLabel(db.classes[view.cls]), s.name, kind, view.date.slice(5).replace('-', '')].join('_').replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '') + '.png';
  return { name, cv, get blob() { return new Promise(ok => cv.toBlob(ok, 'image/png')); } };
}
/* 바로 만들어 받는다(toBlob 은 창이 뒤에 있으면 늦어져 일괄 저장이 멈춘다) */
function saveGraph(f) {
  const a = document.createElement('a');
  a.href = f.cv.toDataURL('image/png'); a.download = f.name;
  document.body.appendChild(a); a.click(); a.remove();
}
function graphBox(s, room) {
  const rows = GRAPHS.map(([mode, label]) => {
    const mine = graphData(s, mode).length, n = room.filter(x => graphData(x, mode).length).length;
    if (!n) return '';
    return `<div class="grow"><b>${label}</b>${mine
      ? `<button data-g="${mode}">📋 복사</button><button data-gsave="${mode}">💾 저장</button>`
      : '<small>이 학생은 기록 없음</small>'}<button class="gall" data-gbulk="${mode}">📥 ${n}명 따로따로 저장</button></div>`;
  }).join('');
  return rows ? `<div class="gbox"><h4>📊 그래프 <small>학생마다 한 장 · 파일 이름은 반_이름</small></h4>${rows}</div>` : '';
}

/* 컴퓨터: 그림을 복사해 카카오 창에 Ctrl+V. 휴대폰: 공유 창. 둘 다 안 되면 파일로 저장 */
function copyGraph(btn) {
  const file = graphFile(db.students[view.mstu], btn.dataset.g);
  if (!file) return;
  const { name } = file, blob = file.blob;
  const done = t => { btn.textContent = t; };
  const download = () => { saveGraph(file); done('파일로 저장함'); };
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare) {
    blob.then(b => { const files = [new File([b], name, { type: 'image/png' })]; return navigator.canShare({ files }) ? navigator.share({ files }) : download(); }).catch(err => { if (!err || err.name !== 'AbortError') download(); });
  } else if (navigator.clipboard && window.ClipboardItem) {
    navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(() => done('✓ 복사됨 · Ctrl+V'), download);
  } else download();
}
/* 반 학생 수만큼 파일을 하나씩 받는다. 여러 명 기록을 한 장에 담지 않는다 */
async function saveGraphs(btn) {
  const mode = btn.dataset.gbulk, room = membersOf(view.cls), files = room.map(s => graphFile(s, mode)).filter(Boolean);
  btn.disabled = true;
  for (let i = 0; i < files.length; i++) {
    btn.textContent = `저장 중 ${i + 1}/${files.length}`;
    saveGraph(files[i]);
    await new Promise(ok => setTimeout(ok, 400));
  }
  btn.disabled = false;
  btn.textContent = `✓ ${files.length}개 저장함` + (room.length > files.length ? ` · 기록 없는 ${room.length - files.length}명 제외` : '');
}
document.addEventListener('click', ev => {
  const t = ev.target.closest('button[data-g], button[data-gsave], button[data-gbulk]');
  if (!t) return;
  if (t.dataset.g) copyGraph(t);
  else if (t.dataset.gbulk) saveGraphs(t);
  else { const f = graphFile(db.students[view.mstu], t.dataset.gsave); if (f) { saveGraph(f); t.textContent = '✓ 저장함'; } }
});

function scoreLines(s) {
  const out = [];
  if (!scoreState(keyNow()).on) return out;
  chosen().map(id => db.exams.find(e => e.id === id)).filter(e => e && nums(e.scores[s.id] || []).length)
    .sort((a, b) => a.date < b.date ? -1 : 1).forEach(e => {
      const me = stats(e).of(s.id);
      const day = e.date === view.date ? '' : ` (${+e.date.slice(5, 7)}/${+e.date.slice(8)} 시험)`;
      out.push('▸' + KINDS[e.kind].label + day);
      const ranges = e.subjects.filter(x => x.range).map(x => x.name + ' ' + x.range);
      if (ranges.length) out.push('· 범위: ' + ranges.join(' / '));
      e.subjects.forEach((x, i) => { if (me.sub[i].score != null) out.push(`· ${x.name} ${f0(me.sub[i].score)}점 (${e.cls ? '반' : '전체'} 평균 ${f1(me.sub[i].avg)})`); });
    });
  /* 화면에서 바로 쓴 점수 (성적 기록에는 남지 않고 문자에만) */
  const hand = (slot('handScore')[keyNow() + '||' + s.id] || '').trim();
  if (hand) out.push('▸' + ((slot('handName')[keyNow()] || '').trim() || '시험 결과'), '· ' + hand);
  return out;
}

/* 업무보고의 ' / ' 마다 한 줄. 줄 앞에 되풀이되는 과정 이름('중2-1 기본 - ')은 제목에 있으므로 뺀다. 선생님 글은 바꾸지 않는다 */
function itemLines(text, course, label) {
  const key = squash(course).replace(/(기본|심화)$/, '');
  return String(text).split(/\s+\/\s+|\n/).map(x => x.trim()).filter(Boolean).map(x => {
    const m = x.match(/^(.{2,20}?)\s*(?:-|:)\s+(.+)$/);
    const head = m ? squash(m[1]).replace(/(기본|심화)$/, '') : '';
    return '· ' + (head && key && head === key && !(label === '기본' ? /심화/ : /기본/).test(m[1]) ? m[2] : x);
  });
}

/* 결석 보강: video(영상, 기본) · direct(직접 보강 날짜·시간) · hold(안 넣음) */
const makeupOf = (k, id) => Object.assign({ t: 'video', d: '', tm: '' }, slot('mk')[k + '||' + id]);

/* 특이사항 반 전체 고정(2026-12-29): 그 반·그 날짜의 모든 학생 문자에 같이 들어간다. 칸이 있으면 고정 상태 */
const ALL_SID = '전체';
const pinned = k => MSG().note[k + '||' + ALL_SID] !== undefined;
const classNote = k => (MSG().note[k + '||' + ALL_SID] || '').trim();
const noteFor = (k, sid) => [classNote(k), (MSG().note[k + '||' + sid] || '').trim()].filter(Boolean).join('\n');
function pinBox(k) {
  return `<div class="pinall"><label><input type="checkbox" id="mpin" ${pinned(k) ? 'checked' : ''}> 📌 반 전체에 고정</label>${pinned(k)
    ? `<textarea id="mnoteall" rows="4" placeholder="이 반 모든 학생 문자에 들어갈 말">${esc(MSG().note[k + '||' + ALL_SID] || '')}</textarea><small>이 날짜의 이 반 전체 문자에 들어갑니다. 위 칸은 이 학생에게만 덧붙입니다.</small>` : ''}</div>`;
}
/* 켜면 지금 학생 칸의 글을 반 전체 칸으로 옮기고, 끄면 지금 학생 칸으로 되돌린다 */
function togglePin(k, sid, on) {
  const all = k + '||' + ALL_SID, own = k + '||' + sid;
  const joined = [(MSG().note[all] || '').trim(), (MSG().note[own] || '').trim()].filter(Boolean).join('\n');
  if (on) { MSG().note[all] = joined; delete MSG().note[own]; }
  else { delete MSG().note[all]; if (joined) MSG().note[own] = joined; }
}

function textFor(s, room) {
  const body = lessonText(s, room), n = noticeNow();
  return n && noticeOn(s.id) ? body + '\n\n' + n.text.trim() : body;
}

function lessonText(s, room) {
  const k = keyNow(), cls = db.classes[view.cls];
  if (msgKind(cls)) return personalText(s, cls);
  const d = new Date(view.date + 'T00:00:00');
  const absent = isAbsent(k, s, room);
  const out = [`${d.getMonth() + 1}/${d.getDate()} (${'일월화수목금토'[d.getDay()]}) 수업안내`, `${s.name} · ${cls.name}${absent ? ' (결석)' : ''}`];
  PARTS.forEach(([part, label]) => {
    const l = lessonOf(k, part);
    if (!hasLesson(l)) return;
    const course = String(l.course || '').trim();
    out.push('', `■ ${label}${course && course !== label ? ` (${course})` : ''}`);
    if (l.progress) out.push('▸진도', ...itemLines(l.progress, course, label));
    if (l.homework) out.push('▸과제', ...itemLines(l.homework, course, label));
  });
  const sc = scoreLines(s);
  if (sc.length) out.push('', '■ 성적', ...sc);
  if (absent) {
    const mk = makeupOf(k, s.id);
    if (mk.t === 'video') {
      const vs = videosOf(k).filter(v => v.on);
      if (vs.length) {
        out.push('', '■ 결석 보강 영상');
        const pw = MSG().pw !== false;
        vs.forEach(v => out.push(`· ${v.title}${pw && v.pw ? ` (${v.pw})` : ''}`, '  ' + v.url));
        if (pw) out.push('※ 괄호 안 숫자가 영상 비밀번호입니다.');
      }
    } else if (mk.t === 'direct' && mk.d) {
      const day = new Date(mk.d + 'T00:00:00');
      out.push('', '■ 결석 보강 (직접 보강)', `· 일시: ${day.getMonth() + 1}/${day.getDate()}(${'일월화수목금토'[day.getDay()]})${mk.tm ? ' ' + mk.tm : ''}`);
    }
  }
  const note = noteFor(k, s.id);
  if (note) out.push('', '■ 안내 말씀', note);
  return out.join('\n');
}

/* ---- 화면 ---- */
function msgClasses() {
  return Object.values(db.classes).filter(c => c.active && (!teacher || teaches(db, c, teacher)))
    .sort((a, b) => a.block.localeCompare(b.block, 'ko') || a.name.localeCompare(b.name, 'ko', { numeric: true }));
}

/* ---- 복사한 문자 기록: 달 → 반 → 날짜 ---- */
const stamp = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16).replace('T', ' '); };

/* 반 이름이 바뀌어도 같은 학생 묶음이면 한 반으로 묶고, 지금 이름으로 부른다. */
function groupName(gid, fallback) {
  const c = Object.values(db.classes).find(x => x.active && x.gid === gid);
  return c ? classLabel(c) + ' · ' + c.teacher : fallback + ' (지난 반)';
}

const recordHtml = r => `<details><summary>${+r.date.slice(5, 7)}/${+r.date.slice(8)} · ${esc(r.name)} <small>${esc(r.cls)}</small></summary>
  <pre class="kept">${esc(r.text)}</pre><button data-m="recopy" data-id="${esc(r.id)}">다시 복사</button></details>`;

const myRecord = r => !teacher || r.teacher === teacher || Object.values(db.classes).some(c => c.gid === r.gid && teaches(db, c, teacher));

function viewRecords() {
  const all = Log.list().filter(myRecord);
  const months = [...new Set(all.map(r => r.date.slice(0, 7)))].sort().reverse();
  if (!months.includes(view.month)) view.month = months[0];
  if (!months.length) return '<p class="empty">아직 기록이 없습니다. 문자에서 <b>복사하기</b>를 누르면 여기에 남습니다.</p>';
  return `<p>${months.map(x => `<button data-m="month" data-d="${x}" class="${x === view.month ? 'on' : ''}">${x.slice(0, 4)}년 ${+x.slice(5)}월</button>`).join(' ')}
    <input id="mq" class="range" placeholder="학생 이름·반 이름 검색" value="${esc(view.mq || '')}"></p><div id="records">${recordList()}</div>`;
}

function recordList() {
  const q = (view.mq || '').trim();
  const rows = Log.list().filter(r => myRecord(r) && r.date.startsWith(view.month) && (!q || r.name.includes(q) || r.cls.includes(q)))
    .sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : a.name.localeCompare(b.name, 'ko'));
  const groups = {};
  rows.forEach(r => { (groups[groupName(r.gid, r.cls + ' · ' + r.teacher)] = groups[groupName(r.gid, r.cls + ' · ' + r.teacher)] || []).push(r); });
  return Object.keys(groups).sort((a, b) => a.localeCompare(b, 'ko', { numeric: true }))
    .map(g => `<h3>${esc(g)} <small>${groups[g].length}건</small></h3>${groups[g].map(recordHtml).join('')}`).join('') || '<p class="empty">찾는 기록이 없습니다.</p>';
}

/* 학생 화면에서 그 학생의 문자 기록 */
function studentMessages(id) {
  const rows = Log.list().filter(r => r.sid === id).sort((a, b) => a.date < b.date ? 1 : -1);
  return rows.length ? `<h3>문자 기록 <small>${rows.length}건</small></h3>${rows.map(recordHtml).join('')}` : '';
}

function viewMsg() {
  /* 조교는 지난 기록 없이 그날 문자만(ROLE_PAGES) */
  if (window.ME && typeof ROLE_PAGES !== 'undefined' && ROLE_PAGES[window.ME]) { view.mtab = 'make'; return noticeTop() + viewMake(); }
  const tabs = `<p class="tabs"><button data-m="tab" data-d="make" class="${view.mtab !== 'log' ? 'on' : ''}">문자 만들기</button>
    <button data-m="tab" data-d="log" class="${view.mtab === 'log' ? 'on' : ''}">복사한 문자 기록</button></p>`;
  if (view.mtab === 'log') return tabs + `<div class="cols"><section>${viewRecords()}</section></div>`;
  return tabs + noticeTop() + viewMake();
}

function viewMake() {
  const cls = narrow(msgClasses(), true);
  if (view.cls && !cls.some(c => c.key === view.cls)) view.cls = null;
  const shown = cls.filter(c => !folded(c) && !msgKind(c));
  /* 수업마다 학생별로 보내는 반은 맨 위에: 오늘 몇 명 복사했는지 같이 */
  const every = (kind, wrap) => wrap(cls.filter(c => !folded(c) && msgKind(c) === kind), c => {
    const [n, all] = sentCount(c, today());
    return `<button class="cls ${view.cls === c.key ? 'on' : ''}" data-cls="${esc(c.key)}">${esc(classLabel(c))}${daysTag(c.key)}<small>${esc(c.teacher)}${n ? ` · 오늘 ${n}/${all}명` : ''}</small></button>`;
  });
  const mm = every('mm', (list, f) => list.map(f).join('')), pl = every('pl', byPick);
  const withL = shown.filter(c => datesOf(c.key).length), without = shown.filter(c => !datesOf(c.key).length);
  const btn = c => `<button class="cls ${view.cls === c.key ? 'on' : ''}" data-cls="${esc(c.key)}">${esc(classLabel(c))}${daysTag(c.key)}<small>${esc(c.teacher)}${datesOf(c.key).length ? ' · 최근 ' + datesOf(c.key)[0].slice(5) : ''}</small></button>`;
  /* 선생님별·요일별을 고르면 매쓰마일·PL·정규반을 한데 모아 그 순서로 */
  const flat = () => byPick(cls.filter(c => !folded(c)), c => {
    if (!msgKind(c)) return btn(c);
    const [n, all] = sentCount(c, today());
    return `<button class="cls ${view.cls === c.key ? 'on' : ''}" data-cls="${esc(c.key)}">${esc(classLabel(c))}${daysTag(c.key)}<small>${esc(c.teacher)}${n ? ` · 오늘 ${n}/${all}명` : ''}</small></button>`;
  }) + foldList(cls.filter(folded), btn);
  /* 오늘 수업 반을 맨 위에 (2026-12-26) */
  const tw = '일월화수목금토'[new Date(today() + 'T12:00').getDay()];
  const todayCls = typeof offNote === 'function' && offNote(today()) ? [] : cls.filter(c => !folded(c) && daysOf(c.key).includes(tw));
  const todayList = todayCls.length && byMode() === 'group' ? `<h3 class="todayh">오늘 수업</h3>${todayCls.map(btn).join('')}` : '';
  const left = listTools(true) + todayList + (byMode() !== 'group' ? flat() : `${mm ? '<h3>매쓰마일</h3>' + mm : ''}${pl ? '<h3>PL·개별</h3>' + pl : ''}<h3>업무보고 있는 반</h3>${withL.map(btn).join('') || '<p class="empty">없음</p>'}<h3>그 밖의 반</h3>${without.map(btn).join('')}${foldList(cls.filter(folded), btn)}`);
  return `<div class="cols msgcols"><aside>${left}</aside><section>${view.cls ? msgBody() : '<p class="empty">왼쪽에서 반을 고르면 그날의 진도·과제·성적이 채워진 문자를 만듭니다.</p>'}</section></div>`;
}

document.addEventListener('toggle', ev => { if (ev.target.classList && ev.target.classList.contains('lessonfold')) view.lopen = ev.target.open; }, true);
function msgBody() {
  const cls = db.classes[view.cls], dates = datesOf(view.cls);
  if (msgKind(cls)) return personalBody(cls);
  const tdy = today(), classToday = daysOf(view.cls).includes('일월화수목금토'[new Date(tdy + 'T12:00').getDay()]) && !(typeof offNote === 'function' && offNote(tdy));
  if (view.msgCls !== view.cls) { view.msgCls = view.cls; view.date = classToday ? tdy : dates[0] || tdy; view.mstu = null; }
  const dayList = (classToday && !dates.includes(tdy) ? [tdy] : []).concat(dates);
  const k = keyNow(), room = membersOf(view.cls);
  if (!room.some(s => s.id === view.mstu)) view.mstu = room.length ? room[0].id : null;

  const boxes = PARTS.map(([part, label]) => {
    const l = lessonOf(k, part);
    const guess = l.auto.filter(x => x.sure !== '확실');
    const badge = Object.values(l.edited).some(Boolean) ? '<em class="b edit">직접 고침</em>'
      : !l.auto.length ? '<em class="b none">업무보고 없음</em>' : guess.length ? '<em class="b guess">자동 · 추측</em>' : '<em class="b ok">자동 · 확실</em>';
    return `<div class="lesson"><h3>${label} ${badge}</h3>
      ${FIELDS.map(([f, name]) => `<label><span>${name}</span>${f === 'progress' || f === 'homework'
        ? `<textarea rows="3" data-mf="${f}" data-part="${part}">${esc(l[f])}</textarea>`
        : `<input data-mf="${f}" data-part="${part}" value="${esc(l[f])}">`}</label>`).join('')}
      ${l.auto.length ? `<p class="hint">업무보고의 반: ${esc(join(l.auto.map(x => x.from + ' (' + x.teacher + ')')))}<br>맞춘 근거: ${esc(join(l.auto.map(x => x.why)))}</p>` : ''}
      ${Object.values(l.edited).some(Boolean) ? `<button data-m="reset" data-part="${part}">자동 내용으로 되돌리기</button>` : ''}</div>`;
  }).join('');

  const lessonEmpty = PARTS.every(([part]) => { const l = lessonOf(k, part); return !l.progress && !l.homework; });

  const chips = room.map(s => {
    const a = isAbsent(k, s, room), done = MSG().copied[k + '||' + s.id];
    return `<span class="chipwrap"><button data-m="stu" data-id="${s.id}" class="chip ${view.mstu === s.id ? 'on' : ''} ${a ? 'absent' : ''}">${done ? '✓ ' : ''}${esc(s.name)}${guestsOf(view.cls).filter(g => s.classes.includes(g) && db.classes[g]).map(g => ` <small>${esc(db.classes[g].name)}</small>`).join('')}${a ? ' <small>결석</small>' : ''}${noLink(s.id)}</button>${typeof attKidBtns === 'function' ? attKidBtns(view.cls, s.id, view.date, (typeof attMarkOf === 'function' && attMarkOf(view.cls, s.id, view.date)) || (a ? 'x' : null)) : ''}</span>`;
  }).join('');

  const s = view.mstu && db.students[view.mstu];
  const vids = videosOf(k);
  const videoBox = vids.length ? `<div class="videos"><h4>보낼 영상 <small>체크한 것만 들어갑니다 · ${vids.filter(v => v.on).length}개</small></h4>
      ${vids.map(v => `<label><input type="checkbox" data-mv="${esc(v.url)}" ${v.on ? 'checked' : ''}> ${esc(v.title)}${v.pw ? ` (${esc(v.pw)})` : ''} <a href="${esc(v.url)}" target="_blank" rel="noopener">열기</a></label>`).join('')}
      <label class="pw"><input type="checkbox" id="mpw" ${MSG().pw !== false ? 'checked' : ''}> 영상 비밀번호(괄호 숫자)도 문자에 넣기</label></div>`
    : `<p class="hint">자동으로 붙일 영상이 없습니다. (공수1·2 또는 중등 심화 단원 이름이 진도에 있을 때만 붙습니다. 중등 기본·초등은 영상이 없습니다)</p>`;

  const absent = !!s && isAbsent(k, s, room);
  const kept = s && Log.all[k + '||' + s.id];

  return `<h2>${esc(classLabel(cls))}${daysTag(cls.key)} <small>담임 ${esc(cls.teacher)}</small> <button data-pop="range:${esc(cls.key)}">📘 시험 범위·진도</button></h2>
    <p><label>수업일 <input type="date" id="mdate" value="${view.date}"></label>
      ${dayList.slice(0, 6).map(d => `<button data-m="date" data-d="${d}" class="${d === view.date ? 'on' : ''}">${+d.slice(5, 7)}/${+d.slice(8)}${d === tdy ? ' 오늘' : ''}</button>`).join(' ')}</p>
    ${isPhone() ? '' : `<div class="lessons">${boxes}</div>`}
    <h3>학생 <small>${room.length}명</small></h3>
    ${rawAbsent(k) ? `<p class="hint">업무보고의 결석생 칸: ${esc(rawAbsent(k))}</p>` : ''}
    <div class="chips">${chips}</div>
    ${s ? `<p class="attend"><b>${esc(s.name)}</b> 이 날
      <button data-m="present" class="${isAbsent(k, s, room) ? '' : 'on'}">출석</button>
      <button data-m="absent" class="${isAbsent(k, s, room) ? 'on' : ''}">결석</button></p>` : ''}
    ${isPhone() ? `<details class="fold lessonfold"${view.lopen || lessonEmpty ? ' open' : ''}><summary>수업 진도·과제 ${lessonEmpty ? '(업무보고 전 · 여기에 바로 쓰기)' : '고치기'}</summary><div class="lessons">${boxes}</div></details>` : ''}
    ${s ? `<div class="compose">
      <div>${scoreBox(s, room)}
        ${absent ? makeupBox(s, videoBox) : ''}
        <h3>${esc(s.name)} 특이사항 <small>문자에 '안내 말씀'으로 들어갑니다</small></h3>
        <textarea id="mnote" rows="6" placeholder="이 학생에게만 들어갈 말">${esc(MSG().note[k + '||' + s.id] || '')}</textarea>${pinBox(k)}${window.MJ ? MJ.brief(s.name, k + '||' + s.id) : ''}</div>
      <div><div class="pvhead"><h3>문자 미리보기 <small>여기서 바로 고칠 수 있습니다</small></h3>${noticeCheck(s)}</div>${graphBox(s, room)}<textarea id="mpreview" rows="18">${esc(shownText(s, room))}</textarea>
        <p id="medited" class="hint"${edited(s) === undefined ? ' hidden' : ''}>직접 고친 글입니다. 위 칸을 바꿔도 반영되지 않습니다. <button data-m="auto">자동 문구로 되돌리기</button></p>
        <p class="sendbar"><button class="kakao" data-p="send">💬 카카오 발송</button> <button data-m="copy">복사만</button> <button data-m="next">다음 학생</button></p>
        ${linkLine(s.id)}
        ${kept ? `<details><summary>이 날 복사해 둔 글 (${esc(kept.at)})</summary><pre class="kept">${esc(kept.text)}</pre></details>` : ''}</div>
    </div>` : '<p class="empty">이 반에 학생이 없습니다.</p>'}
    ${bulkBox()}`;
}

/* 성적 넣기 칸: 최근 시험 3개(더 보기) 또는 직접 입력 */
function scoreBox(s, room) {
  const k = keyNow(), st = scoreState(k), exams = examChoices();
  const pick = e => `<label><input type="checkbox" data-me="${e.id}" ${chosen().includes(e.id) ? 'checked' : ''}> ${+e.date.slice(5, 7)}/${+e.date.slice(8)} ${KINDS[e.kind].label}
      <small>${esc(e.subjects.map(x => x.name + (x.range ? ' ' + x.range : '')).join(' · '))}</small>${e.date === view.date ? ' <em class="b ok">수업일 시험</em>' : ''}
      <small>· 기록 ${room.filter(x => nums(e.scores[x.id] || []).length).length}/${room.length}명</small></label>`;
  const rest = exams.slice(3);
  const body = !st.on ? '' : `<p class="tabs">${[['exam', `시험 선택${chosen().length ? ' ' + chosen().length : ''}`], ['hand', '직접 입력']].map(([v, l]) => `<button data-m="sctab" data-d="${v}" class="${st.tab === v ? 'on' : ''}">${l}</button>`).join('')}</p>
    ${st.tab === 'exam' ? (exams.slice(0, 3).map(pick).join('') || '<p class="hint">이 반에 점수를 넣은 시험이 아직 없습니다.</p>')
      + (rest.length ? `<details class="more" id="examfold"${view.examOpen ? ' open' : ''}><summary>더 보기 ${rest.length}개</summary>${rest.map(pick).join('')}</details>` : '')
    : `<label class="hand">시험 이름 <small>반 공통</small><input id="mhname" class="wide" placeholder="예: 12/2 누적모의고사" value="${esc(slot('handName')[k] || '')}"></label>
      <label class="hand">${esc(s.name)} 점수 <input id="mhscore" class="wide" placeholder="예: 기본 85점 / 심화 70점" value="${esc(slot('handScore')[k + '||' + s.id] || '')}"></label>`}`;
  return `<div class="videos scorebox"><label class="sconoff"><input type="checkbox" id="msc" ${st.on ? 'checked' : ''}> <b>성적 넣기</b></label>${body}</div>`;
}

/* 결석 보강 칸(결석생에게만) */
function makeupBox(s, videoBox) {
  const mk = makeupOf(keyNow(), s.id);
  return `<div class="videos makeup"><h3>결석 보강</h3><p class="tabs">${[['video', '영상 보강'], ['direct', '직접 보강'], ['hold', '보류']].map(([v, l]) => `<button data-m="mk" data-d="${v}" class="${mk.t === v ? 'on' : ''}">${l}</button>`).join('')}</p>
    ${mk.t === 'video' ? videoBox : mk.t === 'direct' ? `<p><label>날짜 <input type="date" id="mkd" value="${esc(mk.d)}"></label> <label>시간 <input type="time" id="mktm" value="${esc(mk.tm)}"></label></p>
      <p class="hint">${mk.d ? '복사·발송하면 출석부에도 보강 날짜가 적힙니다.' : '날짜를 고르면 문자에 들어갑니다.'}</p>` : '<p class="hint">이번 문자에는 보강 안내를 넣지 않습니다.</p>'}</div>`;
}

/* 직접 고친 글이 있으면 그 글, 없으면 자동 문구 */
const edited = s => slot('text')[keyNow() + '||' + s.id];
const shownText = (s, room) => noAnswer(edited(s) !== undefined ? edited(s) : textFor(s, room));

/* 학생·학부모 문자에는 정답(정규 빠른정답·내 빠른정답) 주소가 절대 들어가지 않게 — 미리보기·복사 때 그런 줄을 뺀다 (2026-12-12 실장 지시).
   결석 보강 영상 줄은 그대로(결석생에게만 붙음, lessonText). */
const ANSWER_LINK = /quick\.html|jq\.html|빠른\s*정답|정답\s*(링크|주소|사이트)/;
function noAnswer(text) { return String(text == null ? '' : text).split('\n').filter(l => !ANSWER_LINK.test(l)).join('\n'); }

function preview() {
  const el = $('#mpreview');
  if (el) el.value = shownText(db.students[view.mstu], membersOf(view.cls));
}

/* 글을 치는 중에 다른 선생님 내용이 들어오면: 지금 치는 칸만 두고 나머지 칸을 새 내용으로 */
function refreshMsg(at) {
  if (view.mtab === 'log' || !view.cls || !view.mstu) return;
  const k = keyNow(), id = k + '||' + view.mstu;
  /* 치는 칸의 저장값이 화면과 다르면 방금 다른 선생님이 바꾼 것(내가 치면 바로 저장값에 담긴다). 옛 글 위에 이어 쓰지 않게 바꾼다 */
  const put = (el, v) => {
    if (!el || el.value === v) return;
    el.value = v;
    if (el === at) showClash('지금 치시는 칸을 다른 선생님이 방금 고쳤습니다. 새 내용으로 바꿨으니 확인해 주세요.', true);
  };
  document.querySelectorAll('input[data-mf], textarea[data-mf]').forEach(el => put(el, lessonOf(k, el.dataset.part)[el.dataset.mf] || ''));
  document.querySelectorAll('[data-pf]').forEach(el => {
    const [scope, name] = el.dataset.pf.split(':');
    const from = scope === 's' ? ownForm(k, view.mstu) : scope === 'c' ? commonForm(k) : commonForm(k).books[+scope.slice(1)] || {};
    put(el, from[name] || '');
  });
  put($('#mnote'), MSG().note[id] || '');
  put($('#mnoteall'), MSG().note[k + '||' + ALL_SID] || '');
  put($('#mhscore'), slot('handScore')[id] || '');
  put($('#mhname'), slot('handName')[k] || '');
  if (at.id !== 'mpreview' || edited(db.students[view.mstu]) === undefined) preview();
  else put(at, edited(db.students[view.mstu]));
}

function showClash(text, notice) {
  let box = document.getElementById('clash');
  if (!box) {
    box = document.createElement('div');
    box.id = 'clash';
    box.innerHTML = '<b></b><pre></pre><button>확인</button>';
    box.querySelector('button').onclick = () => box.remove();
    document.body.appendChild(box);
  }
  box.querySelector('b').textContent = notice ? '알림' : '다른 선생님이 같은 칸에 쓴 글입니다. 내 글로 저장되니 필요하면 옮겨 적어 주세요.';
  box.querySelector('pre').textContent = text;
}

function copyText(text) {
  text = noAnswer(text);
  const old = () => {
    const t = document.createElement('textarea');
    t.value = text;
    document.body.appendChild(t);
    t.select();
    const ok = document.execCommand('copy');
    t.remove();
    return ok ? Promise.resolve() : Promise.reject();
  };
  return navigator.clipboard ? navigator.clipboard.writeText(text).catch(old) : old();
}

/* 지금 학생의 글을 복사하고 기록에 남긴다. after: 복사된 뒤 할 일(카카오 창 열기) */
function copyOne(after) {
  const k = keyNow(), id = view.mstu, s = db.students[id], cls = db.classes[view.cls], text = noAnswer($('#mpreview').value), date = view.date;
  copyText(text).then(() => {
    if (after) after();
    keepForm(id);
    const n = noticeNow();
    if (n && noticeOn(id)) slot('ntcSent')[k + '||' + id] = n.id;
    MSG().copied[k + '||' + id] = true;
    /* 결석생 문자에 영상이 붙은 채로 보냈으면 출석부에 '영상 보강'으로 남긴다(2026-12-17) */
    /* 직접 보강을 안내했으면 보강 날짜를 남긴다(이미 적어 둔 날짜는 덮지 않는다) */
    if (typeof ATT === 'function' && isAbsent(k, s, membersOf(view.cls))) {
      const ak = attKey(view.cls, date, id), old = ATT()[ak] || {}, mk = makeupOf(k, id);
      if (mk.t === 'video' && /■ 결석 보강 영상/.test(text) && !old.v) ATT()[ak] = Object.assign({}, old, { v: 1 });
      if (mk.t === 'direct' && mk.d && /■ 결석 보강 \(직접 보강\)/.test(text) && !old.d) ATT()[ak] = Object.assign({}, old, { d: mk.d });
    }
    save();
    return Log.put([{ id: k + '||' + id, date, gid: cls.gid, cls: classLabel(cls), teacher: cls.teacher, sid: id, name: s.name, text, at: stamp(), ...(window.MJ && MJ.made(k + '||' + id) ? { made: MJ.made(k + '||' + id) } : {}) }])
      .then(render, () => alert('복사는 됐지만 기록 저장에 실패했습니다.'));
  }, () => alert('복사하지 못했습니다. 미리보기 글을 끌어서 복사하세요.'));
}

document.addEventListener('click', ev => {
  const t = ev.target.closest('button[data-m]');
  if (!t) return;
  const k = keyNow(), d = t.dataset, room = view.cls ? membersOf(view.cls) : [];
  if (d.m === 'tab') view.mtab = d.d;
  else if (d.m === 'month') view.month = d.d;
  else if (d.m === 'recopy') { copyText(Log.all[d.id].text).then(() => { t.textContent = '복사됨'; }); return; }
  else if (d.m === 'date') { view.date = d.d; view.mstu = null; }
  else if (d.m === 'stu') view.mstu = d.id;
  else if (d.m === 'absent') { MSG().absent[k + '||' + view.mstu] = true; if (typeof attSet === 'function') attSet(view.cls, view.date, view.mstu, 'x'); }
  else if (d.m === 'present') { MSG().absent[k + '||' + view.mstu] = false; if (typeof attSet === 'function') attSet(view.cls, view.date, view.mstu, 'o'); }
  else if (d.m === 'sctab') slot('sc')[k] = Object.assign({}, slot('sc')[k], { on: true, tab: d.d });
  else if (d.m === 'mk') slot('mk')[k + '||' + view.mstu] = Object.assign({}, slot('mk')[k + '||' + view.mstu], { t: d.d });
  else if (d.m === 'reset') delete MSG().edit[k + '||' + d.part];
  else if (d.m === 'auto') delete slot('text')[k + '||' + view.mstu];
  else if (d.m === 'next') {
    const i = room.findIndex(s => s.id === view.mstu);
    view.mstu = room[(i + 1) % room.length].id;
  } else if (d.m === 'copy') {
    copyOne();
    return;
  }
  save();
  render();
});

document.addEventListener('input', ev => {
  const t = ev.target;
  if (t.id === 'mq') { view.mq = t.value; $('#records').innerHTML = recordList(); return; }
  if (t.dataset.mf) {
    const key = keyNow() + '||' + t.dataset.part;
    (MSG().edit[key] = MSG().edit[key] || {})[t.dataset.mf] = t.value;
  } else if (t.id === 'mnote') MSG().note[keyNow() + '||' + view.mstu] = t.value;
  else if (t.id === 'mnoteall') MSG().note[keyNow() + '||' + ALL_SID] = t.value;
  else if (t.id === 'mhscore') slot('handScore')[keyNow() + '||' + view.mstu] = t.value;
  else if (t.id === 'mhname') slot('handName')[keyNow()] = t.value;
  else if (t.id === 'mpreview') {
    slot('text')[keyNow() + '||' + view.mstu] = t.value;
    $('#medited').hidden = false;
    save();
    return;
  }
  else return;
  save();
  preview();
});

document.addEventListener('change', ev => {
  const t = ev.target;
  if (t.id === 'mdate' && t.value) { view.date = t.value; view.mstu = null; }
  else if (t.id === 'mpw') MSG().pw = t.checked;
  else if (t.id === 'mpin') togglePin(keyNow(), view.mstu, t.checked);
  else if (t.id === 'msc') slot('sc')[keyNow()] = Object.assign({}, slot('sc')[keyNow()], { on: t.checked });
  else if (t.id === 'mkd' || t.id === 'mktm') {
    const key = keyNow() + '||' + view.mstu;
    slot('mk')[key] = Object.assign({}, slot('mk')[key], { t: 'direct', [t.id === 'mkd' ? 'd' : 'tm']: t.value });
  }
  else if (t.id === 'mntc') {
    const key = keyNow() + '||' + view.mstu, n = noticeNow(), mine = edited(db.students[view.mstu]);
    slot('ntc')[key] = t.checked;
    if (n) slot('ntc')[keyNow()] = { n: n.id, on: t.checked };   // 다음 학생에게 이어짐
    /* 직접 고친 글에는 공지를 붙이거나 빼 준다 */
    if (n && mine !== undefined) {
      const body = n.text.trim(), bare = mine.split(body).join('').trim();
      slot('text')[key] = t.checked ? bare + '\n\n' + body : bare;
    }
  }
  else if (t.dataset.me) {
    const set = new Set(chosen());
    if (t.checked) set.add(t.dataset.me); else set.delete(t.dataset.me);
    (MSG().exams = MSG().exams || {})[keyNow()] = [...set];
  }
  else if (t.dataset.mv) MSG().video[keyNow() + '||' + t.dataset.mv] = t.checked;
  else if (!t.dataset.mf) return;
  save();
  /* 진도 칸을 다 고치면 영상 목록도 다시 맞춘다. 바로 다른 칸을 누를 수 있게 한 박자 늦게. */
  if (t.dataset.mf) { if (t.dataset.mf === 'progress' || t.dataset.mf === 'course') setTimeout(() => { if (!document.activeElement.dataset.mf) render(); }, 150); }
  else render();
});

render();
/* 기록을 다 읽은 뒤 한 번 더 그린다 */
Log.ready.then(() => { if (!document.body.classList.contains('previewing')) render(); },
  () => alert('문자 기록 저장소를 열지 못했습니다. 이 브라우저에서는 문자 기록이 남지 않습니다.'));

/* ---- 공지문자: 실장이 기간을 정해 켜면, 그동안 문자에 체크칸이 생긴다. 한 번 받은 학생에게는 다시 붙지 않는다.
   db.notice = { id, text, from, to, on } (실장만 저장) / msg.ntc = 체크 여부, msg.ntcSent = 보낸 기록 (키: 반||날짜||학생) ---- */
function noticeNow() { const n = db.notice; return n && n.on && (n.text || '').trim() && today() >= n.from && today() <= n.to ? n : null; }
const noticeSentKeys = (n, id) => Object.entries(MSG().ntcSent || {}).filter(([k, v]) => v === n.id && k.endsWith('||' + id)).map(([k]) => k);
function noticeOn(id) {
  const n = noticeNow();
  if (!n) return false;
  const key = keyNow() + '||' + id, own = (MSG().ntc || {})[key], carry = (MSG().ntc || {})[keyNow()];
  const sent = noticeSentKeys(n, id), fresh = !sent.length || sent.includes(key);
  /* 이 반·날짜에서 켜고 끈 것이 있으면 따른다. 다른 날 이미 받은 학생은 직접 체크해야 붙는다 */
  if (carry && carry.n === n.id) return carry.on && (fresh || own === true);
  return own !== undefined ? own : fresh;
}

function noticeCheck(s) {
  const n = noticeNow();
  if (!n) return '';
  const sent = noticeSentKeys(n, s.id)[0];
  return `<div class="ntc"><label><b>공지 넣기</b> <input type="checkbox" id="mntc" ${noticeOn(s.id) ? 'checked' : ''}></label>
    ${sent ? `<span class="hint">${+sent.split('||')[1].slice(5, 7)}/${+sent.split('||')[1].slice(8)} 보냄</span>` : ''}
    <button data-ntc="only">공지만 복사</button></div>`;
}

function noticeTop() {
  const n = noticeNow(), day = d => `${+d.slice(5, 7)}/${+d.slice(8)}`;
  if (window.ME) return n ? `<p class="banner">📢 공지문자가 있습니다 (${day(n.to)} 까지). 미리보기 옆 <b>공지 넣기</b>가 체크된 채로 나갑니다.</p>` : '';
  const kept = db.notice || {};
  const val = (k, fallback) => view['n' + k] !== undefined ? view['n' + k] : kept[k] || fallback;
  const week = new Date(Date.parse(today()) + 6 * 864e5).toISOString().slice(0, 10);
  const state = n ? `켜짐 · ${day(n.from)} ~ ${day(n.to)}` : kept.on && kept.from > today() ? `${day(kept.from)} 부터 켜집니다` : '꺼짐';
  return `<details class="fold" id="ntcfold"${view.nopen ? ' open' : ''}><summary>📢 공지문자 <small>${state}</small></summary>
    <textarea id="ntext" rows="6" placeholder="선생님들이 문자에 함께 보낼 공지 글">${esc(val('text', ''))}</textarea>
    <p><label>기간 <input type="date" id="nfrom" value="${val('from', today())}"></label> ~ <input type="date" id="nto" value="${val('to', week)}"></p>
    <p><button class="primary" data-ntc="on">${kept.on ? '고친 내용 저장' : '켜기'}</button> ${kept.on ? '<button data-ntc="off">끄기</button>' : ''}</p>
    <p class="hint">켜져 있는 동안만 선생님 문자에 체크칸이 생깁니다. 선생님이 이미 열어 둔 화면은 새로고침해야 보입니다. 누가 보냈는지는 [관리] 탭에 나옵니다.</p></details>`;
}

document.addEventListener('input', ev => {
  if (['ntext', 'nfrom', 'nto'].includes(ev.target.id)) view['n' + ev.target.id.slice(1)] = ev.target.value;
});
document.addEventListener('toggle', ev => {
  if (ev.target.id === 'ntcfold') view.nopen = ev.target.open;
  else if (ev.target.id === 'examfold') view.examOpen = ev.target.open;
}, true);
document.addEventListener('click', ev => {
  const b = ev.target.closest && ev.target.closest('[data-ntc]');
  if (!b) return;
  const act = b.dataset.ntc;
  if (act === 'only') {
    const n = noticeNow(), key = keyNow() + '||' + view.mstu;
    if (n) copyText(n.text.trim()).then(() => { slot('ntcSent')[key] = n.id; save(); render(); }, () => alert('복사하지 못했습니다.'));
    return;
  }
  if (window.ME) return;
  if (act === 'off') db.notice = { ...db.notice, on: false };
  else {
    const text = $('#ntext').value.trim(), from = $('#nfrom').value, to = $('#nto').value, old = db.notice || {};
    if (!text) return alert('공지 글을 써 주세요.');
    if (!from || !to || from > to || to < today()) return alert('기간을 확인해 주세요.');
    /* 켜 둔 글을 고치면 같은 공지로 본다(보낸 학생에게 다시 붙지 않음). 껐다가 새 글을 켜면 새 공지 */
    db.notice = { id: old.on || old.text === text ? old.id || 'n' + Date.now() : 'n' + Date.now(), text, from, to, on: true };
  }
  delete view.ntext; delete view.nfrom; delete view.nto;
  save();
  render();
});
