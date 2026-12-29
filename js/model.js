/*
 * model.js — 図のデータ、線のつながり、供給・消費の判定、集計
 *
 * 長さは「センチ（整数）」で持つので、小数の計算誤差が出ません。
 */
(function (root) {
  'use strict';
  const GI = root.GI;
  const V = GI.V;
  const { X, Y, Z } = GI.AX;
  const M = GI.Model = {};

  M.STD_SIZES = ['15A', '20A', '25A', '32A'];
  /** 管の種類：鋼管（直線）・金属フレキ（2本線の間に斜線、消費配管だけ）・フレキ管（波線） */
  M.MATS = [['steel', '鋼管'], ['mflex', '金属フレキ'], ['flex', 'フレキ管']];
  M.matName = (m) => (M.MATS.find((x) => x[0] === m) || M.MATS[0])[1];
  M.empty = () => ({ v: 1, seq: 1, lines: [], syms: [], texts: [] });
  M.key = (p) => p[0] + ',' + p[1];
  const key = M.key;
  M.newId = (doc) => doc.seq++;
  M.line = (doc, id) => doc.lines.find((l) => l.id === id);
  M.sym = (doc, id) => doc.syms.find((s) => s.id === id);
  M.step = (l) => GI.stepOf(l.b[0] - l.a[0], l.b[1] - l.a[1]);

  /* ---------- 入力のチェック ---------- */
  const toHalf = (s) => String(s).replace(/[０-９．Ａａ]/g, (c) => {
    if (c === '．') return '.';
    if (c === 'Ａ' || c === 'ａ') return 'A';
    return String.fromCharCode(c.charCodeAt(0) - 0xFEE0);
  }).trim();
  /** 長さ（m）の文字 → センチの整数。だめなら null */
  M.parseLen = (s) => {
    const t = toHalf(s).replace(/m$/i, '').trim();
    const m = /^(\d{1,4})(?:\.(\d{0,2}))?$/.exec(t);
    if (!m) return null;
    const frac = ((m[2] || '') + '00').slice(0, 2);
    return parseInt(m[1], 10) * 100 + parseInt(frac, 10);
  };
  /** センチ → 表示用（2.5 / 3.0 / 2.25） */
  M.fmtLen = (cm) => {
    const w = Math.floor(cm / 100), f = cm % 100;
    return f % 10 === 0 ? w + '.' + (f / 10) : w + '.' + String(f).padStart(2, '0');
  };
  /** 太さの文字 → "40A"。だめなら null */
  M.parseSize = (s) => {
    const t = toHalf(s).toUpperCase().replace(/\s/g, '');
    const m = /^(\d{1,3})A?$/.exec(t);
    if (!m || parseInt(m[1], 10) === 0) return null;
    return parseInt(m[1], 10) + 'A';
  };
  const sizeNum = (s) => { const n = parseInt(s, 10); return isNaN(n) ? 9999 : n; };

  /* ---------- つながり ---------- */
  /**
   * 線の端の点を「つなぎ目」とする。他の線の途中にある端もつなぎ目（T字）。
   * 交差しているだけの所はつながっていないものとする。
   */
  M.graph = (doc) => {
    const ends = new Set();
    doc.lines.forEach((l) => { ends.add(key(l.a)); ends.add(key(l.b)); });
    const segs = [], adj = new Map();
    const addAdj = (k, x) => { if (!adj.has(k)) adj.set(k, []); adj.get(k).push(x); };
    for (const l of doc.lines) {
      const st = M.step(l);
      if (!st) continue;
      const cuts = [0];
      for (let k = 1; k < st.n; k++) {
        if (ends.has(key([l.a[0] + st.d[0] * k, l.a[1] + st.d[1] * k]))) cuts.push(k);
      }
      cuts.push(st.n);
      for (let c = 0; c < cuts.length - 1; c++) {
        const ka = key([l.a[0] + st.d[0] * cuts[c], l.a[1] + st.d[1] * cuts[c]]);
        const kb = key([l.a[0] + st.d[0] * cuts[c + 1], l.a[1] + st.d[1] * cuts[c + 1]]);
        const seg = { id: segs.length, line: l.id, ka, kb };
        segs.push(seg);
        addAdj(ka, { seg: seg.id, dir: st.v, line: l.id });
        addAdj(kb, { seg: seg.id, dir: V.neg(st.v), line: l.id });
      }
    }
    return { segs, adj };
  };
  /** その点から出ている線の向き（重なりは1つにまとめる） */
  M.nodeDirs = (g, k) => {
    const out = [];
    for (const a of g.adj.get(k) || []) if (!out.some((d) => V.eq(d, a.dir))) out.push(a.dir);
    return out;
  };

  /* ---------- 供給・消費の判定 ---------- */
  /** 線ごとの自動判定 'supply' / 'consume' / 'unknown' */
  M.autoKinds = (doc, g) => {
    const meterK = new Set(), contK = new Set();
    const meterPairs = [];
    for (const s of doc.syms) {
      if (s.at.k !== 'node') continue;
      if (s.type === 'meter') {
        // メーターの入口と出口：どちらも境目。2つはメーターの中でつながっている
        const [a, b] = M.meterPorts(s).map(key);
        meterK.add(a); meterK.add(b); meterPairs.push([a, b]);
        continue;
      }
      const k = key(s.at.p);
      if (!g.adj.has(k)) continue;
      if (s.type === 'cylinder') contK.add(k);
    }
    // つながっているまとまりごとに分ける
    const parent = new Map();
    const find = (k) => { while (parent.get(k) !== k) { parent.set(k, parent.get(parent.get(k))); k = parent.get(k); } return k; };
    for (const k of g.adj.keys()) parent.set(k, k);
    for (const k of meterK) if (!parent.has(k)) parent.set(k, k);
    for (const s of g.segs) parent.set(find(s.ka), find(s.kb));
    for (const [a, b] of meterPairs) parent.set(find(a), find(b));
    const hasM = new Set([...meterK].map(find)), hasC = new Set([...contK].map(find));
    const ok = (k) => hasM.has(find(k)) && hasC.has(find(k));

    const segKind = new Array(g.segs.length).fill(null);
    // 容器からたどり、メーターで止まる → 供給
    const seen = new Set(), q = [];
    for (const k of contK) if (ok(k)) { seen.add(k); q.push(k); }
    while (q.length) {
      const k = q.shift();
      if (meterK.has(k) && !contK.has(k)) continue;
      for (const a of g.adj.get(k)) {
        if (segKind[a.seg] === null) segKind[a.seg] = 'supply';
        const s = g.segs[a.seg];
        const o = s.ka === k ? s.kb : s.ka;
        if (!seen.has(o)) { seen.add(o); q.push(o); }
      }
    }
    // 残り（容器とメーターがあるまとまりの中）→ 消費
    g.segs.forEach((s, i) => { if (segKind[i] === null && ok(s.ka)) segKind[i] = 'consume'; });

    const res = new Map();
    for (const l of doc.lines) res.set(l.id, null);
    g.segs.forEach((s, i) => {
      const cur = res.get(s.line), k = segKind[i] || 'unknown';
      res.set(s.line, cur === null ? k : (cur === k ? cur : 'unknown'));
    });
    for (const [id, k] of res) if (k === null) res.set(id, 'unknown');
    return res;
  };
  /** 手動の設定を優先した最終の種類 */
  M.kinds = (doc, g) => {
    const auto = M.autoKinds(doc, g);
    const res = new Map();
    for (const l of doc.lines) res.set(l.id, l.kind || auto.get(l.id));
    return { auto, final: res };
  };

  /* ---------- 記号の位置と向き ---------- */
  /** 線に付く記号の面の選び方：横の線なら [縦の面, 寝かせた面]、縦の線なら [左の面, 右の面] */
  M.planes = (d) => {
    if (d[2] !== 0) return [X, Y];
    return [Z, d[0] !== 0 ? Y : X];
  };
  const third = (a, b) => [1 - Math.abs(a[0]) - Math.abs(b[0]), 1 - Math.abs(a[1]) - Math.abs(b[1]), 1 - Math.abs(a[2]) - Math.abs(b[2])];
  M.frontOf = (rot) => ((rot || 0) % 2 === 0 ? { f: X, s: Y } : { f: Y, s: X });
  /** メーターの出口の口：入口から右へ1マス（正面の向きで決まる） */
  M.meterStep = (rot) => ((rot || 0) % 2 === 0 ? { d: [1, 0], v: [0, -1, 0] } : { d: [1, -1], v: [1, 0, 0] });
  M.meterPorts = (sym) => {
    const st = M.meterStep(sym.rot);
    const a = sym.at.p;
    return [a, [a[0] + st.d[0], a[1] + st.d[1]]];
  };

  /** 記号の位置（図の中）と向きを求める */
  M.resolve = (doc, g, sym, depth) => {
    const def = GI.SYMBOLS[sym.type];
    const rot = sym.rot || 0;
    if (!def) return { ok: false, reason: '不明な記号です', x: 0, y: 0 };
    const at = sym.at;
    if (at.k === 'line') {
      const l = M.line(doc, at.id);
      const st = l && M.step(l);
      if (!st) return { ok: false, reason: '付け先の線がありません', x: sym.lx || 0, y: sym.ly || 0 };
      const p = [l.a[0] + st.d[0] * st.n * at.t, l.a[1] + st.d[1] * st.n * at.t];
      const w = GI.lat(p[0], p[1]);
      const d = st.v;
      const n = M.planes(d)[rot % 2];
      let out = d;
      if (def.cock) {
        const base = at.t <= 0 ? V.neg(d) : d;
        out = rot & 2 ? V.neg(base) : base;
      }
      return { ok: true, x: w[0], y: w[1], fr: { d, n, m: third(d, n), out } };
    }
    if (at.k === 'node' && def.place === 'meter') {
      const w = GI.lat(at.p[0], at.p[1]);
      const fs = M.frontOf(rot);
      const [a, b] = M.meterPorts(sym).map(key);
      const res = { x: w[0], y: w[1], ok: true, fr: { f: fs.f, s: fs.s, o3: M.meterStep(rot).v } };
      if (!g.adj.has(a) && !g.adj.has(b)) Object.assign(res, { ok: false, reason: '付け先の線がありません' });
      return res;
    }
    if (at.k === 'node') {
      const k = key(at.p);
      const w = GI.lat(at.p[0], at.p[1]);
      const dirs = M.nodeDirs(g, k);
      const base = { x: w[0], y: w[1] };
      if (!dirs.length) return Object.assign(base, { ok: false, reason: '付け先の線がありません' });
      const fs = M.frontOf(rot);
      return Object.assign(base, { ok: true, fr: { f: fs.f, s: fs.s, e: dirs[0] }, dirs });
    }
    if (at.k === 'sym') {
      const cock = M.sym(doc, at.id);
      if (!cock || !GI.SYMBOLS[cock.type] || !GI.SYMBOLS[cock.type].cock || (depth || 0) > 2) return { ok: false, reason: '付け先のガス栓がありません', x: 0, y: 0 };
      const rc = M.resolve(doc, g, cock, (depth || 0) + 1);
      if (!rc.ok) return { ok: false, reason: '付け先のガス栓が正しく付いていません', x: rc.x, y: rc.y };
      const fs = M.frontOf(rot);
      const cdef = GI.SYMBOLS[cock.type];
      const ol = cdef.outlet(rc.fr);
      const O3 = ol.p, out = ol.dir;
      const vert = out[2] !== 0;
      const hd = vert ? fs.s : out;
      // 床BOXコックは床の上に並べる。ほかは少し下（床）に置く
      const port3 = cdef.floor ? V.sum(O3, V.mul(hd, 1.1))
        : V.sum(O3, V.mul(hd, vert ? 1.0 : 0.9), V.mul(Z, vert ? -1.6 : -1.2));
      const o = GI.proj(O3), p = GI.proj(port3);
      return {
        ok: true, x: rc.x + p[0], y: rc.y + p[1],
        fr: { f: fs.f, s: fs.s, e: V.neg(hd) },
        hose: [[rc.x + o[0], rc.y + o[1]], [rc.x + p[0], rc.y + p[1]]],
        cockId: cock.id,
      };
    }
    return { ok: false, reason: '付け先がありません', x: 0, y: 0 };
  };

  /** 新しく置くときの向き：配管が箱の正面に刺さらない向きを選ぶ */
  M.defaultRot = (doc, g, sym) => {
    const def = GI.SYMBOLS[sym.type];
    if (def.place === 'line' || def.rots === 1) return 0;
    const r = M.resolve(doc, g, Object.assign({}, sym, { rot: 0 }));
    if (!r.ok || !r.fr.e) return 0;
    const e = r.fr.e;
    return e[0] !== 0 ? 1 : 0;
  };

  /** 器具がつながっている線の種類（供給なら注意） */
  M.applianceCheck = (doc, g, kinds, sym) => {
    if (!GI.SYMBOLS[sym.type].appliance) return null;
    if (sym.at.k === 'node') {
      const list = g.adj.get(key(sym.at.p)) || [];
      if (!list.length) return null;
      if (list.some((a) => kinds.final.get(a.line) === 'supply')) return 'supply';
      const dirs = M.nodeDirs(g, key(sym.at.p));
      if (dirs.length > 1) return 'notEnd';
      return null;
    }
    if (sym.at.k === 'sym') {
      const cock = M.sym(doc, sym.at.id);
      if (cock && cock.at.k === 'line' && kinds.final.get(cock.at.id) === 'supply') return 'supply';
      if (cock && cock.at.k === 'node' && (g.adj.get(key(cock.at.p)) || []).some((a) => kinds.final.get(a.line) === 'supply')) return 'supply';
    }
    return null;
  };

  /* ---------- 置く場所を探す ---------- */
  /**
   * 指の位置 (wx, wy) にいちばん近い付け先を探す。
   * tol は図の単位での許容距離（画面で約80px分）。
   */
  M.snap = (doc, g, type, wx, wy, tol, exceptId) => {
    const def = GI.SYMBOLS[type];
    let best = null;
    const take = (at, x, y) => {
      const d = Math.hypot(x - wx, y - wy);
      if (d <= tol && (!best || d < best.d)) best = { at, x, y, d };
    };
    const others = doc.syms.filter((s) => s.id !== exceptId);
    const taken = (at) => others.some((s) => s.type === type && JSON.stringify(s.at) === JSON.stringify(at));
    if (def.place === 'meter') {
      // 入口（左の口）か出口（右の口）が、線の端に来る置き方を探す
      for (const k of g.adj.keys()) {
        const N = k.split(',').map(Number);
        const dirs = M.nodeDirs(g, k);
        for (const rot of [0, 1]) {
          const st = M.meterStep(rot);
          for (const role of ['in', 'out']) {
            const A = role === 'in' ? N : [N[0] - st.d[0], N[1] - st.d[1]];
            const Bp = [A[0] + st.d[0], A[1] + st.d[1]];
            const at = { k: 'node', p: A };
            if (others.some((s) => s.type === 'meter' && key(s.at.p) === key(A))) continue;
            const linked = (g.adj.has(key(A)) ? 1 : 0) + (g.adj.has(key(Bp)) ? 1 : 0);
            // 入口に入ってくる線の向きのまま、出口が先に続く置き方を優先
            const straight = role === 'in' && dirs.some((d) => V.eq(d, V.neg(st.v))) ? 1 : 0;
            const w = GI.lat(N[0], N[1]);
            const d = Math.hypot(w[0] - wx, w[1] - wy);
            if (d > tol) continue;
            const score = linked * 1000 + straight * 100 + (role === 'in' ? 10 : 0) - d / 1000;
            if (!best || score > best.score) { const pa = GI.lat(A[0], A[1]); best = { at, x: pa[0], y: pa[1], d, rot, score }; }
          }
        }
      }
    } else if (def.place === 'line') {
      for (const l of doc.lines) {
        const st = M.step(l);
        if (!st) continue;
        const a = GI.lat(l.a[0], l.a[1]), b = GI.lat(l.b[0], l.b[1]);
        const vx = b[0] - a[0], vy = b[1] - a[1];
        let t = ((wx - a[0]) * vx + (wy - a[1]) * vy) / (vx * vx + vy * vy);
        t = Math.max(0, Math.min(1, t));
        t = Math.round(t * st.n * 2) / (st.n * 2);   // マス目と、マスの真ん中に合わせる
        const at = { k: 'line', id: l.id, t };
        if (!taken(at)) take(at, a[0] + vx * t, a[1] + vy * t);
      }
    } else {
      for (const k of g.adj.keys()) {
        const dirs = M.nodeDirs(g, k);
        if (def.place === 'end' && dirs.length !== 1) continue;
        const p = k.split(',').map(Number);
        const at = { k: 'node', p };
        if (taken(at)) continue;
        const w = GI.lat(p[0], p[1]);
        take(at, w[0], w[1]);
      }
      if (def.onCock) {
        for (const c of others) {
          if (!GI.SYMBOLS[c.type].cock) continue;
          const at = { k: 'sym', id: c.id };
          if (taken(at)) continue;
          const rc = M.resolve(doc, g, c);
          if (rc.ok) take(at, rc.x, rc.y);
        }
      }
    }
    return best;
  };

  /* ---------- 線の変更に記号を合わせる ---------- */
  /** 線を消したとき：その線に付いた記号と、その記号に付いた器具も消す */
  M.deleteLine = (doc, id) => {
    doc.lines = doc.lines.filter((l) => l.id !== id);
    const gone = new Set(doc.syms.filter((s) => s.at.k === 'line' && s.at.id === id).map((s) => s.id));
    doc.syms = doc.syms.filter((s) => !gone.has(s.id) && !(s.at.k === 'sym' && gone.has(s.at.id)));
  };
  M.deleteSym = (doc, id) => {
    doc.syms = doc.syms.filter((s) => s.id !== id && !(s.at.k === 'sym' && s.at.id === id));
  };
  /** ほかの線がその点を使っていないか */
  const usedByOthers = (doc, lineId, p) => doc.lines.some((l) => {
    if (l.id === lineId) return false;
    const st = M.step(l);
    if (!st) return false;
    for (let k = 0; k <= st.n; k++) if (l.a[0] + st.d[0] * k === p[0] && l.a[1] + st.d[1] * k === p[1]) return true;
    return false;
  });
  /** 線全体を (di, dj) だけ動かす。端にだけ付いていた記号も一緒に動かす */
  M.moveLine = (doc, id, di, dj) => {
    const l = M.line(doc, id);
    if (!l || (!di && !dj)) return;
    const follow = [];
    for (const p of [l.a, l.b]) {
      if (usedByOthers(doc, id, p)) continue;
      for (const s of doc.syms) if (s.at.k === 'node' && s.at.p[0] === p[0] && s.at.p[1] === p[1]) follow.push(s);
    }
    l.a = [l.a[0] + di, l.a[1] + dj];
    l.b = [l.b[0] + di, l.b[1] + dj];
    for (const s of follow) s.at.p = [s.at.p[0] + di, s.at.p[1] + dj];
  };
  /** 線の片方の端を、同じ向きのまま n マスにする */
  M.setLineEnd = (doc, id, which, n) => {
    const l = M.line(doc, id);
    const st = l && M.step(l);
    if (!st || n < 1 || n === st.n) return;
    const before = doc.syms.filter((s) => s.at.k === 'line' && s.at.id === id)
      .map((s) => ({ s, p: st.n * s.at.t }));   // a からのマス数
    const oldEnd = which === 'b' ? l.b : l.a;
    const follow = usedByOthers(doc, id, oldEnd) ? [] :
      doc.syms.filter((s) => s.at.k === 'node' && s.at.p[0] === oldEnd[0] && s.at.p[1] === oldEnd[1]);
    if (which === 'b') {
      l.b = [l.a[0] + st.d[0] * n, l.a[1] + st.d[1] * n];
      for (const o of before) o.s.at.t = Math.round(Math.min(o.p, n) / n * 2 * n) / (2 * n);
      for (const s of follow) s.at.p = l.b.slice();
    } else {
      l.a = [l.b[0] - st.d[0] * n, l.b[1] - st.d[1] * n];
      const shift = n - st.n;
      for (const o of before) o.s.at.t = Math.round(Math.max(0, o.p + shift) / n * 2 * n) / (2 * n);
      for (const s of follow) s.at.p = l.a.slice();
    }
  };

  /* ---------- 集計 ---------- */
  M.summary = (doc, g, kinds) => {
    const mk = () => ({ by: new Map(), total: 0 });
    const res = { supply: mk(), consume: mk(), unknown: 0, noSize: 0, noLen: 0, supplyMflex: 0, apps: { heater: 0, stove: 0, fanheater: 0 }, warnApps: 0, badSyms: 0 };
    for (const l of doc.lines) {
      const k = kinds.final.get(l.id);
      if (k === 'unknown') res.unknown++;
      if (!l.size) res.noSize++;
      if (l.len == null) res.noLen++;
      if (k === 'supply' && l.mat === 'mflex') res.supplyMflex++;
      if (k === 'unknown' || !l.size || l.len == null) continue;
      const t = res[k];
      const rk = l.size + (l.mat && l.mat !== 'steel' ? ' ' + M.matName(l.mat) : '');
      t.by.set(rk, (t.by.get(rk) || 0) + l.len);
      t.total += l.len;
    }
    for (const t of [res.supply, res.consume]) {
      t.rows = [...t.by.entries()].sort((a, b) => sizeNum(a[0]) - sizeNum(b[0]) || a[0].localeCompare(b[0]));
    }
    for (const s of doc.syms) {
      if (res.apps[s.type] !== undefined) res.apps[s.type]++;
      if (M.applianceCheck(doc, g, kinds, s)) res.warnApps++;
      if (!M.resolve(doc, g, s).ok) res.badSyms++;
    }
    return res;
  };

  /** 保存データの点検（壊れていたら null） */
  M.sanitize = (d) => {
    if (!d || typeof d !== 'object' || !Array.isArray(d.lines) || !Array.isArray(d.syms) || !Array.isArray(d.texts)) return null;
    const isP = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
    const out = M.empty();
    let max = 0;
    for (const l of d.lines) {
      if (!l || !Number.isInteger(l.id) || !isP(l.a) || !isP(l.b) || !GI.stepOf(l.b[0] - l.a[0], l.b[1] - l.a[1])) continue;
      out.lines.push({
        id: l.id, a: l.a.slice(), b: l.b.slice(),
        size: typeof l.size === 'string' ? l.size.slice(0, 8) : null,
        len: Number.isInteger(l.len) && l.len >= 0 ? l.len : null,
        kind: l.kind === 'supply' || l.kind === 'consume' ? l.kind : null,
        mat: M.MATS.some((x) => x[0] === l.mat) ? l.mat : 'steel',
      });
      max = Math.max(max, l.id);
    }
    for (const s of d.syms) {
      if (!s || !Number.isInteger(s.id) || !GI.SYMBOLS[s.type] || !s.at) continue;
      const at = s.at;
      if (!((at.k === 'line' && Number.isInteger(at.id) && Number.isFinite(at.t)) || (at.k === 'node' && isP(at.p)) || (at.k === 'sym' && Number.isInteger(at.id)))) continue;
      out.syms.push({ id: s.id, type: s.type, at: JSON.parse(JSON.stringify(at)), rot: Number.isInteger(s.rot) ? s.rot : 0, name: s.name !== false });
      max = Math.max(max, s.id);
    }
    for (const t of d.texts) {
      if (!t || !Number.isInteger(t.id) || !isP(t.p) || typeof t.s !== 'string') continue;
      out.texts.push({ id: t.id, p: t.p.slice(), s: t.s.slice(0, 200) });
      max = Math.max(max, t.id);
    }
    out.seq = Math.max(max + 1, Number.isInteger(d.seq) ? d.seq : 1);
    return out;
  };

  /* ---------- 例の図（確認用） ---------- */
  M.example = () => {
    const d = M.empty();
    const L = (a, b, size, m, mat) => { const l = { id: d.seq++, a, b, size, len: M.parseLen(m), kind: null, mat: mat || 'steel' }; d.lines.push(l); return l.id; };
    const S = (type, at, rot) => { const s = { id: d.seq++, type, at, rot: rot || 0, name: true }; d.syms.push(s); return s.id; };
    // 供給 2本
    const l1 = L([0, 0], [0, 2], '20A', '3.0');
    const l2 = L([0, 2], [4, 2], '25A', '1.5');
    // 消費 3本
    L([5, 2], [7, 2], '20A', '2.0');
    L([7, 2], [7, 4], '15A', '1.2', 'mflex');
    const l5 = L([7, 2], [12, 2], '20A', '3.5', 'flex');
    S('cylinder', { k: 'node', p: [0, 0] }, 0);
    S('regulator', { k: 'line', id: l1, t: 0.5 });
    S('valve', { k: 'line', id: l2, t: 0.25 });
    S('meter', { k: 'node', p: [4, 2] }, 0);
    S('heater', { k: 'node', p: [7, 4] }, 0);
    S('stove', { k: 'node', p: [12, 2] }, 0);
    const c = S('flexcock', { k: 'line', id: l5, t: 0.4 }, 0);
    S('fanheater', { k: 'sym', id: c }, 0);
    d.texts.push({ id: d.seq++, p: [40, 60], s: '例の図（見本）' });
    return d;
  };
})(typeof window !== 'undefined' ? window : globalThis);
