'use strict';
// ===== 潜水艦ステルス戦: おたがいの潜水艦は見えない。1ターンに「いどう」「ぎょらい」「ソナー」のどれか1つ。
//   いどうすると向きだけ相手にばれる。ぎょらいを撃つと、自分の「たての列」か「よこの行」がばれる。
//   ぎょらい: 同じマス = 直撃(耐久-1) / となり8マス = 至近(ダメージなし)。耐久2、先にしずめたほうの勝ち =====
Games.sub = {
  start(env) {
    const N = 6, C = N * N, HP = 2, SONAR_CD = 3, myFirst = (env.slot === 0) !== env.flip, PCT = 100 / N;
    const COLS = 'ABCDEF', DIRS = { n: [0, -1, '北(上)'], s: [0, 1, '南(下)'], w: [-1, 0, '西(左)'], e: [1, 0, '東(右)'] };
    const xy = i => [i % N, Math.floor(i / N)], at = (x, y) => y * N + x, name = i => COLS[i % N] + (Math.floor(i / N) + 1);
    const quad = i => { const [x, y] = xy(i); return (y < 3 ? 0 : 2) + (x < 3 ? 0 : 1); }, QN = ['左上', '右上', '左下', '右下'];
    const board = () => `<div class="sb-water"></div><div class="sb-grid">${[...Array(C).keys()].map(i => `<i class="sb-c" data-i="${i}"></i>`).join('')}</div><div class="sb-fx"></div>`;

    env.root.innerHTML = `<div class="sb">
      <div class="sb-status"></div>
      <div class="sb-hp"><div class="me"><span>じぶん</span><b></b></div><div class="op"><span>あいて</span><b></b></div></div>
      <div class="sb-tabs"><button data-v="enemy">てきの海(推理)</button><button data-v="mine">じぶんの海</button></div>
      <div class="sb-stage"><div class="sb-labels top">${[...COLS].map(c => `<b>${c}</b>`).join('')}</div><div class="sb-labels side">${[1, 2, 3, 4, 5, 6].map(n => `<b>${n}</b>`).join('')}</div>
        <div class="sb-board mine">${board()}</div><div class="sb-board enemy">${board()}</div></div>
      <div class="sb-acts"></div>
      <ol class="sb-log"></ol>
    </div>`;
    const R = env.root, statusEl = $('.sb-status', R), bMine = $('.sb-board.mine', R), bEnemy = $('.sb-board.enemy', R), acts = $('.sb-acts', R), logEl = $('.sb-log', R), tabs = $('.sb-tabs', R);
    const setStatus = (t, cls) => { statusEl.textContent = t; statusEl.className = 'sb-status ' + (cls || ''); };
    const log = (t, cls) => { const li = el('li', cls || '', t); logEl.prepend(li); while (logEl.children.length > 30) logEl.lastChild.remove(); };

    let phase = 'set', pos = -1, hp = [HP, HP], myReady = false, oppReady = false, turn = '', pending = false, over = false, mode = '', cd = 0, oppPos = null;
    const shots = new Map();       // てきの海に撃った結果: マス → 0 はずれ / 1 至近 / 2 直撃
    const incoming = new Map();    // 自分の海に撃たれた所
    let leak = null, sonarQ = -1;   // 最後にわかった相手の列/行 と ソナーの区画

    const cellOf = (b, i) => b.querySelector(`.sb-c[data-i="${i}"]`);
    function paint() {
      bMine.querySelectorAll('.sb-c').forEach(c => {
        const i = +c.dataset.i, r = incoming.get(i); c.className = 'sb-c' + (r != null ? ' in' + r : '');
        c.innerHTML = i === pos ? `<img class="sb-sub${hp[0] <= 0 ? ' dead' : ''}" src="${Img.url('sb_sub')}" alt="">` : '';
        if (phase === 'play' && mode === 'move' && turn === 'me') { const ok = moveDir(i); if (ok) c.classList.add('can'); }
      });
      bEnemy.querySelectorAll('.sb-c').forEach(c => {
        const i = +c.dataset.i, r = shots.get(i), [x, y] = xy(i);
        let cls = 'sb-c' + (r != null ? ' s' + r : '');
        if (leak && (leak.k === 'col' ? x === leak.v : y === leak.v)) cls += ' leak';
        if (sonarQ >= 0 && quad(i) === sonarQ) cls += ' sonar';
        c.className = cls; c.innerHTML = oppPos === i ? `<img class="sb-sub ghost" src="${Img.url('sb_sub')}" alt="">` : r === 2 ? '<span>直撃</span>' : r === 1 ? '<span>至近</span>' : '';
      });
      const pips = n => [...Array(HP).keys()].map(k => `<i class="${k < n ? 'on' : ''}"></i>`).join('');
      $('.sb-hp .me b', R).innerHTML = pips(hp[0]); $('.sb-hp .op b', R).innerHTML = pips(hp[1]);
      bEnemy.classList.toggle('aim', phase === 'play' && turn === 'me' && mode === 'fire');
      bMine.classList.toggle('aim', phase === 'play' && turn === 'me' && mode === 'move');
    }
    // 自分の潜水艦から まっすぐ1〜2マスの所なら、その向きと歩数を返す
    function moveDir(i) {
      const [x0, y0] = xy(pos), [x, y] = xy(i), dx = x - x0, dy = y - y0;
      if ((dx && dy) || (!dx && !dy) || Math.abs(dx + dy) > 2) return null;
      return { d: dx > 0 ? 'e' : dx < 0 ? 'w' : dy > 0 ? 's' : 'n', n: Math.abs(dx + dy) };
    }
    function setView(v) { bMine.classList.toggle('on', v === 'mine'); bEnemy.classList.toggle('on', v === 'enemy'); tabs.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); }
    tabs.addEventListener('click', e => { const v = e.target.dataset && e.target.dataset.v; if (v) { Snd.play('tap'); setView(v); } });
    function paintActs() {
      if (phase === 'set') { acts.innerHTML = myReady ? '<p class="sb-hint">あいてを待っています…</p>' : `<p class="sb-hint">自分の海のマスをタップして 潜水艦をかくそう</p><button class="btn primary" data-a="ok" ${pos >= 0 ? '' : 'disabled'}>ここにかくれる</button>`; return; }
      if (over) { acts.innerHTML = ''; return; }
      if (turn !== 'me') { acts.innerHTML = '<p class="sb-hint">あいての番…</p>'; return; }
      acts.innerHTML = `<button class="btn sb-act ${mode === 'move' ? 'on' : ''}" data-a="move"><b>いどう</b><small>1〜2マス・向きがばれる</small></button>
        <button class="btn sb-act ${mode === 'fire' ? 'on' : ''}" data-a="fire"><b>ぎょらい</b><small>列か行がばれる</small></button>
        <button class="btn sb-act" data-a="sonar" ${cd > 0 ? 'disabled' : ''}><b>ソナー</b><small>${cd > 0 ? 'あと' + cd + 'ターン' : '相手の区画がわかる'}</small></button>`;
    }
    acts.addEventListener('click', e => {
      const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; const a = b.dataset.a;
      if (a === 'ok') { if (pos < 0 || myReady) return; myReady = true; Snd.play('ok'); env.send({ t: 'sr' }); paintActs(); tryStart(); return; }
      if (turn !== 'me' || pending || over) return;
      if (a === 'sonar') { pending = true; mode = ''; Snd.play('sonar'); setStatus('ソナー発信…', 'hot'); env.send({ t: 'ss' }); paintActs(); return; }
      mode = mode === a ? '' : a; Snd.play('tap'); setView(mode === 'move' ? 'mine' : 'enemy');
      setStatus(mode === 'move' ? '光っているマスへ いどう(まっすぐ1〜2マス)' : mode === 'fire' ? 'てきの海の ねらうマスをタップ' : 'どうする?', 'good'); paint(); paintActs();
    });
    bMine.addEventListener('click', e => {
      const c = e.target.closest('.sb-c'); if (!c) return; const i = +c.dataset.i;
      if (phase === 'set') { if (myReady) return; pos = i; Snd.play('place'); paint(); paintActs(); return; }
      if (turn !== 'me' || mode !== 'move' || pending || over) return;
      const mv = moveDir(i); if (!mv) { Snd.play('error'); FX.shake(c); return; }
      pos = i; mode = ''; Snd.play('splash'); log(`あなたは ${DIRS[mv.d][2]}へ ${mv.n}マス いどう(相手には向きだけ伝わる)`, 'me');
      env.send({ t: 'sm', d: mv.d }); endMyTurn();
    });
    bEnemy.addEventListener('click', e => {
      const c = e.target.closest('.sb-c'); if (!c || turn !== 'me' || mode !== 'fire' || pending || over) return; const i = +c.dataset.i;
      pending = true; mode = ''; Snd.play('fire');
      const [x, y] = xy(pos), k = Math.random() < 0.5 ? 'col' : 'row';
      const fx = el('img', 'sb-torp'); fx.src = Img.url('sb_torpedo'); fx.style.left = ((i % N) + 0.5) * PCT + '%'; fx.style.top = (Math.floor(i / N) + 0.5) * PCT + '%'; $('.sb-fx', bEnemy).appendChild(fx); setTimeout(() => fx.remove(), 700);
      env.send({ t: 'sf', i, lk: { k, v: k === 'col' ? x : y } }); setStatus(`${name(i)} に ぎょらい発射!`, 'hot'); paintActs(); paint();
    });
    function endMyTurn() { if (cd > 0) cd--; turn = 'wait'; mode = ''; paint(); paintActs(); env.later(() => setTurn('op'), 900); }   // 交代までの間に2回動けないようにする
    function tryStart() {
      if (!(myReady && oppReady) || phase !== 'set') return;
      phase = 'play'; tabs.style.visibility = 'visible'; Snd.play('sonar'); setStatus('作戦かいし!', 'hot'); log('作戦かいし。相手の潜水艦をさがせ!');
      env.later(() => setTurn(myFirst ? 'me' : 'op'), 900);
    }
    function setTurn(t) {
      if (over) return; turn = t; mode = ''; pending = false;
      if (t === 'me') { setStatus('あなたの番: いどう・ぎょらい・ソナー のどれか', 'good'); setView('enemy'); Snd.play('select'); }
      else { setStatus('あいての番…'); }
      paint(); paintActs();
    }
    function boom(b, i, kind) {
      const p = FX.at(cellOf(b, i));
      if (kind === 2) { Snd.play('boom'); Snd.vibrate(160); FX.shake(R.querySelector('.sb-stage')); FX.burst(p.x, p.y, { count: 44, speed: 400, colors: ['#fff', '#ffd166', '#ff7b00', '#ff3d00'], size: 7 }); }
      else { Snd.play('splash'); FX.burst(p.x, p.y, { count: 24, speed: 240, up: 160, colors: ['#fff', '#caf0f8', '#90e0ef'], g: 700 }); if (kind === 1) FX.ring(p.x, p.y, '#ffb347', 70); }
      const s = el('img', 'sb-splash'); s.src = Img.url(kind === 2 ? 'mn_explosion' : 'sb_splash'); s.style.left = ((i % N) + 0.5) * PCT + '%'; s.style.top = (Math.floor(i / N) + 0.5) * PCT + '%'; $('.sb-fx', b).appendChild(s); setTimeout(() => s.remove(), 900);
    }
    function finish(win) {
      over = true; paint(); paintActs(); setStatus(win ? 'てきの潜水艦を しずめた!' : '潜水艦が しずめられた…', win ? 'good' : 'bad');
      env.send({ t: 'sz', p: pos });
      env.later(() => setView('enemy'), 1000);
      env.later(() => env.result({ kind: win ? 'win' : 'lose', title: win ? 'かち!' : 'まけ…', sub: (win ? 'みごとな推理!' : 'つぎは見つからないように') + '<br><small>「盤面を見る」で、相手がどこにいたか見られるよ</small>', peek: true }), 2800);
    }

    paint(); paintActs(); setView('mine'); tabs.style.visibility = 'hidden'; setStatus('潜水艦を かくす場所を決めよう', 'hot');
    return {
      msg(m) {
        if (m.t === 'sr') { oppReady = true; if (myReady) tryStart(); else UI.toast('あいては かくれたよ'); }
        else if (m.t === 'sm') {               // 相手がいどうした(向きだけわかる)
          leak = null; sonarQ = -1; Snd.play('splash'); log(`あいては ${DIRS[m.d][2]}へ いどうした`, 'op'); setStatus(`あいては ${DIRS[m.d][2]}へ いどうした`, 'hot');
          env.later(() => setTurn('me'), 900);
        }
        else if (m.t === 'sf') {               // 撃たれた
          const [x, y] = xy(pos), [tx, ty] = xy(m.i), r = m.i === pos ? 2 : Math.max(Math.abs(x - tx), Math.abs(y - ty)) <= 1 ? 1 : 0;
          if (r === 2) hp[0]--;
          incoming.set(m.i, r); env.send({ t: 'sx', i: m.i, r, hp: hp[0] });
          leak = m.lk; setView('mine'); paint(); boom(bMine, m.i, r);
          const where = m.lk.k === 'col' ? `${COLS[m.lk.v]}列` : `${m.lk.v + 1}行`;
          log(`あいてが ${name(m.i)} にぎょらい → ${['はずれ', '至近!', '直撃!!'][r]} / 発射音は ${where} から`, 'op');
          setStatus(r === 2 ? '直撃された!' : r === 1 ? '至近弾! 近くまで来ている…' : `はずれ。発射音は ${where} から聞こえた`, r ? 'bad' : 'hot');
          if (hp[0] <= 0) env.later(() => finish(false), 1000); else env.later(() => setTurn('me'), 1500);
        }
        else if (m.t === 'sx') {               // 自分の ぎょらいの結果
          shots.set(m.i, m.r); hp[1] = m.hp; paint(); boom(bEnemy, m.i, m.r);
          log(`${name(m.i)} にぎょらい → ${['はずれ', '至近! となりにいる', '直撃!!'][m.r]}`, 'me');
          setStatus(['はずれ…', '至近! となりのどこかにいる', '直撃!!'][m.r], m.r ? 'good' : '');
          if (m.r === 2) { const p = FX.at(cellOf(bEnemy, m.i)); FX.text(p.x, p.y, '直撃!', '#ffd166', 40); }
          if (m.hp <= 0) { turn = 'wait'; env.later(() => finish(true), 900); } else endMyTurn();
        }
        else if (m.t === 'ss') {               // ソナーを当てられた
          const q = quad(pos); env.send({ t: 'sq', q }); Snd.play('sonar'); log('あいてがソナーを使った(区画がばれた)', 'op'); setStatus('ソナーで 区画を知られた!', 'bad');
          env.later(() => setTurn('me'), 1200);
        }
        else if (m.t === 'sq') {               // ソナーの結果
          sonarQ = m.q; cd = SONAR_CD + 1; log(`ソナー: あいては ${QN[m.q]}の区画にいる`, 'me'); setStatus(`ソナー反応: ${QN[m.q]}の区画!`, 'good'); setView('enemy'); endMyTurn();
        }
        else if (m.t === 'sz') { oppPos = m.p; paint(); }
      }
    };
  }
};
