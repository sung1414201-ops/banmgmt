/* 합산 석차(학력평가·분기고사만): 같은 시험지를 본 다른 반과 점수·석차를 함께 본다. 2026-12-17
   기본은 '자기 반만 보기'. '같은 시험지 반 선택해서 보기'를 고르면 같은 분기·같은 종류·같은 기본범위의 다른 반 시험이 후보로 뜨고,
   체크한 반을 합쳐 합산 석차를 낸다. 다른 반 학생은 이름·점수만. (이례적인 반은 후보에 없어도 아래 [다른 시험 더 찾기]로 얹는다) */
const CMP_KINDS = ['hl', 'bg'];

function sameExams(e, loose) {
  const months = e.months || 2, key = termInfo(e.date, months).key, course = courseOf([e]);
  return db.exams.filter(x => x.id !== e.id && x.cls && x.kind === e.kind && scored(x)
    && termInfo(x.date, x.months || months).key === key && (loose || !course || courseOf([x]) === course))
    .sort((a, b) => classLabel(db.classes[a.cls] || { name: a.cls }).localeCompare(classLabel(db.classes[b.cls] || { name: b.cls }), 'ko', { numeric: true }));
}
const cmpState = () => view.cmp = view.cmp || { mode: 'self', picks: {}, loose: false };

function compareTable(e, picked) {
  const rows = [];
  [e, ...picked].forEach(x => {
    const st = stats(x), c = db.classes[x.cls];
    cardMembers(x, x.cls).forEach(s => { const m = st.of(s.id); if (m.has && m.value != null) rows.push({ id: s.id, name: s.name, cls: c ? classLabel(c) : '', value: m.value, mine: x.id === e.id }); });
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
  const st = cmpState(), cands = sameExams(e, st.loose), mode = st.mode;
  const picked = cands.filter(x => st.picks[x.id]);
  const list = cands.map(x => { const cc = db.classes[x.cls]; return `<label class="cmppick"><input type="checkbox" data-cmppick="${esc(x.id)}" ${st.picks[x.id] ? 'checked' : ''}> ${esc(cc ? classLabel(cc) : x.cls)} <small>${x.date} · ${scored(x)}명</small></label>`; }).join('');
  return `<div class="cmpbox"><h3>합산 석차 <small>같은 시험지를 본 반끼리 · 학력평가·분기고사</small></h3>
    <p><label><input type="radio" name="cmpmode" data-cmpmode="self" ${mode === 'self' ? 'checked' : ''}> 자기 반만 보기</label>
       <label><input type="radio" name="cmpmode" data-cmpmode="pick" ${mode === 'pick' ? 'checked' : ''}> 같은 시험지 반 선택해서 보기</label></p>
    ${mode === 'pick' ? `<div class="cmplist">${list || '<small class="empty">같은 시험지를 본 다른 반이 아직 없습니다.</small>'}</div>
      <p><label><input type="checkbox" data-cmploose ${st.loose ? 'checked' : ''}> 다른 시험 더 찾기 <small>(같은 분기·같은 종류면 범위가 달라도 후보에 넣기)</small></label></p>
      ${picked.length ? compareTable(e, picked) : '<small class="empty">비교할 반을 체크하세요.</small>'}` : ''}</div>`;
}

document.addEventListener('change', ev => {
  const t = ev.target;
  if (!t.matches || !t.matches('[data-cmpmode],[data-cmppick],[data-cmploose]')) return;
  const st = cmpState();
  if (t.matches('[data-cmpmode]')) st.mode = t.dataset.cmpmode;
  else if (t.matches('[data-cmppick]')) st.picks[t.dataset.cmppick] = t.checked;
  else st.loose = t.checked;
  render();
});
