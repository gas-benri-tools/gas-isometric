/*
 * iso.js — アイソメ図の座標計算と、記号を描くための「ペン」
 *
 * 立体の3方向（3D）:
 *   X … 画面で「右下」へ進む向き（左斜めの線の向き）
 *   Y … 画面で「左下」へ進む向き（右斜めの線の向き）
 *   Z … 画面で「上」へ進む向き（縦の線）
 * 方眼の点は (i, j) の2つの整数で表す。
 *   i が1増える → 右上へ1マス（右斜め）
 *   j が1増える → 上へ1マス（縦）
 */
(function (root) {
  'use strict';
  const GI = root.GI = root.GI || {};
  const G = 40;                       // 1マスの大きさ（図の中の単位）
  const C = Math.cos(Math.PI / 6);    // cos30°
  GI.G = G;
  GI.C = C;

  const V = GI.V = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    neg: (a) => [-a[0], -a[1], -a[2]],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    eq: (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2],
    sum: function () {
      let r = [0, 0, 0];
      for (let k = 0; k < arguments.length; k++) r = V.add(r, arguments[k]);
      return r;
    },
  };
  const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
  GI.AX = { X, Y, Z };

  /** 3D（マス単位）→ 画面上の位置（図の単位） */
  GI.proj = (v) => [(v[0] - v[1]) * C * G, ((v[0] + v[1]) * 0.5 - v[2]) * G];
  /** 方眼の点 (i, j) → 図の中の位置 */
  GI.lat = (i, j) => [i * C * G, (-0.5 * i - j) * G];
  /** 図の中の位置 → 方眼の座標（小数） */
  GI.unlat = (x, y) => { const i = x / (C * G); return [i, -y / G - 0.5 * i]; };
  /** いちばん近い方眼の点 */
  GI.snapLat = (x, y) => {
    const f = GI.unlat(x, y);
    let best = null, bd = Infinity;
    for (const i of [Math.floor(f[0]), Math.ceil(f[0])]) {
      for (const j of [Math.floor(f[1]), Math.ceil(f[1])]) {
        const p = GI.lat(i, j);
        const d = (p[0] - x) ** 2 + (p[1] - y) ** 2;
        if (d < bd) { bd = d; best = [i, j]; }
      }
    }
    return best;
  };

  /** 方眼の6方向と、それが立体のどの向きか */
  GI.STEPS = [
    { d: [1, 0], v: [0, -1, 0] },   // 右上（右斜め）
    { d: [-1, 0], v: [0, 1, 0] },   // 左下（右斜め）
    { d: [0, 1], v: [0, 0, 1] },    // 上（縦）
    { d: [0, -1], v: [0, 0, -1] },  // 下（縦）
    { d: [-1, 1], v: [-1, 0, 0] },  // 左上（左斜め）
    { d: [1, -1], v: [1, 0, 0] },   // 右下（左斜め）
  ];
  /** 2点の差から「何マス・どの向き」かを出す。3方向以外なら null */
  GI.stepOf = (di, dj) => {
    if (di === 0 && dj === 0) return null;
    let n, u;
    if (dj === 0) { n = Math.abs(di); u = [Math.sign(di), 0]; }
    else if (di === 0) { n = Math.abs(dj); u = [0, Math.sign(dj)]; }
    else if (di === -dj) { n = Math.abs(di); u = [Math.sign(di), Math.sign(dj)]; }
    else return null;
    const s = GI.STEPS.find((s) => s.d[0] === u[0] && s.d[1] === u[1]);
    return { n, d: u, v: s.v };
  };
  /** 軸の向き v に直角な、残り2つの軸（どちらも正の向き） */
  GI.perpAxes = (v) => {
    if (v[0] !== 0) return [Y, Z];
    if (v[1] !== 0) return [X, Z];
    return [X, Y];
  };

  const r1 = (x) => Math.round(x * 10) / 10;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  GI.esc = esc;

  function hull(pts) {
    const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
    for (let k = p.length - 1; k >= 0; k--) { const q = p[k]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
    up.pop(); lo.pop();
    return lo.concat(up);
  }

  /**
   * ペン：記号の基準点 (ox, oy) から、立体の座標で形を描く。
   * どの部品も立体の3方向に沿って描くので、自然にアイソメの向きになる。
   */
  class Pen {
    constructor(ox, oy) {
      this.ox = ox; this.oy = oy;
      this.out = [];
      this.bb = [Infinity, Infinity, -Infinity, -Infinity];
      this.meta = {};
    }
    grow(x, y) {
      const b = this.bb;
      if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y;
      if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y;
    }
    P(v) { const p = GI.proj(v); const x = this.ox + p[0], y = this.oy + p[1]; this.grow(x, y); return [x, y]; }
    d2(pts, close) { return pts.map((p, k) => (k ? 'L' : 'M') + r1(p[0]) + ' ' + r1(p[1])).join('') + (close ? 'Z' : ''); }
    d(pts3, close) { return this.d2(pts3.map((v) => this.P(v)), close); }
    poly(pts3, cls) { this.out.push(`<path class="${cls}" d="${this.d(pts3, true)}"/>`); }
    path(pts3, cls) { this.out.push(`<path class="${cls}" d="${this.d(pts3, false)}"/>`); }
    line(a, b, cls) { this.path([a, b], cls); }
    /** 平面 (A, B) 上の円（の一部）を点の列で返す */
    ring(c, A, B, r, a0, a1, n) {
      a0 = a0 || 0; a1 = a1 === undefined ? Math.PI * 2 : a1; n = n || 40;
      const pts = [];
      for (let k = 0; k <= n; k++) {
        const t = a0 + (a1 - a0) * k / n;
        pts.push(V.sum(c, V.mul(A, r * Math.cos(t)), V.mul(B, r * Math.sin(t))));
      }
      return pts;
    }
    /** 平面 (A, B) 上の円 → 斜めから見た楕円になる */
    ellipse(c, A, B, r, cls) { this.poly(this.ring(c, A, B, r), cls); }
    /** 直方体：角 o から3辺 a, b, c（どれも軸に沿う）。見える3面だけ描く */
    box(o, a, b, c, extra) {
      const E = [a, b, c];
      for (let k = 0; k < 3; k++) {
        const e = E[k], f = E[(k + 1) % 3], g = E[(k + 2) % 3];
        for (const side of [0, 1]) {
          const nrm = side ? e : V.neg(e);
          if (nrm[0] + nrm[1] + nrm[2] <= 0) continue; // 裏側の面は見えない
          const base = side ? V.add(o, e) : o;
          const ax = nrm[2] !== 0 ? 'ft' : (nrm[0] !== 0 ? 'fx' : 'fy');
          this.poly([base, V.add(base, f), V.sum(base, f, g), V.add(base, g)], 'sf ' + ax + (extra ? ' ' + extra : ''));
        }
      }
    }
    /** 円柱・円すい台：底の中心 c0、軸 N（長さ込み）、半径 r0→r1 */
    frustum(c0, N, r0, r1, cls) {
      const ax = GI.perpAxes(N);
      const c1 = V.add(c0, N);
      const ringA = this.ring(c0, ax[0], ax[1], r0, 0, Math.PI * 2, 48);
      const ringB = this.ring(c1, ax[0], ax[1], r1, 0, Math.PI * 2, 48);
      const pts2 = ringA.concat(ringB).map((v) => this.P(v));
      this.out.push(`<path class="${cls || 'sf'}" d="${this.d2(hull(pts2), true)}"/>`);
      const topVisible = N[0] + N[1] + N[2] > 0;
      this.out.push(`<path class="${cls || 'sf'} ft" d="${this.d(topVisible ? ringB : ringA, true)}"/>`);
    }
    /** 文字はいつも真っすぐ（読みやすい向き） */
    text(v, s, size, cls) {
      const p = this.P(v);
      this.out.push(`<text class="${cls || 'st'}" x="${r1(p[0])}" y="${r1(p[1])}" font-size="${r1(size)}">${esc(s)}</text>`);
    }
    dot(v, r, cls) {
      const p = this.P(v);
      this.out.push(`<circle class="${cls || 'sb'}" cx="${r1(p[0])}" cy="${r1(p[1])}" r="${r}"/>`);
    }
    raw(s) { this.out.push(s); }
    svg() { return this.out.join(''); }
  }
  GI.Pen = Pen;
})(typeof window !== 'undefined' ? window : globalThis);
