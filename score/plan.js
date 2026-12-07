/* 진도계획서(선생님들이 쓰는 별도 사이트) 를 읽어 반 화면·문자 화면에 접이식으로 보여 준다. 읽기만 한다 */
const PLAN_KEEP = 'seochoScore.plan';
const PLAN_AGE = 60 * 60 * 1000;   // 한 시간 동안은 받아 둔 것을 쓴다(읽기 횟수 절약)
let planData = null, planWait = null, planError = '';
try { planData = JSON.parse(localStorage.getItem(PLAN_KEEP)); } catch (e) { /* 새로 받는다 */ }

/* 아직 끝나지 않은 분기의 계획만 받는다 */
async function planFetch() {
  const set = window.PLAN || {};
  if (!set.config || !window.firebase) throw new Error('온라인 화면에서만 보입니다.');
  const app = firebase.apps.find(a => a.name === 'plan') || firebase.initializeApp(set.config, 'plan');
  const store = app.firestore();
  const now = +today().slice(0, 4) * 12 + +today().slice(5, 7);
  const terms = (await store.collection('terms').get()).docs.filter(d => d.data().year * 12 + d.data().month >= now);
  const list = [];
  for (const t of terms) {
    (await store.collection('terms').doc(t.id).collection('classes').get()).docs.forEach(d => {
      const x = d.data();
      list.push({
        name: x.className || '', course: x.course || '', teacher: String(x.teacher || '').replace(/\s*TR\s*$/, '').trim(),
        days: (x.weekdays || []).map(n => '일월화수목금토'[n]).join(''), from: x.startDate || '', to: x.endDate || '', book: x.textbook || '',
        rows: (x.rows || []).filter(r => r.type === 'session' && !r.canceled).map(r => [r.dateIso || '', r.content || '', r.homework || ''])
      });
    });
  }
  return { at: Date.now(), list };
}

function planLoad(force) {
  if (!force && planData && Date.now() - planData.at < PLAN_AGE) return Promise.resolve();
  if (!planWait) {
    planWait = planFetch().then(d => {
      planData = d;
      planError = '';
      try { localStorage.setItem(PLAN_KEEP, JSON.stringify(d)); } catch (e) { /* 저장 공간이 없으면 그냥 쓴다 */ }
    }).catch(e => { planError = e.message || '읽지 못했습니다.'; })
      .finally(() => { planWait = null; planPaint(); });
  }
  return planWait;
}

/* '[MT]GS1-2화목', 'FIT1-2 _MT', 'FIT2-1(수금)' → 반 이름만 */
function planName(n) {
  const s = String(n).replace(/\[MT\]|_?\s*MT\b|\([^)]*\)/g, '').replace(/(\d-\d)\s+\d-\d.*$/, '$1')
    .replace(/\s|_|초/g, '').replace(/[월화수목금토]{2}$/, '');
  return s.startsWith('MM') ? s.replace(/(기본|심화|기|심)$/, '') : s;
}
const planCourse = s => String(s).replace(/\s|[()]|중|초/g, '').replace('공통수힉', '공수').replace('공통수학', '공수');

/* 우리 반 ↔ 계획: 반 이름과 관(MT)이 같고 요일이 겹치는 것 중, 선생님·요일이 가장 맞는 반 */
function planOwner(p) {
  const base = planName(p.name), mt = /MT/.test(p.name);
  let best = null, top = 0;
  Object.values(db.classes).forEach(c => {
    if (!c.active || planName(c.name) !== base || (c.block === '프리미엄관') !== mt) return;
    const days = daysOf(c.key), both = [...p.days].filter(d => days.includes(d)).length;
    if (!both) return;
    const who = [c.teacher, ...basicTeachers(c), ...deepTeachers(db, c)];
    /* 계획서 반 이름에 '(수금)'처럼 요일이 적혀 있으면 그 요일 반이 우선 */
    const hint = (String(p.name).match(/[월화수목금토]{2}/) || [])[0];
    const score = (hint && days.startsWith(hint) ? 3 : 0) + (who.includes(p.teacher) ? 2 : 0) + (c.teacher === p.teacher ? 0.5 : 0) + both / p.days.length;
    if (score > top) { top = score; best = c; }
  });
  return best;
}

const planNow = p => p.from <= today() && today() <= (p.to || '9999');
function plansOf(c) {
  const mine = (planData ? planData.list : []).filter(p => { const o = planOwner(p); return o && o.key === c.key; });
  const now = mine.filter(planNow);
  /* 복사본처럼 같은 과정·요일이 둘이면 내용이 더 많이 적힌 것 하나만 */
  const one = {}, filled = p => p.rows.filter(r => r[1]).length;
  (now.length ? now : mine).filter(p => p.course).forEach(p => {
    const key = planCourse(p.course) + [...p.days].sort().join('');
    if (!one[key] || filled(p) > filled(one[key])) one[key] = p;
  });
  return Object.values(one).sort((a, b) => a.course.localeCompare(b.course, 'ko'));
}
/* 오늘까지의 마지막 수업(없으면 첫 수업) 위치 */
const planAt = p => { let i = -1; p.rows.forEach((r, n) => { if (r[0] && r[0] <= today()) i = n; }); return Math.max(i, 0); };
const short = (t, n = 30) => { const s = String(t).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '…' : s; };

