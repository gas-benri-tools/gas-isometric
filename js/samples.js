/*
 * samples.js — 全種類の記号を、使える向きすべてで並べる見本
 * 本物の図と同じ描き方（render.js）を使っています。
 */
(function () {
  'use strict';
  const GI = window.GI, M = GI.Model, R = GI.Render;
  const out = document.getElementById('out');
  const r1 = (x) => Math.round(x * 10) / 10;
  const ONLY = new URLSearchParams(location.search).get('only');

  const DIRN = { '1,0': '右斜め', '-1,0': '右斜め', '0,1': '縦', '0,-1': '縦', '-1,1': '左斜め', '1,-1': '左斜め' };
  const ARROW = { '1,0': '右上', '-1,0': '左下', '0,1': '上', '0,-1': '下', '-1,1': '左上', '1,-1': '右下' };

  function figure(doc, caption, keepPipe) {
    const c = R.content(doc);
    const b = c.bb, pad = 12;
    const css = keepPipe ? '.lbl{display:none}' : '.lbl{display:none} .pipe{stroke:#7a828c;stroke-dasharray:none}';
    return `<figure><svg viewBox="${r1(b[0] - pad)} ${r1(b[1] - pad)} ${r1(b[2] - b[0] + pad * 2)} ${r1(b[3] - b[1] + pad * 2)}"><style>${R.CSS} ${css}</style>${c.svg}</svg><figcaption>${caption}</figcaption></figure>`;
  }
  const mk = () => M.empty();
  function L(d, a, b, mat, kind) { const l = { id: d.seq++, a, b, size: null, len: null, kind: kind || null, mat: mat || 'steel' }; d.lines.push(l); return l.id; }
  function S(d, type, at, rot) { const s = { id: d.seq++, type, at, rot: rot || 0, name: true }; d.syms.push(s); return s.id; }
  function section(title, note, figs, cls) {
    if (ONLY && !title.includes(ONLY)) return;
    out.insertAdjacentHTML('beforeend', `<h2>${title}</h2><p class="note">${note}</p><div class="grid ${cls || ''}">${figs.join('')}</div>`);
  }
  const lineDirs = [[1, 0], [-1, 1], [0, 1]];   // 右斜め・左斜め・縦

  // 線の種類
  {
    const figs = [];
    for (const [mat, name] of M.MATS) {
      for (const kind of mat === 'mflex' ? ['consume'] : ['supply', 'consume']) {
        const d = mk();
        L(d, [0, 0], [3, 0], mat, kind);
        L(d, [3, 0], [3, 2], mat, kind);
        figs.push(figure(d, `${name}／${kind === 'supply' ? '供給（実線）' : mat === 'mflex' ? '消費' : '消費（破線）'}`, true));
      }
    }
    section('線の種類', '鋼管＝直線、金属フレキ＝2本線の間に斜線（消費配管だけなので、2本線は実線・青）、フレキ管＝波線。', figs);
  }

  // 線に付く記号
  const rotName = (r, type, rot) => {
    let name = r.fr.d[2] !== 0 ? (r.fr.n[0] ? '左の面' : '右の面') : (r.fr.n[2] ? '縦に立てる' : '寝かせる');
    if (GI.SYMBOLS[type].cock && rot & 2) name += '・出口反対';
    return name;
  };
  for (const type of ['valve', 'regulator', 'gascock', 'flexcock', 'cockui', 'cockul']) {
    const def = GI.SYMBOLS[type];
    const figs = [];
    for (const dd of lineDirs) {
      for (let rot = 0; rot < def.rots; rot++) {
        const d = mk();
        const id = def.cock ? L(d, [-dd[0] * 2, -dd[1] * 2], [0, 0]) : L(d, [-dd[0], -dd[1]], [dd[0], dd[1]]);
        const sid = S(d, type, { k: 'line', id, t: def.cock ? 1 : 0.5 }, rot);
        const r = M.resolve(d, M.graph(d), M.sym(d, sid));
        figs.push(figure(d, `${DIRN[dd.join(',')]}の線／${rotName(r, type, rot)}`));
      }
    }
    const note = def.cock
      ? '線の向きに自動で合わせます。「向きを変える」で、立てる面と出口の向きが順に切り替わります（線の端に置いた例）。'
      : '線の向きに自動で合わせます。「向きを変える」で、記号を立てる面が切り替わります。';
    section(def.label, note + (type === 'cockul' ? ' ULは出口がL字に曲がります。' : type === 'cockui' ? ' UIは出口がまっすぐです。' : ''), figs);
  }

  // 立てて置く記号：正面 2通り × 配管の向き
  const stand = [
    ['wallbox', [[0, -1], [1, 0], [-1, 1]], '壁に埋め込んだ箱の正面から、ガス栓の出口が出ます。'],
    ['floorbox', [[0, -1], [1, 0], [-1, 1]], '床に埋め込んだ箱の上に、ガス栓の出口が上向きに出ます。'],
    ['cylinder', [[1, 0], [-1, 1], [0, 1]], '配管は記号の上（バルブの出口）からつながります。'],
    ['heater', [[0, -1], [1, 0], [-1, 1]], '壁に掛かった縦長の箱です。'],
    ['stove', [[1, 0], [-1, 1], [0, -1]], 'バーナーの丸は、斜めから見た楕円にしています。'],
    ['fanheater', [[1, 0], [-1, 1], [0, -1]], '温風の吹き出し口は正面の下です。'],
  ];
  for (const [type, dirs, note] of stand) {
    const def = GI.SYMBOLS[type];
    const figs = [];
    for (const dd of dirs) {
      for (let rot = 0; rot < def.rots; rot++) {
        const d = mk();
        if (type === 'meter') {
          L(d, [-dd[0] * 2, -dd[1] * 2], [0, 0]);
          L(d, [0, 0], [dd[0] * 2, dd[1] * 2]);
        } else {
          L(d, [0, 0], [dd[0], dd[1]]);
        }
        S(d, type, { k: 'node', p: [0, 0] }, rot);
        figs.push(figure(d, `配管：${ARROW[dd.join(',')]}へ／${rot ? '正面が左斜め' : '正面が右斜め'}`));
      }
    }
    section(def.label, `「向きを変える」で、正面が右斜め・左斜めに切り替わります。${note}`, figs);
  }

  // メーター：上の左の口が入口（供給）、右の口が出口（消費）
  {
    const figs = [];
    for (let rot = 0; rot < 2; rot++) {
      const st = M.meterStep(rot);
      for (const style of ['横', '上']) {
        const d = mk();
        const A = [0, 0], B = st.d;
        if (style === '横') {
          L(d, [-st.d[0] * 2, -st.d[1] * 2], A, 'steel', 'supply');
          L(d, B, [B[0] + st.d[0] * 2, B[1] + st.d[1] * 2], 'steel', 'consume');
        } else {
          L(d, [0, 2], A, 'steel', 'supply');
          L(d, B, [B[0], B[1] + 2], 'steel', 'consume');
        }
        S(d, 'meter', { k: 'node', p: A }, rot);
        figs.push(figure(d, `${rot ? '正面が左斜め' : '正面が右斜め'}／配管は${style === '横' ? '横から' : '上から'}`, true));
      }
    }
    section('メーター', '上に2つの口があり、左の口（入）に供給管、右の口（出）に消費管がつながります。供給管の終わりの点に置くと、右に出口の口ができるので、そこから消費管を引きます。「向きを変える」で正面が右斜め・左斜めに切り替わります。', figs);
  }

  // ガス栓に付けたファンヒーター
  {
    const figs = [];
    for (const cock of ['gascock', 'flexcock', 'cockui', 'cockul']) {
      for (const dd of [[1, 0], [-1, 1]]) {
        const d = mk();
        const id = L(d, [-dd[0] * 2, -dd[1] * 2], [0, 0]);
        const c = S(d, cock, { k: 'line', id, t: 1 }, 0);
        S(d, 'fanheater', { k: 'sym', id: c }, dd[0] === 1 && dd[1] === 0 ? 0 : 1);
        figs.push(figure(d, `${GI.SYMBOLS[cock].short || GI.SYMBOLS[cock].label}（${DIRN[dd.join(',')]}の線の端）`));
      }
    }
    for (const cock of ['wallbox', 'floorbox']) {
      for (let rot = 0; rot < 2; rot++) {
        const d = mk();
        L(d, [0, 0], [0, -1]);
        const c = S(d, cock, { k: 'node', p: [0, 0] }, rot);
        S(d, 'fanheater', { k: 'sym', id: c }, rot);
        figs.push(figure(d, `${GI.SYMBOLS[cock].label}／${rot ? '正面が左斜め' : '正面が右斜め'}`));
      }
    }
    section('ガス栓に付けたファンヒーター', 'ファンヒーターは、どのガス栓にも付けられます。ガス栓との間のホースは波線で描き、配管の長さには入れません。', figs);
  }

  // 例の図
  if (!ONLY || '例の図'.includes(ONLY)) {
    const d = M.example();
    const c = R.content(d);
    const b = c.bb, pad = 20;
    out.insertAdjacentHTML('beforeend', `<h2>例の図（供給2本・消費3本・器具各1台）</h2><p class="note">集計：供給 20A 3.0m／25A 1.5m／合計 4.5m、消費 15A 金属フレキ 1.2m／20A 2.0m／20A フレキ管 3.5m／合計 6.7m になるはずです。</p>
      <div class="grid wide"><figure><svg viewBox="${r1(b[0] - pad)} ${r1(b[1] - pad)} ${r1(b[2] - b[0] + pad * 2)} ${r1(b[3] - b[1] + pad * 2)}"><style>${R.CSS}</style>${c.svg}</svg></figure><div class="sumwrap">${R.summaryHTML(d, c)}</div></div>`);
  }
})();
