/*
 * symbols.js — 記号の形（ここだけ直せば、すべての画面・印刷に反映されます）
 *
 * 寸法はすべて「マス」単位（1マス＝方眼1つ分）。
 * 形は立体の3方向（X・Y・Z）に沿って組み立てるので、アイソメ図の斜めの向きにそろいます。
 *
 * 描く関数が受け取る「向き」fr の中身:
 *   線に付く記号（バルブ・調整器・ガス栓）
 *     fr.d   … 線の向き
 *     fr.n   … 記号を立てる面の向き（線と直角）
 *     fr.m   … 残りの向き
 *     fr.out … ガス栓の出口の向き
 *   点に付く記号（エルボ・チーズ）
 *     fr.dirs … その点から出ている線の向き（2本 or 3本）
 *   立てて置く記号（容器・メーター・器具）
 *     fr.f … 正面の向き（X＝右向き / Y＝左向き）
 *     fr.s … 横幅の向き
 *     fr.e … つながる配管が出ていく向き（なければ null）
 */
(function (root) {
  'use strict';
  const GI = root.GI;
  const V = GI.V;
  const Z = GI.AX.Z;
  const sum = V.sum, mul = V.mul;

  /* ---------- 線に付く記号 ---------- */

  // 線の向き a 方向に p、面の向き b 方向に q 進んだ点
  const inPlane = (a, b) => (p, q) => V.add(mul(a, p), mul(b, q));

  function bowtie(pen, q, h, w) {
    pen.poly([q(-h, w), q(-h, -w), q(0, 0)], 'sf');
    pen.poly([q(h, w), q(h, -w), q(0, 0)], 'sf');
  }

  function drawValve(pen, fr) {
    const q = inPlane(fr.d, fr.n);
    pen.line(q(0, 0), q(0, 0.42), 'sl');          // 軸
    pen.line(q(-0.15, 0.42), q(0.15, 0.42), 'sl w2'); // ハンドル
    bowtie(pen, q, 0.3, 0.2);
  }

  function drawRegulator(pen, fr) {
    const q = inPlane(fr.d, fr.n);
    bowtie(pen, q, 0.26, 0.17);
    pen.line(q(0, 0), q(0, 0.3), 'sl w2');
    pen.frustum(mul(fr.n, 0.3), mul(fr.n, 0.1), 0.2, 0.2, 'sf');   // ダイヤフラム（円盤）
  }

  function drawGascock(pen, fr) {
    const q = inPlane(fr.out, fr.n);
    pen.frustum(mul(fr.out, 0.2), mul(fr.out, 0.3), 0.08, 0.055, 'sf'); // ホース口
    pen.path([q(0, 0), q(0, 0.34), q(-0.3, 0.34)], 'sl w2');           // つまみ
    bowtie(pen, q, 0.24, 0.17);
    pen.dot([0, 0, 0], 2.2);
  }
  /** ガス栓のホース口の先（ファンヒーターのホースがつながる所） */
  GI.cockOutlet = (fr) => mul(fr.out, 0.52);

  /* ---------- 点に付く記号 ---------- */

  function drawElbow(pen, fr) {
    const [d1, d2] = fr.dirs, r = 0.45, t = 0.14;
    pen.path([mul(d1, r), [0, 0, 0], mul(d2, r)], 'wipe');   // 角の線を消す
    const c = V.add(mul(d1, r), mul(d2, r));
    const arc = [];
    for (let k = 0; k <= 16; k++) {
      const a = Math.PI / 2 * k / 16;
      arc.push(V.sub(c, V.add(mul(d2, r * Math.cos(a)), mul(d1, r * Math.sin(a)))));
    }
    pen.path(arc, 'stub');
    pen.line(V.sub(mul(d1, r), mul(d2, t)), V.add(mul(d1, r), mul(d2, t)), 'sl w2');
    pen.line(V.sub(mul(d2, r), mul(d1, t)), V.add(mul(d2, r), mul(d1, t)), 'sl w2');
  }

  function drawTee(pen, fr) {
    const ds = fr.dirs, r = 0.42, t = 0.14;
    let run = null, br = null;
    for (let a = 0; a < 3 && !run; a++) for (let b = a + 1; b < 3; b++) {
      if (V.eq(ds[a], V.neg(ds[b]))) { run = ds[a]; br = ds[3 - a - b]; break; }
    }
    for (const d of ds) pen.line([0, 0, 0], mul(d, r), 'stub');
    for (const d of ds) {
      // 枝の端の短い線は、もう一方の線と同じ面の中に引く
      const other = run ? (V.eq(d, br) ? run : br) : ds.find((x) => x !== d);
      pen.line(V.sub(mul(d, r), mul(other, t)), V.add(mul(d, r), mul(other, t)), 'sl w2');
    }
    pen.dot([0, 0, 0], 3.2);
  }

  /* ---------- 立てて置く記号 ---------- */

  /**
   * 箱の「底の中心」をどこに置くか。
   * つなぎ目（基準点）が箱の面にぴったり付くように、配管と反対側へ箱を置く。
   */
  function bodyBase(fr, w, dp, h, ratio) {
    const e = fr.e;
    if (!e) return mul(Z, -h / 2);
    if (e[2] === 1) return mul(Z, -h);       // 配管が上へ → 箱は下
    if (e[2] === -1) return [0, 0, 0];        // 配管が下へ → 箱は上
    const half = V.dot(e, fr.s) !== 0 ? w / 2 : dp / 2;
    return V.add(mul(e, -half), mul(Z, -h * ratio));
  }
  function boxAt(pen, B, fr, w, dp, h) {
    const o = sum(B, mul(fr.s, -w / 2), mul(fr.f, -dp / 2));
    pen.box(o, mul(fr.s, w), mul(fr.f, dp), mul(Z, h));
  }
  // 正面の上の点：横 a、高さ b
  const front = (B, fr, dp) => (a, b) => sum(B, mul(fr.f, dp / 2), mul(fr.s, a), mul(Z, b));
  // 正面に貼った長方形
  function frontRect(pen, F, a0, a1, b0, b1, cls) {
    pen.poly([F(a0, b0), F(a1, b0), F(a1, b1), F(a0, b1)], cls || 'sp');
  }

  function drawCylinder(pen, fr) {
    const r = 0.42, nz = 0.25;
    const e = fr.e;
    const nd = e && e[2] === 0 ? e : fr.f;     // 出口の向き：横の配管ならその向き
    const T = mul(nd, -nz);                    // バルブの中心
    const zt = -0.55, zb = -2.0;               // 胴の上と下（バルブ中心から）
    const at = (z) => V.add(T, mul(Z, z));
    pen.frustum(at(zb), mul(Z, zt - zb), r, r, 'sf');            // 胴
    // 正面のラベル（向きが分かるように）
    const F = (a, b) => sum(at(0), mul(fr.f, r * 0.98), mul(fr.s, a), mul(Z, b));
    pen.poly([F(-0.16, -1.65), F(0.16, -1.65), F(0.16, -0.95), F(-0.16, -0.95)], 'sp');
    pen.frustum(at(zt), mul(Z, 0.24), r, 0.2, 'sf');              // 肩
    const back = nd[0] + nd[1] + nd[2] < 0;
    if (back) pen.frustum(T, mul(nd, nz), 0.06, 0.06, 'sf');
    pen.frustum(at(zt + 0.22), mul(Z, 0.4), 0.11, 0.11, 'sf');    // 首とバルブ
    pen.ellipse(at(0.2), GI.AX.X, GI.AX.Y, 0.15, 'sf ft');        // ハンドル
    if (!back) pen.frustum(T, mul(nd, nz), 0.06, 0.06, 'sf');     // 出口
    pen.meta.label = at(0.45);
  }

  function drawMeter(pen, fr) {
    const w = 0.8, dp = 0.5, h = 1.0;
    const B = mul(Z, -h / 2);
    boxAt(pen, B, fr, w, dp, h);
    const F = front(B, fr, dp);
    pen.ellipse(F(0, 0.68), fr.s, Z, 0.2, 'sf');                  // 目盛り
    pen.line(F(0, 0.68), F(0.12, 0.76), 'sl');
    pen.text(F(0, 0.28), 'M', GI.G * 0.36);
    pen.meta.label = sum(B, mul(Z, h + 0.3));
  }

  function drawHeater(pen, fr) {
    const w = 0.9, dp = 0.38, h = 1.3;
    const B = bodyBase(fr, w, dp, h, 0.12);
    // 壁の板（うしろ）
    const o2 = sum(B, mul(fr.s, -w / 2 - 0.12), mul(fr.f, -dp / 2 - 0.06), mul(Z, -0.12));
    pen.box(o2, mul(fr.s, w + 0.24), mul(fr.f, 0.06), mul(Z, h + 0.24), 'wall');
    boxAt(pen, B, fr, w, dp, h);
    const F = front(B, fr, dp);
    frontRect(pen, F, -0.24, 0.24, h * 0.62, h * 0.82);          // 表示部
    for (const b of [0.2, 0.28, 0.36]) pen.line(F(-0.25, h * b), F(0.25, h * b), 'sl');
    pen.meta.label = sum(B, mul(Z, h + 0.35));
  }

  function drawStove(pen, fr) {
    const w = 1.3, dp = 0.8, h = 0.3;
    const B = bodyBase(fr, w, dp, h, 0.5);
    boxAt(pen, B, fr, w, dp, h);
    for (const a of [-0.32, 0.32]) {
      const c = sum(B, mul(Z, h), mul(fr.s, a));
      pen.ellipse(c, fr.s, fr.f, 0.24, 'sf ft');                  // バーナー（斜めから見た楕円）
      pen.ellipse(c, fr.s, fr.f, 0.11, 'sb');
    }
    const F = front(B, fr, dp);
    for (const a of [-0.45, 0.45]) pen.ellipse(F(a, 0.15), fr.s, Z, 0.07, 'sb'); // つまみ
    frontRect(pen, F, -0.22, 0.22, 0.07, 0.23);                   // グリル
    pen.meta.label = sum(B, mul(Z, h + 0.5));
  }

  function drawFanheater(pen, fr) {
    const w = 1.0, dp = 0.45, h = 0.75;
    const B = bodyBase(fr, w, dp, h, 0.5);
    boxAt(pen, B, fr, w, dp, h);
    const F = front(B, fr, dp);
    frontRect(pen, F, -0.38, 0.38, 0.06, 0.32);                   // 温風の吹き出し口（正面の下）
    for (const b of [0.125, 0.19, 0.255]) pen.line(F(-0.34, b), F(0.34, b), 'sl');
    frontRect(pen, F, 0.12, 0.36, 0.52, 0.64);                    // 表示部
    pen.meta.label = sum(B, mul(Z, h + 0.35));
  }

  /* ---------- 付け先がない・付け方が違うとき ---------- */
  GI.drawUnknown = function (pen) {
    pen.P([0, 0, 0]);
    pen.raw(`<circle class="unk" cx="${pen.ox}" cy="${pen.oy}" r="13"/>`);
    pen.raw(`<text class="unkq" x="${pen.ox}" y="${pen.oy}" font-size="16">?</text>`);
    pen.grow(pen.ox - 14, pen.oy - 14); pen.grow(pen.ox + 14, pen.oy + 14);
  };

  /*
   * 記号の一覧
   *   place: 'line' 線の上 / 'elbow' 曲がる点 / 'tee' 3本の点 / 'node' 点 / 'end' 線の端
   *   rots : 「向きを変える」で切り替わる向きの数（1なら自動のみ）
   */
  GI.SYMBOLS = {
    cylinder: { label: '容器', group: 'pipe', place: 'node', rots: 2, draw: drawCylinder },
    meter: { label: 'メーター', group: 'pipe', place: 'node', rots: 2, draw: drawMeter },
    valve: { label: 'バルブ', group: 'pipe', place: 'line', rots: 2, draw: drawValve },
    elbow: { label: 'エルボ', group: 'pipe', place: 'elbow', rots: 1, draw: drawElbow },
    tee: { label: 'チーズ', group: 'pipe', place: 'tee', rots: 1, draw: drawTee },
    regulator: { label: '調整器', group: 'pipe', place: 'line', rots: 2, draw: drawRegulator },
    gascock: { label: 'ガス栓', group: 'pipe', place: 'line', rots: 4, draw: drawGascock },
    heater: { label: '給湯器', group: 'app', place: 'end', rots: 2, appliance: true, draw: drawHeater },
    stove: { label: 'コンロ', group: 'app', place: 'end', rots: 2, appliance: true, draw: drawStove },
    fanheater: { label: 'ファンヒーター', group: 'app', place: 'end', rots: 2, appliance: true, onCock: true, draw: drawFanheater },
  };
  GI.SYMBOL_ORDER = ['cylinder', 'meter', 'valve', 'elbow', 'tee', 'regulator', 'gascock', 'heater', 'stove', 'fanheater'];
})(typeof window !== 'undefined' ? window : globalThis);
