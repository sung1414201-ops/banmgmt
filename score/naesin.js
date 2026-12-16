/* 내신 성적 저장소: 2021년부터의 중간·기말 기록을 골라 보고 비교한다. 내신만 보여 준다(학원 시험은 섞지 않음). 2026-12-16
   자료: 온라인은 로그인 저장소의 data.naesin, 내 컴퓨터(앱\index.html)는 내신기록.js */
const NQ = { y: '', sem: '', ex: '', g: '', sch: '', by: 'sch', stu: '' };
const NEX = ['중간', '기말'];
const naKey = r => [r.sch, r.nm, r.y, r.sem, r.ex].join('|');
function naRows() {
  const map = new Map();
  ((window.NAESIN || {}).rows || []).forEach(r => { const o = { sch: r[0], nm: r[1], g: r[2], y: r[3], sem: r[4], ex: r[5], sc: r[6] }; map.set(naKey(o), o); });
  Object.entries(db.naesin || {}).forEach(([k, v]) => {
    if (!v) { map.delete(k); return; }
    const [sch, nm, y, sem, ex] = k.split('|');
    map.set(k, { sch, nm, g: v[0], y: +y, sem: +sem, ex: +ex, sc: v[1], mine: true });
  });
  return [...map.values()];
}
/* 출생년 추측: 중1이 된 해 - 13. 같은 이름이 여럿이면 뒤에 'OO년생'(같은 해면 A·B)을 붙인다 */
const naBirth = (all, nm, sch) => { const m = all.filter(r => r.nm === nm && r.sch === sch).sort((a, b) => b.y - a.y || b.sem - a.sem)[0]; return m ? m.y - 12 - m.g : null; };
function naLabels(all) {
  const by = {};
  all.forEach(r => (by[r.nm] = by[r.nm] || new Set()).add(r.sch));
  const out = {};
  Object.entries(by).forEach(([nm, set]) => {
    const list = [...set].sort().map(sch => ({ sch, b: naBirth(all, nm, sch) }));
    list.forEach(x => {
      let l = nm;
      if (list.length > 1) {
        const same = list.filter(y => y.b === x.b);
        l = `${nm}${same.length > 1 ? ' ' + 'ABCDEF'[same.indexOf(x)] : ''} (${String(x.b).slice(2)}년생)`;
      }
      out[nm + '|' + x.sch] = l;
    });
  });
  return out;
}
/* 지금 날짜로 어느 시험인지 추측: 3~5월 1학기 중간, 6~8월 1학기 기말, 9~10월 2학기 중간, 11~2월 2학기 기말(1·2월은 지난해) */
function naNow(d = new Date()) {
  const m = d.getMonth() + 1, y = d.getFullYear();
  if (m >= 3 && m <= 5) return { y, sem: 1, ex: 0 };
  if (m >= 6 && m <= 8) return { y, sem: 1, ex: 1 };
  if (m === 9 || m === 10) return { y, sem: 2, ex: 0 };
  return { y: m <= 2 ? y - 1 : y, sem: 2, ex: 1 };
}
const NIN = { open: false, ...naNow(), msg: '', nm: '', sch: '', g: '' };
const naOwner = () => !window.ME;
const NPEND = 'seochoScore.naPending';
const naPend = () => { try { return JSON.parse(localStorage.getItem(NPEND) || '{}'); } catch (e) { return {}; } };
function naPut(key, value) {   // value: [학년, 점수] 또는 null(지움)
  const n = db.naesin = db.naesin || {};
  if (value) n[key] = value; else delete n[key];
  if (window.firebase) localStorage.setItem(NPEND, JSON.stringify(Object.assign(naPend(), { [key]: value })));
  save();
}
/* 서버에 올라간 것은 대기 목록에서 뺀다 */
window.naSaved = text => {
  const p = naPend();
  let sent = {};
  try { sent = (JSON.parse(text).db || {}).naesin || {}; } catch (e) { return; }
  Object.keys(p).forEach(k => { if (JSON.stringify(sent[k] || null) === JSON.stringify(p[k])) delete p[k]; });
  localStorage.setItem(NPEND, JSON.stringify(p));
};
/* 로그인해 자료를 받은 뒤: 못 올라간 입력이 있으면 다시 넣는다 */
window.naRestore = () => {
  if (window.ME) return;
  const p = naPend(), now = db.naesin || {};
  const lost = Object.keys(p).filter(k => JSON.stringify(now[k] || null) !== JSON.stringify(p[k]));
  if (!lost.length) return localStorage.removeItem(NPEND);
  lost.forEach(k => naPut(k, p[k]));
  alert(`저장되지 못했던 내신 점수 ${lost.length}건을 다시 넣었습니다. '내신 성적'에서 확인해 주세요.`);
};
function naCsv(list) {
  const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const body = [['학교', '이름', '학년', '년도', '학기', '시험', '점수'], ...list.slice().sort((a, b) => a.y - b.y || a.sem - b.sem || a.ex - b.ex || a.sch.localeCompare(b.sch, 'ko') || a.nm.localeCompare(b.nm, 'ko')).map(r => [r.sch, r.nm, r.g, r.y, r.sem, NEX[r.ex], r.sc])].map(r => r.map(q).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + body], { type: 'text/csv;charset=utf-8' }));
  a.download = `내신기록_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function naForm(all, labels) {
  if (!naOwner()) return '';
  if (!NIN.open) return '<p><button class="primary" data-nin>✏️ 점수 직접 입력</button></p>';
  const here = all.filter(r => r.y === NIN.y && r.sem === NIN.sem && r.ex === NIN.ex);
  const done = new Set(here.filter(r => r.sc != null).map(r => r.nm + '|' + r.sch));
  const left = [...new Set(all.filter(r => r.y === NIN.y && r.g).map(r => r.nm + '|' + r.sch))].filter(k => !done.has(k)).sort((a, b) => a.localeCompare(b, 'ko'));
  const opt = (v, t, cur) => `<option value="${v}"${v === cur ? ' selected' : ''}>${t}</option>`;
  const schools = [...new Set(all.map(r => r.sch))].sort((a, b) => a.localeCompare(b, 'ko'));
  const mine = here.filter(r => r.mine);
  return `<div class="na-input"><p><b>${NIN.y}년 ${NIN.sem}학기 ${NEX[NIN.ex]}</b> 점수 입력
      <small>(날짜로 추측 · 다르면 바꾸세요</small> <select data-nx="y">${[0, 1].map(i => naNow().y - i).map(v => opt(v, v + '년', NIN.y)).join('')}</select><select data-nx="sem">${opt(1, '1학기', NIN.sem)}${opt(2, '2학기', NIN.sem)}</select><select data-nx="ex">${opt(0, '중간', NIN.ex)}${opt(1, '기말', NIN.ex)}</select><small>)</small></p>
    <form id="naform" class="na-pick"><input id="nanm" list="nanames" placeholder="이름" value="${esc(NIN.nm)}" required autocomplete="off"><datalist id="nanames">${[...new Set(all.map(r => r.nm))].map(n => `<option value="${esc(n)}">`).join('')}</datalist>
      <input id="nasch" list="naschools" placeholder="학교" value="${esc(NIN.sch)}" required autocomplete="off"><datalist id="naschools">${schools.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
      <input id="nasc" inputmode="decimal" placeholder="점수" size="6" required autocomplete="off">
      <select id="nag" title="처음 입력하는 학생만">${opt('', '학년 자동', NIN.g)}${[1, 2, 3].map(v => opt(String(v), '중' + v, NIN.g)).join('')}</select>
      <button class="primary">저장</button><button type="button" data-nin>닫기</button></form>
    <p class="hint">${esc(NIN.msg)}</p>
    ${mine.length ? `<p class="hint">이번에 직접 넣은 것: ${mine.map(r => `<button data-ndel="${esc(naKey(r))}">${esc(r.sch)} ${esc(r.nm)} ${r.sc} ✕</button>`).join(' ')}</p>` : ''}
    ${left.length ? `<details><summary>올해 기록이 있는데 이번 시험이 비어 있는 학생 ${left.length}명</summary><p>${left.map(k => { const [n, c] = k.split('|'); return `<button data-nfill="${esc(k)}">${esc(c)} ${esc(labels[k] || n)}</button>`; }).join(' ')}</p></details>` : ''}</div>`;
}
function naSave(nm, sch, raw, g) {
  const sc = Number(raw);
  if (!nm || !sch || raw === '' || !(sc >= 0 && sc <= 100)) { NIN.msg = '점수는 0~100 숫자로 넣어 주세요.'; return false; }
  if (!sch.endsWith('중')) sch += '중';
  const all = naRows();
  const twins = [...new Set(all.filter(r => r.sch === sch && r.nm.startsWith(nm + '(')).map(r => r.nm))];
  if (twins.length) { NIN.msg = `${sch}에 ${nm} 학생이 여럿입니다. ${twins.join(' 또는 ')} 처럼 골라 넣어 주세요. 새 학생이면 ${nm}(13년생) 처럼 적어 주세요.`; return false; }
  const past = all.filter(r => r.nm === nm && r.sch === sch).sort((a, b) => b.y - a.y || b.sem - a.sem)[0];
  const grade = +g || (past ? Math.min(3, Math.max(1, past.g + (NIN.y - past.y))) : 0);
  if (!grade) { NIN.msg = `처음 입력하는 학생입니다. 학년을 골라 주세요. (${sch} ${nm})`; return false; }
  const k = [sch, nm, NIN.y, NIN.sem, NIN.ex].join('|');
  const old = all.find(r => naKey(r) === k);
  if (old && old.sc != null && old.sc !== sc && !confirm(`${sch} ${nm} 은(는) 이미 ${old.sc}점이 있습니다. ${sc}점으로 바꿀까요?\n(다른 학생이면 [취소] 하고 이름 뒤에 B 를 붙여 주세요)`)) return false;
  naPut(k, [grade, sc]);
  NIN.msg = `저장: ${sch} ${nm} (중${grade}) ${sc}점`;
  return true;
}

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
  const labels = naLabels(all), lab = k => labels[k] || k.split('|')[0];
  const uniq = f => [...new Set(all.map(f))].sort((a, b) => String(a).localeCompare(String(b), 'ko'));
  const any = ['', '전체'];
  const list = all.filter(r => (NQ.y === '' || r.y === +NQ.y) && (NQ.sem === '' || r.sem === +NQ.sem) && (NQ.ex === '' || r.ex === +NQ.ex) && (NQ.g === '' || r.g === +NQ.g) && (NQ.sch === '' || r.sch === NQ.sch));
  const inSchool = NQ.sch ? all.filter(r => r.sch === NQ.sch) : all;
  const names = [...new Set(inSchool.map(r => r.nm + '|' + r.sch))].sort((a, b) => a.localeCompare(b, 'ko'));
  if (NQ.stu && !names.includes(NQ.stu)) NQ.stu = '';
  const bar = `<div class="na-pick">${naSelect('y', '년도', [any, ...uniq(r => r.y).reverse().map(v => [v, v + '년'])])}${naSelect('sem', '학기', [any, [1, '1학기'], [2, '2학기']])}${naSelect('ex', '시험', [any, [0, '중간'], [1, '기말']])}${naSelect('g', '학년', [any, [1, '중1'], [2, '중2'], [3, '중3']])}${naSelect('sch', '학교', [any, ...uniq(r => r.sch).map(v => [v, v])])}${naSelect('by', '비교', [['sch', '학교별'], ['year', '년도별'], ['exam', '시험별(중간·기말)'], ['grade', '학년별'], ['all', '전체 합계']])}${naSelect('stu', '학생', [['', '선택 안 함'], ...names.map(v => [v, lab(v) + ' · ' + v.split('|')[1]])])}<button data-nreset>처음으로</button>${naOwner() ? '<button data-ncsv>⬇ 전체 내려받기(엑셀)</button>' : ''}</div>`;
  if (NQ.stu) {
    const [nm, sch] = NQ.stu.split('|');
    const mine = all.filter(r => r.nm === nm && r.sch === sch).sort((a, b) => a.y - b.y || a.sem - b.sem || a.ex - b.ex);
    const t = naStat(mine);
    return `<h2>내신 성적 · ${esc(lab(NQ.stu))} <small>${esc(sch)} · ${naBirth(all, nm, sch)}년생(추측)</small></h2>${naForm(all, labels)}${bar}<p class="hint">기록 ${mine.length}번 · 평균 <b>${t.avg == null ? '-' : t.avg.toFixed(1)}</b> · 100점 ${t.full}번</p>
      <div class="na-scroll"><table class="na-table"><thead><tr><th>년도</th><th>학기</th><th>시험</th><th>학년</th><th>점수</th><th></th></tr></thead><tbody>${mine.map(r => `<tr><th>${r.y}</th><td>${r.sem}학기</td><td>${NEX[r.ex]}</td><td>중${r.g}</td><td><b>${r.sc == null ? '점수 없음' : r.sc}</b></td><td class="na-bar"><i style="width:${r.sc || 0}%"></i></td></tr>`).join('')}</tbody></table></div>`;
  }
  const key = { sch: r => r.sch, year: r => r.y + '년', exam: r => `${r.y}년 ${r.sem}학기 ${NEX[r.ex]}`, grade: r => '중' + r.g, all: () => '전체' }[NQ.by];
  const groups = {};
  list.forEach(r => (groups[key(r)] = groups[key(r)] || []).push(r));
  const order = Object.entries(groups).sort((a, b) => a[0].localeCompare(b[0], 'ko'));
  if (NQ.by === 'year' || NQ.by === 'exam') order.reverse();
  if (NQ.by !== 'all' && order.length > 1) order.unshift(['전체', list]);
  const one = NQ.y !== '' && NQ.sem !== '' && NQ.ex !== '' || NQ.sch !== '' && NQ.y !== '';
  const detail = one ? `<h3>명단 (${list.length})</h3><div class="na-scroll"><table class="na-table"><thead><tr><th>학교</th><th>이름</th><th>학년</th><th>시험</th><th>점수</th></tr></thead><tbody>${list.slice().sort((a, b) => (b.sc ?? -1) - (a.sc ?? -1)).map(r => `<tr data-nstu="${esc(r.nm + '|' + r.sch)}"><td>${esc(r.sch)}</td><td><a href="javascript:void 0">${esc(lab(r.nm + '|' + r.sch))}</a></td><td>중${r.g}</td><td>${r.y}-${r.sem} ${NEX[r.ex]}</td><td>${r.sc == null ? '점수 없음' : r.sc}</td></tr>`).join('')}</tbody></table></div>` : '<p class="hint">년도·학기·시험을 고르면(또는 년도와 학교) 아래에 학생 명단이 나옵니다. 학생 칸에서 이름을 고르면 그 학생의 전체 기록을 봅니다.</p>';
  return `<h2>내신 성적 <small>2021년~ · 자료 ${esc((window.NAESIN || {}).at || '')}</small></h2>${naForm(all, labels)}${bar}${list.length ? naTable(order) + detail : '<p class="hint">고른 조건에는 기록이 없습니다.</p>'}`;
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
document.addEventListener('submit', ev => {
  if (ev.target.id !== 'naform') return;
  ev.preventDefault();
  const v = id => document.getElementById(id).value.trim();
  NIN.g = v('nag');
  if (naSave(v('nanm').replace(/\s/g, ''), v('nasch').replace(/\s/g, ''), v('nasc'), NIN.g)) Object.assign(NIN, { nm: '', sch: NIN.sch, g: '' });
  else Object.assign(NIN, { nm: v('nanm'), sch: v('nasch') });
  render();
  const next = document.getElementById(NIN.nm ? 'nasc' : 'nanm');
  if (next) next.focus();
});
document.addEventListener('change', ev => {
  const t = ev.target;
  if (t.dataset && t.dataset.nx) { NIN[t.dataset.nx] = +t.value; NIN.msg = ''; render(); }
  if (t.id === 'nanm') {   // 이름이 한 학교에만 있으면 학교를 채워 준다
    const sch = [...new Set(naRows().filter(r => r.nm === t.value.trim()).map(r => r.sch))];
    if (sch.length === 1) document.getElementById('nasch').value = sch[0];
  }
});
document.addEventListener('click', ev => {
  const t = ev.target.closest && ev.target.closest('[data-nin], [data-ndel], [data-nfill], [data-ncsv]');
  if (!t) return;
  if ('ncsv' in t.dataset) return naCsv(naRows());
  if ('nin' in t.dataset) { NIN.open = !NIN.open; NIN.msg = ''; }
  else if (t.dataset.ndel) {
    if (!confirm('직접 넣은 이 점수를 지울까요?')) return;
    naPut(t.dataset.ndel, null);
  } else { const [n, c] = t.dataset.nfill.split('|'); Object.assign(NIN, { nm: n, sch: c, msg: '' }); }
  render();
  if (t.dataset.nfill) document.getElementById('nasc').focus();
});
