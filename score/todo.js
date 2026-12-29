/* 선생님 홈 위쪽: 알림(공지문자·일정 D-day) · 오늘/이번주 해야 할 일 · 지난 특이사항.
   선생님이 누를 것은 없다. 문자 [복사]·[카카오 발송]과 점수 저장 기록으로 저절로 ✓ 가 되고, 하면 저절로 사라진다.
   자동으로 알 수 없는 것(시험을 안 본 학생 등)만 [마침]을 누르면 그 선생님 홈에서 사라지고, 처리 기록은 관리 탭에 남는다.
   저장하는 것은 마침뿐(MSG().done, 키 = 반||날짜||종류||선생님). 2026-12-17 */
const SCORE_DAYS = 7;    // 시험 본 날부터 입력 마감(실장 2026-12-17)
const TODO_BACK = 14;    // 특이사항으로 거슬러 보는 날수
const todoFrom = () => window.TODO_FROM || '2026-12-28';   // 이날부터 센다(2026-12-27 실장님: 선생님께 공지하고 쓰기 시작 — 12-28부터)
const TYPE_LABEL = { msg: '문자', score: '성적', report: '업무보고' };

const dDay = date => {
  const n = Math.round((Date.parse(date + 'T00:00:00Z') - Date.parse(today() + 'T00:00:00Z')) / 864e5);
  return n === 0 ? 'D-day' : n > 0 ? 'D-' + n : 'D+' + (-n);
};
const doneKey = (ck, date, type, t) => [ck, date, type, t].join('||');
const doneMap = () => slot('done');
const isManager = t => typeof FULL_VIEW !== 'undefined' && FULL_VIEW.includes(t);   // 간부는 업무보고 체크를 안 띄운다
const weekStart = now => checkShift(now, -((new Date(now + 'T00:00:00Z').getUTCDay() + 6) % 7));

/* 그 선생님이 맡은 반이 따르는 일정만 앞뒤 일주일 */
function todoEvents(t) {
  const now = today(), lo = checkShift(now, -7), hi = checkShift(now, 7);
  const fams = new Set(Object.values(db.classes).filter(c => c.active && teaches(db, c, t)).map(planFam).filter(Boolean));
  return allEvents().filter(x => x.to >= lo && x.from <= hi && (!x.fam.length || [...fams].some(f => x.fam.includes(f))))
    .sort((a, b) => a.from.localeCompare(b.from));
}
const evRange = x => `${md(x.from)}${x.to !== x.from ? '~' + md(x.to) : ''}`;
function evChip(x) {
  const now = today(), inside = x.from <= now && now <= x.to, past = x.to < now;
  const tag = inside ? '진행 중' : past ? dDay(x.to) : dDay(x.from);
  return `<span class="evchip${x.off ? ' off' : ''}${inside ? ' now' : ''}${past ? ' past' : ''}"><b>${tag}</b> ${esc(x.label)} <small>${evRange(x)}</small></span>`;
}

/* 홈 위 일정은 한 줄: 오늘(진행 중) + 다음 두 날짜. 같은 날은 묶고, 나머지와 지난 일정은 접어 둔다 */
function evLine(evs, extra) {
  const now = today(), live = evs.filter(x => x.from <= now && now <= x.to), next = evs.filter(x => x.from > now), past = evs.filter(x => x.to < now);
  const days = [...new Set(next.map(x => x.from))].slice(0, 2);
  const item = (tag, list, cls, date) => `<span class="evitem ${cls}${list.some(x => x.off) ? ' off' : ''}"><b>${tag}</b> ${list.map(x => esc(x.label)).join(' · ')}${date ? ` <small>${date}</small>` : ''}</span>`;
  const main = (live.length ? item('오늘', live, 'now', '') : '') + days.map(d => item(dDay(d), next.filter(x => x.from === d), '', md(d))).join('');
  const rest = [...next.filter(x => !days.includes(x.from)), ...past.slice().reverse()];
  const more = rest.length ? `<details class="evmore"><summary>일정 ${rest.length}개 더</summary><div class="evbar">${rest.map(evChip).join('')}</div></details>` : '';
  return main || more || extra ? `<div class="evline">${extra || ''}${main}${more}</div>` : '';
}

/* 한 선생님의 최근 TODO_BACK 일: { today, pending, notes, okMsg, okScore, report } */
function todoScan(t) {
  const now = today(), rep = reportedDays(), ws = weekStart(now), done = doneMap();
  const out = { today: [], pending: [], notes: [], okMsg: 0, okScore: 0, report: null };
  for (let i = TODO_BACK; i >= 0; i--) {
    const d = checkShift(now, -i);
    if (d < CHECK_FROM || d < todoFrom()) continue;
    const r = checkDay(d, rep)[t];
    if (!r) continue;
    if (d === now) out.report = r.report;
    if (d === checkShift(now, -1) && r.report === 'miss' && !done[doneKey('-', d, 'report', t)]) {
      out.notes.push({ type: 'report', d, ck: '-', cls: '', text: '업무보고가 없습니다' });
    }
    r.msg.forEach(x => {
      const key = doneKey(x.ck, d, 'msg', t);
      if (x.ok) { if (d >= ws) out.okMsg++; if (d === now) out.today.push(Object.assign({ type: 'msg', d }, x)); return; }
      if (d === now) out.today.push(Object.assign({ type: 'msg', d }, x));
      else if (!done[key]) out.notes.push({ type: 'msg', d, ck: x.ck, cls: x.cls, text: `문자 ${x.note}`, names: x.names, key });
    });
    r.score.forEach(x => {
      const key = doneKey(x.ck, d, 'score', t), age = Math.round((Date.parse(now) - Date.parse(d)) / 864e5);
      if (x.ok) { if (d >= ws) out.okScore++; return; }
      if (done[key]) return;
      if (age === 0) return;   // 시험 본 날은 아직. 다음날부터 알린다
      if (age <= SCORE_DAYS) out.pending.push({ type: 'score', d, ck: x.ck, cls: x.cls, key, left: checkShift(d, SCORE_DAYS), names: x.names, note: x.note });
      else out.notes.push({ type: 'score', d, ck: x.ck, cls: x.cls, key, text: `성적 ${x.note}`, names: x.names });
    });
  }
  out.notes.sort((a, b) => b.d.localeCompare(a.d));
  return out;
}

