'use strict';
// ===== COM(コンピューターの相手): 2P側のふりをして、通信と同じメッセージをやりとりする =====
const Com = {
  // start: ゲーム開始メッセージ / deliver: COMからプレイヤーへメッセージを届ける関数
  create(start, deliver) {
    let alive = true; const timers = [];
    const reply = m => { Promise.resolve().then(() => { if (alive) deliver(m); }); };
    const later = (fn, ms) => { timers.push(setTimeout(() => { if (alive) fn(); }, ms)); };
    const make = Com.brains[start.game];
    const brain = make ? make(start, reply, later) : null;
    return { msg(m) { if (alive && brain) brain(m); }, stop() { alive = false; timers.forEach(clearTimeout); } };
  },
  brains: {
    // --- エアホッケー: 自分の陣地にパックが来たら打ち返し、それ以外はゴール前で守る ---
    hockey(start, reply) {
      const W = 360, H = 640, MR = 27;
      let bx = W / 2, by = H - 90, last = performance.now(), wob = 0;
      return m => {
        if (m.t !== 'hs') return;
        const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
        const px = m.p[0] + m.p[2] * 0.06, py = m.p[1] + m.p[3] * 0.06;
        let tx = W / 2, ty = H - 95, sp = 380;
        if (m.ph === 'play') {
          if (py > H / 2 - 12) {
            sp = 640;
            if (py < by - 6) { tx = px; ty = py - 8; }                                   // パックが前にある: つっこんで打つ
            else { tx = px + (bx < px ? -46 : 46); ty = Math.min(H - MR, py + 48); sp = 560; }   // うしろに回りこむ
          } else {
            wob += dt; tx = clamp(W / 2 + (px - W / 2) * 0.65 + Math.sin(wob * 2.2) * 14, 62, W - 62); ty = H - 100;
          }
        }
        const dx = tx - bx, dy = ty - by, d = Math.hypot(dx, dy), mx = sp * dt;
        if (d <= mx) { bx = tx; by = ty; } else { bx += dx / d * mx; by += dy / d * mx; }
        bx = clamp(bx, MR, W - MR); by = clamp(by, H / 2 + MR, H - MR);
        reply({ t: 'hm', x: W - bx, y: H - by });
      };
    },

    // --- エレメントデュエル: 手札からカードを出す ---
    cards(start, reply, later) {
      const deck = []; for (let e = 0; e < 3; e++) for (let p = 2; p <= 7; p++) deck.push({ e, p });
      shuffle(deck); const hand = deck.splice(0, 4);
      let picked = null, playerLocked = false, sent = false;
      const reveal = () => { if (picked && playerLocked && !sent) { sent = true; reply({ t: 'cr', e: picked.e, p: picked.p }); } };
      const pick = () => { if (picked || !hand.length) return; picked = hand.splice(Math.floor(Math.random() * hand.length), 1)[0]; reply({ t: 'cp' }); reveal(); };
      later(pick, rand(1600, 3200));
      return m => {
        if (m.t === 'cp') { playerLocked = true; if (!picked) later(pick, rand(500, 1100)); reveal(); }
        else if (m.t === 'cr') {                       // 1ラウンド終わり → 次のカードを考える
          if (deck.length) hand.push(deck.shift());
          picked = null; playerLocked = false; sent = false;
          if (hand.length) later(pick, rand(5400, 7200));
        }
      };
    },

    // --- かいせんバトル: 艦をならべ、当たったらそのまわりをねらう ---
    sea(start, reply, later) {
      const N = 8, LENS = [4, 3, 3, 2, 2];
      const cellsOf = s => { const a = []; for (let k = 0; k < s.len; k++) a.push(s.v ? (s.y + k) * N + s.x : s.y * N + s.x + k); return a; };
      const ships = [];
      LENS.forEach(len => {
        for (let t = 0; t < 800; t++) {
          const v = Math.random() < 0.5, x = Math.floor(Math.random() * (v ? N : N - len + 1)), y = Math.floor(Math.random() * (v ? N - len + 1 : N));
          const s = { len, x, y, v, hits: 0 }, c = cellsOf(s);
          if (!ships.some(o => cellsOf(o).some(i => c.includes(i)))) { ships.push(s); break; }
        }
      });
      const tried = new Array(N * N).fill(false); let live = [], over = false;   // live: 当てたがまだ沈めていないマス
      const botFirst = !!start.flip;
      function choose() {
        const cand = new Map();
        for (const h of live) {
          const hx = h % N, hy = Math.floor(h / N);
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const x = hx + dx, y = hy + dy; if (x < 0 || y < 0 || x >= N || y >= N) continue; const i = y * N + x; if (tried[i]) continue;
            const bx = hx - dx, by = hy - dy, inLine = bx >= 0 && by >= 0 && bx < N && by < N && live.includes(by * N + bx);
            cand.set(i, Math.max(cand.get(i) || 0, inLine ? 3 : 1));
          }
        }
        let pool = [];
        if (cand.size) { const best = Math.max(...cand.values()); pool = [...cand.keys()].filter(i => cand.get(i) === best); }
        if (!pool.length) for (let i = 0; i < N * N; i++) if (!tried[i] && (i % N + Math.floor(i / N)) % 2 === 0) pool.push(i);
        if (!pool.length) for (let i = 0; i < N * N; i++) if (!tried[i]) pool.push(i);
        return pool[Math.floor(Math.random() * pool.length)];
      }
      function shoot() { if (over) return; const i = choose(); if (i == null) return; tried[i] = true; reply({ t: 'bs', i }); }
      later(() => reply({ t: 'br' }), 1200);
      return m => {
        if (m.t === 'br') { if (botFirst) later(shoot, 3200); }
        else if (m.t === 'bs') {
          const s = ships.find(s => cellsOf(s).includes(m.i)); let sunk = null, all = false;
          if (s) { s.hits++; if (s.hits >= s.len) { sunk = { len: s.len, x: s.x, y: s.y, v: s.v }; all = ships.every(o => o.hits >= o.len); } }
          if (all) over = true;
          reply({ t: 'bx', i: m.i, h: s ? 1 : 0, s: sunk, o: all });
          if (!all) later(shoot, 3300);
        }
        else if (m.t === 'bx') {
          if (m.h) live.push(m.i);
          if (m.s) { const c = cellsOf(m.s); live = live.filter(i => !c.includes(i)); }
          if (m.o) {                       // COM の勝ち: 残っていた艦の位置を見せる
            over = true;
            reply({ t: 'bf', ships: ships.filter(s => s.hits < s.len).map(s => ({ len: s.len, x: s.x, y: s.y, v: s.v })) });
          }
        }
      };
    },

    // --- ふたりで宇宙船: プレイヤーがやらない方の係をうけもつ ---
    pilot(start, reply) {
      const W = 360, H = 640, gunner = !start.flip;     // プレイヤーがそうじゅう係なら、COMはしゃげき係
      let last = 0, prev = new Map(), curX = W / 2;
      return m => {
        if (m.t !== 'ps' || m.o) return;
        const now = performance.now(); if (now - last < 70) return; const dt = (now - last) / 1000; last = now;
        const S = m.s, e = m.e, sx = S[0], sy = S[1];
        if (gunner) {
          let best = null, bs = 1e9; const seen = new Map();
          for (let i = 0; i < e.length; i += 6) {
            const id = e[i], k = e[i + 1], x = e[i + 2], y = e[i + 3]; seen.set(id, [x, y]);
            if (k === 2 || y < -6) continue;
            const sc = Math.hypot(x - sx, y - sy) - (k === 1 ? 110 : 0) - (Math.abs(x - sx) < 50 ? 60 : 0);
            if (sc < bs) { bs = sc; best = [id, x, y]; }
          }
          if (best) {
            const p = prev.get(best[0]), d = Math.hypot(best[1] - sx, best[2] - sy), lead = d / 660;
            const vx = p && dt < 0.5 ? (best[1] - p[0]) / dt : 0, vy = p && dt < 0.5 ? (best[2] - p[1]) / dt : 0;
            reply({ t: 'pi', r: 'g', x: clamp(best[1] + vx * lead + rand(-16, 16), 0, W), y: clamp(best[2] + vy * lead + rand(-16, 16), 0, H), on: 1 });
          } else reply({ t: 'pi', r: 'g', x: sx, y: sy - 200, on: 0 });
          prev = seen;
        } else {
          const y0 = H - 125, th = [];
          for (let i = 0; i < e.length; i += 6) th.push([e[i + 2], e[i + 3], e[i + 4], e[i + 1]]);
          for (let i = 0; i < m.q.length; i += 2) th.push([m.q[i], m.q[i + 1], 10, 0]);
          let bx = curX, bd = 1e9;
          for (let x = 22; x <= W - 22; x += 16) {
            let d = Math.abs(x - W / 2) * 0.004 + Math.abs(x - sx) * 0.006;
            for (const t of th) {
              const up = y0 - t[1]; if (up < -45 || up > 300) continue;
              const near = 1 - Math.max(0, up) / 300, gap = Math.abs(t[0] - x) - t[2] - 16;
              if (t[3] === 2) { if (S[4] < 3) d -= near * 2 / (1 + Math.abs(t[0] - x) / 30); continue; }
              d += near * near * (gap < 0 ? 12 : 30 / (gap + 6));
            }
            if (d < bd) { bd = d; bx = x; }
          }
          curX = bx; reply({ t: 'pi', r: 'p', x: bx, y: y0 });
        }
      };
    },
    // 封印のとびら は、COMが古文書を読み上げる形にしているので、やりとりは escape.js の中で完結する

    // --- 地雷原しかけ合い: 数字から危ないマスをよけて掘り、ほどほどで得点にする ---
    mines(start, reply, later) {
      const N = 6, C = N * N, MINES = 7, GOAL = 15;
      const nb = i => { const x = i % N, y = Math.floor(i / N), a = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < N && Y < N) a.push(Y * N + X); } return a; };
      const mine = new Array(C).fill(false); shuffle([...Array(C).keys()]).slice(0, MINES).forEach(i => mine[i] = true);
      const myOpen = new Array(C).fill(-1), view = new Array(C).fill(-1);
      let ready = [false, false], turn = start.flip ? 0 : 1, bank = 0, tp = 0, goal = rand(3, 6), over = false;   // turn 0 = COM
      function dig(i) {
        if (mine[i]) return { b: 1, c: [i, -2] };
        return { b: 0, c: [i, nb(i).filter(j => mine[j]).length] };
      }
      function risk(i) {
        let r = -1;
        for (const k of nb(i)) {
          if (view[k] < 0) continue;
          const ns = nb(k), known = ns.filter(j => view[j] === -2).length, unk = ns.filter(j => view[j] === -1).length;
          if (unk) r = Math.max(r, (view[k] - known) / unk);
        }
        if (r >= 0) return r;
        const unkAll = view.filter(v => v === -1).length, left = MINES - view.filter(v => v === -2).length;
        return unkAll ? left / unkAll : 1;
      }
      function choose() {
        let best = [], bs = 9;
        for (let i = 0; i < C; i++) { if (view[i] !== -1) continue; const r = risk(i) + Math.random() * 0.04; if (r < bs - 1e-9) { bs = r; best = [i]; } }
        return { i: best[0], r: bs };
      }
      function go() {
        if (over || turn !== 0 || !ready[0] || !ready[1]) return;
        const ch = choose(); if (ch.i == null) return;
        if (tp > 0 && (tp >= goal || ch.r > 0.32)) { bank += tp; tp = 0; turn = 1; goal = rand(3, 6); reply({ t: 'me' }); if (bank >= GOAL) over = true; return; }
        reply({ t: 'mo', i: ch.i });
      }
      later(() => { ready[0] = true; reply({ t: 'mready' }); later(go, 1200); }, rand(1500, 2600));
      return m => {
        if (m.t === 'mready') { ready[1] = true; later(go, 1500); }
        else if (m.t === 'mr') {
          for (let k = 0; k < m.c.length; k += 2) view[m.c[k]] = m.c[k + 1];
          if (m.b) { tp = 0; turn = 1; }
          else { tp += m.c.length / 2; if (bank + tp >= GOAL) { over = true; bank += tp; tp = 0; reply({ t: 'me' }); return; } later(go, rand(900, 1500)); }
        }
        else if (m.t === 'mo') {
          const r = dig(m.i); for (let k = 0; k < r.c.length; k += 2) myOpen[r.c[k]] = r.c[k + 1];
          reply({ t: 'mr', i: m.i, b: r.b, c: r.c });
          if (r.b) { turn = 0; later(go, 1800); }
        }
        else if (m.t === 'me') { turn = 0; later(go, 1400); }
        else if (m.t === 'mf') { over = true; reply({ t: 'mf', m: mine.map((v, i) => v ? i : -1).filter(i => i >= 0) }); }
      };
    },

    // --- 入札オークション: のこりのお宝に合わせてコインを配分する ---
    auction(start, reply, later) {
      const V = [8, 6, 5, 4, 3, 2, -5, -3], lots = shuffle(V.slice(), rng(start.seed));
      if (lots[0] < 0) lots.push(lots.shift());
      let idx = 0, coins = 100, bid = null, playerLocked = false, sent = false;
      const reveal = () => { if (bid != null && playerLocked && !sent) { sent = true; reply({ t: 'av', v: bid }); } };
      const pick = () => {
        if (bid != null || idx >= lots.length) return;
        const v = lots[idx], rest = lots.slice(idx).filter(x => x > 0).reduce((a, b) => a + b, 0) || 1;
        let b = v > 0 ? coins * v / rest * rand(0.75, 1.45) : Math.abs(v) * rand(1.5, 4.5);
        bid = clamp(Math.round(b), 0, coins); reply({ t: 'ab' }); reveal();
      };
      later(pick, rand(2000, 4500));
      return m => {
        if (m.t === 'ab') { playerLocked = true; if (bid == null) later(pick, rand(500, 1500)); reveal(); }
        else if (m.t === 'av') {
          if (bid !== m.v && bid > m.v) coins -= bid;
          idx++; bid = null; playerLocked = false; sent = false;
          later(pick, rand(4200, 7500));
        }
      };
    },

    // --- ピンポン: 玉がくる位置を読んで動く(少しおくれて、少しずれる) ---
    pong(start, reply) {
      const W = 360, H = 640, PY = H - 74, PW = 74;
      let x = W / 2, last = performance.now(), err = 0, lastVy = 0, hits = 0;
      return m => {
        if (m.t !== 'gs') return;
        const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
        const [bx, by, vx, vy] = m.b; let tx = W / 2;
        if (m.ph !== 'play') hits = 0;
        if (Math.sign(vy) !== Math.sign(lastVy)) { hits++; err = rand(-1, 1) * (24 + Math.min(hits, 14) * 4.5); }   // ラリーが続くほどずれやすい
        lastVy = vy;
        if (m.ph === 'play' && vy > 0) {
          let px = bx + vx * ((PY - by) / vy); const L = W - 16;          // 壁で反射する分も計算
          px -= 8; px = ((px % (2 * L)) + 2 * L) % (2 * L); if (px > L) px = 2 * L - px; px += 8;
          tx = px + err;
        } else if (m.ph === 'serve' && m.sv === 1) tx = W / 2 + Math.sin(now / 400) * 60;
        x += clamp(tx - x, -440 * dt, 440 * dt); x = clamp(x, PW / 2, W - PW / 2);
        reply({ t: 'gm', x: W - x });
      };
    },

    // --- 陣取りペイント: まだ塗っていない所をねらい、近くにきたら体当たり ---
    paint(start, reply) {
      const W = 360, H = 640, CS = 20, GX = 18, NC = GX * 32;
      const grid = new Int8Array(NC).fill(-1); let tgt = null, tgtT = 0, last = performance.now();
      return m => {
        if (m.t !== 'ts') return;
        const now = performance.now(), dt = (now - last) / 1000; last = now; tgtT -= dt;
        for (let k = 0; k < m.g.length; k += 2) grid[m.g[k]] = m.g[k + 1];
        const [x, y, ox, oy] = m.p;
        if (m.ph !== 'play' || m.f[0] > 0) { reply({ t: 'tm', x: 0, y: 0, d: 0 }); return; }
        if (m.it && Math.hypot(m.it[0] - x, m.it[1] - y) < 230) tgt = { x: m.it[0], y: m.it[1] };
        else if (!tgt || tgtT <= 0 || Math.hypot(tgt.x - x, tgt.y - y) < 12) {
          let best = null, bs = 1e9;
          for (let n = 0; n < 50; n++) {
            const i = Math.floor(Math.random() * NC); if (grid[i] === 0) continue;
            const cx = (i % GX) * CS + CS / 2, cy = Math.floor(i / GX) * CS + CS / 2, s = Math.hypot(cx - x, cy - y) - (grid[i] === 1 ? 40 : 0);
            if (s < bs) { bs = s; best = { x: cx, y: cy }; }
          }
          tgt = best || { x: rand(40, W - 40), y: rand(40, H - 40) }; tgtT = rand(0.8, 1.6);
        }
        let vx = tgt.x - x, vy = tgt.y - y; const d = Math.hypot(vx, vy) || 1; vx /= d; vy /= d;
        let dash = 0; const od = Math.hypot(ox - x, oy - y);
        if (od < 90 && m.f[4] <= 0 && Math.random() < 0.08) { vx = (ox - x) / od; vy = (oy - y) / od; dash = 1; }
        reply({ t: 'tm', x: +(-vx).toFixed(2), y: +(-vy).toFixed(2), d: dash });
      };
    },

    // --- 暗号ブレイカー: 最近3回の結果に合う暗号から えらぶ(全部の結果を使うと強すぎるので、少し手かげん) ---
    code(start, reply, later) {
      const all = []; for (let a = 0; a < 10; a++) for (let b = 0; b < 10; b++) for (let c = 0; c < 10; c++) for (let d = 0; d < 10; d++) { const s = '' + a + b + c + d; if (new Set(s).size === 4) all.push(s); }
      const judge = (sec, g) => { let h = 0, b = 0; for (let i = 0; i < 4; i++) { if (g[i] === sec[i]) h++; else if (sec.includes(g[i])) b++; } return { h, b }; };
      const secret = all[Math.floor(Math.random() * all.length)], hist = [], comFirst = !!start.flip;
      let gC = 0, gP = 0, solvedC = false, solvedP = false, ready = [false, false], over = false, sentS = false;
      function guess() {
        if (over) return;
        const use = hist.slice(-3), tried = new Set(hist.map(x => x.g));
        let pool = all.filter(s => !tried.has(s) && use.every(x => { const r = judge(s, x.g); return r.h === x.h && r.b === x.b; }));
        if (!pool.length) pool = all.filter(s => !tried.has(s));
        const g = pool[Math.floor(Math.random() * pool.length)]; gC++; hist.push({ g, h: -1, b: -1 }); reply({ t: 'cg', g });
      }
      function next() {
        if (gC === gP && (solvedC || solvedP || gC >= 12)) { over = true; return; }
        if (gP > gC || (gC === gP && comFirst)) later(guess, rand(2600, 4200));
      }
      later(() => { ready[0] = true; reply({ t: 'cr' }); if (ready[1] && comFirst) later(guess, 2200); }, rand(1500, 3000));
      return m => {
        if (m.t === 'cr') { ready[1] = true; if (ready[0] && comFirst) later(guess, 2200); }
        else if (m.t === 'ca') { const x = hist[hist.length - 1]; x.h = m.h; x.b = m.b; if (m.h === 4) solvedC = true; next(); }
        else if (m.t === 'cg') { const r = judge(secret, m.g); gP++; if (r.h === 4) solvedP = true; reply({ t: 'ca', g: m.g, h: r.h, b: r.b }); next(); }
        else if (m.t === 'cs') { over = true; if (!sentS) { sentS = true; reply({ t: 'cs', s: secret }); } }
      };
    },

    // --- 宝さがしレーダー: 数字の手がかりと合わないマスは掘らない。歩数がぴったり合うマスを優先 ---
    radar(start, reply, later) {
      const N = 7, C = 49, T = 3, comFirst = !!start.flip;
      const dist = (a, b) => Math.abs(a % N - b % N) + Math.abs(Math.floor(a / N) - Math.floor(b / N));
      const mine = new Set(shuffle([...Array(C).keys()]).slice(0, T)), found = new Set(), dug = new Map();
      let got = [0, 0], ready = [false, false], over = false, sentF = false;
      function dig() {
        if (over) return;
        const clues = [...dug].filter(([, d]) => d >= 0);
        let best = [], bs = -1e9;
        for (let c = 0; c < C; c++) {
          if (dug.has(c)) continue; let s = Math.random() * 2.6, ok = true;   // ゆらぎを大きめにして少し手かげん
          for (const [i, d] of clues) { const k = dist(c, i); if (k < d) { ok = false; break; } if (k === d) s += 3; }
          if (!ok) s -= 100;
          if (s > bs) { bs = s; best = [c]; }
        }
        reply({ t: 'rd', i: best[0] });
      }
      const sendF = () => { if (!sentF) { sentF = true; reply({ t: 'rf', m: [...mine] }); } };
      later(() => { ready[0] = true; reply({ t: 'rr' }); if (ready[1] && comFirst) later(dig, 2200); }, rand(1500, 3000));
      return m => {
        if (m.t === 'rr') { ready[1] = true; if (ready[0] && comFirst) later(dig, 2200); }
        else if (m.t === 'rx') { dug.set(m.i, m.d); if (m.d === -1) { got[0]++; if (m.all) over = true; else later(dig, rand(2400, 3400)); } }
        else if (m.t === 'rd') {
          const hit = mine.has(m.i) && !found.has(m.i); let d = -1;
          if (hit) { found.add(m.i); got[1]++; } else { d = 99; mine.forEach(t => { if (!found.has(t)) d = Math.min(d, dist(m.i, t)); }); }
          reply({ t: 'rx', i: m.i, d, all: got[1] >= T ? 1 : 0 });
          if (got[1] >= T) over = true; else if (!hit) later(dig, rand(2600, 3800));
        }
        else if (m.t === 'rf') { over = true; sendF(); }
      };
    },

    // --- 潜水艦ステルス戦: 手がかりで相手のいそうなマスをしぼり、近づいて撃つ。当てられたら「しずかに」で逃げる ---
    sub(start, reply, later) {
      const N = 8, C = 64, RANGE = 3, comFirst = !!start.flip, rocks = new Set(Games.sub.rocks(start.seed));
      const D = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };
      const xy = i => [i % N, Math.floor(i / N)], free = (x, y) => x >= 0 && y >= 0 && x < N && y < N && !rocks.has(y * N + x);
      const cheb = (a, b) => { const [ax, ay] = xy(a), [bx, by] = xy(b); return Math.max(Math.abs(ax - bx), Math.abs(ay - by)); };
      const quad = i => { const [x, y] = xy(i); return (y < 4 ? 0 : 2) + (x < 4 ? 0 : 1); };
      const open = [...Array(C).keys()].filter(i => !rocks.has(i));
      let pos = open[Math.floor(Math.random() * open.length)], hp = [3, 3], silent = 2, cd = 0, danger = 0, lastIn = -1, ready = [false, false], over = false, sentZ = false, lastShot = -1;
      let cand = new Set(open);
      const reset = () => { if (!cand.size) cand = new Set(open); };
      function shift(k) {                              // プレイヤーのいどうに合わせて、いそうなマスを動かす
        if (k === 'x') return; const nc = new Set();
        cand.forEach(c => { const [x, y] = xy(c);
          for (const [d, [dx, dy]] of Object.entries(D)) {
            if (k !== 'q' && k !== d) continue;
            for (let n = 1; n <= (k === 'q' ? 2 : 1); n++) { if (!free(x + dx * n, y + dy * n)) break; nc.add((y + dy * n) * N + x + dx * n); }
          } });
        cand = nc; reset();
      }
      function moves(n) { const out = []; const [x, y] = xy(pos); for (const [d, [dx, dy]] of Object.entries(D)) for (let k = 1; k <= n; k++) { if (!free(x + dx * k, y + dy * k)) break; out.push({ d, i: (y + dy * k) * N + x + dx * k }); } return out; }
      function turn() {
        if (over) return; if (cd > 0) cd--;
        const cs = [...cand];
        let mv = 'x';
        if (danger && silent > 0 && Math.random() < 0.85) {          // 当てられた: しずかに遠くへ
          let best = null, bs = -1; for (const o of moves(2)) { const s = (lastIn >= 0 ? cheb(o.i, lastIn) : 0) + Math.random(); if (s > bs) { bs = s; best = o; } }
          if (best) { pos = best.i; silent--; mv = 'q'; }
        } else {
          const cx = cs.reduce((a, c) => a + xy(c)[0], 0) / cs.length, cy = cs.reduce((a, c) => a + xy(c)[1], 0) / cs.length;
          const nearest = Math.min(...cs.map(c => cheb(c, pos)));
          if (nearest > RANGE - 1 || Math.random() < 0.4) {          // 近づく(または気まぐれに動く)
            let best = null, bs = 1e9; for (const o of moves(1)) { const [x, y] = xy(o.i), s = Math.hypot(x - cx, y - cy) + Math.random() * 1.2; if (s < bs) { bs = s; best = o; } }
            if (best) { pos = best.i; mv = best.d; }
          }
        }
        danger = 0;
        // こうどう: 期待ダメージがいちばん大きいマスをねらう
        let t = -1, be = 0;
        for (let i = 0; i < C; i++) {
          if (rocks.has(i) || i === pos || cheb(i, pos) > RANGE) continue;
          let e = 0; cs.forEach(c => { e += c === i ? 2 : cheb(c, i) <= 1 ? 1 : 0; }); e /= cs.length;
          if (cheb(i, pos) <= 1) e -= hp[0] <= 1 ? 9 : 0.8;
          e += Math.random() * 0.05; if (e > be) { be = e; t = i; }
        }
        if (cd === 0 && cs.length > 10 && be < 0.6) { reply({ t: 'st', mv, a: 's' }); return; }
        if (t >= 0 && be >= 0.2) {
          const sd = cheb(t, pos) <= 1 ? 1 : 0; hp[0] -= sd; lastShot = t;
          reply({ t: 'st', mv, a: 'f', i: t, sd, hp: hp[0] }); return;
        }
        if (cd === 0) { reply({ t: 'st', mv, a: 's' }); return; }
        reply({ t: 'st', mv, a: 'n' });
      }
      const sendZ = () => { if (!sentZ) { sentZ = true; reply({ t: 'sz', p: pos }); } };
      later(() => { ready[0] = true; reply({ t: 'sr' }); if (ready[1] && comFirst) later(turn, 2200); }, rand(1500, 2800));
      return m => {
        if (m.t === 'sr') { ready[1] = true; if (ready[0] && comFirst) later(turn, 2200); }
        else if (m.t === 'sx') {                       // COM の ぎょらいの結果
          const i = m.i, nc = new Set();
          cand.forEach(c => { const d = cheb(c, i); if ((m.d === 2 && c === i) || (m.d === 1 && d === 1) || (m.d === 0 && d > 1)) nc.add(c); });
          cand = nc; reset(); hp[1] = m.hp; if (hp[0] <= 0 || hp[1] <= 0) over = true;
        }
        else if (m.t === 'sq') { cand = new Set([...cand].filter(c => quad(c) === m.q)); reset(); cd = 3; }
        else if (m.t === 'st') {                       // プレイヤーのターン
          shift(m.mv);
          if (m.a === 'f') {
            const d = m.i === pos ? 2 : cheb(m.i, pos) <= 1 ? 1 : 0; hp[0] = Math.max(0, hp[0] - d); hp[1] = m.hp;
            reply({ t: 'sx', i: m.i, d, hp: hp[0] });
            cand = new Set([...cand].filter(c => cheb(c, m.i) <= RANGE)); reset();
            if (m.sd) { const nc = new Set([...cand].filter(c => cheb(c, m.i) <= 1)); if (nc.size) cand = nc; }
            if (d) { danger = 1; lastIn = m.i; }
          } else if (m.a === 's') { reply({ t: 'sq', q: quad(pos) }); if (Math.random() < 0.5) { danger = 1; lastIn = -1; } }
          if (hp[0] <= 0 || hp[1] <= 0) { over = true; return; }
          later(turn, rand(2400, 3400));
        }
        else if (m.t === 'sz') { over = true; sendZ(); }
      };
    },

    // --- かべ迷路バトル: 遠回りの迷路を作る。分かっている かべをさけて、いちばん近い道を進む ---
    maze(start, reply, later) {
      const M = Games.maze, walls = M.random(), known = new Set(), comFirst = !!start.flip;
      let me = M.START, op = M.START, tC = 0, tP = 0, doneC = false, doneP = false, ready = [false, false], over = false, sentW = false;
      function path() {            // 分かっている かべだけを避けた最短の道の、最初の1歩
        const prev = new Map([[me, null]]), q = [me];
        while (q.length) { const c = q.shift(); if (c === M.GOAL) break;
          for (const d of shuffle([...'nsew'])) { const e = M.edge(c, d); if (!e || known.has(e)) continue; const n = M.step(c, d); if (!prev.has(n)) { prev.set(n, [c, d]); q.push(n); } } }
        let c = M.GOAL, d = null; while (prev.get(c)) { [c, d] = [prev.get(c)[0], prev.get(c)[1]]; if (c === me) return d; }
        return d;
      }
      function go() { if (over) return; const d = path(); if (d) reply({ t: 'zm', d }); }
      function next() {
        if ((doneC || doneP) && tC === tP) { over = true; return; }
        if (tP > tC || (tP === tC && comFirst)) later(go, rand(1800, 2600));
      }
      later(() => { ready[0] = true; reply({ t: 'zr' }); if (ready[1] && comFirst) later(go, 2000); }, rand(1500, 2800));
      return m => {
        if (m.t === 'zr') { ready[1] = true; if (ready[0] && comFirst) later(go, 2000); }
        else if (m.t === 'zx') {
          if (m.ok) { me = M.step(me, m.d); if (m.g) { doneC = true; tC++; next(); } else later(go, rand(500, 900)); }
          else { known.add(M.edge(me, m.d)); tC++; next(); }
        }
        else if (m.t === 'zm') {
          const k = M.edge(op, m.d), ok = k && !walls.has(k); if (ok) op = M.step(op, m.d);
          const g = ok && op === M.GOAL; reply({ t: 'zx', d: m.d, ok: ok ? 1 : 0, g: g ? 1 : 0 });
          if (!ok || g) { tP++; if (g) doneP = true; next(); }
        }
        else if (m.t === 'zw') { over = true; if (!sentW) { sentW = true; reply({ t: 'zw', w: [...walls] }); } }
      };
    },

    // --- うそつきダイス: 自分のサイコロと確率から、ありえそうなら上げ、むりそうならダウト ---
    dice(start, reply, later) {
      let n = [5, 5], mine = [], bid = null, bidder = -1, starter = start.flip ? 0 : 1, over = false;   // 0 = COM
      const has = f => mine.filter(x => x === 1 || x === f).length;
      const expect = f => has(f) + n[1] / 3;
      let rolled = false, early = null;
      function roll() { mine = Array.from({ length: n[0] }, () => 1 + Math.floor(Math.random() * 6)); bid = null; bidder = -1; rolled = true; if (starter === 0) later(think, rand(2200, 3200)); if (early) { const m = early; early = null; onMsg(m); } }
      function think() {
        if (over) return;
        if (bid && bid.c > expect(bid.f) + 0.6 + Math.random() * 0.8) { reply({ t: 'dd' }); reply({ t: 'dv', d: mine }); return judgeLater(0); }
        let best = null, bs = -9;
        for (let f = 2; f <= 6; f++) for (let c = 1; c <= n[0] + n[1]; c++) {
          if (bid && !(c > bid.c || (c === bid.c && f > bid.f))) continue;
          const s = expect(f) - c + Math.random() * 0.6 + (has(f) > 0 ? 0.3 : -0.4); if (c > expect(f) + 1.5) break;
          if (s > bs) { bs = s; best = { c, f }; } break;
        }
        if (!best) { reply({ t: 'dd' }); reply({ t: 'dv', d: mine }); return judgeLater(0); }
        bid = best; bidder = 0; reply({ t: 'db', c: best.c, f: best.f });
      }
      let doubter = -1, opp = null;
      function judgeLater(who) { doubter = who; tryJudge(); }
      function tryJudge() {
        if (doubter < 0 || !opp) return;
        const cnt = [...mine, ...opp].filter(x => x === 1 || x === bid.f).length, ok = cnt >= bid.c, loser = ok ? doubter : bidder;
        n[loser]--; starter = loser; doubter = -1; opp = null; rolled = false;
        if (n[0] <= 0 || n[1] <= 0) { over = true; return; }
        later(roll, 1500 + 2600 + 200);
      }
      later(roll, 900);
      function onMsg(m) {
        if (m.t === 'db' && !rolled) { early = m; return; }
        if (m.t === 'db') { bid = { c: m.c, f: m.f }; bidder = 1; later(think, rand(1800, 3200)); }
        else if (m.t === 'dd') { reply({ t: 'dv', d: mine }); judgeLater(1); }
        else if (m.t === 'dv') { opp = m.d; tryJudge(); }
      }
      return onMsg;
    },

    // --- かくれ兵団: 王(どれか1つ)はうしろにかくして守る。しゅるいがばれた相手には 勝てる駒をぶつけ、動かない駒(王かも)をねらう ---
    army(start, reply, later) {
      const A = Games.army, W = A.W, H = A.H, C = W * H, comFirst = !!start.flip, flip = i => C - 1 - i;
      const nb = i => { const x = i % W, y = Math.floor(i / W), o = []; if (x > 0) o.push(i - 1); if (x < W - 1) o.push(i + 1); if (y > 0) o.push(i - W); if (y < H - 1) o.push(i + W); return o; };
      const dist = (a, b) => Math.abs(a % W - b % W) + Math.abs(Math.floor(a / W) - Math.floor(b / W));
      const B = new Array(C).fill(null);
      const ks = shuffle(A.SET.slice()), cells = shuffle([...Array(10).keys()].map(k => 20 + k)).slice(0, ks.length);
      cells.forEach((i, n) => { B[i] = { o: 0, k: ks[n] }; });
      const back = cells.filter(i => i >= 25); B[back.length ? back[0] : cells[0]].king = 1;
      let ready = [false, false], over = false, pend = null, moves = 0, lastAtk = null;
      const homeCell = () => A.HOME.find(c => !B[c]);
      const isEnemy = k => B[k] && B[k].o === 1;
      function go() {
        if (over) return; if (moves >= 120) { over = true; return; }
        const king = B.findIndex(p => p && p.o === 0 && p.king);
        const nearKing = king >= 0 ? nb(king).filter(isEnemy) : [];
        const hunt = B.map((q, k) => isEnemy(k) && !q.moved ? k : -1).filter(k => k >= 0);   // 一度も動いていない駒 = 王かも
        const goal = hunt.length ? hunt : B.map((q, k) => isEnemy(k) ? k : -1).filter(k => k >= 0);
        const near = c => Math.min(99, ...goal.map(k => dist(k, c)));
        const opts = [];
        B.forEach((p, i) => { if (!p || p.o !== 0) return;
          const threatNow = nb(i).some(k => isEnemy(k) && B[k].k && A.fight(B[k].k, p.k) === 'a');
          nb(i).forEach(j => { const q = B[j]; if (q && q.o === 0) return;
            let s = Math.random() * 1.2;
            if (q) {
              if (q.k) { const r = A.fight(p.k, q.k); s += r === 'a' ? 9 : r === 'd' ? -9 : (p.king ? -4 : 1.5); }
              else s += 1.2 + (!q.moved ? 1.5 : 0) + (p.seen ? 0.8 : 0);
              if (p.king && !q.k) s -= 7;                        // 王で 正体不明の駒は攻めない
              if (p.king && q.k && A.fight(p.k, q.k) !== 'a') s -= 20;
              if (nearKing.includes(j)) s += 5;
            } else if (p.king) {
              s -= 3; const safe = !nb(j).some(k => isEnemy(k) && k !== i);
              if ((nearKing.length || threatNow) && safe) s += 8;
              if (Math.floor(j / W) < 4) s -= 3;
            } else {
              s += (near(i) - near(j)) * 1.0;
              nb(j).forEach(k => { const e = B[k]; if (!e || e.o !== 1 || k === i) return;
                if (e.k) { const r = A.fight(e.k, p.k); s += r === 'a' ? -6 : r === 'd' ? 2 : 0; } else if (p.seen) s -= 1.5; });
              if (threatNow) s += 5;
              if (king >= 0 && nearKing.length && dist(j, king) === 1) s += 3;
              if (king >= 0 && dist(i, king) === 1 && moves < 30) s -= 0.8;
            }
            opts.push({ f: i, t: j, s }); }); });
        if (!opts.length) { reply({ t: 'ag' }); over = true; return; }
        opts.sort((a, b) => b.s - a.s); const o = opts[0]; moves++;
        if (!B[o.t]) { B[o.t] = B[o.f]; B[o.f] = null; reply({ t: 'am', f: o.f, to: o.t }); }
        else { pend = o; reply({ t: 'am', f: o.f, to: o.t, r: B[o.f].k }); }
      }
      function apply(f, t, res) {
        if (res === 'a') { B[t] = B[f]; B[f] = null; } else if (res === 'd') B[f] = null; else { B[f] = null; B[t] = null; }
        if (B[t] && B[t].o === 0) B[t].seen = 1;
        if (!B.some(p => p && p.o === 0) || !B.some(p => p && p.o === 1)) over = true;
      }
      later(() => { ready[0] = true; reply({ t: 'aq', c: B.map((p, i) => p && p.o === 0 ? i : -1).filter(i => i >= 0) }); if (ready[1] && comFirst) later(go, 2000); }, rand(1500, 2600));
      return m => {
        if (m.t === 'aq') { m.c.forEach(i => { B[flip(i)] = { o: 1 }; }); ready[1] = true; if (ready[0] && comFirst) later(go, 2000); }
        else if (m.t === 'am') {
          const f = flip(m.f), t = flip(m.to); moves++;
          if (!B[t]) { B[t] = B[f]; B[f] = null; B[t].moved = 1; later(go, rand(1500, 2400)); return; }
          const mine = B[t], res = A.fight(m.r, mine.k), kg = mine.king && res === 'a';
          lastAtk = B[f]; B[f].k = m.r; B[f].moved = 1; apply(f, t, res);
          let kh = -1; if (mine.king && res === 'b') { kh = homeCell(); if (kh === undefined) kh = t; B[kh] = mine; mine.seen = 1; over = false; }
          reply({ t: 'ar', f: m.f, to: m.to, res, kg: kg ? 1 : 0, kh });
          if (kg) over = true;                         // 次の手は ko を受けとってから
        }
        else if (m.t === 'ko') { if (m.kh >= 0 && lastAtk) { lastAtk.king = 1; B[flip(m.kh)] = lastAtk; over = false; } if (m.a || m.d) over = true; if (!over) later(go, rand(1800, 2600)); }
        else if (m.t === 'ar' && pend) {
          const att = B[pend.f], def = B[pend.t], myKing = att.king && m.res === 'd';
          def.k = A.guess(att.k, m.res); apply(pend.f, pend.t, m.res);
          if (m.kh >= 0) { def.king = 1; B[flip(m.kh)] = def; over = false; }
          let kh = -1; if (att.king && m.res === 'b') { kh = homeCell(); if (kh === undefined) kh = pend.f; B[kh] = att; att.seen = 1; over = false; }
          reply({ t: 'ko', a: myKing ? 1 : 0, d: m.kg ? 1 : 0, kh });
          if (myKing || m.kg) over = true; pend = null;
        }
        else if (m.t === 'ag') over = true;
        else if (m.t === 'az') { if (!B._sent) { B._sent = 1; over = true; reply({ t: 'az', b: B.map((p, i) => p && p.o === 0 ? [i, p.k, p.king ? 1 : 0] : null).filter(Boolean) }); } }
      };
    }
  }
};
