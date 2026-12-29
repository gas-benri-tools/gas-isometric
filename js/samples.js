/*
 * samples.js — 全種類の記号を、使える向きすべてで並べる見本
 * 本物の図と同じ描き方（render.js）を使っています。
 */
(function () {
  'use strict';
  const GI = window.GI, M = GI.Model, R = GI.Render;
  const out = document.getElementById('out');
  const r1 = (x) => Math.round(x * 10) / 10;

  // 線の向きの名前（方眼の1マスの向き）
  const DIRN = {
    '1,0': '右斜め', '-1,0': '右斜め', '0,1': '縦', '0,-1': '縦', '-1,1': '左斜め', '1,-1': '左斜め',
  };
  const ARROW = { '1,0': '右上', '-1,0': '左下', '0,1': '上', '0,-1': '下', '-1,1': '左上', '1,-1': '右下' };

  function figure(doc, caption) {
    const c = R.content(doc);
    const b = c.bb, pad = 12;
    const w = b[2] - b[0] + pad * 2, h = b[3] - b[1] + pad * 2;
    return `<figure><svg viewBox="${r1(b[0] - pad)} ${r1(b[1] - pad)} ${r1(w)} ${r1(h)}"><style>${R.CSS} .lbl{display:none} .pipe{stroke:#7a828c;stroke-dasharray:none}</style>${c.svg}</svg><figcaption>${caption}</figcaption></figure>`;
  }
  function mk() { return M.empty(); }
  function L(d, a, b) { const l = { id: d.seq++, a, b, size: null, len: null, kind: null }; d.lines.push(l); return l.id; }
  function S(d, type, at, rot) { const s = { id: d.seq++, type, at, rot: rot || 0, name: true }; d.syms.push(s); return s.id; }
  const ONLY = new URLSearchParams(location.search).get('only');
  function section(title, note, figs, cls) {
    if (ONLY && !title.includes(ONLY)) return;
    out.insertAdjacentHTML('beforeend', `<h2>${title}</h2><p class="note">${note}</p><div class="grid ${cls || ''}">${figs.join('')}</div>`);
  }

  const lineDirs = [[1, 0], [-1, 1], [0, 1]];   // 右斜め・左斜め・縦

  // 線に付く記号
  for (const type of ['valve', 'regulator', 'gascock']) {
    const def = GI.SYMBOLS[type];
    const figs = [];
    for (const dd of lineDirs) {
      for (let rot = 0; rot < def.rots; rot++) {
        const d = mk();
        const id = L(d, [-dd[0], -dd[1]], [dd[0], dd[1]]);
        const t = type === 'gascock' ? 1 : 0.5;
        const sid = S(d, type, { k: 'line', id, t }, rot);
        const r = M.resolve(d, M.graph(d), M.sym(d, sid));
        let name = '';
        if (r.fr.d[2] !== 0) name = r.fr.n[0] ? '左の面' : '右の面';
        else name = r.fr.n[2] ? '縦に立てる' : '寝かせる';
        if (type === 'gascock' && rot & 2) name += '・出口反対';
        figs.push(figure(d, `${DIRN[dd.join(',')]}の線／${name}`));
      }
    }
    section(def.label, type === 'gascock' ? '線の向きに自動で合わせます。「向きを変える」で面と出口の向きが順に切り替わります（線の端に置いた例）。' : '線の向きに自動で合わせます。「向きを変える」で、記号を立てる面が切り替わります。', figs);
  }

  // エルボ：直角に曲がる組み合わせすべて（12通り）
  {
    const figs = [];
    const S6 = GI.STEPS;
    for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) {
      if (GI.V.dot(S6[a].v, S6[b].v) !== 0) continue;
      const d = mk();
      L(d, [0, 0], [S6[a].d[0], S6[a].d[1]]);
      L(d, [0, 0], [S6[b].d[0], S6[b].d[1]]);
      S(d, 'elbow', { k: 'node', p: [0, 0] });
      figs.push(figure(d, `${ARROW[S6[a].d.join(',')]} と ${ARROW[S6[b].d.join(',')]}`));
    }
    section('エルボ', '曲がる2本の線の向きに自動で合わせます（12通り）。', figs);
  }
  // チーズ：まっすぐの線＋枝（12通り）
  {
    const figs = [];
    const S6 = GI.STEPS;
    for (const run of [0, 2, 4]) {
      for (let br = 0; br < 6; br++) {
        if (GI.V.dot(S6[run].v, S6[br].v) !== 0) continue;
        const d = mk();
        L(d, [0, 0], [S6[run].d[0], S6[run].d[1]]);
        L(d, [0, 0], [S6[run + 1].d[0], S6[run + 1].d[1]]);
        L(d, [0, 0], [S6[br].d[0], S6[br].d[1]]);
        S(d, 'tee', { k: 'node', p: [0, 0] });
        figs.push(figure(d, `${DIRN[S6[run].d.join(',')]}の線から ${ARROW[S6[br].d.join(',')]}へ枝`));
      }
    }
    section('チーズ', '3本の線の向きに自動で合わせます（12通り）。', figs);
  }

  // 立てて置く記号：正面 2通り × 配管の向き
  const stand = [
    ['cylinder', [[1, 0], [-1, 1], [0, 1]], '配管は記号の上（バルブの出口）からつながります。'],
    ['meter', [[1, 0], [-1, 1]], 'メーターは線の点に置きます。中の「M」はいつも真っすぐです。'],
    ['heater', [[0, -1], [1, 0], [-1, 1]], '壁に掛かった縦長の箱です。'],
    ['stove', [[1, 0], [-1, 1], [0, -1]], 'バーナーの丸は、斜めから見た楕円にしています。'],
    ['fanheater', [[1, 0], [-1, 1], [0, -1]], '温風の吹き出し口は正面の下です。'],
  ];
  for (const [type, dirs, note] of stand) {
    const def = GI.SYMBOLS[type];
    const figs = [];
    for (const dd of dirs) {
      for (let rot = 0; rot < 2; rot++) {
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

  // ガス栓に付けたファンヒーター
  {
    const figs = [];
    for (const dd of lineDirs) {
      for (let rot = 0; rot < 2; rot++) {
        const d = mk();
        const id = L(d, [-dd[0], -dd[1]], [0, 0]);
        const c = S(d, 'gascock', { k: 'line', id, t: 1 }, 0);
        S(d, 'fanheater', { k: 'sym', id: c }, rot);
        figs.push(figure(d, `${DIRN[dd.join(',')]}の線の端のガス栓／${rot ? '正面が左斜め' : '正面が右斜め'}`));
      }
    }
    section('ガス栓に付けたファンヒーター', 'ガス栓とファンヒーターの間のホースは波線で描き、配管の長さには入れません。', figs);
  }

  // 例の図
  {
    const d = M.example();
    const c = R.content(d);
    const b = c.bb, pad = 20;
    out.insertAdjacentHTML('beforeend', `<h2>例の図（供給2本・消費3本・器具各1台）</h2><p class="note">集計：供給 20A 3.0m／25A 1.5m／合計 4.5m、消費 15A 1.2m／20A 5.5m／合計 6.7m になるはずです。</p>
      <div class="grid wide"><figure><svg viewBox="${r1(b[0] - pad)} ${r1(b[1] - pad)} ${r1(b[2] - b[0] + pad * 2)} ${r1(b[3] - b[1] + pad * 2)}"><style>${R.CSS}</style>${c.svg}</svg>
      </figure><div class="sumwrap">${R.summaryHTML(d, c)}</div></div>`);
  }
})();
