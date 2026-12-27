/* 시험 일정: 월간 일정표(GS.G.FIT.MM)의 날짜를 그대로 옮긴 것. 새 일정표를 받으면 아래 목록에 줄을 더한다(추측해서 넣지 않는다).
   kind: hl 학력평가 · bg 분기고사 · clinic 학력평가 클리닉 / fam: GS · G(초등) · FIT(MM 포함) */
const EXAM_PLAN = [
  { kind: 'bg', fam: ['FIT'], from: '2026-11-16', to: '2026-11-20' },
  { kind: 'hl', fam: ['GS'], from: '2026-11-23', to: '2026-11-25' },
  { kind: 'hl', fam: ['G'], from: '2026-11-23', to: '2026-11-27' },
  { kind: 'clinic', fam: ['GS', 'G'], from: '2026-11-30', to: '2026-12-06' },
  { kind: 'bg', fam: ['GS', 'G'], from: '2026-12-14', to: '2026-12-17' },
  /* 27년 1월 월간 일정(카카오 폴더 12/27 판) */
  { kind: 'hl', fam: ['FIT'], from: '2027-01-04', to: '2027-01-08' },
  { kind: 'hl', fam: ['GS', 'G'], from: '2027-01-18', to: '2027-01-22' }
];

/* 휴강(실장이 정함): 이 날은 문자·성적 체크에서 뺀다. 학원 전체면 fam 을 비워 둔다. 2026-12-17 */
const OFF_DAYS = [
  { from: '2026-12-25', to: '2026-12-25', note: '크리스마스 휴강', fam: [] },
  { from: '2027-02-06', to: '2027-02-10', note: '설 연휴 휴무', fam: [] }
];

/* 선생님 홈에 앞뒤 일주일 알려 줄 일정(실장만 고침). fam 비움 = 모두. 월간 일정표에서 확정된 것만 넣는다. */
const EVENTS = [
  /* 12/14 회의록에서 */
  { from: '2026-12-24', to: '2026-12-24', label: '분기고사 성적 상담 마감', fam: ['GS', 'G'] },
  { from: '2026-12-28', to: '2026-12-29', label: 'GS 고등 종강', fam: ['GS'] },
  { from: '2026-12-30', to: '2027-01-01', label: 'GS 고등 개강', fam: ['GS'] },
  /* 27년 1월 월간 일정(카카오 폴더 12/27 판) */
  { from: '2026-12-28', to: '2026-12-29', label: 'GS 초·중 개강', fam: ['GS', 'G'] },
  { from: '2027-01-01', to: '2027-01-01', label: '1/1 정상수업 (2/10 대체 휴무)', fam: [] },
  { from: '2027-01-04', to: '2027-01-04', label: '누적·일일 TEST 시작', fam: [] },
  { from: '2027-01-04', to: '2027-01-04', label: '초등·내신 모의 성적표 배부', fam: ['GS', 'G'] },
  { from: '2027-01-08', to: '2027-01-08', label: '학평 성적표 업로드 (FIT·MM)', fam: ['FIT'] },
  { from: '2027-01-11', to: '2027-01-11', label: '방학특강 개강 · 개강안내문 발송', fam: [] },
  { from: '2027-01-11', to: '2027-02-05', label: '수강후기 이벤트', fam: [] },
  { from: '2027-01-13', to: '2027-01-13', label: '학력평가 (FIT · 성탄 휴강으로 밀린 반)', fam: ['FIT'] },
  { from: '2027-01-14', to: '2027-01-14', label: '학력평가 성적상담 (FIT·MM)', fam: ['FIT'] },
  { from: '2027-01-15', to: '2027-01-15', label: '학력평가 (FIT·MM · 성탄 휴강으로 밀린 반)', fam: ['FIT'] },
  { from: '2027-01-20', to: '2027-01-20', label: '학력평가 성적상담 (FIT·MM)', fam: ['FIT'] },
  { from: '2027-01-21', to: '2027-01-21', label: '특강 1차 상담 완료', fam: [] },
  { from: '2027-01-27', to: '2027-01-27', label: '메타세미나 (CMS 서초 설명회)', fam: [] },
  { from: '2027-01-27', to: '2027-01-27', label: '학력평가 클리닉 완료 (GS)', fam: ['GS'] },
  { from: '2027-01-29', to: '2027-01-29', label: '학평 성적상담 완료 (GS·G)', fam: ['GS', 'G'] },
  { from: '2027-01-29', to: '2027-01-29', label: '학력평가 클리닉 완료 (G)', fam: ['G'] },
  { from: '2027-01-29', to: '2027-01-29', label: '특강 상담·출석부 확인 · 출석부 제출', fam: [] }
];

