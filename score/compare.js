/* 합산 석차(학력평가·분기고사만): 자기 반만 / 이번 분기 겹치는 반 체크 / 이전 분기들과 비교(같은 시험지). 2026-12-17
   기본은 '자기 반만 보기'. '같은 시험지 반 선택해서 보기'를 고르면 같은 분기·같은 종류·같은 기본범위의 다른 반 시험이 후보로 뜨고,
   체크한 반을 합쳐 합산 석차를 낸다. 다른 반 학생은 이름·점수만. (이례적인 반은 후보에 없어도 아래 [다른 시험 더 찾기]로 얹는다) */
const CMP_KINDS = ['hl', 'bg'];

/* 시험지 버전(V1·V2·V3): 시험에 직접 적은 값(e.ver)이 먼저, 없으면 같은 해·달 성적표 자료(PAPERS)에서 읽는다 */
function examVer(e) {
  if (e.ver) return { ver: e.ver, auto: false };
  const c = db.classes[e.cls], m = c && c.name.replace(/^GST(?!OP)/, 'GSTOP').match(/^(GSTOP|GS|G|FIT|MM|BM)/);
  if (!m || (e.kind !== 'hl' && e.kind !== 'bg')) return { ver: 0, auto: true };
  const fam = PFAM[m[1]], kind = e.kind === 'hl' ? '학평' : '분기', y = yearOf(e), mo = monthOf(e), flat = x => String(x).replace(/\s/g, '');
  const by = {};
  e.subjects.forEach(sub => {
    [flat([sub.range || '', sub.name].join(' ')), flat(sub.range || '')].some(level => {
      const rows = (window.PAPERS || []).filter(p => PFAM[p.fam] === fam && p.kind === kind && flat(p.level) === level && p.year === y && p.month === mo && p.ver);
      rows.forEach(p => { by[p.ver] = (by[p.ver] || 0) + p.n; });
      return rows.length;
    });
  });
  const top = Object.keys(by).sort((a, b) => by[b] - by[a])[0];
  return { ver: top ? +top : 0, auto: true };
}
const verRow = e => (e.kind !== 'hl' && e.kind !== 'bg') ? '' : `<p class="verrow"><b>시험지 버전</b> ${[1, 2, 3].map(v => `<button data-cmpver="${v}" class="${examVer(e).ver === v ? 'on' : ''}">V${v}</button>`).join(' ')}
  <small>${examVer(e).ver ? (examVer(e).auto ? 'V' + examVer(e).ver + ' 로 읽음(맞으면 그대로, 다르면 눌러 고치세요)' : '선택됨') : '이 시험지가 몇 버전인지 눌러 주세요'}</small></p>`;
const verTag = e => { const v = examVer(e); return v.ver ? 'V' + v.ver : ''; };

/* 역대평균·대치평균: 성적표 파일에서 모은 시험지 평균(window.PAPERS, 서초+대치, 2024년부터)에서 과정·레벨이 같은 것만 모은다.
   과정이 다른 시험은 절대 섞지 않는다. 버전을 알면 같은 버전만, 모르면 전 버전.
   대치평균은 이 시험과 같은 해·달에 본 대치 성적만(없으면 비움) */
function paperAvg(e, c, daechi) {
  if (!e || !c || (e.kind !== 'hl' && e.kind !== 'bg')) return null;
  const m = c.name.replace(/^GST(?!OP)/, 'GSTOP').match(/^(GSTOP|GS|G|FIT|MM|BM)/), fam = m && PFAM[m[1]];
  const kind = e.kind === 'hl' ? '학평' : '분기', ver = examVer(e).ver, flat = x => String(x).replace(/\s/g, '');
  const all = window.PAPERS || [];
  const per = e.subjects.map(x => {
    for (const level of [flat([x.range || '', x.name].join(' ')), flat(x.range || '')]) {
      let rows = all.filter(p => (!fam || PFAM[p.fam] === fam) && p.kind === kind && flat(p.level) === level);
      if (daechi) rows = rows.filter(p => p.campus === '대치' && p.year === yearOf(e) && p.month === monthOf(e));
      if (ver) rows = rows.filter(p => p.ver === ver);
      const n = rows.reduce((a, r) => a + r.n, 0);
      if (n) return { avg: rows.reduce((a, r) => a + r.sum, 0) / n, n };
    }
    return null;
  }).filter(Boolean);
  return per.length ? { avg: mean(per.map(x => x.avg)), n: Math.max(...per.map(x => x.n)) } : null;
}

/* 이전 분기 비교의 버전 거르기: same(이 시험과 같은 버전, 기본) · 0(전체) · 1·2·3(그 버전만) */
const verOk = (e, x) => {
  const f = cmpState().verFilter;
  if (f === 0) return true;
  if (f === 1 || f === 2 || f === 3) return examVer(x).ver === f;
  return !examVer(e).ver || examVer(x).ver === examVer(e).ver;
};
function sameExams(e, loose, past) {
  const months = e.months || 2, key = termInfo(e.date, months).key, course = courseOf([e]);
  const lab = x => { const c = db.classes[x.cls]; return c ? classLabel(c) : x.cls; };
  return db.exams.filter(x => x.id !== e.id && x.cls && x.kind === e.kind && scored(x)
    && (past ? x.date < e.date && termInfo(x.date, x.months || months).key !== key : termInfo(x.date, x.months || months).key === key)
    && (loose || !course || courseOf([x]) === course)
    && (!past || verOk(e, x)))
    .sort((a, b) => past ? (a.date < b.date ? 1 : -1) : lab(a).localeCompare(lab(b), 'ko', { numeric: true }));
}
const cmpState = () => view.cmp = view.cmp || { mode: 'self', picks: {}, loose: false, verFilter: 'same' };

