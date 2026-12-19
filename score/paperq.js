/* 시험지: 반별 학평·분기 범위표와 문항 분석.
   자료(시험분석.py 가 만든 성적사이트_시험지.json)는 점수 자료와 따로 두고, 이 탭을 열 때만 읽는다. */
let PQ = null, pqState = '', pqWait = null;
const PQ_KIND = { '학평': '학력평가', '분기': '분기고사' };

/* 문항 형태별: [지도 방법, 학부모께 쓸 말] */
const PQ_TIP = {
  '옳고 그름 판별': ['보기마다 근거(정의나 반례)를 한 줄씩 적게 하기', '개념의 정의를 정확히 짚는 연습'],
  '개수 세기': ['조건에 맞는 것을 빠짐없이 늘어놓고 경계값이 들어가는지 확인', '경우를 빠짐없이 세는 연습'],
  '최대·최소': ['가능한 값의 범위를 먼저 잡고 양 끝을 확인', '조건 안에서 가장 큰 값·작은 값을 찾는 연습'],
  '범위 구하기': ['수직선에 표시하고 끝값을 대입해 등호를 확인', '범위의 끝값을 정확히 판단하는 연습'],
  '상수·계수 찾기': ['조건 하나마다 식 하나를 세우게 하기', '조건을 식으로 옮기는 연습'],
  '문장제(활용)': ['무엇을 x로 둘지 먼저 쓰고, 답의 단위와 조건 확인', '문장을 읽고 식을 세우는 연습'],
  '도형·그래프': ['그림에 주어진 값을 모두 표시하고 쓸 성질 이름 적기', '그림에서 필요한 성질을 찾아 쓰는 연습'],
  '서술·설명': ['풀이 순서를 식과 이유로 나눠 쓰게 하기', '풀이 과정을 정리해 쓰는 연습'],
  '계산·기본 개념': ['틀린 줄을 직접 찾아 고치고 같은 계산 5문제', '계산 정확도를 높이는 연습']
};

/* 반 이름 → 시험지의 [계열, 과정]. 대수·미적, 단과 반은 대상이 아니다 */
function pqCourse(name) {
  const s = String(name).replace(/\[MT\]|_?\s*MT\b|\([^)]*\)|\s/g, '');
  const fam = /^FIT/.test(s) ? 'FIT' : /^(MM|BM)/.test(s) ? 'BM' : /^(GSTOP|GST)/.test(s) ? 'GSTOP' : /^G/.test(s) ? 'GS' : '';
  const m = s.match(/공수[12][상하]|[1-6]-[12]/);
  return fam && m ? [fam, m[0]] : null;
}

/* 지금 있는 반들을 과정별로 묶는다. TOP·FIT 반에 전용 시험지가 없으면 GS 것을 보여 준다 */
function pqCourses() {
  const out = {};
  Object.values(db.classes).filter(c => c.active).forEach(c => {
    const k = pqCourse(c.name);
    if (!k) return;
    const key = k.join('|');
    out[key] = out[key] || { key, fam: k[0], course: k[1], classes: [], mine: false };
    out[key].classes.push(c);
    if (window.ME && [c.teacher, ...basicTeachers(c), ...deepTeachers(db, c)].includes(window.ME)) out[key].mine = true;
  });
  /* 시험지 범위는 반 유무와 상관없이 고정이다: 시험지가 있는 과정은 반이 없어도 보여 준다 */
  (PQ ? PQ.list : []).forEach(p => {
    const key = p.fam + '|' + p.course;
    if (!out[key]) out[key] = { key, fam: p.fam, course: p.course, classes: [], mine: false };
  });
  const order = x => (/공수/.test(x.course) ? '9' + x.course.slice(2).replace('상', '0').replace('하', '1') : x.course) + x.fam;
  return Object.values(out).sort((a, b) => order(a) < order(b) ? -1 : 1);
}
function pqPapers(c) {
  const of = fam => PQ.list.filter(p => p.fam === fam && p.course === c.course);
  const own = of(c.fam);
  if (c.fam !== 'GSTOP' && !/공수/.test(c.course)) return own;
  /* 전용 시험지가 없는 과목·종류는 같은 과정의 GS 시험지 */
  const have = new Set(own.map(p => p.subj + p.kind));
  return own.concat(c.fam === 'GS' ? [] : of('GS').filter(p => !have.has(p.subj + p.kind)));
}
const pqMonths = p => p.months.length ? p.months.map(m => m + '월').join('·') : '';
const pqLabel = c => `${c.fam === 'BM' ? 'MM' : c.fam === 'GSTOP' ? 'GS' : c.fam} ${c.course}`;
const pqDays = c => c.classes.map(x => daysOf(x.key)).filter(Boolean).join('·');

