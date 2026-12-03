'use strict';
// ===== かくれ兵団(隊列バトル): 駒は 騎馬・弓・槍 が3こずつ。そのうち1つが「王」(自分でえらぶ)。相手の駒は 何の駒か見えない。
//   駒は 3列×3人の隊列にならべる。盤の上は動かさず、毎ターン「自分の列の先頭」で「相手の列の先頭」を1回攻める。
//   騎馬は弓に勝つ / 弓は槍に勝つ / 槍は騎馬に勝つ。負けた駒は消え、うしろの駒が前に出る。
//   相打ち(同じ駒)は どちらも消えず、それぞれ自分の列の いちばんうしろに もどる。戦った駒は しゅるいがばれる。
//   王が負けたら負け =====
Games.army = {
  SET: ['H', 'H', 'H', 'B', 'B', 'B', 'L', 'L', 'L'], MAXT: 60,
  NAME: { H: '騎馬', B: '弓', L: '槍' },
  WIN: { H: 'B', B: 'L', L: 'H' },            // 左が右に勝つ
  fight(a, d) {        // 攻めた側から見た結果: 'a' 攻めた側の勝ち / 'd' 守った側の勝ち / 'b' 相打ち
    const A = Games.army; return a === d ? 'b' : A.WIN[a] === d ? 'a' : 'd';
  },
  guess(a, res) {      // 攻めた駒と結果から、守った駒が何だったか
    const A = Games.army; if (res === 'b') return a; if (res === 'a') return A.WIN[a];
    return Object.keys(A.WIN).find(k => A.WIN[k] === a);
  },
  // 列どうしの戦いを のせる(両方の画面で同じ計算)。att / def は 列(先頭が [0])
  clash(att, def, res) {
    if (res === 'a') def.shift(); else if (res === 'd') att.shift(); else { att.push(att.shift()); def.push(def.shift()); }
  },
  // 戦いの流れ: 攻めた側 am{c:自分の列, e:相手の列, r:駒} → 守った側 ar{res, kg:守った王が負けた} → 攻めた側 ko{a:攻めた王が負けた}
  //   列の番号は 送った側の向き。受けとった側は 2-c で読みかえる(向かい合っているので左右が逆)
  start(env) {
    const A = Games.army, myFirst = (env.slot === 0) !== env.flip, MAXT = A.MAXT;
    const MEMO = ['', '騎', '弓', '槍', '王?', '?'];
    env.root.innerHTML = `<div class="ar ar2">
      <div class="ar-status"></div>
      <div class="ar-info"><span class="op"></span><span class="mid"></span><span class="me"></span></div>
      <div class="ar-field2">
        <div class="ar-side op">${[...Array(9).keys()].map(i => `<i class="ar-c" data-s="op" data-i="${i}"></i>`).join('')}</div>
        <div class="ar-duel"><div class="ar-dm"></div><b class="ar-vs">VS</b><div class="ar-do"></div><p class="ar-dr"></p></div>
        <div class="ar-side me">${[...Array(9).keys()].map(i => `<i class="ar-c" data-s="me" data-i="${i}"></i>`).join('')}</div>
      </div>
      <div class="ar-foot"></div>
      <p class="ar-rule"><b class="h">騎馬</b> は <b class="b">弓</b> に勝つ ・ <b class="b">弓</b> は <b class="l">槍</b> に勝つ ・ <b class="l">槍</b> は <b class="h">騎馬</b> に勝つ<br>毎ターン 列の先頭どうしで1回戦う ・ 負けた駒は消える ・ 相打ちは おたがい列のいちばんうしろへ ・ 戦った駒は しゅるいがばれる ・ <b class="k">王</b>が負けたら負け</p>
    </div>`;
    const R = env.root, statusEl = $('.ar-status', R), foot = $('.ar-foot', R);
    const setStatus = (t, cls) => { statusEl.textContent = t; statusEl.className = 'ar-status ' + (cls || ''); };

    // じゅんび中は S[行*3+列](行0 = 先頭)。はじまったら me[列] = [先頭, …]
    let S = [];
    function randomSet() { const ks = shuffle(A.SET.slice()); S = ks.map(k => ({ k, o: 0 })); S[6 + Math.floor(Math.random() * 3)].king = 1; }
    randomSet();
    const me = [[], [], []], op = [[], [], []];
    let phase = 'set', myReady = false, oppReady = false, turn = '', sel = -1, memoOn = false, kingPick = false, pending = false, waitKo = false, over = false, moves = 0, lastAtk = null, kingLost = false;
    const deadOp = { H: 0, B: 0, L: 0 };

    const img = k => `<img src="${Img.url(k ? 'ar_' + k : 'ar_back')}" alt="">`;
    const crown = `<img class="crown" src="${Img.url('ar_K')}" alt="">`;
    function pieceHTML(p, mine) {
      if (mine) return img(p.k) + (p.king ? crown : '') + `<b>${p.king ? '王・' : ''}${A.NAME[p.k]}</b>` + (p.seen ? '<u title="相手にしゅるいがばれている">👁</u>' : '');
      return img(p.k) + (p.k ? '<s></s>' : '') + (p.king ? crown : '') + (p.memo ? `<em${p.k ? ' class="sm"' : ''}>${p.memo}</em>` : '') + (p.k ? `<b class="rv">${p.king ? '王・' : ''}${A.NAME[p.k]}</b>` : '');
    }
    function paint() {
      // 自分: 行 r = 列の r番目(上が先頭)。相手: 行 r = 列の (2-r)番目(下が先頭)
      R.querySelectorAll('.ar-side.me .ar-c').forEach(c => {
        const i = +c.dataset.i, r = Math.floor(i / 3), col = i % 3; let cls = 'ar-c', h = '';
        if (phase === 'set') { const p = S[i]; h = pieceHTML(p, true); cls += ' mine' + (p.king ? ' king' : '') + (i === sel ? ' sel' : ''); }
        else { const p = me[col][r]; if (p) { h = pieceHTML(p, true); cls += ' mine' + (p.king ? ' king' : '') + (r === 0 ? ' front' : ''); if (r === 0 && sel === col) cls += ' sel'; else if (r === 0 && turn === 'me' && !pending && !over && sel < 0) cls += ' can'; } }
        c.className = cls; c.innerHTML = h;
      });
      R.querySelectorAll('.ar-side.op .ar-c').forEach(c => {
        const i = +c.dataset.i, r = Math.floor(i / 3), col = i % 3, d = 2 - r; let cls = 'ar-c', h = '';
        const p = phase === 'play' ? op[col][d] : { k: null };
        if (p) { h = pieceHTML(p, false); cls += ' enemy' + (p.k ? ' known' : '') + (phase === 'play' && d === 0 ? ' front' : ''); if (phase === 'play' && d === 0 && sel >= 0) cls += ' atk'; }
        c.className = cls; c.innerHTML = h;
      });
      const left = k => 3 - deadOp[k], src = phase === 'set' ? S : me.flat(), m = k => src.filter(p => p.k === k).length;
      $('.ar-info .op', R).innerHTML = phase === 'play' ? `あいて <span class="h">騎${left('H')}</span> <span class="b">弓${left('B')}</span> <span class="l">槍${left('L')}</span>` : 'あいて 9こ';
      $('.ar-info .me', R).innerHTML = `じぶん <span class="h">騎${m('H')}</span> <span class="b">弓${m('B')}</span> <span class="l">槍${m('L')}</span>`;
      $('.ar-info .mid', R).textContent = phase === 'play' ? `${moves} / ${MAXT}戦` : '';
    }
    function duel(mp, opk, res, mineAtk) {     // まん中に 今の戦いを出す
      const D = $('.ar-duel', R); D.classList.remove('show'); void D.offsetWidth; D.classList.add('show');
      const r = mineAtk ? res : res === 'a' ? 'd' : res === 'd' ? 'a' : 'b';   // 自分から見た結果
      $('.ar-dm', R).innerHTML = img(mp.k) + (mp.king ? crown : ''); $('.ar-do', R).innerHTML = img(opk);
      $('.ar-dm', R).className = 'ar-dm' + (r === 'd' ? ' lose' : r === 'a' ? ' win' : '');
      $('.ar-do', R).className = 'ar-do' + (r === 'a' ? ' lose' : r === 'd' ? ' win' : '');
      $('.ar-dr', R).textContent = (mineAtk ? 'こうげき: ' : 'ぼうぎょ: ') + (r === 'a' ? '勝ち!' : r === 'd' ? '負け…' : '相打ち → 列のうしろへ');
      $('.ar-dr', R).className = 'ar-dr ' + (r === 'a' ? 'good' : r === 'd' ? 'bad' : '');
      const p = FX.at(D); FX.burst(p.x, p.y, { count: 26, speed: 300, colors: ['#fff', '#ffd166', '#ff7b00'] }); FX.shake(D);
    }
    function setFoot() {
      if (phase === 'set') {
        foot.innerHTML = myReady ? '<p class="ar-hint">あいてを待っています…</p>' : `<p class="ar-hint">${kingPick ? '王にする駒をタップ' : '2つの駒をタップすると入れかわる。上の行が 列の先頭'}</p><div class="ar-btns"><button class="btn" data-a="rand">おまかせ</button><button class="btn ${kingPick ? 'on' : ''}" data-a="king">王をえらぶ</button><button class="btn primary" data-a="ok">じゅんびOK</button></div>`;
      } else foot.innerHTML = over ? '' : `<div class="ar-btns"><button class="btn ${memoOn ? 'on' : ''}" data-a="memo">メモ${memoOn ? '中: 相手の駒をタップ' : '(相手の駒に印)'}</button></div>`;
    }
    foot.addEventListener('click', e => {
      const a = e.target.dataset && e.target.dataset.a; if (!a) return;
      if (a === 'rand' && !myReady) { randomSet(); sel = -1; kingPick = false; Snd.play('card'); }
      else if (a === 'king' && !myReady) { kingPick = !kingPick; sel = -1; Snd.play('tap'); }
      else if (a === 'ok' && !myReady) { myReady = true; sel = -1; kingPick = false; Snd.play('ok'); env.send({ t: 'aq' }); tryStart(); }
      else if (a === 'memo') { memoOn = !memoOn; sel = -1; Snd.play('tap'); }
      paint(); setFoot();
    });
    R.querySelector('.ar-field2').addEventListener('click', e => {
      const c = e.target.closest('.ar-c'); if (!c) return; const i = +c.dataset.i, side = c.dataset.s, r = Math.floor(i / 3), col = i % 3;
      if (phase === 'set') {
        if (myReady || side !== 'me') return;
        if (kingPick) { S.forEach(q => delete q.king); S[i].king = 1; kingPick = false; Snd.play('ok'); setFoot(); paint(); return; }
        if (sel < 0) { sel = i; Snd.play('select'); } else { if (i !== sel) { [S[i], S[sel]] = [S[sel], S[i]]; Snd.play('place'); } sel = -1; }
        paint(); return;
      }
      if (side === 'op' && memoOn) { const p = op[col][2 - r]; if (p) { p.memo = MEMO[(MEMO.indexOf(p.memo || '') + 1) % MEMO.length]; Snd.play('key'); paint(); } return; }
      if (turn !== 'me' || pending || over) return;
      if (side === 'me') { if (r === 0 && me[col][0]) { sel = sel === col ? -1 : col; Snd.play('select'); } else { sel = -1; if (me[col][r]) { Snd.play('error'); UI.toast('戦えるのは 列の先頭だけ'); } } paint(); return; }
      if (sel < 0) { Snd.play('error'); UI.toast('先に 自分の先頭の駒をえらんでね'); return; }
      if (2 - r === 0 && op[col][0]) attack(sel, col); else { Snd.play('error'); UI.toast('ねらえるのは 相手の列の先頭だけ'); }
    });

    function tryStart() {
      if (!myReady || !oppReady || phase !== 'set') return;
      for (let c = 0; c < 3; c++) { me[c] = [S[c], S[3 + c], S[6 + c]]; op[c] = [0, 1, 2].map(() => ({ k: null, memo: '', o: 1 })); }
      phase = 'play'; setFoot(); Snd.play('start'); setStatus('いくさ かいし!', 'hot'); paint();
      env.later(() => setTurn(myFirst ? 'me' : 'op'), 900);
    }
    function setTurn(t) {
      if (over) return; turn = t; sel = -1; pending = false;
      if (moves >= MAXT) return timeUp();
      setStatus(t === 'me' ? 'あなたの番: 自分の先頭 → 相手の先頭 をタップ' : 'あいての番…', t === 'me' ? 'good' : '');
      if (t === 'me') Snd.play('select');
      paint();
    }
    function attack(cm, ce) {
      sel = -1; moves++; pending = true; lastAtk = { cm, ce };
      Snd.play('clash'); setStatus(`${A.NAME[me[cm][0].k]}で こうげき!`, 'hot');
      env.send({ t: 'am', c: cm, e: ce, r: me[cm][0].k }); paint();
    }
    function finish(kind, why) {
      if (over) return; over = true; turn = ''; setFoot(); paint();
      setStatus(why, kind === 'win' ? 'good' : kind === 'lose' ? 'bad' : '');
      env.send({ t: 'az', b: me.map(col => col.map(p => [p.k, p.king ? 1 : 0])) });
      env.later(() => env.result({ kind, title: kind === 'win' ? 'かち!' : kind === 'lose' ? 'まけ…' : 'ひきわけ', sub: `${why}<br><small>「盤面を見る」で相手の駒の正体が見られるよ</small>`, peek: true }), 2000);
    }
    function timeUp() {
      const a = me.flat().length, b = op.flat().length;
      finish(a > b ? 'win' : a < b ? 'lose' : 'draw', `${MAXT}戦で時間切れ(のこり ${a}こ 対 ${b}こ)`);
    }
    function endCheck(myKing, opKing) {
      if (opKing) { finish('win', 'あいての王を たおした!'); return true; }
      if (myKing) { finish('lose', '王が やられた…'); return true; }
      const a = me.flat().length, b = op.flat().length;
      if (!b) { finish('win', 'あいての駒を ぜんぶ たおした!'); return true; }
      if (!a) { finish('lose', '駒が ぜんぶ やられた…'); return true; }
      return false;
    }
    function reveal(res, att, def) {   // 戦いのあと: 生きのこった駒は しゅるいがばれる。消えた相手の駒を数える
      [att, def].forEach(p => { if (p.o === 1) { if (p.memo !== '王?') p.memo = ''; } else p.seen = 1; });
      if (res === 'a' && def.o === 1) deadOp[def.k]++; else if (res === 'd' && att.o === 1) deadOp[att.k]++;
    }

    paint(); setFoot(); setStatus('隊列をならべて、王をえらぼう', 'hot');
    return {
      msg(m) {
        if (m.t === 'aq') { oppReady = true; if (myReady) tryStart(); else UI.toast('あいては じゅんびOK'); }
        else if (m.t === 'am') {                   // 相手が攻めてきた
          const ac = 2 - m.c, dc = 2 - m.e, att = op[ac][0], def = me[dc][0]; moves++;
          att.k = m.r;
          const res = A.fight(m.r, def.k), kg = def.king && res === 'a';
          env.send({ t: 'ar', res, kg: kg ? 1 : 0 });
          A.clash(op[ac], me[dc], res); reveal(res, att, def); Snd.play(res === 'd' ? 'super' : 'dmg'); duel(def, m.r, res, false);
          setStatus(`攻められた! ${A.NAME[m.r]} 対 ${A.NAME[def.k]}${def.king ? '(王)' : ''} → ${res === 'a' ? 'やられた…' : res === 'd' ? 'まもりきった!' : '相打ち'}`, res === 'd' ? 'good' : res === 'a' ? 'bad' : '');
          waitKo = true; kingLost = kg; paint();   // 攻めた王が負けたかの知らせ(ko)を待つ
        }
        else if (m.t === 'ko' && waitKo) { waitKo = false; if (!endCheck(kingLost, !!m.a)) env.later(() => setTurn('me'), 1100); }
        else if (m.t === 'ar' && lastAtk) {        // 自分の こうげきの結果
          const { cm, ce } = lastAtk, att = me[cm][0], def = op[ce][0], dk = A.guess(att.k, m.res);
          def.k = dk; if (m.kg) def.king = 1;
          const myKing = att.king && m.res === 'd';
          env.send({ t: 'ko', a: myKing ? 1 : 0 });
          A.clash(me[cm], op[ce], m.res); reveal(m.res, att, def); Snd.play(m.res === 'a' ? 'super' : 'dmg'); duel(att, dk, m.res, true);
          setStatus(`${A.NAME[att.k]} 対 ${A.NAME[dk]}${m.kg ? '(王!)' : ''} → ${m.res === 'a' ? '勝った!' : m.res === 'd' ? '負けた…' : '相打ち'}`, m.res === 'a' ? 'good' : m.res === 'd' ? 'bad' : '');
          lastAtk = null; turn = 'op'; paint();
          if (!endCheck(myKing, !!m.kg)) env.later(() => { if (turn === 'op' && !over) setStatus('あいての番…'); }, 1400);
        }
        else if (m.t === 'az') {                   // 終わったあと 相手の隊列を見せる(向かい合わせなので列を逆に)
          m.b.forEach((col, c) => { const theirs = op[2 - c]; col.forEach(([k, kg], d) => { if (theirs[d]) { theirs[d].k = k; if (kg) theirs[d].king = 1; } }); }); paint();
        }
      }
    };
  }
};
