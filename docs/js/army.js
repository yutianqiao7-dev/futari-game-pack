'use strict';
// ===== かくれ兵団: 相手の駒は 何の駒か見えない。ぶつかると、2台のスマホが審判になって「勝ち・負け・相打ち」だけを知らせる。
//   強さ: 将軍6 > 隊長5 > 剣士4 > 兵士2 > 忍者1 > 王0。忍者は 将軍を攻めると勝つ。罠に入った駒は負け(兵士だけは罠を外せる)。
//   相手の王をとったら勝ち =====
Games.army = {
  W: 5, H: 6, SET: ['K', 'G', 'C', 'S', 'S', 'P', 'N', 'T'],
  PW: { G: 6, C: 5, S: 4, P: 2, N: 1, K: 0 },
  NAME: { K: '王', G: '将軍', C: '隊長', S: '剣士', P: '兵士', N: '忍者', T: '罠' },
  fight(a, d) {        // 攻めた側から見た結果: 'a' 攻めた側の勝ち / 'd' 守った側の勝ち / 'b' 相打ち
    const A = Games.army;
    if (d === 'T') return a === 'P' ? 'a' : 'd';
    if (a === 'N' && d === 'G') return 'a';
    const pa = A.PW[a], pd = A.PW[d]; return pa > pd ? 'a' : pa < pd ? 'd' : 'b';
  },
  start(env) {
    const A = Games.army, W = A.W, H = A.H, C = W * H, myFirst = (env.slot === 0) !== env.flip, MAXT = 120;
    const MEMO = ['', '将', '隊', '剣', '兵', '忍', '罠', '王', '?'];
    const flip = i => C - 1 - i, xy = i => [i % W, Math.floor(i / W)];
    const nbrs = i => { const [x, y] = xy(i), o = []; if (x > 0) o.push(i - 1); if (x < W - 1) o.push(i + 1); if (y > 0) o.push(i - W); if (y < H - 1) o.push(i + W); return o; };
    env.root.innerHTML = `<div class="ar">
      <div class="ar-status"></div>
      <div class="ar-info"><span class="op"></span><span class="mid"></span><span class="me"></span></div>
      <div class="ar-stage"><div class="ar-field"></div><div class="ar-grid">${[...Array(C).keys()].map(i => `<i class="ar-c" data-i="${i}"></i>`).join('')}</div></div>
      <div class="ar-foot"></div>
      <p class="ar-rule">強さ 将軍6 &gt; 隊長5 &gt; 剣士4 &gt; 兵士2 &gt; 忍者1 &gt; 王0 ・ 忍者は将軍を攻めると勝つ ・ 罠は兵士だけ外せる ・ 同じ強さは相打ち</p>
    </div>`;
    const R = env.root, statusEl = $('.ar-status', R), grid = $('.ar-grid', R), foot = $('.ar-foot', R);
    const setStatus = (t, cls) => { statusEl.textContent = t; statusEl.className = 'ar-status ' + (cls || ''); };

    const B = new Array(C).fill(null);   // {o:0 自分 / 1 相手, k:駒(自分だけ), memo, moved}
    shuffle([...Array(10).keys()].map(k => 20 + k)).slice(0, 8).forEach((i, n) => { B[i] = { o: 0, k: A.SET[n] }; });
    let phase = 'set', myReady = false, oppCells = null, turn = '', sel = -1, memoOn = false, pending = false, over = false, moves = 0;
    const lost = [0, 0];

    function paint() {
      grid.querySelectorAll('.ar-c').forEach(c => {
        const i = +c.dataset.i, p = B[i]; let cls = 'ar-c', h = '';
        if (phase === 'set' && i >= 20 && !myReady) cls += ' zone';
        if (p && p.o === 0) { h = `<img src="${Img.url('ar_' + p.k)}" alt=""><b>${A.NAME[p.k]}</b>`; cls += ' mine'; }
        if (p && p.o === 1) { h = `<img src="${Img.url(p.k ? 'ar_' + p.k : 'ar_back')}" alt="">` + (p.memo ? `<em>${p.memo}</em>` : '') + (p.k ? `<b class="rv">${A.NAME[p.k]}</b>` : ''); cls += ' enemy'; }
        if (i === sel) cls += ' sel';
        if (sel >= 0 && targets(sel).includes(i)) cls += B[i] ? ' atk' : ' can';
        c.className = cls; c.innerHTML = h;
      });
      const mineN = B.filter(p => p && p.o === 0).length, oppN = B.filter(p => p && p.o === 1).length;
      $('.ar-info .op', R).textContent = `あいて ${oppN}こ`; $('.ar-info .me', R).textContent = `じぶん ${mineN}こ`;
      $('.ar-info .mid', R).textContent = phase === 'play' ? `${moves} / ${MAXT}手` : '';
    }
    const movable = i => B[i] && B[i].o === 0 && B[i].k !== 'T';
    function targets(i) { if (!movable(i)) return []; return nbrs(i).filter(j => !B[j] || B[j].o === 1); }
    function setFoot() {
      if (phase === 'set') {
        foot.innerHTML = myReady ? '<p class="ar-hint">あいてを待っています…</p>' : `<p class="ar-hint">2つの駒をタップすると入れかわる(下の2列なら空きマスにも動かせる)</p><div class="ar-btns"><button class="btn" data-a="rand">おまかせ</button><button class="btn primary" data-a="ok">じゅんびOK</button></div>`;
      } else foot.innerHTML = over ? '' : `<div class="ar-btns"><button class="btn ${memoOn ? 'on' : ''}" data-a="memo">メモ${memoOn ? '中: 相手の駒をタップ' : '(相手の駒に印)'}</button></div>`;
    }
    foot.addEventListener('click', e => {
      const a = e.target.dataset && e.target.dataset.a; if (!a) return;
      if (a === 'rand' && !myReady) { const ks = shuffle(A.SET.slice()); let n = 0; for (let i = 20; i < 30; i++) B[i] = null; shuffle([...Array(10).keys()].map(k => 20 + k)).slice(0, 8).forEach(i => { B[i] = { o: 0, k: ks[n++] }; }); sel = -1; Snd.play('card'); }
      else if (a === 'ok' && !myReady) { myReady = true; sel = -1; Snd.play('ok'); env.send({ t: 'aq', c: B.map((p, i) => p ? i : -1).filter(i => i >= 0) }); tryStart(); }
      else if (a === 'memo') { memoOn = !memoOn; sel = -1; Snd.play('tap'); }
      paint(); setFoot();
    });
    grid.addEventListener('click', e => {
      const c = e.target.closest('.ar-c'); if (!c) return; const i = +c.dataset.i, p = B[i];
      if (phase === 'set') {
        if (myReady) return;
        if (sel < 0) { if (p) { sel = i; Snd.play('select'); } }
        else { if (i >= 20 && i !== sel) { const t = B[i]; B[i] = B[sel]; B[sel] = t; Snd.play('place'); } sel = -1; }
        paint(); return;
      }
      if (memoOn) { if (p && p.o === 1 && !p.k) { p.memo = MEMO[(MEMO.indexOf(p.memo || '') + 1) % MEMO.length]; Snd.play('key'); paint(); } return; }
      if (turn !== 'me' || pending || over) return;
      if (sel >= 0 && targets(sel).includes(i)) { act(sel, i); return; }
      if (movable(i)) { sel = i === sel ? -1 : i; Snd.play('select'); } else if (p && p.o === 0) { Snd.play('error'); UI.toast('罠は動かせない'); } else sel = -1;
      paint();
    });

    function tryStart() {
      if (!myReady || !oppCells || phase !== 'set') return;
      oppCells.forEach(i => { B[flip(i)] = { o: 1, k: null, memo: '' }; });
      phase = 'play'; setFoot(); Snd.play('start'); setStatus('いくさ かいし!', 'hot'); paint();
      env.later(() => setTurn(myFirst ? 'me' : 'op'), 900);
    }
    function setTurn(t) {
      if (over) return; turn = t; sel = -1; pending = false;
      if (moves >= MAXT) return timeUp();
      if (t === 'me') {
        if (!B.some((p, i) => movable(i) && targets(i).length)) { env.send({ t: 'ag' }); return finish('lose', '動かせる駒がなくなった'); }
        setStatus('あなたの番: 駒をえらんで動かそう', 'good'); Snd.play('select');
      } else setStatus('あいての番…');
      paint();
    }
    function act(f, t) {
      sel = -1; moves++;
      if (!B[t]) { B[t] = B[f]; B[f] = null; Snd.play('place'); setTurn('op'); env.send({ t: 'am', f, to: t }); return; }   // 交代はすぐに(相手の返事が先に来ても上書きしない)
      pending = true; Snd.play('clash'); setStatus(`${A.NAME[B[f].k]}で こうげき!`, 'hot'); env.send({ t: 'am', f, to: t, r: B[f].k }); paint();
    }
    // 戦いの結果を盤にのせる(攻めた駒 f → 守った駒 t)
    function apply(f, t, res) {
      const att = B[f], def = B[t];
      if (res === 'a') { B[t] = att; B[f] = null; lost[def.o]++; }
      else if (res === 'd') { B[f] = null; lost[att.o]++; }
      else { B[f] = null; B[t] = null; lost[att.o]++; lost[def.o]++; }
      const p = FX.at(grid.querySelector(`.ar-c[data-i="${t}"]`)); FX.burst(p.x, p.y, { count: 26, speed: 300, colors: ['#fff', '#ffd166', '#ff7b00'] }); FX.shake(grid);
    }
    function finish(kind, why) {
      if (over) return; over = true; turn = ''; setFoot(); paint();
      setStatus(why, kind === 'win' ? 'good' : kind === 'lose' ? 'bad' : '');
      env.send({ t: 'az', b: B.map((p, i) => p && p.o === 0 ? [i, p.k] : null).filter(Boolean) });
      env.later(() => env.result({ kind, title: kind === 'win' ? 'かち!' : kind === 'lose' ? 'まけ…' : 'ひきわけ', sub: `${why}<br><small>「盤面を見る」で相手の駒の正体が見られるよ</small>`, peek: true }), 2000);
    }
    function timeUp() {
      const a = B.filter(p => p && p.o === 0).length, b = B.filter(p => p && p.o === 1).length;
      finish(a > b ? 'win' : a < b ? 'lose' : 'draw', `${MAXT}手で時間切れ(のこり ${a}こ 対 ${b}こ)`);
    }
    function kingCheck(myKingDead, oppKingDead) {
      if (myKingDead && oppKingDead) { finish('draw', 'おたがいの王が たおれた'); return true; }
      if (oppKingDead) { finish('win', 'あいての王を とった!'); return true; }
      if (myKingDead) { finish('lose', '王を とられた…'); return true; }
      return false;
    }

    paint(); setFoot(); setStatus('駒をならべよう(下の2列)', 'hot');
    return {
      msg(m) {
        if (m.t === 'aq') { oppCells = m.c; if (myReady) tryStart(); else UI.toast('あいては じゅんびOK'); }
        else if (m.t === 'am') {                   // 相手が動いた / 攻めてきた
          const f = flip(m.f), t = flip(m.to); moves++;
          if (!B[t]) { B[t] = B[f]; B[f] = null; B[t].moved = 1; Snd.play('place'); setStatus('あいてが駒を動かした'); paint(); setTurn('me'); return; }
          const mineK = B[t].k, res = A.fight(m.r, mineK), myKing = mineK === 'K' && res !== 'd', theirKing = m.r === 'K' && res !== 'a';
          env.send({ t: 'ar', f: m.f, to: m.to, res, mk: theirKing ? 1 : 0, ok: myKing ? 1 : 0 });
          B[f].moved = 1; apply(f, t, res); Snd.play(res === 'd' ? 'super' : 'dmg');
          setStatus(`あいてが あなたの${A.NAME[mineK]}を攻めた → ${res === 'a' ? 'やられた…' : res === 'd' ? 'まもりきった!' : '相打ち'}`, res === 'd' ? 'good' : 'bad');
          paint(); if (!kingCheck(myKing, theirKing)) env.later(() => setTurn('me'), 1200);
        }
        else if (m.t === 'ar') {                   // 自分の こうげきの結果
          const f = m.f, t = m.to, name = A.NAME[B[f].k];
          apply(f, t, m.res); Snd.play(m.res === 'a' ? 'super' : 'dmg');
          setStatus(`${name}の こうげき → ${m.res === 'a' ? '勝った!' : m.res === 'd' ? '負けた…' : '相打ち'}`, m.res === 'a' ? 'good' : m.res === 'd' ? 'bad' : '');
          turn = 'op'; paint(); if (!kingCheck(!!m.mk, !!m.ok)) env.later(() => { if (turn === 'op' && !over) setStatus('あいての番…'); }, 1400);
        }
        else if (m.t === 'ag') finish('win', 'あいては動かせる駒がなくなった');
        else if (m.t === 'az') { m.b.forEach(([i, k]) => { const j = flip(i); if (B[j] && B[j].o === 1) B[j].k = k; }); paint(); }
      }
    };
  }
};