/* ── 자료 읽기 ── */
const pqOnline = () => typeof FB !== 'undefined' && !!FB;
async function pqFetch() {
  if (!pqOnline()) {
    const kept = localStorage.getItem('seochoScore.papers');
    return kept ? JSON.parse(kept) : null;
  }
  const meta = (await col().doc('score_papers').get()).data();
  if (!meta) return null;
  const kept = await idb('readonly', s => s.get('papers')).catch(() => null);
  if (kept && kept.v === meta.v) return kept;
  const parts = await Promise.all(Array.from({ length: meta.n }, (_, i) => col().doc('score_papers_' + i).get()));
  const data = JSON.parse(parts.map(p => p.data().data).join(''));
  idb('readwrite', s => s.put(data, 'papers')).catch(() => {});
  return data;
}
function pqLoad() {
  if (PQ || pqWait || pqState === 'none' || pqState === 'error') return;   // 자료가 없거나 실패하면 다시 그릴 때마다 되읽지 않는다(계속 다시 그려지던 것, 2026-12-19)
  pqWait = pqFetch().then(d => { PQ = d; pqState = d ? '' : 'none'; }, () => { pqState = 'error'; setTimeout(() => { if (pqState === 'error') pqState = ''; }, 60000); })
    .finally(() => { pqWait = null; if (view.page === 'paper') render(); else pqPaint(); });
}
/* 실장: 시험지 분석 파일 올리기 */
async function pqUpload(data) {
  if (!pqOnline()) {
    try { localStorage.setItem('seochoScore.papers', JSON.stringify(data)); } catch (e) { /* 담지 못하면 이번만 본다 */ }
    return;
  }
  const parts = cutText(JSON.stringify(data));
  await Promise.all(parts.map((text, i) => col().doc('score_papers_' + i).set({ i, data: text })));
  await col().doc('score_papers').set({ n: parts.length, v: data.v, made: data.made });
  await idb('readwrite', s => s.put(data, 'papers')).catch(() => {});
}
const pqOwnerRow = () => window.ME ? '' : `<p class="hint">${PQ ? `시험지 자료 ${esc(PQ.made)} · ${PQ.list.length}종` : ''} · 새 시험지 자료 올리기 <input type="file" accept=".json" data-paperfile></p>`;
function pqEmpty() {
  pqLoad();
  if (pqState === 'none') return `<p class="empty">${window.ME ? '시험지 자료가 아직 없습니다. 실장에게 알려 주세요.' : '<b>데이터파일 \\ 성적사이트_시험지.json</b> 파일을 한 번 올려 주세요.'}</p>${pqOwnerRow()}`;
  return pqState === 'error' ? '<p class="empty">시험지 자료를 읽지 못했습니다. 새로고침해 주세요.</p>' : '<p class="empty">불러오는 중…</p>';
}

/* ── 반 화면·점수 입력·문자 화면에 붙는 '이 반 시험 범위' ── */
function pqBoxBody(c, kinds, month) {
  const k = pqCourse(c.name);
  if (!PQ || !k) return '';
  const mt = c.block === '프리미엄관';
  const papers = pqPapers({ fam: k[0], course: k[1] }).filter(p => mt || !/\(MT\)/.test(p.subj));
  if (!papers.length) return '';
  const nowMonth = month || +today().slice(5, 7);
  const lines = kinds.map(kind => {
    const mine = papers.filter(p => p.kind === kind);
    return [...new Set(mine.map(p => p.subj))].sort((a, b) => a.localeCompare(b, 'ko')).map(s => {
      const list = mine.filter(p => p.subj === s).sort((a, b) => a.ver - b.ver);
      let hit = list.filter(p => p.months.includes(nowMonth));
      if (!hit.length && !month) {
        /* 이번 달 시험지가 없으면 가장 최근에 본 것 */
        const last = p => Math.max(0, ...p.months.filter(m => m <= nowMonth));
        const top = Math.max(...list.map(last));
        hit = list.filter(p => last(p) === top);
      }
      const seen = hit.length ? hit : list;
      return seen.map(p => `<tr><th>${PQ_KIND[kind]}</th><td>${esc(s)}</td><td><b>${esc(p.range)}</b></td></tr>`).join('');
    }).join('');
  }).join('');
  if (!lines) return '';
  const all = kinds.map(kind => papers.filter(p => p.kind === kind).sort((a, b) => a.subj.localeCompare(b.subj, 'ko') || a.ver - b.ver)
    .map(p => `<tr><th>${PQ_KIND[kind]}</th><td>${esc(p.subj)}</td><td>${esc(p.range)}</td></tr>`).join('')).join('');
  return `<p class="rtitle">📘 시험 범위</p><table class="rlist">${lines}</table>
    <details><summary>다른 시험지 범위 모두 보기</summary><table class="rlist">${all}</table></details>`;
}
function rangeBox(c, kind, date) {
  if (!c || !pqCourse(c.name)) return '';
  pqLoad();
  const kinds = kind === 'hl' ? ['학평'] : kind === 'bg' ? ['분기'] : kind ? [] : ['학평', '분기'];
  if (!kinds.length) return '';
  const month = date ? +date.slice(5, 7) : 0;
  return `<div class="rbox" data-rbox="${esc([c.key, kinds.join(','), month].join('//'))}">${pqBoxBody(c, kinds, month)}</div>`;
}
function pqPaint() {
  document.querySelectorAll('[data-rbox]').forEach(box => {
    const [key, kinds, month] = box.dataset.rbox.split('//');
    if (db.classes[key]) box.innerHTML = pqBoxBody(db.classes[key], kinds.split(','), +month);
  });
}

