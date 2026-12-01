'use strict';
// ===== かべ迷路バトル: 6×6 に かべを18まい置いて自分だけの迷路を作る。交代で相手の迷路を進み、先にゴールした方の勝ち。
//   進めるかぎり何歩でも進めるが、かべにぶつかったら交代(ぶつかった かべは見えるようになる)。後手にも同じ回数のチャンスがある =====
Games.maze = {
  // かべの決まり: 'v'+i = マス i の右のかべ / 'h'+i = マス i の下のかべ
  N: 6, WALLS: 18, START: 30, GOAL: 5,
  edge(i, d) { const N = 6, x = i % N, y = Math.floor(i / N);
    if (d === 'e') return x < N - 1 ? 'v' + i : null; if (d === 'w') return x > 0 ? 'v' + (i - 1) : null;
    if (d === 's') return y < N - 1 ? 'h' + i : null; if (d === 'n') return y > 0 ? 'h' + (i - N) : null; },
  step(i, d) { return i + { e: 1, w: -1, s: 6, n: -6 }[d]; },
  dist(walls) {       // スタートからゴールまでの歩数(つながっていなければ -1)
    const M = Games.maze, seen = new Map([[M.START, 0]]), q = [M.START];
    while (q.length) { const c = q.shift(); if (c === M.GOAL) return seen.get(c);
      for (const d of 'nsew') { const e = M.edge(c, d); if (!e || walls.has(e)) continue; const n = M.step(c, d); if (!seen.has(n)) { seen.set(n, seen.get(c) + 1); q.push(n); } } }
    return -1;
  },
  random() {          // 道がつながっていて、なるべく遠回りになる迷路
    const M = Games.maze, all = []; for (let i = 0; i < 36; i++) { if (i % 6 < 5) all.push('v' + i); if (i < 30) all.push('h' + i); }
    let best = null, bd = -1;
    for (let t = 0; t < 60; t++) { const w = new Set(shuffle(all.slice()).slice(0, M.WALLS)); const d = M.dist(w); if (d > bd) { bd = d; best = w; } }
    return best;
  },
  start(env) {
    const M = Games.maze, N = M.N, C = N * N, myFirst = (env.slot === 0) !== env.flip, P = 100 / N;
    const DN = { n: '上', s: '下', w: '左', e: '右' };
    const board = cls => `<div class="mz-board ${cls}"><div class="mz-floor"></div><div class="mz-grid">${[...Array(C).keys()].map(i => `<i class="mz-c" data-i="${i}"></i>`).join('')}</div><div class="mz-walls"></div><div class="mz-tok"></div></div>`;
    env.root.innerHTML = `<div class="mz">
      <div class="mz-status"></div>
      <div class="mz-tabs"><button data-v="enemy">あいての迷路</button><button data-v="mine">じぶんの迷路</button></div>
      <div class="mz-stage">${board('enemy')}${board('mine')}</div>
      <div class="mz-pad"><button data-d="n">▲</button><button data-d="w">◀</button><button data-d="s">▼</button><button data-d="e">▶</button></div>
      <div class="mz-foot"></div>
    </div>`;
    const R = env.root, statusEl = $('.mz-status', R), bE = $('.mz-board.enemy', R), bM = $('.mz-board.mine', R), foot = $('.mz-foot', R), tabs = $('.mz-tabs', R), pad = $('.mz-pad', R);
    const setStatus = (t, cls) => { statusEl.textContent = t; statusEl.className = 'mz-status ' + (cls || ''); };

    let walls = M.random(), phase = 'set', myReady = false, oppReady = false, turn = '', pending = false, over = false;
    let me = M.START, op = M.START, tM = 0, tO = 0, doneM = false, doneO = false, oppWalls = null;
    const known = new Set(), bumpsOnMine = new Set(), trailE = new Set([M.START]), trailM = new Set([M.START]);

    function wallEl(k, cls) {
      const i = +k.slice(1), x = i % N, y = Math.floor(i / N), d = el('i', 'mz-w ' + (k[0] === 'v' ? 'v ' : 'h ') + (cls || ''));
      if (k[0] === 'v') { d.style.left = (x + 1) * P + '%'; d.style.top = y * P + '%'; } else { d.style.left = x * P + '%'; d.style.top = (y + 1) * P + '%'; }
      return d;
    }
    function token(b, i, k) { const t = el('img', 'mz-me'); t.src = Img.url(k); t.style.left = (i % N) * P + '%'; t.style.top = Math.floor(i / N) * P + '%'; $('.mz-tok', b).appendChild(t); }
    function paint() {
      [[bE, known, trailE, me, 'pt_blue', oppWalls], [bM, walls, trailM, op, 'pt_pink', null]].forEach(([b, ws, trail, at, img, reveal]) => {
        const wl = $('.mz-walls', b); wl.innerHTML = '';
        if (reveal) reveal.forEach(k => { if (!ws.has(k)) wl.appendChild(wallEl(k, 'ghost')); });
        ws.forEach(k => wl.appendChild(wallEl(k, b === bE ? 'hit' : (bumpsOnMine.has(k) ? 'hit' : ''))));
        b.querySelectorAll('.mz-c').forEach(c => { const i = +c.dataset.i; c.className = 'mz-c' + (trail.has(i) ? ' trail' : '') + (i === M.START ? ' start' : '') + (i === M.GOAL ? ' goal' : ''); });
        $('.mz-tok', b).innerHTML = ''; if (phase !== 'set') token(b, at, img);
      });
      bE.classList.toggle('myturn', turn === 'me' && !over);
      pad.style.visibility = phase === 'play' ? 'visible' : 'hidden';
      pad.querySelectorAll('button').forEach(b => b.disabled = turn !== 'me' || pending || over);
    }
    function setView(v) { bE.classList.toggle('on', v === 'enemy'); bM.classList.toggle('on', v === 'mine'); tabs.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); }
    tabs.addEventListener('click', e => { const v = e.target.dataset && e.target.dataset.v; if (v) { Snd.play('tap'); setView(v); } });

    // --- じゅんび: かべをタップで置く/はずす ---
    function setFoot() {
      if (myReady) { foot.innerHTML = '<p class="mz-hint">あいてを待っています…</p>'; return; }
      const d = M.dist(walls), n = walls.size;
      foot.innerHTML = `<p class="mz-hint">マスのふちをタップして かべを置く(${n} / ${M.WALLS}まい)${d < 0 ? '<b class="bad"> ゴールまでの道がふさがっている!</b>' : `<b> 最短 ${d}歩</b>`}</p>
        <div class="mz-btns"><button class="btn" data-a="rand">おまかせ</button><button class="btn" data-a="clear">ぜんぶ消す</button><button class="btn primary" data-a="ok" ${n === M.WALLS && d > 0 ? '' : 'disabled'}>完成!</button></div>`;
    }
    bM.addEventListener('click', e => {
      if (phase !== 'set' || myReady) return;
      const c = e.target.closest('.mz-c'); if (!c) return; const i = +c.dataset.i, r = c.getBoundingClientRect();
      const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
      const d = [['w', fx], ['e', 1 - fx], ['n', fy], ['s', 1 - fy]].sort((a, b) => a[1] - b[1])[0][0];
      const k = M.edge(i, d); if (!k) { Snd.play('error'); return; }
      if (walls.has(k)) walls.delete(k); else if (walls.size < M.WALLS) walls.add(k); else { Snd.play('error'); UI.toast(`かべは ${M.WALLS}まいまで`); return; }
      Snd.play('place'); paint(); setFoot();
    });
    foot.addEventListener('click', e => {
      const a = e.target.dataset && e.target.dataset.a; if (!a || myReady) return;
      if (a === 'rand') { walls = M.random(); Snd.play('card'); }
      else if (a === 'clear') { walls = new Set(); Snd.play('back'); }
      else if (a === 'ok') { myReady = true; Snd.play('ok'); env.send({ t: 'zr' }); tryStart(); }
      paint(); setFoot();
    });
    function tryStart() {
      if (!(myReady && oppReady) || phase !== 'set') return;
      phase = 'play'; foot.innerHTML = ''; tabs.style.visibility = 'visible'; Snd.play('start'); setStatus('迷路バトル かいし!', 'hot');
      env.later(() => setTurn(myFirst ? 'me' : 'op'), 900);
    }
    function setTurn(t) {
      if (over) return; turn = t; pending = false;
      if (t === 'me') { setView('enemy'); setStatus('あなたの番: 矢印かマスで進もう(かべにぶつかるまで)', 'good'); Snd.play('select'); }
      else { setView('mine'); setStatus('あいてが あなたの迷路を進んでいます…'); }
      paint();
    }
    function next() {
      if ((doneM || doneO) && tM === tO) return finish();
      setTurn(tM > tO ? 'op' : tO > tM ? 'me' : (myFirst ? 'me' : 'op'));
      if ((doneM || doneO) && !over) setStatus(turn === 'me' ? '相手がゴール! この番でゴールすれば ひきわけ!' : 'ゴール! 相手の最後のチャンス…', 'hot');
    }
    function finish() {
      over = true; turn = ''; paint();
      const k = doneM && doneO ? 'draw' : doneM ? 'win' : 'lose';
      setStatus(k === 'win' ? 'ゴール! 迷路を ぬけた!' : k === 'lose' ? '先に ぬけられた…' : 'どちらもゴール!', k === 'win' ? 'good' : k === 'lose' ? 'bad' : '');
      env.send({ t: 'zw', w: [...walls] }); env.later(() => setView('enemy'), 800);
      env.later(() => env.result({ kind: k, title: k === 'win' ? 'かち!' : k === 'lose' ? 'まけ…' : 'ひきわけ', sub: `ぶつかった回数 じぶん ${tM - (doneM ? 1 : 0)} ・ あいて ${tO - (doneO ? 1 : 0)}<br><small>「盤面を見る」で相手の迷路が見られるよ</small>`, peek: true }), 2200);
    }

    // --- 進む ---
    function go(d) {
      if (turn !== 'me' || pending || over) return;
      if (!M.edge(me, d)) { Snd.play('error'); FX.shake(bE); return; }             // 外わくは はじめから見えている
      if (known.has(M.edge(me, d))) { Snd.play('error'); UI.toast('そこは かべ'); return; }
      pending = true; env.send({ t: 'zm', d }); paint();
    }
    pad.addEventListener('click', e => { const d = e.target.dataset && e.target.dataset.d; if (d) go(d); });
    bE.addEventListener('click', e => {
      const c = e.target.closest('.mz-c'); if (!c) return; const i = +c.dataset.i;
      const d = i === me - N ? 'n' : i === me + N ? 's' : i === me + 1 && me % N < N - 1 ? 'e' : i === me - 1 && me % N > 0 ? 'w' : null;
      if (d) go(d);
    });
    window.addEventListener('keydown', onKey);
    function onKey(e) { const d = { ArrowUp: 'n', ArrowDown: 's', ArrowLeft: 'w', ArrowRight: 'e' }[e.key]; if (d) go(d); }

    paint(); setFoot(); setView('mine'); tabs.style.visibility = 'hidden'; setStatus('自分の迷路を作ろう(左下スタート → 右上ゴール)', 'hot');
    return {
      msg(m) {
        if (m.t === 'zr') { oppReady = true; if (myReady) tryStart(); else UI.toast('あいては迷路を作ったよ'); }
        else if (m.t === 'zm') {                 // 相手が自分の迷路を進もうとした
          const k = M.edge(op, m.d), ok = k && !walls.has(k);
          if (ok) { op = M.step(op, m.d); trailM.add(op); Snd.play('key'); } else { bumpsOnMine.add(k); Snd.play('wall'); }
          const goal = ok && op === M.GOAL; env.send({ t: 'zx', d: m.d, ok: ok ? 1 : 0, g: goal ? 1 : 0 });
          setView('mine'); paint();
          if (!ok || goal) { tO++; if (goal) { doneO = true; Snd.play('hurt'); setStatus('ゴールされた!', 'bad'); } else setStatus('あいては かべにぶつかった!', 'good'); env.later(next, 1200); }
        }
        else if (m.t === 'zx') {                 // 自分が進んだ結果
          pending = false;
          if (m.ok) {
            me = M.step(me, m.d); trailE.add(me); Snd.play('key'); paint();
            if (m.g) { doneM = true; tM++; turn = ''; Snd.play('win'); const p = FX.at($('.mz-me', bE)); FX.burst(p.x, p.y, { count: 46, speed: 400, colors: ['#fff', '#ffd166', '#7ee8fa'] }); setStatus('ゴール!!', 'good'); env.later(next, 1200); }
          } else {
            known.add(M.edge(me, m.d)); tM++; turn = ''; Snd.play('wall'); Snd.vibrate(80); FX.shake(bE);
            setStatus(`ゴツン! ${DN[m.d]}は かべだった。交代`, 'bad'); paint(); env.later(next, 1300);
          }
        }
        else if (m.t === 'zw') { oppWalls = new Set(m.w); paint(); }
      },
      stop() { window.removeEventListener('keydown', onKey); }
    };
  }
};
