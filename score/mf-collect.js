/* 매쏠로지 화면에서 즐겨찾기 '성적 가져오기'로 실행. 화면이 불러오는 학습지 목록을 읽기만 한다(채점칸은 누르지 않는다).
   최근 2주(금요일은 4주)의 일일 TEST 만 모아 성적 사이트로 넘긴다. 공개 파일: 학생 정보 없음. */
(async () => {
  const SITE = 'https://sung1414201-ops.github.io/banmgmt/score/';
  if (location.hostname !== 'teacher.mathflat.com') { alert('매쏠로지(teacher.mathflat.com)에 로그인한 화면에서 눌러 주세요.'); return; }
  if (window.__scoreMf) return;
  window.__scoreMf = true;
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:999999;background:#fff;border:2px solid #1968b3;border-radius:12px;padding:16px 20px;font:15px sans-serif;box-shadow:0 6px 24px #0003;max-width:340px';
  document.body.appendChild(box);
  const say = html => { box.innerHTML = '<b style="color:#1968b3">성적 가져오기</b><div style="margin-top:8px">' + html + '</div>'; };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const now = new Date();
  const since = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (window.__mfDays ?? (now.getDay() === 5 ? 28 : 14)));
  const cutoff = since.getFullYear() + '-' + String(since.getMonth() + 1).padStart(2, '0') + '-' + String(since.getDate()).padStart(2, '0');

  const got = [];
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u) {
    this.addEventListener('load', () => {
      if (m === 'GET' && String(u).includes('/student-worksheet/grade/')) {
        try { got.push([String(u), (typeof this.response === 'object' && this.response ? this.response : JSON.parse(this.responseText)).data]); } catch (e) { /* 다른 모양은 넘김 */ }
      }
    });
    return open.apply(this, arguments);
  };

  const start = location.pathname;
  const go = path => { history.pushState({}, '', path); dispatchEvent(new PopStateEvent('popstate')); };
  const gradePath = g => '/lesson/worksheet/grade/' + encodeURIComponent(g);
  const LEVEL = { '초': 'ELEMENTARY', '중': 'MIDDLE', '고': 'HIGH' };
  const scroller = () => [...document.querySelectorAll('*')].filter(e => e.scrollHeight > e.clientHeight + 50 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)).sort((a, b) => b.clientWidth - a.clientWidth)[0];

  const grades = ['초3', '초4', '초5', '초6', '중1', '중2', '중3', '고1', '고2', '고3'];
  const rows = new Map(), failed = [];
  try {
    for (let n = 0; n < grades.length; n++) {
      const g = grades[n], key = '/student-worksheet/grade/' + LEVEL[g[0]] + '/' + g.slice(1);
      say(`${g} 읽는 중… (${n + 1}/${grades.length})<br><small>이 화면을 그대로 두세요.</small>`);
      go(gradePath(g === '초1' ? '초2' : '초1'));
      await wait(400);
      const from = got.length;
      go(gradePath(g));
      const mine = () => got.slice(from).filter(x => x[0].includes(key));
      for (let i = 0; i < 20 && !mine().length; i++) await wait(300);
      if (!mine().length) { failed.push(g); continue; }
      for (let k = 0, still = 0; k < 60 && still < 4; k++) {
        const pages = mine(), last = pages[pages.length - 1][1];
        const oldest = last.content.length ? last.content[last.content.length - 1].assignDatetime.slice(0, 10) : '';
        if (last.last || oldest < cutoff) break;
        const s = scroller();
        if (s) { s.scrollTop = 0; await wait(100); s.scrollTop = s.scrollHeight; }
        await wait(700);
        still = mine().length === pages.length ? still + 1 : 0;
      }
      mine().forEach(([, data]) => data.content.forEach(c => {
        const w = c.worksheet, t = w.title, d = c.assignDatetime.slice(0, 10);
        if (d < cutoff || /오답|숙제|챌린지|신호등|과제|대비/.test(t)) return;
        if (!(w.tag === 'DAILY_TEST' || /회차|누적/.test(t))) return;
        rows.set(g + '|' + w.id + '|' + d, { g, id: w.id, d, t, s: c.assignedStudentList.map(s => [s.studentName, s.studentId, s.status === 'COMPLETE' ? s.score : null]) });
      }));
    }
  } finally {
    XMLHttpRequest.prototype.open = open;
    go(start);
  }

  const list = [...rows.values()];
  const btn = 'style="margin:10px 8px 0 0;padding:8px 14px;border-radius:8px;border:1px solid #1968b3;cursor:pointer;';
  say(`일일 TEST ${list.length}건을 모았습니다 (${+cutoff.slice(5, 7)}/${+cutoff.slice(8)} 부터).${failed.length ? '<br><span style="color:#c00">못 읽은 학년: ' + failed.join(', ') + '</span>' : ''}
    <br><button id="mfsend" ${btn}background:#1968b3;color:#fff">성적 사이트로 보내기</button><button id="mfcopy" ${btn}background:#fff">복사</button><button id="mfclose" ${btn}background:#fff">닫기</button>
    <div id="mfmsg" style="margin-top:8px;color:#555"></div>`);
  const msg = t => { box.querySelector('#mfmsg').textContent = t; };
  box.querySelector('#mfclose').onclick = () => { box.remove(); window.__scoreMf = false; };
  box.querySelector('#mfcopy').onclick = () => navigator.clipboard.writeText(JSON.stringify(list)).then(() => msg('복사했습니다. 성적 사이트의 붙여넣기 칸에 넣으세요.'), () => msg('복사하지 못했습니다.'));
  box.querySelector('#mfsend').onclick = () => {
    const win = window.open(SITE, 'seochoScore');
    if (!win) { msg('새 창이 막혔습니다. 팝업을 허용하거나 복사를 쓰세요.'); return; }
    msg('성적 사이트를 여는 중…');
    let done = false, tries = 0;
    const ack = ev => {
      if (ev.origin !== new URL(SITE).origin || !ev.data || ev.data.type !== 'score-mf-ack') return;
      done = true;
      removeEventListener('message', ack);
      msg('보냈습니다. 성적 사이트에서 반영하기를 누르세요.');
    };
    addEventListener('message', ack);
    const send = () => {
      if (done) return;
      if (++tries > 90) { msg('전달하지 못했습니다. 복사를 써 주세요.'); return; }
      win.postMessage({ type: 'score-mf', rows: list }, new URL(SITE).origin);
      setTimeout(send, 1000);
    };
    send();
  };
})();
