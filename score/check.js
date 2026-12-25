/* 관리 탭(실장·간부만, 확인만): 어제·오늘의 업무보고·성적 입력·문자를 선생님별로.
   저장하는 것 없이 지금 자료로 매번 계산한다. 하면 저절로 사라지고, 어제보다 앞의 누락은 한 것이 될 때까지 남는다. */
const CHECK_FROM = '2026-12-08';   // 이날부터 본다
const CHECK_ITEMS = [['report', '업무보고'], ['score', '성적'], ['msg', '문자']];

const plainTeacher = n => { const p = String(n).replace(/[A-Z]$/, ''); return p === '김수진' ? '김나연' : p; };
const checkShift = (date, n) => new Date(Date.parse(date + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const weekdayOf = date => '일월화수목금토'[new Date(date + 'T00:00:00Z').getUTCDay()];
const md2 = date => `${+date.slice(5, 7)}/${+date.slice(8)} (${weekdayOf(date)})`;

/* 업무보고를 쓴 사람: { 날짜: Set(선생님) }, 어느 날짜까지 모았는지 */
function reportedDays() {
  const days = {}, src = (window.REPORTED || {}).days || {};
  Object.entries(src).forEach(([d, names]) => { days[d] = new Set(names.map(plainTeacher)); });
  return { days, until: Object.keys(days).sort().pop() || '' };
}

/* 하루치: { 선생님: { report: 상태, score: [...], msg: [...] } }. 상태 ok / miss / unknown */
function checkDay(date, rep) {
  const starts = (window.ROSTER || {}).starts || {}, w = weekdayOf(date), out = {};
  const row = t => out[t] || (out[t] = { report: null, score: [], msg: [] });
  if (date <= rep.until && !(rep.days[date] || new Set()).size) return out;   // 아무도 안 쓴 날은 쉬는 날
  const classes = Object.values(db.classes).filter(c => c.active && daysOf(c.key).includes(w) && !(starts[c.key] && date < starts[c.key]));
  const wroteOn = t => Object.entries(rep.days).some(([d, s]) => weekdayOf(d) === w && s.has(t));

  const writers = new Set();
  classes.forEach(c => {
    if (c.teacher) writers.add(plainTeacher(c.teacher));
    /* 담임이 아닌 선생님은 그 요일에 업무보고를 써 온 사람만(요일마다 맡는 사람이 다른 반이 있다) */
    [...basicTeachers(c), ...deepTeachers(db, c)].map(plainTeacher).filter(wroteOn).forEach(t => writers.add(t));
  });
  writers.forEach(t => { row(t).report = (rep.days[date] || new Set()).has(t) ? 'ok' : date > rep.until ? 'unknown' : 'miss'; });

  classes.forEach(c => {
    if (!c.teacher) return;
    const members = Object.values(db.students).filter(s => s.status === '재원' && s.classes.includes(c.key));
    if (!members.length) return;
    if (typeof offDay === 'function' && offDay(date, typeof planFam === 'function' ? planFam(c) : '')) return;   // 휴강
    const k = c.key + '||' + date, t = plainTeacher(c.teacher);

    const exams = db.exams.filter(e => e.date === date && e.cls && examInClass(db, e, c.key));
    const said = (window.LESSONS || []).some(l => l.cls === c.key && l.date === date && isTest(l.course + ' ' + l.progress));
    if (exams.length || said) {
      const blankList = members.filter(s => !isAbsent(k, s, members) && !exams.some(e => nums(e.scores[s.id] || []).length || (typeof naOf === 'function' && naOf(e, s)) || isOutIn(e, s.id))), blank = blankList.length;
      row(t).score.push({ cls: classLabel(c), ck: c.key, date, ok: !!exams.length && !blank, note: exams.length ? `빈 칸 ${blank}명` : '입력 없음', names: blankList.map(s => s.name) });
    }
    if (!folded(c)) {
      const absent = members.filter(s => isAbsent(k, s, members)), targets = members.filter(s => !absent.includes(s));
      const sent = targets.filter(s => MSG().copied[k + '||' + s.id]), left = targets.filter(s => !sent.includes(s)), n = sent.length;
      row(t).msg.push({ cls: classLabel(c), ck: c.key, date, ok: msgKind(c) ? n > 0 : !left.length, n, all: targets.length, absent: absent.length,
        note: `${n}/${targets.length}명${absent.length ? ` (결석 ${absent.length}명)` : ''}`, names: msgKind(c) ? [] : left.map(s => s.name) });
    }
  });
  return out;
}

const checkMisses = r => !r ? [] : [
  ...(r.report === 'miss' ? ['업무보고'] : []),
  ...r.score.filter(x => !x.ok).map(x => `성적 ${x.cls}`),
  ...r.msg.filter(x => !x.ok).map(x => `문자 ${x.cls}`)];

function checkCell(r, isToday) {
  if (!r) return '<small class="empty">수업 없음</small>';
  const no = isToday ? '<span class="wait">아직</span>' : '<b class="miss">안 함</b>';
  return CHECK_ITEMS.map(([key, label]) => {
    let body;
    if (key === 'report') {
      body = r.report === null ? '-' : r.report === 'ok' ? '<span class="did">✓</span>' : r.report === 'unknown' ? '<span class="wait">수집 전</span>' : no;
    } else {
      const bad = r[key].filter(x => !x.ok);
      body = !r[key].length ? '-' : !bad.length ? '<span class="did">✓</span>'
        : `${no} <small>${bad.map(x => `${esc(x.cls)} ${x.note}`).join(', ')}</small>`;
    }
    return `<div class="ck"><span class="cklabel">${label}</span> ${body}</div>`;
  }).join('');
}

function viewCheck() {
  if (!canCheck()) return '';
  const ckBar = `<p class="subbar">${[['now', '현황'], ['all', '전체 성적']].map(([k, v]) => `<button data-ck="${k}" class="${(view.ck || 'now') === k ? 'on' : ''}">${v}</button>`).join('')}</p>`;
  if (view.ck === 'all') return ckBar + viewAllScores();
  const now = today(), yday = checkShift(now, -1), rep = reportedDays();
  const days = {};
  for (let d = CHECK_FROM; d <= now; d = checkShift(d, 1)) days[d] = checkDay(d, rep);
  const mineT = t => typeof scopeOf !== 'function' || scopeOf() === 'all' || Object.values(db.classes).some(c => c.active && c.teacher && plainTeacher(c.teacher) === t && inScope(c));
  const names = [...new Set(Object.values(days).flatMap(x => Object.keys(x)))].filter(t => (!teacher || t === plainTeacher(teacher)) && mineT(t));
  const olderOf = t => Object.keys(days).filter(d => d < yday).sort().reverse()
    .map(d => ({ d, list: checkMisses(days[d][t]) })).filter(x => x.list.length);
  const count = t => checkMisses((days[yday] || {})[t]).length + olderOf(t).reduce((n, x) => n + x.list.length, 0);
  names.sort((a, b) => count(b) - count(a) || a.localeCompare(b, 'ko'));

  const oneDay = x => `<div class="ck"><b>${md2(x.d)}</b> <small>${esc(x.list.join(', '))}</small></div>`;
  const oldList = old => !old.length ? '-' : old.slice(0, 3).map(oneDay).join('') + (old.length > 3 ? `<details class="fold"><summary>${old.length - 3}일 더 보기</summary>${old.slice(3).map(oneDay).join('')}</details>` : '');
  const rows = names.map(t => {
    const old = olderOf(t);
    const oldest = old.length ? Math.round((Date.parse(now) - Date.parse(old[old.length - 1].d)) / 864e5) : 0;
    return `<tr><td><b>${esc(t)}</b>${old.length ? `<br><em class="b guess">${oldest}일 전 것도 안 함</em>` : ''}</td>
      <td data-l="어제 ${md2(yday)}">${days[yday] ? checkCell(days[yday][t], false) : '<small class="empty">보기 전</small>'}</td>
      <td data-l="오늘 ${md2(now)}">${checkCell((days[now] || {})[t], true)}</td>
      <td data-l="그 전 누락">${oldList(old)}</td></tr>`;
  }).join('');

  return `${ckBar}<h2>관리 <small>확인만 · 실장·간부에게만 보임</small></h2>${typeof usageHtml === 'function' ? usageHtml() : ''}
    ${(window.REPORTED || {}).at ? '' : '<p class="hint"><b>업무보고를 아직 모으지 않았습니다.</b> 밤 루틴(평일 21:50~22:30) 뒤에 채워집니다.</p>'}
    <p class="hint">업무보고 모은 때: <b>${esc((window.REPORTED || {}).at || '없음')}</b> · 매쏠로지 가져온 때: <b>${esc(db.mfAt || '없음')}</b><br>
      문자는 이 사이트에서 [복사]·[카카오 발송]을 누른 기록 기준입니다. 성적과 문자는 담임 앞으로 셉니다.</p>
    <table class="list check board"><tr><th>선생님</th><th>어제 ${md2(yday)}</th><th>오늘 ${md2(now)}</th><th>그 전 누락 <small>${md2(CHECK_FROM)}부터</small></th></tr>
    ${rows || '<tr><td colspan="4">볼 기록이 없습니다.</td></tr>'}</table>${checkNotice()}${typeof todoDoneLog === 'function' ? todoDoneLog() : ''}`;
}

/* 공지문자가 켜져 있을 때: 담임별로 몇 명에게 보냈는지 */
function checkNotice() {
  const n = noticeNow();
  if (!n) return '';
  const sent = new Set(Object.entries(MSG().ntcSent || {}).filter(([, v]) => v === n.id).map(([k]) => k.split('||')[2]));
  const by = {};
  Object.values(db.classes).filter(c => c.active && c.teacher && !folded(c)).forEach(c => {
    const t = plainTeacher(c.teacher), set = by[t] || (by[t] = new Set());
    Object.values(db.students).filter(s => s.status === '재원' && s.classes.includes(c.key)).forEach(s => set.add(s.id));
  });
  const rows = Object.keys(by).filter(t => by[t].size && (!teacher || t === plainTeacher(teacher))).sort((a, b) => a.localeCompare(b, 'ko')).map(t => {
    const done = [...by[t]].filter(id => sent.has(id)).length, all = by[t].size;
    return `<tr><td>${esc(t)}</td><td>${done === all ? '<span class="did">✓ 모두</span>' : `<b class="${done ? 'wait' : 'miss'}">${done}/${all}명</b>`}</td></tr>`;
  }).join('');
  return `<h3>📢 공지문자 보냄 <small>${md2(n.to)} 까지</small></h3><table class="list">${rows}</table>`;
}
