/* 성적표 정렬: 제목 칸을 누르면 그 열로 정렬하고 이름 옆에 등수를 붙인다. 높은 점수 1등, 동점 같은 등수, 빈 점수는 맨 아래.
   누를 때마다 평균 높은 순 → 낮은 순 → 기본 → 심화 → 원래 순서. 화면이 다시 그려져도 고른 정렬은 유지 */
(() => {
  const chosen = {};   // 표 열쇠 → { col, step }
  const TABLES = 'table.list.term, table.as-ct, table.list.entry';
  const num = t => { const n = parseFloat(String(t).replace(/[^\d.\-]/g, ' ').trim()); return isFinite(n) ? n : null; };
  const value = (td, how) => {
    if (!td) return null;
    const input = td.querySelector('input');
    if (input) return num(input.value);
    const pills = [...td.querySelectorAll('.sv')];
    if (pills.length) {
      if (how) { const p = td.querySelector(how === 'basic' ? '.sv0' : '.sv1'); return p ? num(p.textContent) : null; }
      const v = pills.map(p => num(p.textContent)).filter(x => x != null);
      return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
    }
    const v = String(td.childNodes[0] ? td.childNodes[0].textContent : td.textContent).split('/').map(num).filter(x => x != null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const STEPS = [['', -1, '▼'], ['', 1, '▲'], ['basic', -1, '기본▼'], ['adv', -1, '심화▼']];
  const keyOf = t => (typeof view === 'object' ? [view.page, view.cls, view.exam, view.ck].join('|') : '') + '|' + [...document.querySelectorAll(TABLES)].indexOf(t);
  const isData = tr => !tr.matches('.foot, .avg, .hist, .classrow, .total') && tr.querySelector('td') && !tr.querySelector('th');

  function apply(table) {
    const state = chosen[keyOf(table)];
    if (!state) return;
    const [how, dir, mark] = STEPS[state.step];
    const rows = [...table.rows];
    const head = rows[0];
    [...head.cells].forEach((c, i) => { const m = c.querySelector('.sortmark'); if (m) m.remove(); if (i === state.col) c.insertAdjacentHTML('beforeend', `<span class="sortmark"> ${mark}</span>`); });
    /* 반 제목 줄·평균 줄 사이의 묶음 안에서만 정렬 */
    let group = [];
    const flush = () => {
      if (!group.length) return;
      const after = group[group.length - 1].nextSibling, parent = group[0].parentNode;
      const scored = group.map(tr => ({ tr, v: value(tr.cells[state.col], how) }));
      scored.sort((a, b) => a.v == null ? (b.v == null ? 0 : 1) : b.v == null ? -1 : (a.v - b.v) * dir);
      scored.forEach(x => {
        const old = x.tr.cells[0].querySelector('.sortrank');
        if (old) old.remove();
        if (x.v != null) x.tr.cells[0].insertAdjacentHTML('afterbegin', `<span class="sortrank">${1 + scored.filter(y => y.v != null && y.v > x.v).length}</span>`);
        parent.insertBefore(x.tr, after);
      });
      group = [];
    };
    rows.slice(1).forEach(tr => { if (isData(tr)) group.push(tr); else flush(); });
    flush();
    /* 점수 입력 표: 화살표 키 이동 순서를 새 줄 순서에 맞춘다 */
    [...table.querySelectorAll('tr[data-sid]')].forEach((tr, r) => tr.querySelectorAll('input.score').forEach(i => { i.dataset.r = r; }));
  }

  document.addEventListener('click', ev => {
    const th = ev.target.closest && ev.target.closest('th');
    if (!th || ev.target.closest('input, button, select, label, a')) return;
    const table = th.closest(TABLES);
    if (!table || th.parentNode !== table.rows[0] || th.cellIndex === 0) return;
    const key = keyOf(table), old = chosen[key];
    const named = !!table.querySelector('.sv1');
    const step = old && old.col === th.cellIndex ? old.step + 1 : 0;
    if (step >= (named ? STEPS.length : 2)) { delete chosen[key]; if (typeof render === 'function') render(); return; }
    chosen[key] = { col: th.cellIndex, step };
    apply(table);
  });

  let busy = false;
  const root = document.getElementById('app');
  const watch = new MutationObserver(() => {
    if (busy) return;
    busy = true;
    document.querySelectorAll(TABLES).forEach(t => { if (chosen[keyOf(t)] && !t.querySelector('.sortmark')) apply(t); });
    watch.takeRecords();
    busy = false;
  });
  if (root) watch.observe(root, { childList: true, subtree: true });
})();
