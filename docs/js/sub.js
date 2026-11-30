'use strict';
// ===== 潜水艦ステルス戦: 岩のある 8×8 の同じ海で、見えない潜水艦どうしが戦う。耐久3。
//   1ターン = ①いどう(ふつう1マス=向きがばれる / しずかに1〜2マス=何もばれない・2回まで / 動かない)
//            ②こうどう(ぎょらい=自分から3マス以内・まん中2ダメージ・まわり1ダメージ・自分も巻きこまれる / ソナー=相手の区画 / なにもしない)
//   当てられても「しずかに」で逃げられるので、1発当てたら終わり にならない =====
Games.sub = {
  rocks(seed) {      // 岩の位置(両方の端末とCOMで同じになる)
    const r = rng((seed ^ 0x5b1d) >>> 0), inner = [];
    for (let i = 0; i < 64; i++) { const x = i % 8, y = Math.floor(i / 8); if (x > 0 && x < 7 && y > 0 && y < 7) inner.push(i); }
    return shuffle(inner, r).slice(0, 7);
  },
  start(env) {
    const N = 8, C = N * N, HP = 3, RANGE = 3, SILENT = 2, SONAR_CD = 3, myFirst = (env.slot === 0) !== env.flip, PCT = 100 / N;
    const COLS = 'ABCDEFGH', DIRS = { n: [0, -1, '北(上)'], s: [0, 1, '南(下)'], w: [-1, 0, '西(左)'], e: [1, 0, '東(右)'] };
    const rocks = new Set(Games.sub.rocks(env.seed));
    const xy = i => [i % N, Math.floor(i / N)], name = i => COLS[i % N] + (Math.floor(i / N) + 1);
    const cheb = (a, b) => { const [ax, ay] = xy(a), [bx, by] = xy(b); return Math.max(Math.abs(ax - bx), Math.abs(ay - by)); };
    const quad = i => { const [x, y] = xy(i); return (y < 4 ? 0 : 2) + (x < 4 ? 0 : 1); }, QN = ['左上', '右上', '左下', '右下'];
    const free = (x, y) => x >= 0 && y >= 0 && x < N && y < N && !rocks.has(y * N + x);

    env.root.innerHTML = `<div class="sb">
      <div class="sb-status"></div>
      <div class="sb-hp"><div class="me"><span>じぶん</span><b></b><em class="sb-quiet"></em></div><div class="op"><span>あいて</span><b></b></div></div>
      <div class="sb-stage"><div class="sb-labels top">${[...COLS].map(c => `<b>${c}</b>`).join('')}</div><div class="sb-labels side">${[1, 2, 3, 4, 5, 6, 7, 8].map(n => `<b>${n}</b>`).join('')}</div>
        <div class="sb-board on"><div class="sb-water"></div><div class="sb-grid">${[...Array(C).keys()].map(i => `<i class="sb-c" data-i="${i}"></i>`).join('')}</div><div class="sb-fx"></div></div></div>
      <div class="sb-step"></div>
      <div class="sb-acts"></div>
      <ol class="sb-log"></ol>
    </div>`;
    const R = env.root, statusEl = $('.sb-status', R), board = $('.sb-board', R), acts = $('.sb-acts', R), stepEl = $('.sb-step', R), logEl = $('.sb-log', R);
    const setStatus = (t, cls) => { statusEl.textContent = t; statusEl.className = 'sb-status ' + (cls || ''); };
    const log = (t, cls) => { const li = el('li', cls || '', t); logEl.prepend(li); while (logEl.children.length > 40) logEl.lastChild.remove(); };

    let phase = 'set', pos = -1, hp = [HP, HP], silentLeft = SILENT, cd = 0, myReady = false, oppReady = false, sel = '', mv = null, memoOn = false, sonarQ = -1, oppPos = null, over = false;
    const memo = new Map();                       // 推理メモ: マス → 1(?) / 2(×)
    const mine = new Map(), theirs = new Map();   // 自分の ぎょらい(マス→相手へのダメージ) / 相手の ぎょらい(マス→自分へのダメージ)

    // --- 描画 ---
    function targets() {
      const s = new Set(); if (pos < 0) return s;
      const [x, y] = xy(pos);
      if (sel === 'normal') for (const [dx, dy] of Object.values(DIRS)) { if (free(x + dx, y + dy)) s.add((y + dy) * N + x + dx); }
      if (sel === 'silent') for (const [dx, dy] of Object.values(DIRS)) for (let n = 1; n <= 2; n++) { if (!free(x + dx * n, y + dy * n)) break; s.add((y + dy * n) * N + x + dx * n); }
      if (sel === 'fire') for (let i = 0; i < C; i++) if (i !== pos && !rocks.has(i) && cheb(i, pos) <= RANGE) s.add(i);
      return s;
    }
    function paint() {
      const tg = targets();
      board.querySelectorAll('.sb-c').forEach(c => {
        const i = +c.dataset.i; let cls = 'sb-c', h = '';
        if (rocks.has(i)) { cls += ' rock'; h += `<img class="sb-rock" src="${Img.url('sb_rock' + (i % 3))}" alt="">`; }
        if (sonarQ >= 0 && quad(i) === sonarQ) cls += ' sonar';
        if (tg.has(i)) cls += ' can' + (sel === 'fire' && cheb(i, pos) <= 1 ? ' self' : '');
        if (theirs.has(i)) cls += ' hitme';
        const mk = memo.get(i); if (mk) h += `<em class="sb-memo m${mk}">${mk === 1 ? '?' : '×'}</em>`;
        if (mine.has(i)) h += `<span class="sb-res r${mine.get(i)}">${['0', '-1', '-2'][mine.get(i)]}</span>`;
        if (i === pos) h += `<img class="sb-sub${hp[0] <= 0 ? ' dead' : ''}" src="${Img.url('sb_sub')}" alt="">`;
        if (oppPos === i) h += `<img class="sb-sub enemy" src="${Img.url('sb_sub')}" alt="">`;
        c.className = cls; c.innerHTML = h;
      });
      const pips = n => [...Array(HP).keys()].map(k => `<i class="${k < n ? 'on' : ''}"></i>`).join('');
      $('.sb-hp .me b', R).innerHTML = pips(hp[0]); $('.sb-hp .op b', R).innerHTML = pips(hp[1]);
      $('.sb-quiet', R).textContent = phase === 'set' ? '' : `しずかに あと${silentLeft}`;
      board.classList.toggle('aim', !!sel);
    }
    function paintActs() {
      const memoBtn = `<button class="btn sb-act sb-memo-btn ${memoOn ? 'on' : ''}" data-a="memo"><b>メモ</b><small>${memoOn ? '?→×→消す' : '推理の印'}</small></button>`;
      if (phase === 'set') {
        stepEl.innerHTML = '<span><b>あそびかた</b> 1ターンに「①いどう → ②こうどう」。ぎょらいは自分から3マス以内で、まん中2・まわり1ダメージ(自分も巻きこまれる)。耐久3。</span>';
        acts.innerHTML = myReady ? '<p class="sb-hint">あいてを待っています…</p>' : `<p class="sb-hint">岩のないマスをタップして 潜水艦をかくそう</p><button class="btn primary" data-a="ok" ${pos >= 0 ? '' : 'disabled'}>ここにかくれる</button>`; return;
      }
      if (over) { stepEl.innerHTML = ''; acts.innerHTML = ''; return; }
      if (phase === 'move') {
        stepEl.innerHTML = '<b class="on">① いどう</b><span>→</span><b>② こうどう</b>';
        acts.innerHTML = `<button class="btn sb-act ${sel === 'normal' ? 'on' : ''}" data-a="normal"><b>いどう</b><small>1マス・向きがばれる</small></button>
          <button class="btn sb-act ${sel === 'silent' ? 'on' : ''}" data-a="silent" ${silentLeft ? '' : 'disabled'}><b>しずかに</b><small>1〜2マス・ばれない(あと${silentLeft})</small></button>
          <button class="btn sb-act" data-a="stay"><b>動かない</b><small>その場にとどまる</small></button>${memoBtn}`;
      } else if (phase === 'act') {
        stepEl.innerHTML = '<b>① いどう</b><span>→</span><b class="on">② こうどう</b>';
        acts.innerHTML = `<button class="btn sb-act ${sel === 'fire' ? 'on' : ''}" data-a="fire"><b>ぎょらい</b><small>3マス以内</small></button>
          <button class="btn sb-act" data-a="sonar" ${cd ? 'disabled' : ''}><b>ソナー</b><small>${cd ? 'あと' + cd + 'ターン' : '相手の区画'}</small></button>
          <button class="btn sb-act" data-a="none"><b>なにもしない</b><small>そっと待つ</small></button>${memoBtn}`;
      } else { stepEl.innerHTML = '<span>あいての番</span>'; acts.innerHTML = `<p class="sb-hint">あいてが考えています…</p>${memoBtn}`; }
    }

    // --- 操作 ---
    acts.addEventListener('click', e => {
      const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; const a = b.dataset.a;
      if (a === 'memo') { memoOn = !memoOn; if (memoOn) sel = ''; Snd.play('tap'); paint(); paintActs(); return; }
      if (a === 'ok') { if (pos < 0 || myReady) return; myReady = true; Snd.play('ok'); env.send({ t: 'sr' }); paintActs(); tryStart(); return; }
      memoOn = false;
      if (phase === 'move') {
        if (a === 'stay') { mv = { k: 'x' }; sel = ''; Snd.play('tap'); toAct(); return; }
        sel = sel === a ? '' : a; Snd.play('tap');
        setStatus(sel === 'normal' ? '光っているマスへ 1マス いどう' : sel === 'silent' ? '光っているマスへ しずかに いどう' : '①いどう を えらぼう', 'good');
      } else if (phase === 'act') {
        if (a === 'fire') { sel = sel === 'fire' ? '' : 'fire'; Snd.play('tap'); setStatus(sel ? 'ねらうマスをタップ(赤いマスは自分も巻きこまれる)' : '②こうどう を えらぼう', 'good'); }
        else if (a === 'sonar') { sel = ''; log('あなた: ' + moveText(mv, true) + ' → ソナー', 'me'); send({ a: 's' }); Snd.play('sonar'); setStatus('ソナー発信…', 'hot'); return; }
        else if (a === 'none') { sel = ''; log('あなた: ' + moveText(mv, true) + ' → なにもしない', 'me'); send({ a: 'n' }); endMyTurn(); return; }
      }
      paint(); paintActs();
    });
    board.addEventListener('click', e => {
      const c = e.target.closest('.sb-c'); if (!c) return; const i = +c.dataset.i;
      if (phase === 'set') { if (myReady) return; if (rocks.has(i)) { Snd.play('error'); return; } pos = i; Snd.play('place'); paint(); paintActs(); return; }
      if (memoOn || !sel) {               // メモ: ? → × → 消す(何もえらんでいない時のタップもメモになる)
        if (i === pos) return;
        const v = ((memo.get(i) || 0) + 1) % 3; if (v) memo.set(i, v); else memo.delete(i); Snd.play('key'); paint(); return;
      }
      if (!targets().has(i)) { Snd.play('error'); FX.shake(c); return; }
      if (phase === 'move') {
        const [x0, y0] = xy(pos), [x, y] = xy(i), d = x > x0 ? 'e' : x < x0 ? 'w' : y > y0 ? 's' : 'n';
        if (sel === 'silent') { silentLeft--; mv = { k: 'q' }; } else mv = { k: d };
        pos = i; sel = ''; Snd.play('splash'); toAct(); return;
      }
      if (phase === 'act' && sel === 'fire') {
        const sd = cheb(i, pos) <= 1 ? 1 : 0; hp[0] = Math.max(0, hp[0] - sd); sel = '';
        Snd.play('fire'); torpedo(i);
        log('あなた: ' + moveText(mv, true) + ` → ${name(i)} にぎょらい` + (sd ? '(自分も -1)' : ''), 'me');
        setStatus(`${name(i)} に ぎょらい発射!`, 'hot'); send({ a: 'f', i, sd, hp: hp[0] });
      }
    });
    function moveText(m, me) {
      if (!m) return '';
      if (m.k === 'q') return me ? 'しずかに いどう' : 'しずかに いどうした(1〜2マス・向きは不明)';
      if (m.k === 'x') return me ? '動かない' : '動かなかった';
      return DIRS[m.k][2] + 'へ 1マス' + (me ? '' : ' いどうした');
    }
    function toAct() { phase = 'act'; setStatus('②こうどう: ぎょらい・ソナー・なにもしない', 'good'); paint(); paintActs(); }
    function send(o) { phase = 'wait'; env.send(Object.assign({ t: 'st', mv: mv.k }, o)); paint(); paintActs(); }
    function endMyTurn() { phase = 'wait'; paint(); paintActs(); if (!checkEnd()) env.later(() => setTurn('op'), 900); }
    function tryStart() {
      if (!(myReady && oppReady) || phase !== 'set') return;
      phase = 'wait'; Snd.play('sonar'); setStatus('作戦かいし!', 'hot'); log('作戦かいし。相手は同じ海のどこかにいる!');
      env.later(() => setTurn(myFirst ? 'me' : 'op'), 900);
    }
    function setTurn(t) {
      if (over) return; sel = ''; mv = null;
      if (t === 'me') { if (cd > 0) cd--; phase = 'move'; setStatus('あなたの番: ①いどう を えらぼう', 'good'); Snd.play('select'); }
      else { phase = 'wait'; setStatus('あいての番…'); }
      paint(); paintActs();
    }
    function checkEnd() {
      if (hp[0] > 0 && hp[1] > 0) return false;
      if (over) return true; over = true;
      const k = hp[0] <= 0 && hp[1] <= 0 ? 'draw' : hp[1] <= 0 ? 'win' : 'lose';
      setStatus(k === 'win' ? 'てきの潜水艦を しずめた!' : k === 'lose' ? '潜水艦が しずめられた…' : '相打ち…', k === 'win' ? 'good' : k === 'lose' ? 'bad' : '');
      env.send({ t: 'sz', p: pos }); paint(); paintActs();
      env.later(() => env.result({ kind: k, title: k === 'win' ? 'かち!' : k === 'lose' ? 'まけ…' : 'ひきわけ', sub: (k === 'win' ? 'みごとな推理!' : k === 'lose' ? 'つぎは見つからないように' : 'どちらも しずんだ') + '<br><small>「盤面を見る」で、相手がどこにいたか見られるよ</small>', peek: true }), 2600);
      return true;
    }
    // --- 演出 ---
    const at = i => ({ left: ((i % N) + 0.5) * PCT + '%', top: (Math.floor(i / N) + 0.5) * PCT + '%' });
    function torpedo(i) { const f = el('img', 'sb-torp'); f.src = Img.url('sb_torpedo'); Object.assign(f.style, at(i)); $('.sb-fx', R).appendChild(f); setTimeout(() => f.remove(), 700); }
    function blast(i, d) {
      const p = FX.at(board.querySelector(`.sb-c[data-i="${i}"]`));
      const s = el('img', 'sb-splash'); s.src = Img.url(d === 2 ? 'mn_explosion' : 'sb_splash'); Object.assign(s.style, at(i)); $('.sb-fx', R).appendChild(s); setTimeout(() => s.remove(), 900);
      const ring = el('i', 'sb-blast'); Object.assign(ring.style, at(i)); $('.sb-fx', R).appendChild(ring); setTimeout(() => ring.remove(), 900);
      if (d) { Snd.play('boom'); Snd.vibrate(140); FX.shake($('.sb-stage', R)); FX.burst(p.x, p.y, { count: 40, speed: 380, colors: ['#fff', '#ffd166', '#ff7b00'], size: 6 }); }
      else { Snd.play('splash'); FX.burst(p.x, p.y, { count: 22, speed: 220, up: 150, colors: ['#fff', '#caf0f8', '#90e0ef'], g: 700 }); }
    }

    paint(); paintActs(); setStatus('潜水艦を かくす場所を決めよう', 'hot');
    return {
      msg(m) {
        if (m.t === 'sr') { oppReady = true; if (myReady) tryStart(); else UI.toast('あいては かくれたよ'); }
        else if (m.t === 'st') {             // 相手のターン(いどう + こうどう)
          const mvm = { k: m.mv }; if (m.mv !== 'x') sonarQ = -1;
          let txt = 'あいて: ' + moveText(mvm, false);
          if (m.a === 'f') {
            const d = m.i === pos ? 2 : cheb(m.i, pos) <= 1 ? 1 : 0; hp[0] = Math.max(0, hp[0] - d); hp[1] = m.hp;
            theirs.set(m.i, d); env.send({ t: 'sx', i: m.i, d, hp: hp[0] });
            torpedo(m.i); setTimeout(() => blast(m.i, d), 600);
            txt += ` → ${name(m.i)} にぎょらい(${['はずれ', 'かすった! -1', '直撃!! -2'][d]})` + (m.sd ? ' ※相手も巻きこまれた' : '');
            setStatus(d === 2 ? '直撃された! しずかに逃げよう' : d === 1 ? 'かすった! 近くにいるぞ' : `${name(m.i)} に ぎょらい。相手は そこから3マス以内にいる`, d ? 'bad' : 'hot');
          } else if (m.a === 's') { env.send({ t: 'sq', q: quad(pos) }); txt += ' → ソナー(区画を知られた)'; setStatus('ソナーで 区画を知られた!', 'bad'); Snd.play('sonar'); }
          else { txt += ' → なにもしない'; setStatus('あいては ' + moveText(mvm, false), 'hot'); Snd.play('select'); }
          log(txt, 'op'); paint();
          if (!checkEnd()) env.later(() => setTurn('me'), m.a === 'f' ? 1700 : 1100);
        }
        else if (m.t === 'sx') {             // 自分の ぎょらいの結果
          mine.set(m.i, m.d); hp[1] = m.hp; setTimeout(() => blast(m.i, m.d), 600);
          log(`→ ${['はずれ(まわり1マスにも いない)', 'かすった! となりのどこかにいる', '直撃!! そのマスにいた'][m.d]}`, 'me');
          setStatus(['はずれ…', 'かすった! となりのどこかにいる', '直撃!!'][m.d], m.d ? 'good' : '');
          env.later(() => { paint(); endMyTurn(); }, 900);
        }
        else if (m.t === 'sq') { sonarQ = m.q; cd = SONAR_CD; log(`→ ソナー反応: あいては ${QN[m.q]}の区画`, 'me'); setStatus(`ソナー反応: ${QN[m.q]}の区画!`, 'good'); endMyTurn(); }
        else if (m.t === 'sz') { oppPos = m.p; paint(); }
      }
    };
  }
};
