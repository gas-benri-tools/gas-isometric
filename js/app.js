/*
 * app.js — 画面の操作（指でのタップ・ドラッグ・2本指、ボタン、保存）
 */
(function () {
  'use strict';
  const GI = window.GI, M = GI.Model, R = GI.Render, V = GI.V;
  const $ = (s) => document.querySelector(s);
  const STORE = 'gasIso.doc.v1', VIEWSTORE = 'gasIso.view.v1';
  const TAP = 10;          // これ以上動いたら「ドラッグ」
  const HIT = 22;          // 指で選べる範囲（半径 px）→ 44px 以上
  const SNAP = 80;         // 記号が吸い付く距離（px）

  /* ---------- 状態 ---------- */
  let doc = loadDoc();
  let view = loadView();
  let mode = 'line';
  let chain = null;        // 線を続けて引くときの始点 [i, j]
  let symType = null;      // 置こうとしている記号
  let sel = null;          // 選んでいるもの {kind:'line'|'sym'|'text', id}
  let ghost = null;        // 置く前の薄い表示
  let tab = 'op';
  let otherSize = false;   // 太さ「その他」の入力欄を開いているか
  let undo = [], redo = [];
  let C = null;            // 最後に描いた内容（当たり判定に使う）

  const svg = $('#cv'), world = $('#world'), gridEl = $('#grid'), contentEl = $('#content'), overlayEl = $('#overlay');
  $('#svgcss').textContent = R.CSS;

  function loadDoc() {
    try { const d = M.sanitize(JSON.parse(localStorage.getItem(STORE))); if (d) return d; } catch (e) { /* 読めなければ新しく */ }
    return M.empty();
  }
  function loadView() {
    try { const v = JSON.parse(localStorage.getItem(VIEWSTORE)); if (v && [v.tx, v.ty, v.k].every(Number.isFinite)) return v; } catch (e) { /* */ }
    return null;
  }
  let saveWarned = false;
  function saveDoc() {
    try { localStorage.setItem(STORE, JSON.stringify(doc)); }
    catch (e) { if (!saveWarned) { saveWarned = true; toast('iPadの中に保存できませんでした（プライベートブラウズでは保存できません）'); } }
  }
  let viewTimer = 0;
  function saveView() {
    clearTimeout(viewTimer);
    viewTimer = setTimeout(() => { try { localStorage.setItem(VIEWSTORE, JSON.stringify(view)); } catch (e) { /* */ } }, 400);
  }

  /** 図を変えるときは必ずこれを通す（ひとつ戻すの記録・自動保存） */
  function commit(fn) {
    const before = JSON.stringify(doc);
    fn();
    if (JSON.stringify(doc) === before) { render(); return; }
    undo.push(before); if (undo.length > 200) undo.shift();
    redo = [];
    saveDoc();
    render();
  }
  function pushUndo(snapshot) {
    undo.push(snapshot); if (undo.length > 200) undo.shift();
    redo = [];
  }

  /* ---------- 表示 ---------- */
  function size() { const r = svg.getBoundingClientRect(); return [r.width, r.height, r.left, r.top]; }
  function toWorld(sx, sy) { return [(sx - view.tx) / view.k, (sy - view.ty) / view.k]; }

  function render() {
    if (sel && !exists(sel)) sel = null;
    C = R.content(doc);
    contentEl.innerHTML = C.svg;
    renderOverlay();
    renderSheet();
    renderBar();
  }
  function exists(s) {
    if (s.kind === 'line') return !!M.line(doc, s.id);
    if (s.kind === 'sym') return !!M.sym(doc, s.id);
    return doc.texts.some((t) => t.id === s.id);
  }
  function renderView() {
    world.setAttribute('transform', `translate(${view.tx} ${view.ty}) scale(${view.k})`);
    renderGrid();
    saveView();
  }
  function renderGrid() {
    const [w, h] = size();
    const c = [toWorld(0, 0), toWorld(w, 0), toWorld(0, h), toWorld(w, h)].map((p) => GI.unlat(p[0], p[1]));
    const is = c.map((p) => p[0]), js = c.map((p) => p[1]), ss = c.map((p) => p[0] + p[1]);
    const i0 = Math.floor(Math.min(...is)) - 1, i1 = Math.ceil(Math.max(...is)) + 1;
    const j0 = Math.floor(Math.min(...js)) - 1, j1 = Math.ceil(Math.max(...js)) + 1;
    const s0 = Math.floor(Math.min(...ss)) - 1, s1 = Math.ceil(Math.max(...ss)) + 1;
    const y0 = toWorld(0, 0)[1] - 50, y1 = toWorld(0, h)[1] + 50;
    const f = (n) => Math.round(n * 10) / 10;
    let d = '';
    for (let i = i0; i <= i1; i++) { const x = GI.lat(i, 0)[0]; d += `M${f(x)} ${f(y0)}V${f(y1)}`; }
    for (let j = j0; j <= j1; j++) { const a = GI.lat(i0, j), b = GI.lat(i1, j); d += `M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}`; }
    for (let s = s0; s <= s1; s++) { const a = GI.lat(i0, s - i0), b = GI.lat(i1, s - i1); d += `M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}`; }
    gridEl.setAttribute('d', d);
    gridEl.style.strokeWidth = (0.8 / view.k) + 'px';
    renderOverlay();
  }

  function renderOverlay() {
    if (!C) return;
    const k = view.k, o = [];
    const f = (n) => Math.round(n * 10) / 10;
    // 線を引いている途中：始点と、引ける6方向
    if (mode === 'line' && chain) {
      const p = GI.lat(chain[0], chain[1]);
      for (const s of GI.STEPS) {
        const q = GI.lat(chain[0] + s.d[0] * 3, chain[1] + s.d[1] * 3);
        o.push(`<line x1="${f(p[0])}" y1="${f(p[1])}" x2="${f(q[0])}" y2="${f(q[1])}" stroke="#1d5fc4" stroke-opacity=".35" stroke-width="${2 / k}" stroke-dasharray="${6 / k} ${5 / k}"/>`);
      }
      o.push(`<circle cx="${f(p[0])}" cy="${f(p[1])}" r="${8 / k}" fill="#1d5fc4" fill-opacity=".85" stroke="#fff" stroke-width="${2 / k}"/>`);
    }
    // 選んでいるもの
    if (sel && sel.kind === 'line') {
      const it = C.items.lines.find((x) => x.id === sel.id);
      if (it) {
        o.push(`<line x1="${f(it.a[0])}" y1="${f(it.a[1])}" x2="${f(it.b[0])}" y2="${f(it.b[1])}" stroke="#f5b400" stroke-opacity=".45" stroke-width="${16 / k}" stroke-linecap="round"/>`);
        for (const p of [it.a, it.b]) o.push(`<circle cx="${f(p[0])}" cy="${f(p[1])}" r="${9 / k}" fill="#fff" stroke="#f5b400" stroke-width="${3 / k}"/>`);
      }
    }
    if (sel && (sel.kind === 'sym' || sel.kind === 'text')) {
      const it = (sel.kind === 'sym' ? C.items.syms : C.items.texts).find((x) => x.id === sel.id);
      if (it) {
        const b = it.bb, p = 6 / k;
        o.push(`<rect x="${f(b[0] - p)}" y="${f(b[1] - p)}" width="${f(b[2] - b[0] + 2 * p)}" height="${f(b[3] - b[1] + 2 * p)}" rx="${6 / k}" fill="#f5b400" fill-opacity=".12" stroke="#f5b400" stroke-width="${2 / k}" stroke-dasharray="${5 / k} ${4 / k}"/>`);
      }
    }
    // つなぎ方の注意（器具）・付け先がない記号
    for (const it of C.items.syms) {
      if (!it.warn && it.r.ok) continue;
      const x = it.bb[2], y = it.bb[1], r = 10 / k;
      o.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${r}" fill="#d92d20"/><text x="${f(x)}" y="${f(y)}" fill="#fff" font-size="${14 / k}" font-weight="700" text-anchor="middle" dominant-baseline="central">!</text>`);
    }
    // 置く前の薄い表示
    if (ghost) {
      if (ghost.fail) {
        const r = 14 / k;
        o.push(`<circle cx="${f(ghost.x)}" cy="${f(ghost.y)}" r="${r * 1.6}" fill="none" stroke="#d92d20" stroke-width="${2 / k}" stroke-dasharray="${4 / k} ${3 / k}"/>`);
      } else {
        const d = JSON.parse(JSON.stringify(doc));
        const s = { id: -1, type: ghost.type, at: ghost.at, rot: ghost.rot, name: true };
        d.syms.push(s);
        const g = M.graph(d);
        o.push(`<circle cx="${f(ghost.x)}" cy="${f(ghost.y)}" r="${16 / k}" fill="#1d5fc4" fill-opacity=".15" stroke="#1d5fc4" stroke-width="${2 / k}"/>`);
        o.push(R.symbol(d, g, s, 'ghost').svg);
      }
    }
    overlayEl.innerHTML = o.join('');
  }

  /* ---------- 上のボタン ---------- */
  function renderBar() {
    document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    $('#bUndo').disabled = !undo.length;
    $('#bRedo').disabled = !redo.length;
    $('#bDel').disabled = !sel;
    document.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  }
  function setMode(m) {
    mode = m; chain = null; ghost = null; sel = null; otherSize = false; tab = 'op';
    if (m !== 'symbol') symType = null;
    render();
  }
  document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; renderSheet(); renderBar(); }));
  $('#bUndo').addEventListener('click', () => {
    if (!undo.length) return;
    redo.push(JSON.stringify(doc));
    doc = M.sanitize(JSON.parse(undo.pop())) || M.empty();
    chain = null; saveDoc(); render();
  });
  $('#bRedo').addEventListener('click', () => {
    if (!redo.length) return;
    undo.push(JSON.stringify(doc));
    doc = M.sanitize(JSON.parse(redo.pop())) || M.empty();
    chain = null; saveDoc(); render();
  });
  $('#bDel').addEventListener('click', deleteSelected);
  $('#bFit').addEventListener('click', fit);
  $('#bMenu').addEventListener('click', (e) => { e.stopPropagation(); $('#menu').hidden = !$('#menu').hidden; });
  document.addEventListener('click', () => { $('#menu').hidden = true; });
  document.querySelectorAll('[data-menu]').forEach((b) => b.addEventListener('click', () => {
    $('#menu').hidden = true;
    const m = b.dataset.menu;
    if (m === 'image') saveImage();
    if (m === 'print') doPrint();
    if (m === 'samples') location.href = 'samples.html';
    if (m === 'example') ask('<p>いまの図を消して、確認用の「例の図」を出しますか？<br>（「ひとつ戻す」で元に戻せます）</p>', [['やめる'], ['例の図を出す', 'primary']]).then((r) => {
      if (r === 1) { commit(() => { doc = M.example(); }); sel = null; fit(); }
    });
    if (m === 'clear') ask('<p><b>図を全部消しますか？</b></p><p>線・記号・文字がすべて消えます。（「ひとつ戻す」で元に戻せます）</p>', [['やめる'], ['全部消す', 'danger']]).then((r) => {
      if (r === 1) { commit(() => { doc = M.empty(); }); sel = null; chain = null; render(); }
    });
  }));

  function deleteSelected() {
    if (!sel) return;
    const s = sel;
    sel = null;
    commit(() => {
      if (s.kind === 'line') M.deleteLine(doc, s.id);
      if (s.kind === 'sym') M.deleteSym(doc, s.id);
      if (s.kind === 'text') doc.texts = doc.texts.filter((t) => t.id !== s.id);
    });
  }

  function fit() {
    const [w, h] = size();
    if (!C || !isFinite(C.bb[0])) { view = { tx: w / 2, ty: h / 2, k: 1 }; renderView(); return; }
    const b = C.bb, pad = 40;
    const k = Math.max(0.3, Math.min(2.5, (w - pad * 2) / (b[2] - b[0] || 1), (h - pad * 2) / (b[3] - b[1] || 1)));
    view = { k, tx: w / 2 - (b[0] + b[2]) / 2 * k, ty: h / 2 - (b[1] + b[3]) / 2 * k };
    renderView();
  }

  /* ---------- 操作パネル ---------- */
  const esc = GI.esc;
  function renderSheet() {
    const el = $('#sheetBody');
    if (tab === 'sum') { el.innerHTML = '<h3>集計表</h3>' + R.summaryHTML(doc, C); return; }
    if (sel && sel.kind === 'line') return lineEditor(el);
    if (sel && sel.kind === 'sym') return symPanel(el);
    if (sel && sel.kind === 'text') {
      el.innerHTML = `<h3>文字</h3><p class="hint">指で押したまま動かすと、場所を変えられます。</p>
        <div class="stack"><button data-act="edittext">文字を直す</button><button data-act="del" class="danger">この文字を削除</button></div>`;
      return;
    }
    if (mode === 'line') {
      el.innerHTML = `<h3>線を引く</h3>
        <p class="hint">① 始点をタップ → ② 終点をタップ。<br>続けてタップすると、前の終点から次の線が引けます。<br>線は 縦・右斜め・左斜め の3方向だけです。</p>
        <div class="stack"><button data-act="endchain" class="primary" ${chain ? '' : 'disabled'}>線を終える</button></div>
        <p class="hint">太さと長さは「選択」にして線をタップすると入力できます。<br>1本指でなぞると図が動き、2本指で拡大・縮小できます。</p>`;
      return;
    }
    if (mode === 'symbol') return palette(el);
    if (mode === 'text') {
      el.innerHTML = `<h3>文字を入れる</h3><p class="hint">文字を入れたい場所をタップしてください。</p>
        <p class="warn">お客さんの名前や住所は入れないでください。</p>`;
      return;
    }
    el.innerHTML = `<h3>選択</h3><p class="hint">線・記号・文字をタップすると、設定を変えたり削除したりできます。<br>記号と文字は、指で押したまま動かせます。<br>選んだ線は、押したまま動かすと場所を、端の丸を動かすと長さ（マス）を変えられます。</p>`;
  }

  function lineEditor(el) {
    const l = M.line(doc, sel.id);
    const auto = C.kinds.auto.get(l.id);
    const kindName = { supply: '供給', consume: '消費', unknown: '未分類' };
    const isOther = otherSize || (l.size && !M.STD_SIZES.includes(l.size));
    el.innerHTML = `<h3>線の設定</h3>
      <div class="lab">太さ</div>
      <div class="seg">${M.STD_SIZES.map((s) => `<button data-size="${s}" class="${l.size === s ? 'on' : ''}">${s}</button>`).join('')}
        <button data-act="othersize" class="${isOther ? 'on' : ''}">その他</button></div>
      ${isOther ? `<div class="row" style="margin-top:8px"><input id="inSize" inputmode="numeric" placeholder="例：40A" value="${esc(l.size && !M.STD_SIZES.includes(l.size) ? l.size : '')}"><button data-act="setsize" class="primary">決定</button></div>` : ''}
      <div class="lab">管の種類</div>
      <div class="seg">${M.MATS.filter(([k]) => k !== 'mflex' || C.kinds.final.get(l.id) !== 'supply' || l.mat === 'mflex').map(([k, n]) => `<button data-mat="${k}" class="${(l.mat || 'steel') === k ? 'on' : ''}">${n}</button>`).join('')}</div>
      ${C.kinds.final.get(l.id) === 'supply' && l.mat === 'mflex' ? '<p class="warn">供給配管に金属フレキは使いません。管の種類を変えてください。</p>' : ''}
      <div class="lab">長さ（m・小数第2位まで）</div>
      <div class="row"><input id="inLen" inputmode="decimal" placeholder="例：2.5" value="${l.len != null ? M.fmtLen(l.len) : ''}"><span>m</span><button data-act="setlen" class="primary">決定</button></div>
      <div class="lab">配管の種類</div>
      <div class="seg">
        <button data-kind="" class="${!l.kind ? 'on' : ''}">自動（${kindName[auto]}）</button>
        <button data-kind="supply" class="${l.kind === 'supply' ? 'on' : ''}">供給</button>
        <button data-kind="consume" class="${l.kind === 'consume' ? 'on' : ''}">消費</button>
      </div>
      ${(!l.kind && auto === 'unknown') ? '<p class="hint">未分類：容器やメーターがない、線がつながっていない、などで判断できません。</p>' : ''}
      <div class="stack"><button data-act="del" class="danger">この線を削除</button><button data-act="close">閉じる</button></div>`;
    const inLen = $('#inLen');
    inLen.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); setLen(); } });
    inLen.addEventListener('change', setLen);
    const inSize = $('#inSize');
    if (inSize) {
      inSize.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); setSize(); } });
      if (otherSize && !inSize.value) inSize.focus();
    }
  }
  function setLen() {
    const el = $('#inLen'); if (!el || !sel) return;
    const v = el.value.trim();
    const l = M.line(doc, sel.id);
    if (v === '') { commit(() => { l.len = null; }); return; }
    const cm = M.parseLen(v);
    if (cm === null) { toast('長さは数字で、小数第2位まで入れてください（例：2.5）'); return; }
    if (l.len === cm) return;
    commit(() => { l.len = cm; });
    toast('長さを ' + M.fmtLen(cm) + 'm にしました');
  }
  function setSize() {
    const el = $('#inSize'); if (!el || !sel) return;
    const s = M.parseSize(el.value);
    if (!s) { toast('太さは数字で入れてください（例：40A）'); return; }
    otherSize = false;
    const l = M.line(doc, sel.id);
    commit(() => { l.size = s; });
  }

  function rotLabel(sym, r) {
    const def = GI.SYMBOLS[sym.type];
    if (def.rots === 1) return '線に合わせて自動';
    if (def.place === 'line') {
      if (!r.ok) return '';
      const d = r.fr.d, n = r.fr.n;
      let s = d[2] !== 0 ? (n[0] ? '左の面に立てる' : '右の面に立てる') : (n[2] ? '縦に立てる' : '寝かせる');
      if (def.cock && ((sym.rot || 0) & 2)) s += '・出口を反対に';
      return s;
    }
    return (sym.rot || 0) % 2 === 0 ? '正面が右斜め' : '正面が左斜め';
  }
  function symPanel(el) {
    const sym = M.sym(doc, sel.id);
    const def = GI.SYMBOLS[sym.type];
    const it = C.items.syms.find((x) => x.id === sym.id);
    const r = it ? it.r : { ok: false };
    let warn = '';
    if (!r.ok) warn = `<p class="warn">${esc(r.reason || '付け先がありません')}</p>`;
    else if (it.warn === 'supply') warn = '<p class="warn">つなぎ方を確認してください。器具が供給配管（メーターより容器側）につながっています。</p>';
    else if (it.warn === 'notEnd') warn = '<p class="warn">つなぎ方を確認してください。器具は配管の終わり（線の端）に付けます。</p>';
    el.innerHTML = `<h3>${esc(def.label)}</h3>${warn}
      <p class="hint">向き：${esc(rotLabel(sym, r))}</p>
      <div class="stack">
        ${def.rots > 1 ? '<button data-act="rot" class="primary">向きを変える</button>' : '<p class="hint">この記号の向きは、つながる線に合わせて自動で決まります。</p>'}
        ${def.appliance ? `<button data-act="name">${sym.name !== false ? '名前を消す' : '名前を表示する'}</button>` : ''}
        <button data-act="del" class="danger">この記号を削除</button>
        <button data-act="close">閉じる</button>
      </div>
      <p class="hint">指で押したまま動かすと、別の場所に付け替えられます。</p>`;
  }

  function palette(el) {
    const btn = (t) => `<button data-sym="${t}" class="${symType === t ? 'on' : ''}">${R.icon(t)}<span>${GI.SYMBOLS[t].short || GI.SYMBOLS[t].label}</span></button>`;
    const pipe = GI.SYMBOL_ORDER.filter((t) => GI.SYMBOLS[t].group === 'pipe');
    const cock = GI.SYMBOL_ORDER.filter((t) => GI.SYMBOLS[t].group === 'cock');
    const app = GI.SYMBOL_ORDER.filter((t) => GI.SYMBOLS[t].group === 'app');
    el.innerHTML = `<h3>記号を置く</h3>
      <p class="hint">${symType ? `「${GI.SYMBOLS[symType].label}」を、線や点の近くで<b>指で押してください</b>。押している間、付く場所が薄く出ます。指を離すと置けます。` : 'まず置く記号を選んでください。'}</p>
      <div class="ptitle">配管の記号</div><div class="palette">${pipe.map(btn).join('')}</div>
      <div class="ptitle">ガス栓</div><div class="palette">${cock.map(btn).join('')}</div>
      <div class="ptitle">器具の記号</div><div class="palette">${app.map(btn).join('')}</div>`;
  }

  $('#sheetBody').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.sym) { symType = b.dataset.sym; renderSheet(); return; }
    if (b.dataset.size) {
      otherSize = false;
      const l = M.line(doc, sel.id);
      commit(() => { l.size = b.dataset.size; });
      return;
    }
    if (b.dataset.mat) {
      const l = M.line(doc, sel.id);
      commit(() => { l.mat = b.dataset.mat; });
      return;
    }
    if (b.dataset.kind !== undefined) {
      const l = M.line(doc, sel.id);
      commit(() => { l.kind = b.dataset.kind || null; });
      return;
    }
    const act = b.dataset.act;
    if (act === 'endchain') { chain = null; render(); }
    if (act === 'othersize') { otherSize = true; renderSheet(); }
    if (act === 'setsize') setSize();
    if (act === 'setlen') setLen();
    if (act === 'del') deleteSelected();
    if (act === 'close') { sel = null; otherSize = false; render(); }
    if (act === 'rot') {
      const s = M.sym(doc, sel.id);
      commit(() => { s.rot = ((s.rot || 0) + 1) % GI.SYMBOLS[s.type].rots; });
    }
    if (act === 'name') { const s = M.sym(doc, sel.id); commit(() => { s.name = s.name === false; }); }
    if (act === 'edittext') editText(doc.texts.find((t) => t.id === sel.id));
  });

  /* ---------- 文字 ---------- */
  function editText(t, pos) {
    const cur = t ? t.s : '';
    ask(`<p><b>${t ? '文字を直す' : '文字を入れる'}</b></p>
      <p class="warn">お客さんの名前や住所は入れないでください。</p>
      <input id="inText" maxlength="60" placeholder="例：浴室、2階へ" value="${esc(cur)}">`,
      [['やめる'], [t ? '直す' : '入れる', 'primary']], () => { const i = $('#inText'); i.focus(); }).then((r, v) => {
      if (r !== 1) return;
      const s = (ask.value || '').trim();
      if (!s) { if (t) commit(() => { doc.texts = doc.texts.filter((x) => x.id !== t.id); }); return; }
      if (t) commit(() => { t.s = s; });
      else {
        const id = M.newId(doc);
        commit(() => { doc.texts.push({ id, p: pos, s }); });
        mode = 'select'; sel = { kind: 'text', id }; render();
      }
    });
  }

  /* ---------- 小窓 ---------- */
  function ask(html, buttons, onOpen) {
    return new Promise((resolve) => {
      $('#mBody').innerHTML = html;
      $('#mBtns').innerHTML = buttons.map((b, i) => `<button data-i="${i}" class="${b[1] || ''}">${b[0]}</button>`).join('');
      $('#modal').hidden = false;
      const input = $('#mBody input');
      const done = (i) => {
        ask.value = input ? input.value : null;
        $('#modal').hidden = true;
        $('#mBtns').onclick = null;
        resolve(i);
      };
      $('#mBtns').onclick = (e) => { const b = e.target.closest('button'); if (b) done(+b.dataset.i); };
      if (input) input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); done(buttons.length - 1); } });
      if (onOpen) setTimeout(onOpen, 50);
    });
  }

  let toastTimer = 0;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
  }

  /* ---------- 当たり判定（画面の px で計算） ---------- */
  function hit(sx, sy) {
    const k = view.k;
    const [wx, wy] = toWorld(sx, sy);
    let best = null;
    const boxHit = (kind, list) => {
      for (const it of list) {
        const b = it.bb;
        const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
        const hw = Math.max((b[2] - b[0]) / 2, HIT / k), hh = Math.max((b[3] - b[1]) / 2, HIT / k);
        if (Math.abs(wx - cx) <= hw && Math.abs(wy - cy) <= hh) {
          const d = Math.hypot(wx - cx, wy - cy) * k;
          if (!best || d < best.d) best = { kind, id: it.id, d };
        }
      }
    };
    boxHit('text', C.items.texts);
    boxHit('sym', C.items.syms);
    if (best) return best;
    for (const it of C.items.lines) {
      const d = segDist(wx, wy, it.a, it.b) * k;
      if (d <= HIT && (!best || d < best.d)) best = { kind: 'line', id: it.id, d };
    }
    return best;
  }
  function segDist(x, y, a, b) {
    const vx = b[0] - a[0], vy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy || 1)));
    return Math.hypot(x - a[0] - vx * t, y - a[1] - vy * t);
  }

  /* ---------- タップ ---------- */
  function tap(sx, sy) {
    const [wx, wy] = toWorld(sx, sy);
    if (mode === 'line') {
      const p = GI.snapLat(wx, wy);
      if (!chain) { chain = p; renderOverlay(); renderSheet(); return; }
      const end = constrain(chain, wx, wy);
      if (!end) return;
      const a = chain;
      const dup = doc.lines.some((l) => (M.key(l.a) === M.key(a) && M.key(l.b) === M.key(end)) || (M.key(l.b) === M.key(a) && M.key(l.a) === M.key(end)));
      if (!dup) commit(() => { doc.lines.push({ id: M.newId(doc), a: a.slice(), b: end, size: null, len: null, kind: null }); });
      chain = end;
      render();
      return;
    }
    if (mode === 'text') {
      const h = hit(sx, sy);
      if (h && h.kind === 'text') { editText(doc.texts.find((t) => t.id === h.id)); return; }
      editText(null, [Math.round(wx), Math.round(wy)]);
      return;
    }
    if (mode === 'select' || mode === 'symbol') {
      const h = hit(sx, sy);
      if (mode === 'symbol' && symType) return; // 記号モードでは置くのが優先
      sel = h ? { kind: h.kind, id: h.id } : null;
      otherSize = false;
      if (sel) { mode = 'select'; tab = 'op'; }
      render();
    }
  }
  /** 始点から、3方向（6向き）のどれかに沿った、いちばん近い方眼の点 */
  function constrain(start, wx, wy) {
    const s = GI.lat(start[0], start[1]);
    let best = null;
    for (const st of GI.STEPS) {
      const u = GI.lat(st.d[0], st.d[1]);
      const n = Math.round(((wx - s[0]) * u[0] + (wy - s[1]) * u[1]) / (u[0] * u[0] + u[1] * u[1]));
      if (n < 1) continue;
      const e = [start[0] + st.d[0] * n, start[1] + st.d[1] * n];
      const w = GI.lat(e[0], e[1]);
      const d = Math.hypot(w[0] - wx, w[1] - wy);
      if (!best || d < best.d) best = { e, d };
    }
    return best && best.e;
  }

  /* ---------- 指の動き ---------- */
  const ptrs = new Map();
  let gest = null;
  function pt(e) { const r = svg.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }

  svg.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    try { svg.setPointerCapture(e.pointerId); } catch (_) { /* */ }
    ptrs.set(e.pointerId, pt(e));
    if (ptrs.size === 1) startSingle(e.pointerId, pt(e));
    else if (ptrs.size === 2) startPinch();
    e.preventDefault();
  });
  svg.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, pt(e));
    if (!gest) return;
    if (gest.type === 'pinch') movePinch();
    else if (gest.type === 'single' && gest.id === e.pointerId) moveSingle(pt(e));
  });
  const up = (e) => {
    if (!ptrs.has(e.pointerId)) return;
    const p = pt(e);
    ptrs.delete(e.pointerId);
    if (gest && gest.type === 'single' && gest.id === e.pointerId) endSingle(p, e.type === 'pointercancel');
    else if (gest && gest.type === 'pinch' && ptrs.size < 2) { gest = { type: 'spoiled' }; }
    if (ptrs.size === 0) gest = null;
  };
  svg.addEventListener('pointerup', up);
  svg.addEventListener('pointercancel', up);
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const [sx, sy] = pt(e);
    zoomAt(sx, sy, Math.exp(-e.deltaY * 0.0015));
  }, { passive: false });

  function zoomAt(sx, sy, f) {
    const k = Math.max(0.25, Math.min(5, view.k * f));
    const [wx, wy] = toWorld(sx, sy);
    view = { k, tx: sx - wx * k, ty: sy - wy * k };
    renderView();
  }

  function startSingle(id, p) {
    gest = { type: 'single', id, s: p, last: p, moved: false, act: null, snap: null };
    if (mode === 'symbol' && symType) { gest.act = 'ghost'; updateGhost(p); return; }
    if (mode === 'select') {
      const h = hit(p[0], p[1]);
      if (h && (h.kind === 'sym' || h.kind === 'text')) { gest.act = h.kind; gest.target = h.id; return; }
      if (h && h.kind === 'line' && sel && sel.kind === 'line' && sel.id === h.id) {
        const it = C.items.lines.find((x) => x.id === h.id);
        const [wx, wy] = toWorld(p[0], p[1]);
        const da = Math.hypot(wx - it.a[0], wy - it.a[1]) * view.k, db = Math.hypot(wx - it.b[0], wy - it.b[1]) * view.k;
        if (Math.min(da, db) <= 26) { gest.act = 'lineEnd'; gest.which = da < db ? 'a' : 'b'; }
        else gest.act = 'line';
        gest.target = h.id;
      }
    }
  }
  function moveSingle(p) {
    const g = gest;
    if (!g.moved && Math.hypot(p[0] - g.s[0], p[1] - g.s[1]) < TAP) {
      if (g.act === 'ghost') updateGhost(p);
      return;
    }
    if (!g.moved) {
      g.moved = true;
      if (g.act && g.act !== 'ghost') { g.snap = JSON.stringify(doc); }
      if (!g.act) g.act = 'pan';
      if (g.act === 'sym' || g.act === 'text' || g.act === 'line' || g.act === 'lineEnd') {
        sel = { kind: g.act === 'lineEnd' ? 'line' : g.act, id: g.target };
      }
    }
    const [wx, wy] = toWorld(p[0], p[1]);
    if (g.act === 'pan') {
      view.tx += p[0] - g.last[0]; view.ty += p[1] - g.last[1];
      renderView();
    } else if (g.act === 'ghost') {
      updateGhost(p);
    } else {
      doc = JSON.parse(g.snap);
      const [sx0, sy0] = toWorld(g.s[0], g.s[1]);
      if (g.act === 'text') {
        const t = doc.texts.find((x) => x.id === g.target);
        t.p = [Math.round(t.p[0] + wx - sx0), Math.round(t.p[1] + wy - sy0)];
      } else if (g.act === 'sym') {
        const s = M.sym(doc, g.target);
        const gr = M.graph(doc);
        const c = M.snap(doc, gr, s.type, wx, wy, SNAP / view.k, s.id);
        if (c) { s.at = c.at; if (c.rot !== undefined) s.rot = c.rot; }
      } else if (g.act === 'line') {
        const a = GI.snapLat(sx0, sy0), b = GI.snapLat(wx, wy);
        M.moveLine(doc, g.target, b[0] - a[0], b[1] - a[1]);
      } else if (g.act === 'lineEnd') {
        const l = M.line(doc, g.target);
        const st = M.step(l);
        const from = g.which === 'b' ? l.a : l.b;
        const dir = g.which === 'b' ? st.d : [-st.d[0], -st.d[1]];
        const s = GI.lat(from[0], from[1]), u = GI.lat(dir[0], dir[1]);
        const n = Math.max(1, Math.round(((wx - s[0]) * u[0] + (wy - s[1]) * u[1]) / (u[0] * u[0] + u[1] * u[1])));
        M.setLineEnd(doc, g.target, g.which, n);
      }
      render();
    }
    g.last = p;
  }
  function endSingle(p, cancelled) {
    const g = gest;
    gest = null;
    if (cancelled) { if (g.snap) { doc = JSON.parse(g.snap); render(); } ghost = null; renderOverlay(); return; }
    if (g.act === 'ghost') { placeGhost(); return; }
    if (!g.moved) { tap(p[0], p[1]); return; }
    if (g.snap) {
      if (g.snap !== JSON.stringify(doc)) { pushUndo(g.snap); saveDoc(); }
      render();
    }
  }
  function startPinch() {
    // 1本指でしていたことは取り消す
    if (gest && gest.type === 'single') {
      if (gest.snap) { doc = JSON.parse(gest.snap); render(); }
      if (gest.act === 'ghost') { ghost = null; renderOverlay(); }
    }
    const [a, b] = [...ptrs.values()];
    gest = { type: 'pinch', a, b, v0: Object.assign({}, view) };
  }
  function movePinch() {
    const [a, b] = [...ptrs.values()];
    const g = gest;
    const d0 = Math.hypot(g.a[0] - g.b[0], g.a[1] - g.b[1]) || 1, d1 = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const m0 = [(g.a[0] + g.b[0]) / 2, (g.a[1] + g.b[1]) / 2], m1 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const k = Math.max(0.25, Math.min(5, g.v0.k * d1 / d0));
    const wx = (m0[0] - g.v0.tx) / g.v0.k, wy = (m0[1] - g.v0.ty) / g.v0.k;
    view = { k, tx: m1[0] - wx * k, ty: m1[1] - wy * k };
    renderView();
  }

  /* ---------- 記号を置く ---------- */
  function updateGhost(p) {
    const [wx, wy] = toWorld(p[0], p[1]);
    const c = M.snap(doc, C.g, symType, wx, wy, SNAP / view.k);
    if (!c) ghost = { fail: true, x: wx, y: wy };
    else {
      const tmp = { id: -1, type: symType, at: c.at, rot: 0 };
      const d = JSON.parse(JSON.stringify(doc)); d.syms.push(tmp);
      ghost = { type: symType, at: c.at, x: c.x, y: c.y, rot: c.rot !== undefined ? c.rot : M.defaultRot(d, M.graph(d), tmp) };
    }
    renderOverlay();
  }
  function placeGhost() {
    const g = ghost;
    ghost = null;
    if (!g || g.fail) {
      renderOverlay();
      const def = GI.SYMBOLS[symType];
      const where = { line: '線の上', node: '線の端や、線がつながる点', meter: '供給管の終わり（または消費管の始まり）の点', end: def.onCock ? '線の端か、ガス栓' : '線の端' }[def.place];
      toast(`「${def.label}」は${where}の近くで押してください`);
      return;
    }
    const id = M.newId(doc);
    commit(() => { doc.syms.push({ id, type: g.type, at: g.at, rot: g.rot, name: true }); });
  }

  /* ---------- 画像で保存 ---------- */
  function fileStamp() {
    const d = new Date(), p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
  }
  async function saveImage() {
    try {
      const svgStr = R.sheet(doc);
      const img = new Image();
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgStr);
      await new Promise((ok, ng) => { img.onload = ok; img.onerror = ng; });
      const cv = document.createElement('canvas');
      cv.width = 2970; cv.height = 2100;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.drawImage(img, 0, 0, cv.width, cv.height);
      const blob = await new Promise((ok) => cv.toBlob(ok, 'image/png'));
      const name = `アイソメ図_${fileStamp()}.png`;
      const file = new File([blob], name, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file] }); return; }
        catch (e) { if (e && e.name === 'AbortError') return; }
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    } catch (e) {
      toast('画像を作れませんでした。もう一度お試しください');
    }
  }

  /* ---------- 印刷 ---------- */
  function fillPrint() { $('#print').innerHTML = R.sheet(doc); }
  function doPrint() { fillPrint(); setTimeout(() => window.print(), 50); }
  window.addEventListener('beforeprint', fillPrint);

  /* ---------- はじめ ---------- */
  window.addEventListener('resize', () => renderView());
  window.addEventListener('keydown', (e) => {
    if ($('#modal').hidden === false || e.target.tagName === 'INPUT') return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); deleteSelected(); }
    if (e.key === 'Escape') { chain = null; ghost = null; sel = null; render(); }
  });
  const firstTime = !view;
  if (!view) { const [w, h] = size(); view = { tx: w / 2, ty: h / 2, k: 1 }; }
  render();
  if (firstTime) fit(); else renderView();
  // テスト用（画面の確認に使う）
  window.__gi = { get doc() { return doc; }, set doc(d) { doc = d; render(); }, fit, setMode, render, select: (s) => { sel = s; mode = 'select'; render(); }, setSym: (t) => { mode = 'symbol'; symType = t; render(); } };
})();
