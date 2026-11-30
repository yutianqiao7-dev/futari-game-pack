'use strict';
// ===== 宝さがしレーダー: 自分の浜に宝を3つうめ、交代で相手の浜を掘る。
//   はずれのマスには「いちばん近い宝まで何歩か」が出る(たて・よこの歩数)。宝を見つけたら もう1回。先に3つ見つけたほうの勝ち =====
Games.radar = {
  start(env) {
    const N = 7, C = N * N, T = 3, myFirst = (env.slot === 0) !== env.flip, PCT = 100 / N;
    const dist = (a, b) => Math.abs(a % N - b % N) + Math.abs(Math.floor(a / N) - Math.floor(b / N));
    const img = k => `<img src="${Img.url(k)}" alt="" draggable="false">`;
    const board = () => `<div class="rd-sand"></div><div class="rd-grid">${[...Array(C).keys()].map(i => `<i class="rd-c" data-i="${i}"></i>`).join('')}</div>`;

    env.root.innerHTML = `<div class="rd">
      <div class="rd-status"></div>
      <div class="rd-score"><div class="me"><span>じぶん</span><b></b></div><div class="op"><span>あいて</span><b></b></div></div>
      <div class="rd-tabs"><button data-v="enemy">あいての浜</button><button data-v="mine">じぶんの浜</button></div>
      <div class="rd-stage"><div class="rd-board mine">${board()}</div><div class="rd-board enemy">${board()}</div></div>
      <div class="rd-legend"><span class="d1">1</span><span class="d2">2</span><span class="d3">3</span><span class="d4">4+</span><small>数字 = いちばん近い宝までの歩数(たて+よこ)</small></div>
      <div class="rd-foot"></div>
    </div>`;
    const R = env.root, statusEl = $('.rd-status', R), bMine = $('.rd-board.mine', R), bEnemy = $('.rd-board.enemy', R), foot = $('.rd-foot', R), tabs = $('.rd-tabs', R);
    const setStatus = (t, cls) => { statusEl.textContent = t; statusEl.className = 'rd-status ' + (cls || ''); };

    const mine = new Set(), found = new Set(), dugMe = new Map(), dugOp = new Map();   // dug: マス → 数字(-1 = 宝)
    let phase = 'set', myReady = false, oppReady = false, turn = '', pending = false, over = false, got = [0, 0], oppT = null;

    function cell(b, i) { return b.querySelector(`.rd-c[data-i="${i}"]`); }
    const dcls = d => 'd' + Math.min(4, d);
    function paint() {
      bMine.querySelectorAll('.rd-c').forEach(c => {
        const i = +c.dataset.i, d = dugOp.get(i);
        if (mine.has(i)) { c.className = 'rd-c chest' + (found.has(i) ? ' open' : ''); c.innerHTML = img(found.has(i) ? 'rd_chest_open' : 'rd_chest'); }
        else if (d != null) { c.className = 'rd-c dug ' + dcls(d); c.innerHTML = img('rd_hole') + `<b>${d}</b>`; }
        else { c.className = 'rd-c'; c.innerHTML = ''; }
      });
      bEnemy.querySelectorAll('.rd-c').forEach(c => {
        const i = +c.dataset.i, d = dugMe.get(i);
        if (d === -1) { c.className = 'rd-c chest open'; c.innerHTML = img('rd_chest_open'); }
        else if (d != null) { c.className = 'rd-c dug ' + dcls(d); c.innerHTML = img('rd_hole') + `<b>${d}</b>`; }
        else if (oppT && oppT.includes(i)) { c.className = 'rd-c chest ghost'; c.innerHTML = img('rd_chest'); }
        else { c.className = 'rd-c'; c.innerHTML = ''; }
      });
      $('.rd-score .me b', R).innerHTML = [0, 1, 2].map(k => `<i class="${k < got[0] ? 'on' : ''}"></i>`).join('');
      $('.rd-score .op b', R).innerHTML = [0, 1, 2].map(k => `<i class="${k < got[1] ? 'on' : ''}"></i>`).join('');
      bEnemy.classList.toggle('myturn', turn === 'me' && !over && phase === 'play');
    }
    function setView(v) { bMine.classList.toggle('on', v === 'mine'); bEnemy.classList.toggle('on', v === 'enemy'); tabs.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); }
    tabs.addEventListener('click', e => { const v = e.target.dataset && e.target.dataset.v; if (v) { Snd.play('tap'); setView(v); } });

    // --- じゅんび: 宝を3つうめる ---
    function randomize() { mine.clear(); shuffle([...Array(C).keys()]).slice(0, T).forEach(i => mine.add(i)); }
    function setFoot() {
      foot.innerHTML = myReady ? '<p class="rd-hint">あいてを待っています…</p>' : `<p class="rd-hint">マスをタップして 宝を${T}つうめよう(あと ${T - mine.size})</p><div class="rd-btns"><button class="btn" data-a="rand">ランダム</button><button class="btn primary" data-a="ok" ${mine.size === T ? '' : 'disabled'}>うめた!</button></div>`;
    }
    bMine.addEventListener('click', e => {
      const c = e.target.closest('.rd-c'); if (!c || phase !== 'set' || myReady) return; const i = +c.dataset.i;
      if (mine.has(i)) mine.delete(i); else if (mine.size < T) mine.add(i); else { Snd.play('error'); FX.shake(c); return; }
      Snd.play('place'); paint(); setFoot();
    });
    foot.addEventListener('click', e => {
      const a = e.target.dataset && e.target.dataset.a; if (!a || myReady) return;
      if (a === 'rand') { randomize(); Snd.play('card'); paint(); setFoot(); }
      else if (a === 'ok' && mine.size === T) { myReady = true; Snd.play('ok'); env.send({ t: 'rr' }); setFoot(); tryStart(); }
    });
    function tryStart() {
      if (!(myReady && oppReady) || phase !== 'set') return;
      phase = 'play'; foot.innerHTML = ''; tabs.style.visibility = 'visible'; Snd.play('sonar'); setStatus('宝さがし かいし!', 'hot');
      env.later(() => setTurn(myFirst ? 'me' : 'op'), 900);
    }
    function setTurn(t) {
      if (over) return; turn = t; pending = false; paint();
      if (t === 'me') { setView('enemy'); setStatus('あなたの番: 掘るマスをタップ', 'good'); Snd.play('select'); }
      else { setView('mine'); setStatus('あいてが掘っています…'); }
    }

    // --- 掘る ---
    bEnemy.addEventListener('click', e => {
      const c = e.target.closest('.rd-c'); if (!c || phase !== 'play' || turn !== 'me' || pending || over) return;
      const i = +c.dataset.i; if (dugMe.has(i)) { Snd.play('error'); return; }
      pending = true; c.classList.add('digging'); c.innerHTML = img('rd_shovel'); Snd.play('place'); env.send({ t: 'rd', i });
    });
    function nearest(i) { let d = 99; mine.forEach(t => { if (!found.has(t)) d = Math.min(d, dist(i, t)); }); return d; }
    function finish(win) {
      over = true; paint(); setStatus(win ? '宝を3つ ぜんぶ見つけた!' : '宝を ぜんぶ見つけられた…', win ? 'good' : 'bad');
      env.send({ t: 'rf', m: [...mine] });
      env.later(() => setView('enemy'), 900);
      env.later(() => env.result({ kind: win ? 'win' : 'lose', title: win ? 'かち!' : 'まけ…', sub: `見つけた宝 じぶん ${got[0]} ・ あいて ${got[1]}<br><small>「盤面を見る」で、相手の宝の場所が見られるよ</small>`, peek: true }), 2600);
    }

    randomize(); paint(); setFoot(); setView('mine'); tabs.style.visibility = 'hidden'; setStatus(`自分の浜に 宝を${T}つうめよう`, 'hot');
    return {
      msg(m) {
        if (m.t === 'rr') { oppReady = true; if (myReady) tryStart(); else UI.toast('あいては宝をうめたよ'); }
        else if (m.t === 'rd') {                     // 相手が自分の浜を掘った
          const hit = mine.has(m.i) && !found.has(m.i); let d = -1;
          if (hit) { found.add(m.i); got[1]++; } else d = nearest(m.i);
          dugOp.set(m.i, hit ? -1 : d); env.send({ t: 'rx', i: m.i, d, all: got[1] >= T ? 1 : 0 });
          setView('mine'); paint();
          const p = FX.at(cell(bMine, m.i));
          if (hit) { Snd.play('hurt'); Snd.vibrate(150); FX.burst(p.x, p.y, { count: 30, colors: ['#ffd166', '#fff'] }); setStatus('宝を見つけられた!', 'bad'); }
          else { Snd.play('place'); setStatus(`はずれ(近い宝まで ${d}歩)`, d <= 1 ? 'bad' : ''); }
          if (got[1] >= T) env.later(() => finish(false), 900);
          else env.later(() => setTurn(hit ? 'op' : 'me'), 1300);
        }
        else if (m.t === 'rx') {                     // 自分が掘った結果
          dugMe.set(m.i, m.d); const c = cell(bEnemy, m.i); paint(); const p = FX.at(c);
          if (m.d === -1) {
            got[0]++; paint(); Snd.play('win'); FX.burst(p.x, p.y, { count: 46, speed: 400, colors: ['#fff', '#ffd166', '#ffe8a3', '#ff9f1c'] }); FX.text(p.x, p.y - 10, 'お宝!', '#ffd166', 40);
            setStatus('宝を見つけた! もう1回掘れる', 'good');
            if (m.all) env.later(() => finish(true), 900); else env.later(() => setTurn('me'), 1300);
          } else {
            Snd.play(m.d <= 1 ? 'super' : 'place'); FX.text(p.x, p.y - 8, m.d + '歩', m.d <= 1 ? '#ff6b6b' : m.d === 2 ? '#ffb347' : '#fff', 26);
            setStatus(m.d === 1 ? 'すぐとなりに宝がある!' : `はずれ…近い宝まで ${m.d}歩`, m.d <= 1 ? 'hot' : '');
            env.later(() => setTurn('op'), 1300);
          }
        }
        else if (m.t === 'rf') { oppT = m.m; paint(); }
      }
    };
  }
};