const offDay = (date, fam) => OFF_DAYS.find(x => date >= x.from && date <= x.to && (!x.fam.length || !fam || x.fam.includes(fam))) || null;

/* 홈에 띄울 일정: 시험 기간·행사·휴강을 한 목록으로. [{from,to,label,fam}] */
function allEvents() {
  const kinds = { hl: '학력평가', bg: '분기고사', clinic: '학력평가 클리닉' };
  return [
    ...EXAM_PLAN.map(x => ({ from: x.from, to: x.to, label: kinds[x.kind] + (x.fam.length ? ' (' + x.fam.join('·') + ')' : ''), fam: x.fam })),
    ...EVENTS,
    ...OFF_DAYS.map(x => ({ from: x.from, to: x.to, label: x.note, fam: x.fam, off: true }))
  ];
}

/* 요일 반별 테스트 일정(월간 테스트 일정표 그대로, GS·초등). 열쇠 = 분기 시작 달 */
const TEST_DAYS = {
  '2026-11': {
    '월수': [['2026-11-02', '모의'], ['2026-11-04', '모의클'], ['2026-11-09', 'TEST1'], ['2026-11-11', 'TEST1'], ['2026-11-16', 'TEST2'], ['2026-11-18', 'TEST2'], ['2026-11-23', '학평'], ['2026-11-25', '클리닉'], ['2026-11-30', 'TEST3'], ['2026-12-02', 'TEST3'], ['2026-12-07', 'TEST4'], ['2026-12-09', 'TEST4'], ['2026-12-16', '분기'], ['2026-12-23', '종강'], ['2026-12-25', '휴강']],
    '월금': [['2026-11-02', '모의'], ['2026-11-06', '모의클'], ['2026-11-09', 'TEST1'], ['2026-11-13', 'TEST1'], ['2026-11-16', 'TEST2'], ['2026-11-20', 'TEST2'], ['2026-11-23', '학평'], ['2026-11-27', '클리닉'], ['2026-11-30', 'TEST3'], ['2026-12-04', 'TEST3'], ['2026-12-07', 'TEST4'], ['2026-12-11', 'TEST4'], ['2026-12-14', '분기'], ['2026-12-21', '종강'], ['2026-12-25', '휴강']],
    '초등 월수': [['2026-11-02', '모의'], ['2026-11-04', '모의클'], ['2026-11-09', 'TEST1'], ['2026-11-11', 'TEST1'], ['2026-11-16', 'TEST2'], ['2026-11-18', 'TEST2'], ['2026-11-23', '학평'], ['2026-11-25', '학평'], ['2026-11-30', 'TEST3'], ['2026-12-02', 'TEST3'], ['2026-12-07', 'TEST4'], ['2026-12-09', 'TEST4'], ['2026-12-14', '분기'], ['2026-12-16', '분기'], ['2026-12-23', '종강'], ['2026-12-25', '휴강']],
    '초등 월금': [['2026-11-02', '모의'], ['2026-11-06', '모의클'], ['2026-11-09', 'TEST1'], ['2026-11-13', 'TEST1'], ['2026-11-16', 'TEST2'], ['2026-11-20', 'TEST2'], ['2026-11-23', '학평'], ['2026-11-27', '학평'], ['2026-11-30', 'TEST3'], ['2026-12-04', 'TEST3'], ['2026-12-07', 'TEST4'], ['2026-12-11', 'TEST4'], ['2026-12-14', '분기'], ['2026-12-21', '종강'], ['2026-12-25', '휴강']],
    '화목': [['2026-11-03', '모의'], ['2026-11-05', '모의클'], ['2026-11-10', 'TEST1'], ['2026-11-12', 'TEST1'], ['2026-11-17', 'TEST2'], ['2026-11-19', 'TEST2'], ['2026-11-24', '학평'], ['2026-11-26', '클리닉'], ['2026-12-01', 'TEST3'], ['2026-12-03', 'TEST3'], ['2026-12-08', 'TEST4'], ['2026-12-10', 'TEST4'], ['2026-12-17', '분기'], ['2026-12-24', '종강'], ['2026-12-25', '휴강']],
    '수금': [['2026-11-04', '모의'], ['2026-11-06', '모의클'], ['2026-11-11', 'TEST1'], ['2026-11-13', 'TEST1'], ['2026-11-18', 'TEST2'], ['2026-11-20', 'TEST2'], ['2026-11-25', '학평'], ['2026-11-27', '클리닉'], ['2026-12-02', 'TEST3'], ['2026-12-04', 'TEST3'], ['2026-12-09', 'TEST4'], ['2026-12-11', 'TEST4'], ['2026-12-16', '분기'], ['2026-12-23', '종강'], ['2026-12-25', '휴강']]
  }
};
function testDays(c, term) {
  const fam = planFam(c), set = TEST_DAYS[term];
  if (!set || (fam !== 'GS' && fam !== 'G')) return [];
  const days = daysOf(c.key).replace(/\d부/g, '');
  return (fam === 'G' && set['초등 ' + days]) || set[days] || [];
}

