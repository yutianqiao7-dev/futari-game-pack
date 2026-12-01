'use strict';
// ===== うそつきダイス: 自分のサイコロだけ見える。「2人ぜんぶで ◯の目が ◯こ以上ある」と宣言を上げていくか、ダウトする。
//   1の目は どの目としても数える。ダウトで負けた方はサイコロが1こへる。先にサイコロが0になった方の負け =====
Games.dice = {
  start(env) {
    const START = 5, myFirst = (env.slot === 0) !== env.flip;
    const die = (f, cls) => `<img class="dc-die ${cls || ''}" src="${Img.url('dc_' + f)}" alt="${f}" draggable="false">`;
    env.root.innerHTML = `<div class="dc">
      <div class="dc-status"></div>
      <div class="dc-side opp"><span>あいて</span><div class="dc-cups"></div></div>
      <div class="dc-table">
        <div class="dc-bid"><small>いまの宣言</small><div class="dc-bidv">—</div><em class="dc-who"></em></div>
        <div class="dc-reveal"></div>
      </div>
      <div class="dc-side me"><span>じぶん</span><div class="dc-mine"></div></div>
      <div class="dc-ctrl">
        <div class="dc-pick"><div class="dc-cnt"><button data-c="-1">−</button><b>1</b><button data-c="1">＋</button><small>こ以上</small></div>
          <div class="dc-faces">${[2, 3, 4, 5, 6].map(f => `<button data-f="${f}">${die(f)}</button>`).join('')}</div></div>
        <div class="dc-btns"><button class="btn primary dc-say">宣言する</button><button class="btn dc-doubt">ダウト!</button></div>
        <p class="dc-rule">1の目(赤)は どの目としても数える ・ 宣言は「数をふやす」か「同じ数で大きい目」</p>
      </div>
    </div>`;
    const R = env.root, statusEl = $('.dc-status', R), sayBtn = $('.dc-say', R), doubtBtn = $('.dc-doubt', R), cntEl = $('.dc-cnt b', R);
    const setStatus = (t, cls) => { statusEl.textContent = t; statusEl.className = 'dc-status ' + (cls || ''); };

    let n = [START, START], mine = [], opp = null, bid = null, bidder = -1, turn = '', starter = myFirst ? 0 : 1, busy = false, over = false, selC = 1, selF = 0, round = 0;
    const valid = (c, f) => f >= 2 && f <= 6 && c >= 1 && c <= n[0] + n[1] && (!bid || c > bid.c || (c === bid.c && f > bid.f));
    function paint() {
      $('.dc-mine', R).innerHTML = mine.map(f => die(f, bid && (f === 1 || f === bid.f) ? 'hl' : '')).join('');
      $('.dc-cups', R).innerHTML = Array.from({ length: n[1] }, () => '<i class="dc-cup"></i>').join('') || '<small>なし</small>';
      $('.dc-bidv', R).innerHTML = bid ? `<b>${bid.c}</b>こ以上 ${die(bid.f)}` : '—';
      $('.dc-who', R).textContent = bid ? (bidder === 0 ? '(じぶんの宣言)' : '(あいての宣言)') : '';
      cntEl.textContent = selC;
      R.querySelectorAll('.dc-faces button').forEach(b => { b.classList.toggle('on', +b.dataset.f === selF); b.disabled = !valid(selC, +b.dataset.f) && !(selF === +b.dataset.f); });
      const my = turn === 'me' && !busy && !over;
      sayBtn.disabled = !my || !selF || !valid(selC, selF); doubtBtn.disabled = !my || !bid;
      R.querySelector('.dc-ctrl').classList.toggle('off', !my);
    }
    function minRaise() {     // 次に出せる いちばん小さい宣言に合わせる
      if (!bid) { selC = 1; selF = 0; return; }
      if (bid.f < 6) { selC = bid.c; selF = 0; } else { selC = bid.c + 1; selF = 0; }
    }
    R.querySelector('.dc-cnt').addEventListener('click', e => { const c = e.target.dataset && e.target.dataset.c; if (c == null) return; selC = clamp(selC + +c, 1, n[0] + n[1]); if (selF && !valid(selC, selF)) selF = 0; Snd.play('key'); paint(); });
    R.querySelector('.dc-faces').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (!b) return; const f = +b.dataset.f; if (!valid(selC, f)) { Snd.play('error'); return; } selF = f; Snd.play('select'); paint(); });
    sayBtn.addEventListener('click', () => {
      if (sayBtn.disabled) return; bid = { c: selC, f: selF }; bidder = 0; Snd.play('card'); env.send({ t: 'db', c: selC, f: selF });
      setStatus(`「${selC}こ以上 ${selF}の目」と宣言`, ''); setTurn('op');
    });
    doubtBtn.addEventListener('click', () => { if (doubtBtn.disabled) return; Snd.play('alarm'); env.send({ t: 'dd' }); doubt(0); });

    function newRound() {
      if (over) return; round++; busy = false; bid = null; bidder = -1; opp = null;
      mine = Array.from({ length: n[0] }, () => 1 + Math.floor(Math.random() * 6)).sort((a, b) => a - b);
      $('.dc-reveal', R).innerHTML = ''; Snd.play('card');
      $('.dc-mine', R).classList.add('roll'); setTimeout(() => $('.dc-mine', R).classList.remove('roll'), 500);
      setTurn(starter === 0 ? 'me' : 'op');
      if (early) { const m = early; early = null; onMsg(m); }
    }
    function setTurn(t) {
      turn = t; minRaise();
      if (t === 'me') setStatus(bid ? 'あなたの番: 宣言を上げる? それとも ダウト?' : `ラウンド${round}: あなたから宣言しよう`, 'good');
      else setStatus(bid ? 'あいての番…' : `ラウンド${round}: あいてが考えています…`);
      paint();
    }
    // ダウト: おたがいのサイコロを見せ合って数える
    let doubter = -1, early = null;   // early: 次のラウンドの準備前に届いた相手の宣言
    function doubt(who) { busy = true; doubter = who; turn = ''; env.send({ t: 'dv', d: mine }); setStatus(who === 0 ? 'ダウト! サイコロを見せ合う…' : 'あいてが ダウト! サイコロを見せ合う…', 'hot'); paint(); judge(); }
    function judge() {
      if (!busy || !opp) return;
      const cnt = [...mine, ...opp].filter(f => f === 1 || f === bid.f).length, ok = cnt >= bid.c;
      const loser = ok ? doubter : bidder;                        // 宣言どおりなら ダウトした方の負け
      $('.dc-reveal', R).innerHTML = `<div class="dc-row"><small>あいて</small>${opp.map(f => die(f, f === 1 || f === bid.f ? 'hl' : 'dim')).join('')}</div>
        <div class="dc-row"><small>じぶん</small>${mine.map(f => die(f, f === 1 || f === bid.f ? 'hl' : 'dim')).join('')}</div>
        <div class="dc-count">${bid.f}の目(1をふくむ)は <b>${cnt}こ</b> → 宣言は <b class="${ok ? 'good' : 'bad'}">${ok ? 'ほんとう' : 'うそ'}</b></div>`;
      paint(); Snd.play('flip');
      env.later(() => {
        n[loser]--; starter = loser; Snd.play(loser === 0 ? 'dmg' : 'super'); if (loser === 0) Snd.vibrate(120);
        setStatus(loser === 0 ? 'あなたのサイコロが 1こへった…' : 'あいてのサイコロが 1こへった!', loser === 0 ? 'bad' : 'good');
        const p = FX.at($(loser === 0 ? '.dc-mine' : '.dc-cups', R)); FX.text(p.x, p.y, '-1', loser === 0 ? '#ff8fa8' : '#ffd166', 40);
        paint();
        if (n[0] <= 0 || n[1] <= 0) { over = true; env.later(() => env.result({ kind: n[0] > 0 ? 'win' : 'lose', title: n[0] > 0 ? 'かち!' : 'まけ…', sub: `のこりのサイコロ じぶん ${n[0]}こ ・ あいて ${n[1]}こ` }), 1500); }
        else env.later(newRound, 2600);
      }, 1500);
    }

    setStatus('サイコロを ふります…', 'hot'); env.later(newRound, 900);
    function onMsg(m) {
        if (m.t === 'db' && (busy || !mine.length)) { early = m; return; }
        if (m.t === 'db') { bid = { c: m.c, f: m.f }; bidder = 1; Snd.play('card'); setStatus(`あいて「${m.c}こ以上 ${m.f}の目」`, 'hot'); setTurn('me'); }
        else if (m.t === 'dd') { Snd.play('alarm'); doubt(1); }
        else if (m.t === 'dv') { opp = m.d; judge(); }
    }
    return { msg: onMsg };
  }
};
