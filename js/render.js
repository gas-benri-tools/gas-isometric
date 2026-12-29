/*
 * render.js — 図を SVG（絵のデータ）にする。画面・見本・画像・印刷で共通。
 */
(function (root) {
  'use strict';
  const GI = root.GI;
  const M = GI.Model;
  const esc = GI.esc;
  const R = GI.Render = {};
  const r1 = (x) => Math.round(x * 10) / 10;

  R.FONT = '"Hiragino Sans","Hiragino Kaku Gothic ProN","Yu Gothic","YuGothic","Meiryo",sans-serif';
  R.CSS = `
  text{font-family:${R.FONT}}
  .grid{fill:none;stroke:#d7dde6}
  .pipe{fill:none;stroke-width:3;stroke-linecap:round}
  .k-supply{stroke:#c43a1c}
  .k-consume{stroke:#1d5fc4;stroke-dasharray:10 6}
  .k-unknown{stroke:#8a9099;stroke-dasharray:2 5}
  .legend .k-unknown{stroke:#16191d;stroke-dasharray:none}.legend .t-unknown{stroke:#16191d}
  .lbl{font-size:12px;fill:#1f2328;paint-order:stroke;stroke:#fff;stroke-width:4px;stroke-linejoin:round}
  .lbl.unk{fill:#6b7280}
  .sf{fill:#fff;stroke:#16191d;stroke-width:1.3;stroke-linejoin:round}
  .fx{fill:#eef1f5}.fy{fill:#dde3ea}.ft{fill:#fff}
  .wall{fill:#f3f4f6;stroke:#9aa1ab}
  .sp{fill:#c9d4e1;stroke:#16191d;stroke-width:1;stroke-linejoin:round}
  .sl{fill:none;stroke:#16191d;stroke-width:1.2;stroke-linecap:round;stroke-linejoin:round}
  .w2{stroke-width:2}
  .sb{fill:#16191d;stroke:#16191d;stroke-width:1}
  .stub{fill:none;stroke:#16191d;stroke-width:4;stroke-linecap:butt}
  .wipe{fill:none;stroke:#fff;stroke-width:8;stroke-linecap:round;stroke-linejoin:round}
  .st{font-weight:700;fill:#16191d;text-anchor:middle;dominant-baseline:central}
  .tag{paint-order:stroke;stroke:#fff;stroke-width:3px;stroke-linejoin:round}
  .nm{font-size:12px;fill:#16191d;text-anchor:middle;paint-order:stroke;stroke:#fff;stroke-width:4px;stroke-linejoin:round}
  .hose{fill:none;stroke:#16191d;stroke-width:1.6}
  .unk{fill:#fff;stroke:#d33;stroke-width:2;stroke-dasharray:3 3}
  .unkq{fill:#d33;font-weight:700;text-anchor:middle;dominant-baseline:central}
  .txt{font-size:15px;fill:#16191d;paint-order:stroke;stroke:#fff;stroke-width:4px;stroke-linejoin:round;dominant-baseline:central}
  .ghost{opacity:.45}
  .wave.k-consume{stroke-dasharray:18 8}
  .pipe2{fill:none;stroke-width:1.8;stroke-linecap:butt;stroke-dasharray:none}
  .tick{fill:none;stroke-width:1.4;stroke-linecap:butt}
  .t-supply{stroke:#c43a1c}.t-consume{stroke:#1d5fc4}.t-unknown{stroke:#8a9099}
  `;

  /**
   * 配管1本の線。鋼管＝直線、フレキ管＝ゆるい波線、金属フレキ＝2本線の間に斜線
   * （供給・消費の色と、実線・破線はそのまま）
   */
  R.pipe = (a, b, kind, mat, extra) => {
    if (mat === 'mflex') return mflexPipe(a, b, kind, extra || '');
    const cls = `pipe k-${kind}`;
    const ex = extra || '';
    if (!mat || mat === 'steel') {
      return `<line class="${cls}"${ex} x1="${r1(a[0])}" y1="${r1(a[1])}" x2="${r1(b[0])}" y2="${r1(b[1])}"/>`;
    }
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    const ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
    const wl = 28, amp = 3.5;
    const waves = Math.max(1, Math.round(L / wl));
    const steps = waves * 12;
    let d = `M${r1(a[0])} ${r1(a[1])}`;
    for (let k = 1; k <= steps; k++) {
      const t = k / steps, w = Math.sin(t * waves * Math.PI * 2) * amp;
      d += `L${r1(a[0] + dx * t + nx * w)} ${r1(a[1] + dy * t + ny * w)}`;
    }
    return `<path class="${cls} wave"${ex} d="${d}"/>`;
  };
  // 金属フレキ：2本の平行線の間に斜線
  function mflexPipe(a, b, kind, ex) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    const ux = dx / L, uy = dy / L, nx = -uy, ny = ux, h = 4;
    const rail = (o) => `<line class="pipe2 k-${kind}"${ex} x1="${r1(a[0] + nx * o)}" y1="${r1(a[1] + ny * o)}" x2="${r1(b[0] + nx * o)}" y2="${r1(b[1] + ny * o)}"/>`;
    const gap = 8, n = Math.max(1, Math.floor((L - 4) / gap));
    const start = (L - (n - 1) * gap) / 2;
    let tk = '';
    for (let k = 0; k < n; k++) {
      const t = start + k * gap;
      const x0 = a[0] + ux * (t - h) - nx * h, y0 = a[1] + uy * (t - h) - ny * h;
      const x1 = a[0] + ux * (t + h) + nx * h, y1 = a[1] + uy * (t + h) + ny * h;
      tk += `M${r1(x0)} ${r1(y0)}L${r1(x1)} ${r1(y1)}`;
    }
    return rail(-h) + rail(h) + `<path class="tick t-${kind}" d="${tk}"/>`;
  }
  

  /** 記号1つを描く */
  R.symbol = (doc, g, sym, cls) => {
    const r = M.resolve(doc, g, sym);
    const pen = new GI.Pen(r.x, r.y);
    let pre = '';
    if (r.hose) {
      // ファンヒーターのホース（波線・長さには入れない）
      const [a, b] = r.hose;
      const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
      const nx = -dy / L, ny = dx / L, waves = Math.max(2, Math.round(L / 14));
      let d = `M${r1(a[0])} ${r1(a[1])}`;
      for (let k = 1; k <= waves * 8; k++) {
        const t = k / (waves * 8), s = Math.sin(t * waves * Math.PI * 2) * 3;
        d += `L${r1(a[0] + dx * t + nx * s)} ${r1(a[1] + dy * t + ny * s)}`;
      }
      pre = `<path class="hose" d="${d}"/>`;
      pen.grow(a[0], a[1]); pen.grow(b[0], b[1]);
    }
    if (r.ok) GI.SYMBOLS[sym.type].draw(pen, r.fr);
    else GI.drawUnknown(pen);
    let name = '';
    const def = GI.SYMBOLS[sym.type];
    if (r.ok && def.appliance && sym.name !== false && pen.meta.label) {
      const p = pen.P(pen.meta.label);
      name = `<text class="nm" x="${r1(p[0])}" y="${r1(p[1])}">${esc(def.label)}</text>`;
      pen.grow(p[0] - def.label.length * 6.5, p[1] - 12); pen.grow(p[0] + def.label.length * 6.5, p[1] + 4);
    }
    return { svg: `<g class="sym${cls ? ' ' + cls : ''}" data-id="${sym.id}">${pre}${pen.svg()}${name}</g>`, bb: pen.bb, r };
  };

  /** 線のそばの文字（例：20A 2.5m） */
  R.lineLabel = (l, kind, busy) => {
    const a = GI.lat(l.a[0], l.a[1]), b = GI.lat(l.b[0], l.b[1]);
    let dx = b[0] - a[0], dy = b[1] - a[1];
    const L = Math.hypot(dx, dy);
    // 線の上の記号を避けて、文字を置く位置（線の何割の所か）を選ぶ
    let t = 0.5;
    if (busy && busy.length) {
      let bestGap = -1;
      for (const c of [0.5, 0.3, 0.7, 0.2, 0.8]) {
        const gap = Math.min(...busy.map((u) => Math.abs(u - c))) * L;
        if (gap >= 34) { t = c; bestGap = gap; break; }
        if (gap > bestGap) { bestGap = gap; t = c; }
      }
    }
    if (dy > 0 || (dy === 0 && dx < 0)) { dx = -dx; dy = -dy; }
    const mx = a[0] + (b[0] - a[0]) * t, my = a[1] + (b[1] - a[1]) * t;
    let x, y, anchor;
    if (Math.abs(dx) < 0.01) { x = mx + 9; y = my + 4; anchor = 'start'; }
    else if (dx > 0) { x = mx - dy / L * -8 - 4; y = my - dx / L * 8; anchor = 'end'; }
    else { x = mx + 4 + dy / L * -8; y = my + dx / L * 8; anchor = 'start'; }
    const txt = (l.size || '?A') + ' ' + (l.len != null ? M.fmtLen(l.len) + 'm' : '?m') + (kind === 'unknown' ? ' 未分類' : '');
    const w = txt.length * 7.2;
    const bb = anchor === 'start' ? [x, y - 12, x + w, y + 3] : [x - w, y - 12, x, y + 3];
    return { svg: `<text class="lbl${kind === 'unknown' ? ' unk' : ''}" x="${r1(x)}" y="${r1(y)}" text-anchor="${anchor}">${esc(txt)}</text>`, bb };
  };

  /** 図の中身ぜんぶ（方眼は含まない） */
  R.content = (doc, opts) => {
    opts = opts || {};
    const g = M.graph(doc);
    const kinds = M.kinds(doc, g);
    const bb = [Infinity, Infinity, -Infinity, -Infinity];
    const grow = (b) => { bb[0] = Math.min(bb[0], b[0]); bb[1] = Math.min(bb[1], b[1]); bb[2] = Math.max(bb[2], b[2]); bb[3] = Math.max(bb[3], b[3]); };
    const out = [];
    const items = { syms: [], texts: [], lines: [] };
    for (const l of doc.lines) {
      const a = GI.lat(l.a[0], l.a[1]), b = GI.lat(l.b[0], l.b[1]);
      const k = kinds.final.get(l.id);
      out.push(R.pipe(a, b, k, l.mat, ` data-id="${l.id}"`));
      grow([Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]);
      items.lines.push({ id: l.id, a, b });
    }
    const drawn = doc.syms.map((s) => ({ s, o: R.symbol(doc, g, s) }));
    drawn.sort((p, q) => p.o.r.y - q.o.r.y);   // 奥（画面の上）から順に描く
    for (const { s, o } of drawn) {
      out.push(o.svg); grow(o.bb);
      items.syms.push({ id: s.id, bb: o.bb, r: o.r, warn: M.applianceCheck(doc, g, kinds, s) });
    }
    for (const l of doc.lines) {
      const busy = doc.syms.filter((s) => s.at.k === 'line' && s.at.id === l.id).map((s) => s.at.t);
      const lb = R.lineLabel(l, kinds.final.get(l.id), busy);
      out.push(lb.svg); grow(lb.bb);
    }
    for (const t of doc.texts) {
      out.push(`<text class="txt" data-id="${t.id}" x="${r1(t.p[0])}" y="${r1(t.p[1])}">${esc(t.s)}</text>`);
      const tb = [t.p[0], t.p[1] - 11, t.p[0] + R.textWidth(t.s, 15), t.p[1] + 11];
      grow(tb);
      items.texts.push({ id: t.id, bb: tb });
    }
    return { svg: out.join(''), bb, g, kinds, items };
  };

  R.textWidth = (s, size) => {
    let w = 0;
    for (const ch of s) w += /[\x20-\x7e]/.test(ch) ? size * 0.6 : size;
    return w;
  };

  /** パレット用の小さな絵 */
  R.icon = (type) => {
    const d = M.empty();
    const def = GI.SYMBOLS[type];
    const add = (a, b) => { const l = { id: d.seq++, a, b, size: null, len: null, kind: null }; d.lines.push(l); return l.id; };
    let sym;
    if (def.place === 'line') {
      const id = add([-1, 0], [1, 0]);
      sym = { id: 99, type, at: { k: 'line', id, t: def.cock ? 1 : 0.5 }, rot: 0 };
    } else if (def.cock) {
      add([0, -1], [0, 0]);
      sym = { id: 99, type, at: { k: 'node', p: [0, 0] }, rot: 0, name: false };
    } else {
      add([0, 0], [1, 0]);
      sym = { id: 99, type, at: { k: 'node', p: [0, 0] }, rot: 1, name: false };
    }
    d.syms.push(sym);
    const g = M.graph(d);
    const o = R.symbol(d, g, sym);
    const lines = d.lines.map((l) => {
      const a = GI.lat(l.a[0], l.a[1]), b = GI.lat(l.b[0], l.b[1]);
      return `<line class="pipe" stroke="#555" x1="${r1(a[0])}" y1="${r1(a[1])}" x2="${r1(b[0])}" y2="${r1(b[1])}"/>`;
    }).join('');
    const b = o.bb, pad = 4;
    const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    const s = Math.max(b[2] - b[0], b[3] - b[1]) / 2 + pad;
    return `<svg viewBox="${r1(cx - s)} ${r1(cy - s)} ${r1(s * 2)} ${r1(s * 2)}" aria-hidden="true">${lines}${o.svg}</svg>`;
  };

  /* ---------- 集計表（HTML） ---------- */
  R.summaryHTML = (doc, c) => {
    const s = M.summary(doc, c.g, c.kinds);
    const part = (title, t, note) => {
      const rows = t.rows.length ? t.rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${M.fmtLen(v)} m</td></tr>`).join('')
        : '<tr><td colspan="2" class="muted">なし</td></tr>';
      return `<table class="sum"><caption>${title}<span class="muted">（${note}）</span></caption>${rows}<tr class="total"><td>合計</td><td class="num">${M.fmtLen(t.total)} m</td></tr></table>`;
    };
    const warns = R.warnings(s);
    return part('供給配管', s.supply, '実線') + part('消費配管', s.consume, '破線') +
      `<table class="sum"><caption>器具の台数</caption>
       <tr><td>給湯器</td><td class="num">${s.apps.heater} 台</td></tr>
       <tr><td>コンロ</td><td class="num">${s.apps.stove} 台</td></tr>
       <tr><td>ファンヒーター</td><td class="num">${s.apps.fanheater} 台</td></tr></table>` +
      (warns.length ? `<div class="warnbox">${warns.map((w) => `<div>⚠ ${esc(w)}</div>`).join('')}</div>` : '<p class="ok">注意することはありません</p>');
  };
  R.warnings = (s) => {
    const w = [];
    if (s.unknown) w.push(`未分類の線が ${s.unknown} 本あります（集計に入っていません）`);
    if (s.noSize) w.push(`太さが未入力の線が ${s.noSize} 本あります（集計に入っていません）`);
    if (s.noLen) w.push(`長さが未入力の線が ${s.noLen} 本あります（集計に入っていません）`);
    if (s.warnApps) w.push(`つなぎ方を確認してください：器具 ${s.warnApps} 台`);
    if (s.supplyMflex) w.push(`供給配管に金属フレキが ${s.supplyMflex} 本あります（金属フレキは消費配管だけです）`);
    if (s.badSyms) w.push(`付け先がない・付け方が違う記号が ${s.badSyms} 個あります`);
    return w;
  };

  /* ---------- A4横 1枚（画像・印刷で共通） ---------- */
  R.sheet = (doc) => {
    const W = 1485, H = 1050;            // 297mm × 210mm を 5倍
    const c = R.content(doc);
    const s = M.summary(doc, c.g, c.kinds);
    const out = [];
    out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><style>${R.CSS}
      .h1{font-size:30px;font-weight:700;fill:#16191d}
      .t{font-size:19px;fill:#16191d}.tb{font-size:19px;font-weight:700;fill:#16191d}
      .tw{font-size:16px;fill:#b42318}.tm{font-size:16px;fill:#555}
      .rule{stroke:#16191d;stroke-width:1.2}.rule2{stroke:#bbb;stroke-width:1}
    </style><rect width="${W}" height="${H}" fill="#fff"/>`);
    const now = new Date();
    const date = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日`;
    out.push(`<text class="h1" x="30" y="52">ガス配管アイソメ図</text>`);
    out.push(`<text class="t" x="1060" y="50" text-anchor="end">${date}</text>`);
    out.push(`<line class="rule" x1="30" y1="70" x2="1060" y2="70"/>`);
    // 図
    const area = [30, 90, 1060, 1030];
    if (isFinite(c.bb[0])) {
      const bw = c.bb[2] - c.bb[0] + 40, bh = c.bb[3] - c.bb[1] + 40;
      const k = Math.min((area[2] - area[0]) / bw, (area[3] - area[1]) / bh, 2.2);
      const tx = (area[0] + area[2]) / 2 - ((c.bb[0] + c.bb[2]) / 2) * k;
      const ty = (area[1] + area[3]) / 2 - ((c.bb[1] + c.bb[3]) / 2) * k;
      out.push(`<g transform="translate(${r1(tx)} ${r1(ty)}) scale(${Math.round(k * 1000) / 1000})">${c.svg}</g>`);
    }
    // 集計表
    let y = 52;
    const X0 = 1100, X1 = 1455;
    out.push(`<line class="rule" x1="1080" y1="30" x2="1080" y2="1030"/>`);
    out.push(`<text class="h1" x="${X0}" y="${y}">集計表</text>`);
    y += 18;
    const row = (a, b, bold) => {
      y += 32;
      out.push(`<text class="${bold ? 'tb' : 't'}" x="${X0 + 12}" y="${y}">${esc(a)}</text><text class="${bold ? 'tb' : 't'}" x="${X1 - 8}" y="${y}" text-anchor="end">${esc(b)}</text>`);
      out.push(`<line class="${bold ? 'rule' : 'rule2'}" x1="${X0}" y1="${y + 11}" x2="${X1}" y2="${y + 11}"/>`);
    };
    const head = (a, sample) => {
      y += 46;
      out.push(`<text class="tb" x="${X0}" y="${y}">${esc(a)}</text>`);
      if (sample) out.push(`<line class="pipe k-${sample}" x1="${X1 - 70}" y1="${y - 7}" x2="${X1}" y2="${y - 7}"/>`);
      out.push(`<line class="rule" x1="${X0}" y1="${y + 11}" x2="${X1}" y2="${y + 11}"/>`);
    };
    for (const [name, t, k] of [['供給配管（実線）', s.supply, 'supply'], ['消費配管（破線）', s.consume, 'consume']]) {
      head(name, k);
      if (!t.rows.length) row('なし', '');
      for (const [sz, v] of t.rows) row(sz, M.fmtLen(v) + ' m');
      row('合計', M.fmtLen(t.total) + ' m', true);
    }
    head('器具の台数');
    row('給湯器', s.apps.heater + ' 台');
    row('コンロ', s.apps.stove + ' 台');
    row('ファンヒーター', s.apps.fanheater + ' 台');
    const warns = R.warnings(s);
    if (warns.length) {
      y += 40;
      out.push(`<text class="tb" x="${X0}" y="${y}" fill="#b42318">確認が必要なこと</text>`);
      for (const w of warns) {
        // 長い文は2行に分ける
        const parts = w.length > 20 ? [w.slice(0, 20), w.slice(20)] : [w];
        parts.forEach((p, i) => { y += 24; out.push(`<text class="tw" x="${X0 + (i ? 16 : 0)}" y="${y}">${i ? '' : '・'}${esc(p)}</text>`); });
      }
    }
    // 凡例
    const ly = 905;
    out.push(`<line class="pipe k-supply" x1="${X0}" y1="${ly}" x2="${X0 + 50}" y2="${ly}"/><text class="tm" x="${X0 + 58}" y="${ly + 6}">供給</text>`);
    out.push(`<line class="pipe k-consume" x1="${X0 + 120}" y1="${ly}" x2="${X0 + 170}" y2="${ly}"/><text class="tm" x="${X0 + 178}" y="${ly + 6}">消費</text>`);
    out.push('<g class="legend">' + R.pipe([X0, ly + 30], [X0 + 54, ly + 30], 'unknown', 'flex') + R.pipe([X0 + 160, ly + 30], [X0 + 214, ly + 30], 'unknown', 'mflex') + '</g>');
    out.push(`<text class="tm" x="${X0 + 62}" y="${ly + 36}">フレキ管</text>`);
    out.push(`<text class="tm" x="${X0 + 222}" y="${ly + 36}">金属フレキ</text>`);
    out.push(`<text class="tm" x="${X0}" y="${ly + 72}">図は縮尺どおりではありません。</text>`);
    out.push(`<text class="tm" x="${X0}" y="${ly + 94}">長さは入力した数字です。</text>`);
    out.push('</svg>');
    return out.join('');
  };
})(typeof window !== 'undefined' ? window : globalThis);
