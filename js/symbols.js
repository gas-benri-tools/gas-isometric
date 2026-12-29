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

  function bowtie(pen, q, h, w, cls) {
    pen.poly([q(-h, w), q(-h, -w), q(0, 0)], cls || 'sf');
    pen.poly([q(h, w), q(h, -w), q(0, 0)], cls || 'sf');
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

  /* ---------- ガス栓（線に付くもの） ----------
   * fr.out … 出口の向き（線の端に置くと外向き。「向きを変える」で反対にもできる）
   */
  const outPerp = (fr) => GI.perpAxes(fr.out);
  // ガス栓の本体とつまみ（共通）
  function cockBody(pen, fr, cls) {
    const q = inPlane(fr.out, fr.n);
    pen.path([q(0, 0), q(0, 0.34), q(-0.3, 0.34)], 'sl w2');           // つまみ
    bowtie(pen, q, 0.24, 0.17, cls);
    if (!cls) pen.dot([0, 0, 0], 2.2);
  }
  // ネジガス栓：本体は黒く塗る。出口に長いネジ山（輪の線）
  function drawScrewCock(pen, fr) {
    const [A, B] = outPerp(fr);
    pen.frustum(mul(fr.out, 0.2), mul(fr.out, 0.32), 0.07, 0.07, 'sf');
    for (const t of [0.26, 0.32, 0.38, 0.44, 0.5]) pen.ellipse(mul(fr.out, t), A, B, 0.07, 'sl');
    cockBody(pen, fr, 'sb');
  }
  // フレキガス栓：本体は白。出口に大きな灰色のナット＋じゃばらの口
  function drawFlexCock(pen, fr) {
    const [A, B] = outPerp(fr);
    pen.frustum(mul(fr.out, 0.34), mul(fr.out, 0.18), 0.085, 0.085, 'sf');
    for (const t of [0.39, 0.45]) pen.ellipse(mul(fr.out, t), A, B, 0.1, 'sf');   // じゃばら
    pen.frustum(mul(fr.out, 0.18), mul(fr.out, 0.16), 0.16, 0.16, 'sp');          // ナット
    cockBody(pen, fr);
  }
  // 機器接続ガス栓：丸い本体＋プラグ口
  function connectorBody(pen, fr) {
    const q = inPlane(fr.out, fr.n);
    pen.frustum(mul(fr.out, -0.22), mul(fr.out, 0.38), 0.15, 0.15, 'sf');
    pen.line(q(-0.04, 0.15), q(-0.04, 0.34), 'sl w2');
    pen.line(q(-0.2, 0.34), q(0.12, 0.34), 'sl w2');                    // つまみ
  }
  // 種類の文字（UI・UL）はいつも真っすぐ、つまみの上に添える
  const tag = (pen, fr, t) => pen.text(mul(fr.n, 0.8), t, GI.G * 0.3, 'st tag');
  // UI：出口がまっすぐ（長い口）
  function drawCockUI(pen, fr) {
    connectorBody(pen, fr);
    pen.frustum(mul(fr.out, 0.16), mul(fr.out, 0.34), 0.1, 0.1, 'sf');
    const [A, B] = outPerp(fr);
    pen.ellipse(mul(fr.out, 0.5), A, B, 0.055, 'sb');
    tag(pen, fr, 'UI');
  }
  // UL：出口がL字に曲がる（面の向きと反対側へ）
  function drawCockUL(pen, fr) {
    connectorBody(pen, fr);
    const dn = V.neg(fr.n);
    pen.frustum(mul(fr.out, 0.16), mul(fr.out, 0.14), 0.1, 0.1, 'sf');
    pen.frustum(mul(fr.out, 0.3), mul(dn, 0.42), 0.1, 0.1, 'sf');
    const [A, B] = GI.perpAxes(dn);
    pen.ellipse(V.add(mul(fr.out, 0.3), mul(dn, 0.42)), A, B, 0.055, 'sb');
    tag(pen, fr, 'UL');
  }
  const lineOutlet = (fr) => ({ p: mul(fr.out, 0.52), dir: fr.out });
  const uiOutlet = (fr) => ({ p: mul(fr.out, 0.52), dir: fr.out });
  const ulOutlet = (fr) => ({ p: V.add(mul(fr.out, 0.3), mul(fr.n, -0.44)), dir: V.neg(fr.n) });

  /* ---------- BOXコック（線の端に付くもの） ---------- */
  const WB = { w: 0.55, dp: 0.14, h: 0.55 };
  function wallBox(fr) {
    const B = bodyBase(fr, WB.w, WB.dp, WB.h, 0.5);
    return { B, F: front(B, fr, WB.dp) };
  }
  function drawWallBox(pen, fr) {
    const { B, F } = wallBox(fr);
    boxAt(pen, B, fr, WB.w, WB.dp, WB.h);
    frontRect(pen, F, -0.2, 0.2, 0.08, WB.h - 0.08);                  // 箱の中（くぼみ）
    const c = F(0, WB.h * 0.42);
    const q = (p, r) => V.add(c, V.add(mul(fr.f, p), mul(Z, r)));
    pen.line(q(0, 0), q(0, 0.16), 'sl w2');                              // つまみ
    pen.frustum(c, mul(fr.f, 0.26), 0.06, 0.045, 'sf');                  // 出口
    pen.meta.label = sum(B, mul(Z, WB.h + 0.3));
  }
  const FB = { w: 0.6, dp: 0.6, h: 0.1 };
  function floorBox(fr) { return bodyBase(fr, FB.w, FB.dp, FB.h, 0.5); }
  function drawFloorBox(pen, fr) {
    const B = floorBox(fr);
    boxAt(pen, B, fr, FB.w, FB.dp, FB.h);
    const T = (a, b) => sum(B, mul(Z, FB.h), mul(fr.s, a), mul(fr.f, b));
    pen.poly([T(-0.22, -0.22), T(0.22, -0.22), T(0.22, 0.22), T(-0.22, 0.22)], 'sp'); // ふたの中
    const c = T(0, 0);
    pen.line(c, V.add(c, mul(fr.s, 0.2)), 'sl w2');                       // つまみ
    pen.frustum(c, mul(Z, 0.26), 0.06, 0.045, 'sf');                     // 出口（上向き）
    pen.meta.label = sum(B, mul(Z, FB.h + 0.5));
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

  /*
   * ガスメーター：上に入口（左）と出口（右）の2つの口。
   * 基準点＝入口の口の先。出口の口は fr.o3 の向きに1マス先。
   */
  function drawMeter(pen, fr) {
    const w = 1.45, dp = 0.55, h = 1.1, stub = 0.3;
    const C = V.add(mul(fr.o3, 0.5), mul(Z, -stub));   // 箱の上面の中心
    const B = V.add(C, mul(Z, -h));                     // 箱の底の中心
    const ports = [[0, 0, 0], fr.o3].sort((p, q) => (p[0] + p[1]) - (q[0] + q[1])); // 奥から
    const drawPort = (P) => {
      pen.frustum(V.add(P, mul(Z, -stub)), mul(Z, stub), 0.08, 0.08, 'sf');
      pen.frustum(V.add(P, mul(Z, -0.16)), mul(Z, 0.09), 0.13, 0.13, 'sf');   // ナット
    };
    // 奥側の口は箱より先に、手前の口は箱のあとに描く
    boxAt(pen, B, fr, w, dp, h);
    ports.forEach(drawPort);
    const F = front(B, fr, dp);
    frontRect(pen, F, -0.42, 0.42, h * 0.5, h * 0.88, 'sf');      // 表示窓
    pen.ellipse(F(-0.18, h * 0.69), fr.s, Z, 0.11, 'sf');
    for (const a of [0.05, 0.17, 0.29]) frontRect(pen, F, a - 0.05, a + 0.05, h * 0.63, h * 0.75, 'sp');
    pen.text(F(0, h * 0.24), 'M', GI.G * 0.38);
    // 入口・出口の文字（真っすぐ）
    pen.text(V.add([0, 0, 0], mul(Z, 0.28)), '入', GI.G * 0.26, 'st tag');
    pen.text(V.add(fr.o3, mul(Z, 0.28)), '出', GI.G * 0.26, 'st tag');
    pen.meta.label = sum(B, mul(Z, h + stub + 0.5));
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
   *   place: 'line' 線の上 / 'node' 点 / 'end' 線の端
   *   cock : ガス栓（ファンヒーターを付けられる）。outlet は出口の位置と向き
   *   rots : 「向きを変える」で切り替わる向きの数（1なら自動のみ）
   */
  GI.SYMBOLS = {
    cylinder: { label: '容器', group: 'pipe', place: 'node', rots: 2, draw: drawCylinder },
    meter: { label: 'メーター', group: 'pipe', place: 'meter', rots: 2, draw: drawMeter },
    valve: { label: 'バルブ', group: 'pipe', place: 'line', rots: 2, draw: drawValve },
    regulator: { label: '調整器', group: 'pipe', place: 'line', rots: 2, draw: drawRegulator },
    gascock: { label: 'ネジガス栓', group: 'cock', place: 'line', rots: 4, cock: true, outlet: lineOutlet, draw: drawScrewCock },
    flexcock: { label: 'フレキガス栓', group: 'cock', place: 'line', rots: 4, cock: true, outlet: lineOutlet, draw: drawFlexCock },
    cockui: { label: '機器接続ガス栓（UI）', short: '機器接続UI', group: 'cock', place: 'line', rots: 4, cock: true, outlet: uiOutlet, draw: drawCockUI },
    cockul: { label: '機器接続ガス栓（UL）', short: '機器接続UL', group: 'cock', place: 'line', rots: 4, cock: true, outlet: ulOutlet, draw: drawCockUL },
    wallbox: { label: '壁BOXコック', group: 'cock', place: 'end', rots: 2, cock: true, draw: drawWallBox,
      outlet: (fr) => ({ p: V.add(wallBox(fr).F(0, WB.h * 0.42), mul(fr.f, 0.28)), dir: fr.f }) },
    floorbox: { label: '床BOXコック', group: 'cock', place: 'end', rots: 2, cock: true, floor: true, draw: drawFloorBox,
      outlet: (fr) => ({ p: sum(floorBox(fr), mul(Z, FB.h + 0.28)), dir: Z }) },
    heater: { label: '給湯器', group: 'app', place: 'end', rots: 2, appliance: true, draw: drawHeater },
    stove: { label: 'コンロ', group: 'app', place: 'end', rots: 2, appliance: true, draw: drawStove },
    fanheater: { label: 'ファンヒーター', group: 'app', place: 'end', rots: 2, appliance: true, onCock: true, draw: drawFanheater },
  };
  GI.SYMBOL_ORDER = ['cylinder', 'meter', 'valve', 'regulator', 'gascock', 'flexcock', 'cockui', 'cockul', 'wallbox', 'floorbox', 'heater', 'stove', 'fanheater'];
})(typeof window !== 'undefined' ? window : globalThis);
