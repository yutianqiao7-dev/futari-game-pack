'use strict';
// ===== 暗号ブレイカー: おたがい4けたの暗号(数字はすべてちがう)をかくし、交代で推理する。
//   ヒット = 数字も場所も同じ / ブロー = 数字は合っているが場所がちがう。先に当てたほうの勝ち(後手にも最後の1回) =====
Games.code = {
  start(env) {
    const LEN = 4, MAXG = 12, myFirst = (env.slot === 0) !== env.flip;
    const gem = (k, n) => Array.from({ length: n }, () => `<img src="${Img.url(k ? 'cd_blue' : 'cd_red')}" alt="">`).join('');
    const judge = (sec, g) => { let h = 0, b = 0; for (let i = 0; i < LEN; i++) { if (g[i] === sec[i]) h++; else if (sec.includes(g[i])) b++; } return { h, b }; };

    env.root.innerHTML = `<div class="cd">
      <div class="cd-head"><img class="cd-vault" src="${Img.url('cd_vault')}" alt=""><div><div class="cd-status"></div><div class="cd-secret">あなたの暗号 <b>----</b></div></div></div>
      <div class="cd-tabs"><button data-v="me" class="on">じぶんの推理</button><button data-v="op">あいての推理</button></div>
      <div class="cd-logs"><ol class="cd-log me"></ol><ol class="cd-log op"></ol></div>
      <div class="cd-memo">${[...Array(10).keys()].map(d => `<button data-m="${d}">${d}</button>`).join('')}<small>メモ: タップで消せる</small></div>
      <div class="cd-input"><div class="cd-slots">${'<b></b>'.repeat(LEN)}</div>
        <div class="cd-keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map(d => `<button data-k="${d}">${d}</button>`).join('')}<button data-k="c" class="sub">けす</button></div>
        <button class="btn primary cd-go" disabled></button></div>
    </div>`;
    const R = env.root, statusEl = $('.cd-status', R), goBtn = $('.cd-go', R), logMe = $('.cd-log.me', R), logOp = $('.cd-log.op', R);
    const setStatus = (t, cls) => { statusEl.textContent = t; statusEl.className = 'cd-status ' + (cls || ''); };

    let phase = 'set', secret = '', entry = '', myReady = false, oppReady = false, turn = '', pending = false, over = false;
    let gMe = 0, gOp = 0, solvedMe = false, solvedOp = false;

    function paintSlots() { R.querySelectorAll('.cd-slots b').forEach((b, i) => { b.textContent = entry[i] || ''; b.classList.toggle('cur', i === entry.length); }); paintGo(); }
    function paintGo() {
      if (phase === 'set') { goBtn.textContent = myReady ? 'あいてを待っています…' : 'この暗号にする'; goBtn.disabled = myReady || entry.length < LEN; }
      else { goBtn.textContent = turn === 'me' ? '推理する!' : 'あいての番…'; goBtn.disabled = over || turn !== 'me' || pending || entry.length < LEN; }
    }
    R.querySelector('.cd-keys').addEventListener('click', e => {
      const k = e.target.dataset && e.target.dataset.k; if (k == null || over || (phase === 'set' && myReady)) return;
      if (k === 'c') { entry = entry.slice(0, -1); Snd.play('back'); }
      else if (entry.length < LEN) { if (entry.includes(k)) { Snd.play('error'); UI.toast('同じ数字は使えないよ'); return; } entry += k; Snd.play('key'); }
      paintSlots();
    });
    R.querySelector('.cd-memo').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; b.classList.toggle('x'); Snd.play('tap'); });
    R.querySelector('.cd-tabs').addEventListener('click', e => { const v = e.target.dataset && e.target.dataset.v; if (v) { Snd.play('tap'); showTab(v); } });
    function showTab(v) { R.querySelectorAll('.cd-tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); logMe.classList.toggle('on', v === 'me'); logOp.classList.toggle('on', v === 'op'); }
    goBtn.addEventListener('click', () => {
      if (goBtn.disabled) return;
      if (phase === 'set') {
        secret = entry; entry = ''; myReady = true; Snd.play('ok'); $('.cd-secret b', R).textContent = secret; env.send({ t: 'cr' }); paintSlots();
        setStatus(oppReady ? '' : 'あいての暗号を待っています…'); tryStart(); return;
      }
      pending = true; gMe++; const g = entry; entry = ''; paintSlots(); Snd.play('card');
      addRow(logMe, gMe, g, null); setStatus('推理中…', 'hot'); env.send({ t: 'cg', g });
    });
    function addRow(log, n, g, r) {
      const li = el('li', 'cd-row' + (r && r.h === LEN ? ' win' : ''), `<span class="cd-n">${n}</span><span class="cd-g">${[...g].map(d => `<b>${d}</b>`).join('')}</span><span class="cd-r">${r ? resHTML(r) : '<i class="cd-wait">…</i>'}</span>`);
      li.dataset.g = g; log.appendChild(li); log.scrollTop = log.scrollHeight; return li;
    }
    const resHTML = r => r.h === LEN ? '<em class="cd-open">解読!</em>' : (r.h || r.b ? `<span class="cd-h">${gem(0, r.h)}</span><span class="cd-b">${gem(1, r.b)}</span><small>${r.h}H ${r.b}B</small>` : '<small class="cd-zero">0H 0B</small>');

    function tryStart() {
      if (!(myReady && oppReady) || phase !== 'set') return;
      phase = 'play'; R.querySelector('.cd').classList.add('playing'); Snd.play('start'); setStatus('解読 かいし!', 'hot');
      env.later(() => setTurn(myFirst ? 'me' : 'op'), 900);
    }
    function setTurn(t) {
      if (over) return; turn = t; pending = false; paintGo();
      if (t === 'me') { setStatus(`あなたの番: 4けたを推理しよう(${gMe + 1}回目)`, 'good'); showTab('me'); Snd.play('select'); }
      else { setStatus('あいてが推理しています…'); }
    }
    // 両方の回数がそろった時に、どちらかが当てていれば終わり
    function next() {
      if (gMe === gOp && (solvedMe || solvedOp || gMe >= MAXG)) return finish();
      if (gMe > gOp) setTurn('op'); else if (gOp > gMe) setTurn('me'); else setTurn(myFirst ? 'me' : 'op');
      if (gMe !== gOp && (solvedMe || solvedOp)) setStatus(turn === 'me' ? '相手が解読した! 最後の1回で追いつけ!' : 'あなたが解読! 相手の最後の1回…', 'hot');
    }
    function finish() {
      over = true; paintGo();
      const k = solvedMe && solvedOp ? 'draw' : solvedMe ? 'win' : solvedOp ? 'lose' : 'draw';
      setStatus(k === 'win' ? '金庫をあけた!' : k === 'lose' ? '暗号をやぶられた…' : 'ひきわけ', k === 'win' ? 'good' : k === 'lose' ? 'bad' : '');
      env.send({ t: 'cs', s: secret });
      env.later(() => env.result({ kind: k, title: k === 'win' ? 'かち!' : k === 'lose' ? 'まけ…' : 'ひきわけ', sub: `解読までの回数 じぶん ${solvedMe ? gMe + '回' : '—'} ・ あいて ${solvedOp ? gOp + '回' : '—'}<br>あいての暗号は <b class="cd-reveal">${oppSecret || '?'}</b>` }), 1400);
    }
    let oppSecret = '';

    paintSlots(); setStatus('かくす暗号(4けた・同じ数字なし)を入れよう', 'hot'); showTab('me');
    return {
      msg(m) {
        if (m.t === 'cr') { oppReady = true; if (myReady) tryStart(); else UI.toast('あいては暗号を決めたよ'); }
        else if (m.t === 'cg') {                // 相手の推理を自分の暗号で判定する
          const r = judge(secret, m.g); gOp++; if (r.h === LEN) solvedOp = true;
          env.send({ t: 'ca', g: m.g, h: r.h, b: r.b });
          addRow(logOp, gOp, m.g, r); Snd.play(r.h === LEN ? 'hurt' : 'flip');
          if (r.h === LEN) { Snd.vibrate(200); FX.shake($('.cd-head', R)); }
          env.later(next, 1300);
        }
        else if (m.t === 'ca') {                // 自分の推理の結果
          const r = { h: m.h, b: m.b }; if (r.h === LEN) solvedMe = true;
          const li = logMe.lastChild; if (li) { li.querySelector('.cd-r').innerHTML = resHTML(r); if (r.h === LEN) li.classList.add('win'); li.classList.add('pop'); }
          if (r.h === LEN) { Snd.play('win'); const p = FX.at($('.cd-vault', R)); FX.burst(p.x, p.y, { count: 50, speed: 420, colors: ['#fff', '#ffd166', '#ff4d6d', '#4cc9f0'] }); setStatus('解読成功!', 'good'); }
          else { Snd.play(r.h ? 'super' : r.b ? 'select' : 'back'); setStatus(`${r.h}ヒット ${r.b}ブロー`, r.h ? 'good' : ''); }
          env.later(next, 1300);
        }
        else if (m.t === 'cs') oppSecret = m.s;
      }
    };
  }
};