/* ── 범위표 ── */
const PQ_FAM_COLOR = { GS: '#1968b3', FIT: '#2e8b57', BM: '#d9822b', GSTOP: '#7c3aed' };

/* 범위표: 과정(GS / FIT / MM)별로 묶고, 1-1 1-2 / 2-1 2-2 … 순서. GSTOP 은 GS 와 같은 시험지라 합친다.
   범위는 시험지마다 고정이라 요일·달·버전은 적지 않는다(버전은 속으로: 가장 새 버전). */
const PQ_FAM_NAME = { GS: 'GS', FIT: 'FIT', BM: 'MM' };
const pqCourseRank = x => /공수/.test(x) ? '9' + x.slice(2).replace('상', '0').replace('하', '1') : x;
function rangeCards(list, kind) {
  const fams = {};
  list.forEach(c => {
    const f = c.fam === 'GSTOP' ? 'GS' : c.fam;
    const m = (fams[f] = fams[f] || {});
    /* 같은 과정은 한 장: GS 반이 있으면 그 반의 시험지, 없으면 GSTOP 의 것 */
    if (!m[c.course] || (m[c.course].fam === 'GSTOP' && c.fam !== 'GSTOP')) m[c.course] = c;
  });
  const card = (c) => {
    const papers = pqPapers(c).filter(p => p.kind === kind);
    const subjects = [...new Set(papers.map(p => p.subj))].sort((a, b) => a.localeCompare(b, 'ko'));
    const body = subjects.length ? subjects.map(s => {
      const mine = papers.filter(x => x.subj === s).sort((a, b) => (a.ver || 1) - (b.ver || 1));
      const p = mine[mine.length - 1];
      const text = String(p.range || '').replace(/^\s*\d+\s*[.．]\s*/, '').replace(/\s+/g, ' ').trim();
      return `<div class="rg"><b class="sj">${esc(s)}</b><div><p><button class="plain" data-pqopen="${esc([c.key, s, kind, p.ver].join('/'))}" title="문항 보기">${esc(text)}</button></p></div></div>`;
    }).join('') : `<p class="empty">${PQ.year}년 ${PQ_KIND[kind]} 시험지가 없습니다</p>`;
    return `<div class="rcard"><h4>${esc(c.course)}</h4>${body}</div>`;
  };
  return `<div class="rfams">${['GS', 'FIT', 'BM'].filter(f => fams[f]).map(f => {
    const cards = Object.values(fams[f]).sort((a, b) => pqCourseRank(a.course) < pqCourseRank(b.course) ? -1 : 1).map(card).join('');
    return `<section class="rfam" style="--c:${PQ_FAM_COLOR[f]}"><h3>${PQ_FAM_NAME[f]}</h3><div class="rcards">${cards}</div></section>`;
  }).join('')}</div>`;
}

function viewRange() {
  if (!PQ) return pqEmpty();
  const kind = view.pk === '분기' ? '분기' : '학평';
  let list = pqCourses();
  if (window.ME && !view.pall) list = list.filter(c => c.mine).length ? list.filter(c => c.mine) : list;
  return `<p class="tabs">${Object.entries(PQ_KIND).map(([k, v]) => `<button data-pk="${k}" class="${k === kind ? 'on' : ''}">${v}</button>`).join('')}
    ${window.ME ? `<button data-pall="${view.pall ? '' : '1'}">${view.pall ? '내 반만' : '전체 반'}</button>` : ''}
    <button data-rangeprint="${kind}">한 장으로 인쇄·이미지</button></p>
    <p class="empty">${PQ.year}년 시험지에 적힌 범위입니다. GSTOP 은 GS 와 같은 시험지입니다. 범위를 누르면 문항 분석이 열립니다.</p>
    ${rangeCards(list, kind)}${pqOwnerRow()}`;
}