const dayShift = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

/* 반이 따르는 일정. FIT3-2 는 GS 와 같은 일정(공용 폴더 성적표 기준) */
function planFam(c) {
  if (/^FIT\s*3-2/.test(c.name)) return 'GS';
  if (/^G\s*\d/.test(c.name)) return 'G';
  const p = trackOf(db, c).program;
  return p === 'fit' ? 'FIT' : p === 'gs' ? 'GS' : '';
}

const plansFor = (c, kind) => EXAM_PLAN.filter(x => x.kind === kind && x.fam.includes(planFam(c)));

/* 그 기간에서 이 반의 첫 수업 날. 수업 요일을 모르거나 겹치지 않으면 '' */
function firstClassDay(c, from, to) {
  const days = daysOf(c.key);
  for (let d = from; d <= to; d = dayShift(d, 1)) if (days.includes('일월화수목금토'[new Date(d + 'T00:00:00Z').getUTCDay()])) return d;
  return '';
}

/* 점수를 넣을 때의 기본 시험일: 지난 45일 안의 가장 최근 시험, 없으면 열흘 안에 올 시험 */
function scheduledDay(c, kind) {
  const found = plansFor(c, kind).map(x => firstClassDay(c, x.from, x.to)).filter(Boolean).sort();
  const now = today();
  const past = found.filter(d => d <= now && d >= dayShift(now, -45)).pop();
  return past || found.find(d => d > now && d <= dayShift(now, 10)) || '';
}

/* 이 학력평가 성적표에 적을 클리닉 기간과 다음 분기고사 기간 */
function planAfter(e) {
  const c = e.cls ? db.classes[e.cls] : Object.values(db.classes).find(x => e.gid && x.gid === e.gid && x.active);
  if (!c) return {};
  const next = (kind, within) => plansFor(c, kind).find(x => x.to >= e.date && x.from > e.date && x.from <= dayShift(e.date, within));
  return { clinic: next('clinic', 21), exam: next('bg', 75) };
}