const doneBtn = key => key ? `<button class="tdone" data-todone="${esc(key)}">마침</button>` : '';

function todoHtml() {
  const t = teacher ? plainTeacher(teacher) : '';
  if (!t) { const d = deskInbox(''); return d ? `<div class="todo"><section class="tcard">${d}</section></div>` : ''; }
  const now = today(), s = todoScan(t), evs = todoEvents(t), nt = typeof noticeNow === 'function' ? noticeNow() : null;
  const bar = evLine(evs, nt ? `<span class="evitem notice"><b>📢 문자 공지</b> 문자에 함께 나갑니다 <small>${md(nt.to)}까지</small></span>` : '');

  const todayRows = s.today.map(x => x.ok
    ? `<div class="trow ok"><span class="did">✓</span> 문자 <b>${esc(x.cls)}</b> <small>${esc(x.note)}</small></div>`
    : `<div class="trow"><span class="wait">아직</span> 문자 <b>${esc(x.cls)}</b> <small>${esc(x.note)}${x.names && x.names.length ? ' · 못 보낸 학생: ' + esc(x.names.join(', ')) : ''}</small></div>`).join('');
  const report = isManager(t) || s.report === null ? '' : s.report === 'ok' ? '<div class="trow ok"><span class="did">✓</span> 업무보고</div>'
    : s.report === 'unknown' ? '<div class="trow"><small>업무보고는 밤에 모아 반영됩니다</small></div>' : '<div class="trow"><span class="wait">아직</span> 업무보고</div>';

  const pend = s.pending.sort((a, b) => a.left.localeCompare(b.left)).map(x =>
    `<div class="trow"><span class="wait">입력 필요</span> 성적 <b>${esc(x.cls)}</b> <small>${md(x.d)} 시험 · 마감 ${md(x.left)}(${dDay(x.left)}) · ${esc(x.note)}${x.names.length ? ': ' + esc(x.names.join(', ')) : ''}</small> ${doneBtn(x.key)}</div>`).join('');

  const noteRows = s.notes.map(x => `<div class="trow note"><b>${md2(x.d)}</b> ${x.cls ? esc(x.cls) + ' ' : ''}${esc(x.text)}${x.names && x.names.length ? ' <small>' + esc(x.names.join(', ')) + '</small>' : ''} ${doneBtn(x.key || doneKey(x.ck, x.d, x.type, t))}</div>`);
  const notes = noteRows.slice(0, 3).join('') + (noteRows.length > 3 ? `<details class="fold"><summary>${noteRows.length - 3}건 더 보기</summary>${noteRows.slice(3).join('')}</details>` : '');

  const week = `<div class="tweek"><span>이번주 문자 <b>${s.okMsg}</b>회 완료</span><span>성적 입력 <b>${s.okScore}</b>건 완료</span></div>`;
  return `<div class="todo">
    ${bar}
    <div class="tgrid">
      <section class="tcard"><h3>오늘 할 일 <small>${md2(now)}</small> <button class="primary tbig" data-page="msg">💬 문자 보내기</button></h3>
        ${todayRows || '<p class="empty">오늘 수업 반이 없거나 휴강입니다.</p>'}${report}${pend ? `<h4>성적 입력</h4>${pend}` : ''}${week}</section>
      <section class="tcard">${deskInbox(t)}<h3>특이사항 <small>빠진 것만 · 하면 저절로 사라집니다</small></h3>
        ${notes || '<p class="empty">지난 2주 동안 빠진 것이 없습니다.</p>'}</section>
    </div></div>`;
}

/* [마침] */
document.addEventListener('click', ev => {
  const b = ev.target.closest && ev.target.closest('[data-todone]');
  if (!b) return;
  doneMap()[b.dataset.todone] = { by: window.ME || '실장', at: new Date().toISOString() };
  save();
  render();
});

/* 관리 탭용 처리 기록: 누가 언제 무엇을 [마침] 했는지 */
function todoDoneLog() {
  const rows = Object.entries(doneMap()).map(([k, v]) => { const [ck, d, type, t] = k.split('||'); return { k, ck, d, type, t, v: v || {} }; })
    .filter(x => !teacher || x.t === plainTeacher(teacher)).sort((a, b) => String(b.v.at || '').localeCompare(String(a.v.at || ''))).slice(0, 60);
  if (!rows.length) return '';
  return `<h3>[마침] 처리 기록 <small>선생님이 직접 끈 특이사항 · 최근 ${rows.length}건</small></h3><table class="list">
    <tr><th>선생님</th><th>항목</th><th>날짜</th><th>반</th><th>처리한 때</th></tr>
    ${rows.map(x => { const c = db.classes[x.ck]; return `<tr><td>${esc(x.t)}</td><td>${TYPE_LABEL[x.type] || esc(x.type)}</td><td>${md2(x.d)}</td><td>${c ? esc(classLabel(c)) : '-'}</td><td><small>${esc(String(x.v.at || '').replace('T', ' ').slice(0, 16))}</small></td></tr>`; }).join('')}</table>`;
}