/* 범위표를 A4 한 장에 맞춰 미리보기(인쇄 / 이미지) */
function showRangePage(kind) {
  let list = pqCourses();
  if (window.ME && !view.pall) list = list.filter(c => c.mine).length ? list.filter(c => c.mine) : list;
  $('#print').innerHTML = `<div class="printbar"><b>시험 범위표</b> <button class="primary" data-doprint>인쇄 / PDF 저장</button> <button data-closeprint>닫기</button>
    <span>인쇄 창에서 '대상: PDF로 저장', '배경 그래픽' 켜기</span></div>
    <section class="page rep-range"><h1>${PQ.year}년 ${PQ_KIND[kind]} 시험 범위 <small>CMS 서초센터</small></h1><div class="rfit">${rangeCards(list, kind)}</div></section>`;
  document.body.classList.add('previewing');
  const page = document.querySelector('.rep-range'), fit = page.querySelector('.rfit');
  const room = page.clientHeight - fit.offsetTop - 40;
  let lo = 0.4, hi = 1.8;   // 한 장에 딱 맞는 배율을 이분법으로
  for (let i = 0; i < 9; i++) {
    const mid = (lo + hi) / 2;
    fit.style.zoom = mid;
    if (fit.getBoundingClientRect().height <= room) lo = mid; else hi = mid;
  }
  fit.style.zoom = lo;
  window.scrollTo(0, 0);
}
document.addEventListener('click', ev => {
  const b = ev.target.closest && ev.target.closest('[data-rangeprint]');
  if (b) showRangePage(b.dataset.rangeprint);
});
/* ── 문항 분석 ── */
function pqPicked() {
  const all = pqCourses().filter(c => pqPapers(c).length);
  const courses = all.filter(c => c.fam !== 'GSTOP' || !all.some(x => x.fam === 'GS' && x.course === c.course));
  const c = courses.find(x => x.key === view.pqc) || courses.find(x => x.mine) || courses[0];
  if (!c) return {};
  const papers = pqPapers(c).slice().sort((a, b) => a.subj.localeCompare(b.subj, 'ko') || (a.kind > b.kind ? -1 : 1) || a.ver - b.ver);
  const subjects = [...new Set(papers.map(p => p.subj))];
  const subj = subjects.includes(view.pqs) ? view.pqs : subjects[0];
  const every = papers.filter(p => p.subj === subj);
  const mine = ['학평', '분기'].map(k => every.filter(x => x.kind === k).sort((a, b) => a.ver - b.ver).pop()).filter(Boolean);   // 종류마다 가장 새 버전 하나
  const p = mine.find(x => x.kind === String(view.pqv || '').slice(0, 2)) || mine[mine.length - 1];
  return { courses, c, subjects, subj, mine, p };
}
const pqWrong = p => [...new Set((String(view.pqw || '').match(/\d+/g) || []).map(Number))].filter(n => n >= 1 && n <= p.q.length).sort((a, b) => a - b);

