'use strict';
// ===== かくれ兵団: 駒は 騎馬・弓・槍 の3しゅるい(三すくみ)。そのうち1つが「王」(自分でえらぶ)。相手の駒は 何の駒か見えない。
//   騎馬は弓に勝つ / 弓は槍に勝つ / 槍は騎馬に勝つ / 同じなら相打ち。王も ふつうの駒と同じように戦う。
//   ぶつかると 勝ち負けだけ知らされ、生きのこった駒は 相手にしゅるいがばれる(王かどうかは ばれない)。
//   王が やられたら負け。王が相打ちになったときは 王だけ生きのこって 自陣(下の2列の空きマス)にもどる(王だと ばれる) =====
Games.army = {
  W: 5, H: 6, SET: ['H', 'H', 'H', 'B', 'B', 'B', 'L', 'L', 'L'],
  NAME: { H: '騎馬', B: '弓', L: '槍' },
  WIN: { H: 'B', B: 'L', L: 'H' },            // 左が右に勝つ
  fight(a, d) {        // 攻めた側から見た結果: 'a' 攻めた側の勝ち / 'd' 守った側の勝ち / 'b' 相打ち
    const A = Games.army; return a === d ? 'b' : A.WIN[a] === d ? 'a' : 'd';
  },
  guess(a, res) {      // 攻めた駒と結果から、守った駒が何だったか
    const A = Games.army; if (res === 'b') return a; if (res === 'a') return A.WIN[a];
    return Object.keys(A.WIN).find(k => A.WIN[k] === a);
  },
  HOME: [27, 26, 28, 25, 29, 22, 21, 23, 20, 24],  // 相打ちの王が もどるマスの順番
  // 戦いの流れ: 攻めた側 am{r} → 守った側 ar{res, kg:守った王がやられた, kh:守った王のもどり先} → 攻めた側 ko{a:攻めた王がやられた, d:守った王がやられた, kh:攻めた王のもどり先}
  //   守った側は ko を受けとるまで次の番に進まない(攻めた王がやられたかは 攻めた側しか知らないため)
  start(env) {
    const A = Games.army, W = A.W, H = A.H, C = W * H, myFirst = (env.slot === 0) !== env.flip, MAXT = 120;
    const MEMO = ['', '騎', '弓', '槍', '王?', '?'];
    const flip = i => C - 1 - i, xy = i => [i % W, Math.floor(i / W)];
    const nbrs = i => { const [x, y] = xy(i), o = []; if (x > 0) o.push(i - 1); if (x < W - 1) o.push(i + 1); if (y > 0) o.push(i - W); if (y < H - 1) o.push(i + W); return o; };
    env.root.innerHTML = `<div class="ar">
      <div class="ar-status"></div>
      <div class="ar-info"><span class="op"></span><span class="mid"></span><span class="me"></span></div>
      <div class="ar-stage"><div class="ar-field"></div><div class="ar-grid">${[...Array(C).keys()].map(i => `<i class="ar-c" data-i="${i}"></i>`).join('')}</div></div>
      <div class="ar-foot"></div>
      <p class="ar-rule"><b class="h">騎馬</b> は <b class="b">弓</b> に勝つ ・ <b class="b">弓</b> は <b class="l">槍</b> に勝つ ・ <b class="l">槍</b> は <b class="h">騎馬</b> に勝つ ・ 同じなら相打ち<br>どれか1つが <b class="k">王</b>。王も同じように戦い、やられたら負け ・ 王の相打ちは 王だけ自陣にもどる ・ 生きのこった駒は しゅるいがばれる</p>
    </div>`;
    const R = env.root, statusEl = $('.ar-status', R), grid = $('.ar-grid', R), foot = $('.ar-foot', R);
    const setStatus = (t, cls) => { statusEl.textContent = t; statusEl.className = 'ar-status ' + (cls || ''); };

    const B = new Array(C).fill(null);   // {o:0 自分 / 1 相手, k:しゅるい(相手の駒は ばれたら入る), king, memo, seen:自分の駒が相手にばれた}
    function randomSet() {
      for (let i = 20; i < 30; i++) B[i] = null; const ks = shuffle(A.SET.slice());
      const cells = shuffle([...Array(10).keys()].map(k => 20 + k)).slice(0, ks.length); cells.forEach((i, n) => { B[i] = { o: 0, k: ks[n] }; });
      const back = cells.filter(i => i >= 25); B[back.length ? back[0] : cells[0]].king = 1;   // おまかせの王は うしろの列に
    }
    randomSet();
    let lastAtk = null, phase = 'set', myReady = false, oppCells = null, turn = '', sel = -1, memoOn = false, kingPick = false, pending = false, waitKo = false, over = false, moves = 0;
    const deadOp = { H: 0, B: 0, L: 0 };

    function paint() {
      grid.querySelectorAll('.ar-c').forEach(c => {
        const i = +c.dataset.i, p = B[i]; let cls = 'ar-c', h = '';
        if (phase === 'set' && i >= 20 && !myReady) cls += ' zone';
        if (p && p.o === 0) { h += `<img src="${Img.url('ar_' + p.k)}" alt="">` + (p.king ? `<img class="crown" src="${Img.url('ar_K')}" alt="">` : '') + `<b>${p.king ? '王・' : ''}${A.NAME[p.k]}</b>` + (p.seen && phase === 'play' ? '<u title="相手にしゅるいがばれている">👁</u>' : ''); cls += ' mine k' + p.k + (p.king ? ' king' : ''); }
        if (p && p.o === 1) { h += `<img src="${Img.url(p.k ? 'ar_' + p.k : 'ar_back')}" alt="">` + (p.k ? '<s></s>' : '') + (p.king ? `<img class="crown" src="${Img.url('ar_K')}" alt="">` : '') + (p.memo ? `<em${p.k ? ' class="sm"' : ''}>${p.memo}</em>` : '') + (p.k ? `<b class="rv">${p.king ? '王・' : ''}${A.NAME[p.k]}</b>` : ''); cls += ' enemy' + (p.k ? ' known' : ''); }
        if (i === sel) cls += ' sel';
        if (sel >= 0 && targets(sel).includes(i)) cls += B[i] ? ' atk' : ' can';
        c.className = cls; c.innerHTML = h;
      });
      const mine = B.filter(p => p && p.o === 0), oppN = B.filter(p => p && p.o === 1).length;
      const left = k => 3 - deadOp[k];
      $('.ar-info .op', R).innerHTML = phase === 'play' ? `あいて <span class="h">騎${left('H')}</span> <span class="b">弓${left('B')}</span> <span class="l">槍${left('L')}</span>` : `あいて ${oppN}こ`;
      $('.ar-info .me', R).innerHTML = `じぶん <span class="h">騎${mine.filter(p => p.k === 'H').length}</span> <span class="b">弓${mine.filter(p => p.k === 'B').length}</span> <span class="l">槍${mine.filter(p => p.k === 'L').length}</span>`;
      $('.ar-info .mid', R).textContent = phase === 'play' ? `${moves} / ${MAXT}手` : '';
    }
    const movable = i => B[i] && B[i].o === 0;
    function targets(i) { if (!movable(i)) return []; return nbrs(i).filter(j => !B[j] || B[j].o === 1); }
    function setFoot() {
      if (phase === 'set') {
        foot.innerHTML = myReady ? '<p class="ar-hint">あいてを待っています…</p>' : `<p class="ar-hint">${kingPick ? '王にする駒をタップ' : '2つの駒をタップすると入れかわる(空きマスにも動かせる)'}</p><div class="ar-btns"><button class="btn" data-a="rand">おまかせ</button><button class="btn ${kingPick ? 'on' : ''}" data-a="king">王をえらぶ</button><button class="btn primary" data-a="ok">じゅんびOK</button></div>`;
      } else foot.innerHTML = over ? '' : `<div class="ar-btns"><button class="btn ${memoOn ? 'on' : ''}" data-a="memo">メモ${memoOn ? '中: 相手の駒をタップ' : '(相手の駒に印)'}</button></div>`;
    }
    foot.addEventListener('click', e => {
      const a = e.target.dataset && e.target.dataset.a; if (!a) return;
      if (a === 'rand' && !myReady) { randomSet(); sel = -1; kingPick = false; Snd.play('card'); }
      else if (a === 'king' && !myReady) { kingPick = !kingPick; sel = -1; Snd.play('tap'); }
      else if (a === 'ok' && !myReady) { myReady = true; sel = -1; kingPick = false; Snd.play('ok'); env.send({ t: 'aq', c: B.map((p, i) => p ? i : -1).filter(i => i >= 0) }); tryStart(); }
      else if (a === 'memo') { memoOn = !memoOn; sel = -1; Snd.play('tap'); }
      paint(); setFoot();
    });
    grid.addEventListener('click', e => {
      const c = e.target.closest('.ar-c'); if (!c) return; const i = +c.dataset.i, p = B[i];
      if (phase === 'set') {
        if (myReady) return;
        if (kingPick) { if (p) { B.forEach(q => { if (q) delete q.king; }); p.king = 1; kingPick = false; Snd.play('ok'); setFoot(); } paint(); return; }
        if (sel < 0) { if (p) { sel = i; Snd.play('select'); } }
        else { if (i >= 20 && i !== sel) { const t = B[i]; B[i] = B[sel]; B[sel] = t; Snd.play('place'); } sel = -1; }
        paint(); return;
      }
      if (memoOn) { if (p && p.o === 1) { p.memo = MEMO[(MEMO.indexOf(p.memo || '') + 1) % MEMO.length]; Snd.play('key'); paint(); } return; }
      if (turn !== 'me' || pending || over) return;
      if (sel >= 0 && targets(sel).includes(i)) { act(sel, i); return; }
      if (movable(i)) { sel = i === sel ? -1 : i; Snd.play('select'); } else sel = -1;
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
      if (!B[t]) {
        B[t] = B[f]; B[f] = null; Snd.play('place');
        setTurn('op'); env.send({ t: 'am', f, to: t }); return;   // 交代はすぐに(相手の返事が先に来ても上書きしない)
      }
      pending = true; Snd.play('clash'); setStatus(`${A.NAME[B[f].k]}で こうげき!`, 'hot'); env.send({ t: 'am', f, to: t, r: B[f].k }); paint();
    }
    // 戦いの結果を盤にのせる(攻めた駒 f → 守った駒 t)。両方の駒のしゅるいは ここではもう分かっている
    function apply(f, t, res) {
      const att = B[f], def = B[t];
      const die = p => { if (p.o === 1) deadOp[p.k]++; };
      if (res === 'a') { B[t] = att; B[f] = null; die(def); }
      else if (res === 'd') { B[f] = null; die(att); }
      else { B[f] = null; B[t] = null; die(att); die(def); }
      const s = B[t]; if (s) { if (s.o === 0) s.seen = 1; else if (s.memo !== '王?') s.memo = ''; }
      const p = FX.at(grid.querySelector(`.ar-c[data-i="${t}"]`)); FX.burst(p.x, p.y, { count: 26, speed: 300, colors: ['#fff', '#ffd166', '#ff7b00'] }); FX.shake(grid);
    }
    function finish(kind, why) {
      if (over) return; over = true; turn = ''; setFoot(); paint();
      setStatus(why, kind === 'win' ? 'good' : kind === 'lose' ? 'bad' : '');
      env.send({ t: 'az', b: B.map((p, i) => p && p.o === 0 ? [i, p.k, p.king ? 1 : 0] : null).filter(Boolean) });
      env.later(() => env.result({ kind, title: kind === 'win' ? 'かち!' : kind === 'lose' ? 'まけ…' : 'ひきわけ', sub: `${why}<br><small>「盤面を見る」で相手の駒の正体が見られるよ</small>`, peek: true }), 2000);
    }
    function timeUp() {
      const a = B.filter(p => p && p.o === 0).length, b = B.filter(p => p && p.o === 1).length;
      finish(a > b ? 'win' : a < b ? 'lose' : 'draw', `${MAXT}手で時間切れ(のこり ${a}こ 対 ${b}こ)`);
    }
    // 戦いのあとの勝ち負け。myKing / opKing = その王が この戦いで やられた
    function endCheck(myKing, opKing) {
      if (myKing && opKing) { finish('draw', 'おたがいの王が 相打ち!'); return true; }
      if (opKing) { finish('win', 'あいての王を たおした!'); return true; }
      if (myKing) { finish('lose', '王が やられた…'); return true; }
      const a = B.filter(p => p && p.o === 0).length, b = B.filter(p => p && p.o === 1).length;
      if (!a && !b) { finish('draw', 'おたがい全滅'); return true; }
      if (!b) { finish('win', 'あいての駒を ぜんぶ たおした!'); return true; }
      if (!a) { finish('lose', '駒が ぜんぶ やられた…'); return true; }
      return false;
    }
    const homeCell = () => A.HOME.find(c => !B[c]);
    function kingBack(obj, at, enemy) {    // 相打ちの王を もどす。at = もどり先(自分の盤の向き)
      if (enemy) { obj.king = 1; obj.memo = ''; deadOp[obj.k]--; } else obj.seen = 1;
      B[at] = obj; Snd.play('ok'); UI.toast(enemy ? 'あいての王が 相打ち → 自陣にもどった!' : '王は 相打ち → 自陣にもどった');
    }
    const vs = (x, y) => `${A.NAME[x]} 対 ${A.NAME[y]}`;

    paint(); setFoot(); setStatus('駒をならべて、王をえらぼう(下の2列)', 'hot');
    return {
      msg(m) {
        if (m.t === 'aq') { oppCells = m.c; if (myReady) tryStart(); else UI.toast('あいては じゅんびOK'); }
        else if (m.t === 'am') {                   // 相手が動いた / 攻めてきた
          const f = flip(m.f), t = flip(m.to); moves++;
          if (!B[t]) {
            B[t] = B[f]; B[f] = null; B[t].moved = 1; Snd.play('place'); paint();
            setStatus('あいてが駒を動かした'); setTurn('me'); return;
          }
          const mine = B[t], res = A.fight(m.r, mine.k), kg = mine.king && res === 'a';
          lastAtk = B[f]; B[f].k = m.r; B[f].moved = 1; apply(f, t, res); Snd.play(res === 'd' ? 'super' : 'dmg');
          let kh = -1; if (mine.king && res === 'b') { kh = homeCell(); if (kh === undefined) kh = t; kingBack(mine, kh, false); }
          env.send({ t: 'ar', f: m.f, to: m.to, res, kg: kg ? 1 : 0, kh });
          setStatus(`攻められた! ${vs(m.r, mine.k)}${mine.king ? '(王)' : ''} → ${res === 'a' ? 'やられた…' : res === 'd' ? 'まもりきった!' : '相打ち'}`, res === 'd' ? 'good' : res === 'a' ? 'bad' : '');
          waitKo = true; paint();                  // 攻めた王がどうなったかの知らせ(ko)を待つ
        }
        else if (m.t === 'ko' && waitKo) {
          waitKo = false;
          if (m.kh >= 0 && lastAtk) { kingBack(lastAtk, flip(m.kh), true); paint(); }
          if (!endCheck(!!m.d, !!m.a)) env.later(() => setTurn('me'), 1000);
        }
        else if (m.t === 'ar') {                   // 自分の こうげきの結果
          const f = m.f, t = m.to, att = B[f], k = att.k, dk = A.guess(k, m.res);
          const myKing = att.king && m.res === 'd', def = B[t];
          def.k = dk; if (m.kg) def.king = 1; apply(f, t, m.res); Snd.play(m.res === 'a' ? 'super' : 'dmg');
          if (m.kh >= 0) kingBack(def, flip(m.kh), true);
          let kh = -1; if (att.king && m.res === 'b') { kh = homeCell(); if (kh === undefined) kh = f; kingBack(att, kh, false); }
          env.send({ t: 'ko', a: myKing ? 1 : 0, d: m.kg ? 1 : 0, kh });
          setStatus(`${vs(k, dk)}${m.kg || m.kh >= 0 ? '(王!)' : ''} → ${m.res === 'a' ? '勝った!' : m.res === 'd' ? '負けた…' : '相打ち'}`, m.res === 'a' ? 'good' : m.res === 'd' ? 'bad' : '');
          turn = 'op'; paint(); if (!endCheck(myKing, !!m.kg)) env.later(() => { if (turn === 'op' && !over) setStatus('あいての番…'); }, 1400);
        }
        else if (m.t === 'ag') finish('win', 'あいては動かせる駒がなくなった');
        else if (m.t === 'az') { m.b.forEach(([i, k, kg]) => { const j = flip(i); if (B[j] && B[j].o === 1) { B[j].k = k; if (kg) B[j].king = 1; } }); paint(); }
      }
    };
  }
};