function planLine(c) {
  if (!planData) return planError ? '읽지 못함' : '불러오는 중…';
  const list = plansOf(c);
  if (!list.length) return '이 반의 계획서가 아직 없습니다';
  return list.map(p => { const r = p.rows[planAt(p)] || []; return `<b>${esc(p.course)}</b> ${r[0] ? md(r[0]) : ''} ${esc(short(r[1] || '-', 22))}`; }).join(' &nbsp;|&nbsp; ');
}

function planBody(c) {
  const link = (window.PLAN || {}).url;
  const foot = `<p class="hint">${planData ? '읽은 시각 ' + new Date(planData.at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) + ' · ' : ''}<button data-planre>다시 읽기</button>${link ? ` · <a href="${esc(link)}" target="_blank" rel="noopener">진도계획서 원본 열기</a>` : ''}</p>`;
  if (!planData) return `<p class="empty">${planError ? esc(planError) : '불러오는 중…'}</p>${foot}`;
  const done = (window.LESSONS || []).filter(l => db.classes[l.cls] && db.classes[l.cls].gid === c.gid && (l.progress || '').trim());
  const list = plansOf(c);
  const tables = list.map(p => {
    const at = planAt(p), from = Math.max(0, at - 2);
    const rows = p.rows.slice(from, at + 4).map((r, i) => {
      const real = done.filter(l => l.date === r[0]).map(l => `${esc(l.course)} ${esc(l.progress)}`).join('<br>');
      return `<tr${from + i === at ? ' class="now"' : ''}><td>${r[0] ? md(r[0]) : '-'}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td><td>${real || (r[0] > today() ? '' : '<span class="empty">보고 없음</span>')}</td></tr>`;
    }).join('');
    return `<h4>${esc(p.course)} <small>${esc(p.teacher)} 선생님 · ${esc(p.days)}${p.book ? ' · ' + esc(p.book) : ''}</small></h4>
      <div class="planwrap"><table class="list plan"><tr><th>날짜</th><th>계획</th><th>과제</th><th>실제(업무보고)</th></tr>${rows}</table></div>${planPeers(c, p)}`;
  }).join('');
  const last = done.slice().sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 3);
  const recent = last.length ? `<h4>최근 업무보고</h4><div class="planwrap"><table class="list plan">${last.map(l => `<tr><td>${md(l.date)}</td><td>${esc(l.course)}</td><td>${esc(l.progress)}</td></tr>`).join('')}</table></div>` : '';
  return (tables || '<p class="empty">진도계획서에서 이 반(이름·요일)을 찾지 못했습니다.</p>') + recent + foot;
}

/* 같은 과정을 하는 다른 반이 지금 어디쯤인지 */
function planPeers(c, p) {
  const key = planCourse(p.course);
  const others = planData.list.filter(o => o !== p && !/복사본/.test(o.name) && planNow(o) && planCourse(o.course) === key)
    .map(o => ({ o, c: planOwner(o) })).filter(x => !x.c || x.c.key !== c.key);
  if (!others.length) return '';
  return `<p class="planpeer">같은 과정(${esc(p.course)}) 다른 반</p><div class="planwrap"><table class="list plan">${others.map(({ o }) => { const r = o.rows[planAt(o)] || []; return `<tr><td>${esc(o.name)} · ${esc(o.teacher)}</td><td>${r[0] ? md(r[0]) : '-'}</td><td>${esc(r[1] || '-')}</td></tr>`; }).join('')}</table></div>`;
}

/* 화면에 넣는 접이식 칸. 처음에는 접혀 있고, 한 줄 요약만 보인다 */
function planFold(c) {
  if (!c || !(window.PLAN || {}).config) return '';
  setTimeout(() => planLoad(), 0);
  return `<details class="fold plan" data-plan="${esc(c.key)}"${view.planOpen ? ' open' : ''}><summary>📅 진도계획 비교 <small>${planLine(c)}</small></summary><div class="planbody">${view.planOpen ? planBody(c) : ''}</div></details>`;
}

/* 다 받으면 그 칸만 다시 그린다(점수를 치던 칸은 건드리지 않는다) */
function planPaint() {
  document.querySelectorAll('details[data-plan]').forEach(box => {
    const c = db.classes[box.dataset.plan];
    if (!c) return;
    box.querySelector('summary small').innerHTML = planLine(c);
    box.querySelector('.planbody').innerHTML = box.open ? planBody(c) : '';
  });
}

document.addEventListener('toggle', ev => {
  const box = ev.target;
  if (!box.dataset || box.dataset.plan === undefined) return;
  view.planOpen = box.open;
  const body = box.querySelector('.planbody');
  if (box.open && !body.innerHTML) body.innerHTML = planBody(db.classes[box.dataset.plan]);
}, true);

document.addEventListener('click', ev => {
  const b = ev.target.closest('button[data-planre]');
  if (!b) return;
  b.textContent = '읽는 중…';
  planLoad(true);
});