function pqAdvice(p) {
  const wrong = pqWrong(p);
  if (!wrong.length) return '<p class="empty">틀린 번호를 적으면(예: 3, 7, 15) 약한 형태와 지도 방법, 문자에 붙일 말이 나옵니다.</p>';
  const by = {};
  wrong.forEach(n => p.q[n - 1].t.forEach(t => (by[t] = by[t] || []).push(n)));
  const top = Object.entries(by).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'ko'));
  const say = `이번 ${PQ_KIND[p.kind]}(범위: ${p.range})에서는 ${top.slice(0, 2).map(([t]) => PQ_TIP[t][1]).join('과 ')}이 더 필요해 보였습니다. 틀린 ${wrong.length}문항은 다시 풀며 보완하겠습니다.`;
  return `<table class="list"><tr><th>약한 형태</th><th>틀린 번호</th><th>지도 방법</th></tr>${top.map(([t, ns]) => `<tr><td><b>${esc(t)}</b></td><td>${ns.join(', ')}</td><td>${esc(PQ_TIP[t][0])}</td></tr>`).join('')}</table>
    <p><b>문자에 붙일 말</b> <button data-pqcopy>복사</button></p><textarea class="pqsay" rows="3">${esc(say)}</textarea>`;
}
function pqList(p) {
  const wrong = new Set(pqWrong(p));
  return p.q.map(q => `<tr class="${wrong.has(q.n) ? 'now' : ''}"><td><b>${q.n}</b></td><td>${q.t.map(t => `<span class="chip">${esc(t)}</span>`).join(' ')}</td><td class="stem">${q.s ? esc(q.s) : '<span class="empty">그림·표 문항(글 없음)</span>'}</td><td>${esc(q.a)}</td></tr>`).join('');
}
function viewQ() {
  if (!PQ) return pqEmpty();
  const { courses, c, subjects, subj, mine, p } = pqPicked();
  if (!p) return `<p class="empty">시험지 자료가 있는 반이 없습니다.</p>${pqOwnerRow()}`;
  const tabs = (name, values, now, label) => `<p class="tabs">${values.map(v => `<button data-${name}="${esc(v)}" class="${v === now ? 'on' : ''}">${esc(label(v))}</button>`).join('')}</p>`;
  const count = {};
  p.q.forEach(q => q.t.forEach(t => { count[t] = (count[t] || 0) + 1; }));
  return `${tabs('pqc', courses.map(x => x.key), c.key, k => pqLabel(courses.find(x => x.key === k)))}
    ${tabs('pqs', subjects, subj, s => s)}
    ${mine.length > 1 ? tabs('pqv', mine.map(x => x.kind + x.ver), p.kind + p.ver, k => PQ_KIND[mine.find(y => y.kind + y.ver === k).kind]) : ''}
    <h3>${esc(pqLabel(c))} · ${esc(subj)} · ${PQ_KIND[p.kind]}</h3>
    <p>범위 <b>${esc(p.range)}</b> · ${p.q.length}문항</p>
    <p class="hint">${Object.entries(count).sort((a, b) => b[1] - a[1]).map(([t, n]) => `${esc(t)} ${n}`).join(' · ')}</p>
    <p><label>틀린 번호 <input id="pqwrong" class="range" inputmode="numeric" placeholder="예: 3, 7, 15" value="${esc(view.pqw || '')}"></label> <button data-pqclear>지우기</button></p>
    <div id="pqadvice">${pqAdvice(p)}</div>
    <div class="planwrap"><table class="list pq"><tr><th>번호</th><th>형태</th><th>문제</th><th>정답</th></tr><tbody id="pqlist">${pqList(p)}</tbody></table></div>
    <p class="hint">형태는 문제의 말투로 자동 분류한 것이고, 수식·그림은 글로 옮긴 요약입니다. 정확한 문제는 시험지를 보세요. 여기 적은 번호는 저장되지 않습니다.</p>${pqOwnerRow()}`;
}

document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-ps],[data-pall],[data-pqc],[data-pqs],[data-pqv],[data-pqopen],[data-pqclear],[data-pqcopy]');
  if (!b) return;
  if (b.dataset.pqcopy !== undefined) {
    const box = document.querySelector('.pqsay');
    box.select();
    navigator.clipboard.writeText(box.value).then(() => { b.textContent = '복사됨'; });
    return;
  }
  if (b.dataset.pqopen) {
    const [key, subj, kind, ver] = b.dataset.pqopen.split('/');
    Object.assign(view, { ps: 'q', pqc: key, pqs: subj, pqv: kind + ver, pqw: '' });
  } else if (b.dataset.pqclear !== undefined) view.pqw = '';
  else {
    if (b.dataset.pqc || b.dataset.pqs || b.dataset.pqv) view.pqw = '';
    Object.assign(view, b.dataset);
  }
  render();
});
document.addEventListener('input', ev => {
  if (ev.target.id !== 'pqwrong') return;
  view.pqw = ev.target.value;
  const { p } = pqPicked();
  document.getElementById('pqadvice').innerHTML = pqAdvice(p);
  document.getElementById('pqlist').innerHTML = pqList(p);
});
document.addEventListener('change', ev => {
  const input = ev.target;
  if (window.ME || !input.matches || !input.matches('[data-paperfile]') || !input.files[0]) return;
  input.files[0].text().then(async txt => {
    let d = null;
    try { d = JSON.parse(txt); } catch (e) { /* 아래에서 알림 */ }
    if (!d || d.type !== 'seochoScorePapers') { alert('시험지 분석 파일(성적사이트_시험지.json)이 아닙니다.'); return; }
    await pqUpload(d);
    PQ = d;
    pqState = '';
    render();
    alert(`시험지 ${d.list.length}종을 올렸습니다.`);
  }).catch(e => alert('올리지 못했습니다. ' + (e.code || e.message)));
});
