/* 내신 성적 저장소: 2021년부터의 중간·기말 기록을 골라 보고 비교한다. 내신만 보여 준다(학원 시험은 섞지 않음). 2026-12-16
   자료: 온라인은 로그인 저장소의 data.naesin, 내 컴퓨터(앱\index.html)는 내신기록.js */
const NQ = { y: '', sem: '', ex: '', g: '', sch: '', by: 'sch', stu: '' };
const NEX = ['중간', '기말'];
const naRows = () => ((window.NAESIN || {}).rows || []).map(r => ({ sch: r[0], nm: r[1], g: r[2], y: r[3], sem: r[4], ex: r[5], sc: r[6] }));
function naStat(list) {
  const s = list.filter(r => r.sc != null).map(r => r.sc), n = s.length, c = f => s.filter(f).length;
  return { n, avg: n ? s.reduce((a, b) => a + b, 0) / n : null, full: c(x => x >= 100), a: c(x => x >= 90), b: c(x => x >= 80 && x < 90), c70: c(x => x >= 70 && x < 80), low: c(x => x < 70), none: list.length - n };
}
function naSelect(key, label, opts) {
  return `<label>${label} <select data-nq="${key}">${opts.map(([v, t]) => `<option value="${esc(String(v))}"${String(NQ[key]) === String(v) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
}
function naTable(groups) {
  const pct = (k, n) => n ? `${k} <small>${Math.round(k / n * 100)}%</small>` : '-';
  return `<div class="na-scroll"><table class="na-table"><thead><tr><th>구분</th><th>인원</th><th>평균</th><th></th><th>100점</th><th>90점↑</th><th>80점대</th><th>70점대</th><th>70 미만</th><th>점수 없음</th></tr></thead><tbody>${groups.map(([name, list]) => {
    const t = naStat(list);
    return `<tr><th>${esc(name)}</th><td>${t.n}</td><td><b>${t.avg == null ? '-' : t.avg.toFixed(1)}</b></td><td class="na-bar"><i style="width:${t.avg || 0}%"></i></td><td>${t.full}</td><td>${pct(t.a, t.n)}</td><td>${pct(t.b, t.n)}</td><td>${pct(t.c70, t.n)}</td><td>${pct(t.low, t.n)}</td><td>${t.none || ''}</td></tr>`;
  }).join('')}</tbody></table></div>`;
}
function viewNaesin() {
  const all = naRows();
  if (!all.length) return '<p class="hint">내신 기록 자료가 아직 없습니다.</p>';
  const uniq = f => [...new Set(all.map(f))].sort((a, b) => String(a).localeCompare(String(b), 'ko'));
  const any = ['', '전체'];
  const list = all.filter(r => (NQ.y === '' || r.y === +NQ.y) && (NQ.sem === '' || r.sem === +NQ.sem) && (NQ.ex === '' || r.ex === +NQ.ex) && (NQ.g === '' || r.g === +NQ.g) && (NQ.sch === '' || r.sch === NQ.sch));
  const inSchool = NQ.sch ? all.filter(r => r.sch === NQ.sch) : all;
  const names = [...new Set(inSchool.map(r => r.nm + '|' + r.sch))].sort((a, b) => a.localeCompare(b, 'ko'));
  if (NQ.stu && !names.includes(NQ.stu)) NQ.stu = '';
  const bar = `<div class="na-pick">${naSelect('y', '년도', [any, ...uniq(r => r.y).reverse().map(v => [v, v + '년'])])}${naSelect('sem', '학기', [any, [1, '1학기'], [2, '2학기']])}${naSelect('ex', '시험', [any, [0, '중간'], [1, '기말']])}${naSelect('g', '학년', [any, [1, '중1'], [2, '중2'], [3, '중3']])}${naSelect('sch', '학교', [any, ...uniq(r => r.sch).map(v => [v, v])])}${naSelect('by', '비교', [['sch', '학교별'], ['year', '년도별'], ['exam', '시험별(중간·기말)'], ['grade', '학년별'], ['all', '전체 합계']])}${naSelect('stu', '학생', [['', '선택 안 함'], ...names.map(v => [v, v.replace('|', ' · ')])])}<button data-nreset>처음으로</button></div>`;
  if (NQ.stu) {
    const [nm, sch] = NQ.stu.split('|');
    const mine = all.filter(r => r.nm === nm && r.sch === sch).sort((a, b) => a.y - b.y || a.sem - b.sem || a.ex - b.ex);
    const t = naStat(mine);
    return `<h2>내신 성적 · ${esc(nm)} <small>${esc(sch)}</small></h2>${bar}<p class="hint">기록 ${mine.length}번 · 평균 <b>${t.avg == null ? '-' : t.avg.toFixed(1)}</b> · 100점 ${t.full}번</p>
      <div class="na-scroll"><table class="na-table"><thead><tr><th>년도</th><th>학기</th><th>시험</th><th>학년</th><th>점수</th><th></th></tr></thead><tbody>${mine.map(r => `<tr><th>${r.y}</th><td>${r.sem}학기</td><td>${NEX[r.ex]}</td><td>중${r.g}</td><td><b>${r.sc == null ? '점수 없음' : r.sc}</b></td><td class="na-bar"><i style="width:${r.sc || 0}%"></i></td></tr>`).join('')}</tbody></table></div>`;
  }
  const key = { sch: r => r.sch, year: r => r.y + '년', exam: r => `${r.y}년 ${r.sem}학기 ${NEX[r.ex]}`, grade: r => '중' + r.g, all: () => '전체' }[NQ.by];
  const groups = {};
  list.forEach(r => (groups[key(r)] = groups[key(r)] || []).push(r));
  const order = Object.entries(groups).sort((a, b) => a[0].localeCompare(b[0], 'ko'));
  if (NQ.by === 'year' || NQ.by === 'exam') order.reverse();
  if (NQ.by !== 'all' && order.length > 1) order.unshift(['전체', list]);
  const one = NQ.y !== '' && NQ.sem !== '' && NQ.ex !== '' || NQ.sch !== '' && NQ.y !== '';
  const detail = one ? `<h3>명단 (${list.length})</h3><div class="na-scroll"><table class="na-table"><thead><tr><th>학교</th><th>이름</th><th>학년</th><th>시험</th><th>점수</th></tr></thead><tbody>${list.slice().sort((a, b) => (b.sc ?? -1) - (a.sc ?? -1)).map(r => `<tr data-nstu="${esc(r.nm + '|' + r.sch)}"><td>${esc(r.sch)}</td><td><a href="javascript:void 0">${esc(r.nm)}</a></td><td>중${r.g}</td><td>${r.y}-${r.sem} ${NEX[r.ex]}</td><td>${r.sc == null ? '점수 없음' : r.sc}</td></tr>`).join('')}</tbody></table></div>` : '<p class="hint">년도·학기·시험을 고르면(또는 년도와 학교) 아래에 학생 명단이 나옵니다. 학생 칸에서 이름을 고르면 그 학생의 전체 기록을 봅니다.</p>';
  return `<h2>내신 성적 <small>2021년~ · 자료 ${esc((window.NAESIN || {}).at || '')}</small></h2>${bar}${list.length ? naTable(order) + detail : '<p class="hint">고른 조건에는 기록이 없습니다.</p>'}`;
}
document.addEventListener('change', ev => {
  const s = ev.target.closest && ev.target.closest('select[data-nq]');
  if (!s) return;
  NQ[s.dataset.nq] = s.value;
  render();
});
document.addEventListener('click', ev => {
  const t = ev.target.closest && ev.target.closest('[data-nreset], tr[data-nstu]');
  if (!t) return;
  if ('nreset' in t.dataset) Object.assign(NQ, { y: '', sem: '', ex: '', g: '', sch: '', by: 'sch', stu: '' });
  else NQ.stu = t.dataset.nstu;
  render();
});