function compareTable(e, picked) {
  const rows = [];
  [e, ...picked].forEach(x => {
    const st = stats(x), c = db.classes[x.cls];
    cardMembers(x, x.cls).forEach(s => { const m = st.of(s.id); if (m.has && m.value != null) rows.push({ id: s.id, name: s.name, cls: (c ? classLabel(c) : '') + (x.id === e.id || termInfo(x.date, x.months || 2).key === termInfo(e.date, e.months || 2).key ? '' : ' (' + x.date.slice(0, 7) + ')'), value: m.value, mine: x.id === e.id }); });
  });
  const all = rows.map(r => r.value);
  rows.sort((a, b) => b.value - a.value);
  const avg = mean(all);
  return `<p class="asm">${[e, ...picked].length}개 반 · ${rows.length}명 · 합산 평균 <b>${f1(avg)}</b></p>
    <table class="list cmptable"><tr><th>합산 석차</th><th>이름</th><th>반</th><th>점수</th></tr>
    ${rows.map(r => `<tr class="${r.mine ? 'mine' : ''}"><td>${rankIn(r.value, all)}/${rows.length}</td><td>${esc(r.name)}</td><td>${esc(r.cls)}</td><td><b>${f1(r.value)}</b></td></tr>`).join('')}</table>`;
}

function compareHtml(e, c) {
  if (!CMP_KINDS.includes(e.kind)) return '';
  const st = cmpState(), mode = st.mode, past = mode === 'past';
  const cands = mode === 'self' ? [] : sameExams(e, st.loose, past);
  const picked = cands.filter(x => st.picks[x.id]);
  const list = cands.map(x => { const cc = db.classes[x.cls]; return `<label class="cmppick"><input type="checkbox" data-cmppick="${esc(x.id)}" ${st.picks[x.id] ? 'checked' : ''}> ${esc(cc ? classLabel(cc) : x.cls)} <small>${verTag(x) ? verTag(x) + ' · ' : ''}${x.date} · ${(cardMembers(x, x.cls).filter(s => stats(x).of(s.id).has)).length}명</small></label>`; }).join('');
  const radio = (k, v) => `<label><input type="radio" name="cmpmode" data-cmpmode="${k}" ${mode === k ? 'checked' : ''}> ${v}</label>`;
  return `<div class="cmpbox"><h3>합산 석차 <small>같은 시험지 · 학력평가·분기고사</small></h3>
    ${verRow(e)}
    <p>${radio('self', '자기 반만 보기')} ${radio('pick', '이번 분기 겹치는 반 체크')} ${radio('past', '이전 분기들과 비교')}</p>
    ${mode !== 'self' ? `<div class="cmplist">${list || '<small class="empty">' + (past ? '이전 분기에 같은 시험지를 본 기록이 없습니다.' : '같은 시험지를 본 다른 반이 아직 없습니다.') + '</small>'}</div>
      ${past ? `<p class="verrow">보기: ${[['same', '같은 버전'], [0, '전체'], [1, 'V1'], [2, 'V2'], [3, 'V3']].map(([k, v]) => `<button data-cmpvf="${k}" class="${st.verFilter === k ? 'on' : ''}">${v}</button>`).join(' ')} <small>시험지 버전을 누르면 그 버전의 이전 시험만 후보로 뜹니다</small></p>` : ''}
      <p><label><input type="checkbox" data-cmploose ${st.loose ? 'checked' : ''}> 다른 시험 더 찾기 <small>(종류가 같으면 범위가 달라도 후보에 넣기)</small></label></p>
      ${picked.length ? compareTable(e, picked) : '<small class="empty">비교할 반을 체크하세요.</small>'}` : ''}</div>`;
}

document.addEventListener('change', ev => {
  const t = ev.target;
  if (!t.matches || !t.matches('[data-cmpmode],[data-cmppick],[data-cmploose]')) return;
  const st = cmpState();
  if (t.matches('[data-cmpmode]')) { st.mode = t.dataset.cmpmode; st.picks = {}; }
  else if (t.matches('[data-cmppick]')) st.picks[t.dataset.cmppick] = t.checked;
  else st.loose = t.checked;
  render();
});

document.addEventListener('click', ev => {
  const t = ev.target.closest && ev.target.closest('[data-cmpver],[data-cmpvf]');
  if (!t) return;
  if (t.dataset.cmpvf !== undefined) { const st = cmpState(), k = t.dataset.cmpvf; st.verFilter = k === 'same' ? 'same' : +k; st.picks = {}; render(); return; }
  const e = db.exams.find(x => x.id === (view.exam || view.cardExam));
  if (!e) return;
  const v = +t.dataset.cmpver;
  if (v) e.ver = v; else delete e.ver;
  save(); render();
});
