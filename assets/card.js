// 角色卡頁：編輯訓練家與寶可夢、讀卡（角色卡圖片／pokepast 文字／舊試算表）、下載圖片卡。
// 格式在 card-format.js，PNG 區塊在 card-png.js，舊試算表在 card-xlsx.js；寶可夢的編輯畫面沿用 pkcore.js（和隨機產生器相同）。
(function () {
  'use strict';
  const G = window.GEN, C = window.PKCARD, N = window.PKPNG, X = window.PKXLSX, T = window.PKTRAINERS || { base: '', featured: [], all: [] };
  const P = PKCORE.make(G, { img: 'assets/art/', rules: 'rules/', data: 'data/', blank: true });
  const D = P.D, MV = P.MV, AB = P.AB, RZ = P.RZ, RANK = P.RANK;
  const ART = 'assets/art/';
  const AGE_PTS = { kid: [0, 0], teen: [2, 2], adult: [4, 4], senior: [3, 6] }; // 原書：年齡給的能力值／社交點數
  const SKG_T = [['戰鬥類', ['brawl', 'throw', 'evasion', 'weapons']], ['生存類', ['alert', 'athletic', 'nature', 'stealth']],
    ['社交類', ['empathy', 'etiquette', 'intimidate', 'perform']], ['知識類', ['crafts', 'lore', 'medicine', 'science']]];
  const DRAFT = 'pk-card-draft', DRAFT_ART = 'pk-card-art', TAB = 'pk-card-tab';
  const FONT = '"Noto Sans TC","Microsoft JhengHei","PingFang TC","Heiti TC",sans-serif';
  const esc = P.esc;
  const $ = (s, r) => (r || document).querySelector(s);

  // ───────── 狀態 ─────────
  let card = C.blankCard(), art = '', tab = 'trainer', selId = null;
  const sheets = new Map(); // 寶可夢 id → pkcore 的角色卡物件（編輯中保留招式模式等畫面設定）
  try { tab = localStorage.getItem(TAB) || 'trainer'; } catch (e) { /* 無痕視窗 */ }

  const dexOf = (p) => {
    let first = -1;
    for (let i = 0; i < D.length; i++) {
      if (D[i].n !== p.species) continue;
      if (first < 0) first = i;
      if (p.num == null || D[i].num === p.num) return i;
    }
    return first;
  };
  const monName = (p) => { const i = dexOf(p); return p.name || (i >= 0 ? D[i].z : p.species) || '（未命名）'; };
  const monArt = (p) => { const i = dexOf(p); return i >= 0 && D[i].img ? ART + D[i].img + '.webp' : ''; };

  // 卡片上的寶可夢 ⇄ pkcore 的角色卡物件
  function toSheet(p) {
    const i = dexOf(p), x = D[i];
    const old = sheets.get(p.id);
    const nick = p.name && p.name !== x.z && p.name !== x.n ? p.name : '';
    const s = {
      i, rank: Math.min(8, Math.max(1, p.rank || 1)), style: 'species', nick, item: p.item, note: p.note,
      hap: p.happiness, loy: p.loyalty, free: !!(p.override && p.override.free), mode: old ? old.mode : 'rank',
      st: C.ATTR_POKE.map((k) => p.attr[k]), so: C.SOC.map((k) => p.social[k]), sk: C.SK_POKE.map((k) => p.skills[k]),
      mv: p.moves.slice(), ab: p.ability || P.abName(x.ab[0] || ''), na: p.nature || '',
    };
    sheets.set(p.id, s);
    return s;
  }
  function fromSheet(s, p) {
    const x = D[s.i];
    p.species = x.n; p.num = x.num; p.rank = s.rank;
    p.name = s.nick || x.z || x.n;
    C.ATTR_POKE.forEach((k, j) => { p.attr[k] = s.st[j]; });
    C.SOC.forEach((k, j) => { p.social[k] = s.so[j]; });
    C.SK_POKE.forEach((k, j) => { p.skills[k] = s.sk[j]; });
    p.ability = s.ab; p.nature = s.na; p.item = s.item; p.note = s.note;
    p.happiness = s.hap; p.loyalty = s.loy;
    p.moves = s.mv.filter(Boolean);
    p.override = Object.assign({}, p.override, { free: s.free || undefined });
  }

  // ───────── 草稿（只存在這台瀏覽器，換卡或下載前的保險）─────────
  let saveT = 0;
  function changed(face) {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      try { localStorage.setItem(DRAFT, JSON.stringify(card)); } catch (e) { /* 空間不足或無痕 */ }
      try { if (art) localStorage.setItem(DRAFT_ART, art); else localStorage.removeItem(DRAFT_ART); } catch (e) { /* 圖太大存不下：不影響使用 */ }
    }, 400);
    if (face !== false) drawSoon();
  }
  function loadDraft() {
    try {
      const j = localStorage.getItem(DRAFT);
      if (j) { card = C.normCard(JSON.parse(j)); art = localStorage.getItem(DRAFT_ART) || ''; return true; }
    } catch (e) { /* 草稿壞了就重新開始 */ }
    return false;
  }

  // ───────── 版面 ─────────
  const root = $('#ck');
  root.innerHTML = `
  <div class="ckwrap">
   <aside class="ckl">
    <div class="genbox ckbar">
     <button type="button" class="gbtn" data-act="download">下載圖片卡</button>
     <div class="ckbtns">
      <button type="button" class="clear" data-act="open">讀取檔案</button>
      <button type="button" class="clear" data-act="check">檢查是否合規</button>
      <button type="button" class="clear" data-act="new">開新卡</button>
     </div>
     <span class="gmsg ckmsg" role="status"></span>
    </div>
    <div class="ckface" id="ckface" title="拖動可以調整圖片位置"><canvas id="ckc" width="1000" height="1500" aria-label="角色卡預覽"></canvas></div>
    <div class="genbox ckart">
     <div class="ckbtns"><button type="button" class="clear" data-act="art">上傳卡面圖片</button><button type="button" class="clear" data-act="artclear">移除圖片</button></div>
     <label class="ckzoom">縮放<input type="range" id="ckzoom" min="1" max="4" step="0.01" value="1"></label>
     <p class="ge">卡面是直式 2:3。上傳後在預覽上拖動對準位置。沒有上傳時，卡面用名字的第一個字。</p>
    </div>
    <p class="ge">可以讀取的檔案：角色卡圖片（.png）、pokepast 文字（.txt，加進寶可夢）、舊的試算表角色卡（Google 試算表「檔案 → 下載 → Microsoft Excel」存成的 .xlsx）。在 Discord 傳卡請用<b>附件</b>直接上傳圖片檔，不要截圖；LINE 要用「檔案」傳送，否則卡片裡的資料會被刪掉。</p>
   </aside>
   <div class="ckr">
    <div class="tabs" id="cktabs" role="tablist"></div>
    <div id="ckpane"></div>
   </div>
  </div>
  <input type="file" id="ckfile" accept=".png,.xlsx,.txt,image/png,text/plain" hidden>
  <input type="file" id="ckimg" accept="image/*" hidden>
  <input type="file" id="ckicon" accept="image/*" hidden>`;
  const pane = $('#ckpane'), tabsEl = $('#cktabs'), msgEl = $('.ckmsg');
  function msg(t, ms) { msgEl.textContent = t; clearTimeout(msg.t); if (t) msg.t = setTimeout(() => { msgEl.textContent = ''; }, ms || 3200); }

  function renderTabs() {
    const n = card.pokemon.length;
    const items = [['trainer', '訓練家'], ['pokemon', `寶可夢（${n}）`], ['log', '團務'], ['ach', '成就']];
    tabsEl.innerHTML = items.map(([k, t]) => `<a href="#${k}" role="tab" data-tab="${k}" class="${k === tab ? 'on' : ''}"${k === tab ? ' aria-selected="true"' : ''}>${t}</a>`).join('');
  }
  tabsEl.addEventListener('click', (e) => {
    const a = e.target.closest('[data-tab]'); if (!a) return;
    e.preventDefault(); tab = a.dataset.tab;
    try { localStorage.setItem(TAB, tab); } catch (er) { /* 無所謂 */ }
    render();
  });
  function render() {
    renderTabs();
    if (tab === 'pokemon') renderPokemon();
    else if (tab === 'log') renderLog();
    else if (tab === 'ach') renderAch();
    else renderTrainer();
  }

  // ───────── 共用小元件 ─────────
  const opt = (v, t, sel) => `<option value="${esc(v)}"${sel ? ' selected' : ''}>${esc(t)}</option>`;
  const fld = (l, h, cls) => `<label class="gfld${cls ? ' ' + cls : ''}"><span>${l}</span>${h}</label>`;
  // base：起始值；solid：起始值畫實心。能力值與社交起始 1（實心），技能起始 0；圓點填滿的數量就是數值
  const pips = (val, cap, base, solid) => { let s = ''; const n = Math.max(cap, val); for (let i = 0; i < n; i++) s += `<i class="${i < base ? (solid ? 'b' : '') : i < val ? 'a' : ''}"></i>`; return `<span class="pips" aria-hidden="true">${s}</span>`; };
  // 訓練家的數值列：像一張紙，超過上限只標紅、不擋
  function statRow(path, name, val, cap, min, solid) {
    const over = val > cap;
    return `<div class="gr${over ? ' over' : ''}"><span class="sd-n">${name}</span>${pips(val, cap, min, solid)}<span class="sd-v">${val} / ${cap}</span>` +
      `<button type="button" class="gb" data-act="step" data-path="${path}" data-d="-1"${val <= min ? ' disabled' : ''} aria-label="減少">−</button>` +
      `<button type="button" class="gb" data-act="step" data-path="${path}" data-d="1"${val >= 9 ? ' disabled' : ''} aria-label="增加">+</button></div>`;
  }
  function remark(spent, budget) {
    const r = budget - spent;
    return r < 0 ? `<small class="warn">超出 ${-r} 點</small>` : `<small${r > 0 ? ' class="left"' : ''}>剩餘 ${r} ／ 共 ${budget} 點</small>`;
  }
  const getPath = (o, path) => path.split('.').reduce((a, k) => a && a[k], o);
  const setPath = (o, path, v) => { const ks = path.split('.'), last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; };

  // ───────── 訓練家 ─────────
  function trainerBudgets(t) {
    const age = AGE_PTS[t.ageGroup] || [0, 0], rk = RANK[t.rank] || RANK[1];
    return { st: age[0] + rk[0], so: age[1] + rk[1], sk: rk[2], cap: rk[3] };
  }
  function avatarHTML(t, size) {
    const src = avatarSrc(t.avatar);
    return src ? `<img class="ckav" src="${esc(src)}" alt="" width="${size}" height="${size}" referrerpolicy="no-referrer">` : `<span class="ckav ckav0" style="width:${size}px;height:${size}px" aria-hidden="true">？</span>`;
  }
  const avatarSrc = (a) => (!a ? '' : a.startsWith('showdown:') ? T.base + a.slice(9) + '.png' : a);

  function renderTrainer() {
    const t = card.trainer, b = trainerBudgets(t);
    const stSpent = C.ATTR_TRAINER.reduce((n, k) => n + t.attr[k] - 1, 0);
    const soSpent = C.SOC.reduce((n, k) => n + t.social[k] - 1, 0);
    const skSpent = C.SK_TRAINER.reduce((n, k) => n + t.skills[k], 0);
    const fact = (k, v) => `<div class="fact"><span>${k}</span><b>${v}</b></div>`;
    let h = `<section class="dsec ckfirst"><h3>基本資料</h3><div class="cktop">
      <button type="button" class="ckavbtn" data-act="avatar" title="換跑團紀錄工具用的圖示">${avatarHTML(t, 72)}<span>換圖示</span></button>
      <div class="gform">
       ${fld('角色名字', `<input data-bind="trainer.name" value="${esc(t.name)}">`)}
       ${fld('玩家', `<input data-bind="trainer.player" value="${esc(t.player)}">`)}
       ${fld('階級', `<select data-bind="trainer.rank" data-num="1" data-re="1">${Object.keys(RZ).map((r) => opt(r, RZ[r], +r === t.rank)).join('')}</select>`)}
       ${fld('年齡分類', `<select data-bind="trainer.ageGroup" data-re="1">${C.AGE_GROUPS.map((g) => opt(g, C.AGE_ZH[g] + `（能力 ${AGE_PTS[g][0]}／社交 ${AGE_PTS[g][1]}）`, g === t.ageGroup)).join('')}</select>`)}
       ${fld('年齡', `<input data-bind="trainer.age" value="${esc(t.age)}" placeholder="例如：14">`)}
       ${fld('性格', `<select data-bind="trainer.nature">${opt('', '（未選）', !t.nature)}${!t.nature || P.NA.some((x) => x.n === t.nature) ? '' : opt(t.nature, t.nature + '（不在性格表）', true)}${P.NA.map((x) => opt(x.n, x.n, x.n === t.nature)).join('')}</select>`)}
       ${fld('角色概念', `<input data-bind="trainer.concept" value="${esc(t.concept)}" placeholder="職業或定位">`)}
       ${fld('金錢', `<input data-bind="trainer.money" data-num="1" inputmode="numeric" value="${esc(t.money)}">`)}
      </div></div>
      <div class="facts gfacts gsmall">${fact('HP', 4 + t.attr.vit + (t.rank >= 7 ? 3 : 0))}${fact('意志', t.attr.ins + 3 + (t.rank >= 7 ? 3 : 0))}${fact('技能上限', b.cap)}${fact('隊伍', C.party(card).length + ' 隻')}</div>
     </section>`;
    h += `<div class="gcols"><section class="dsec"><h3>能力值${remark(stSpent, b.st)}</h3>${C.ATTR_TRAINER.map((k) => statRow('trainer.attr.' + k, C.ZH[k], t.attr[k], 5, 1, true)).join('')}
      <p class="ge">人類的能力值從 1 開始、最高 5；可分配點數＝年齡＋階級（<a href="rules/create-1.html" target="_blank" rel="noopener">創建角色</a>）。</p></section>
      <section class="dsec"><h3>社交能力值${remark(soSpent, b.so)}</h3>${C.SOC.map((k) => statRow('trainer.social.' + k, C.ZH[k], t.social[k], 5, 1, true)).join('')}</section></div>`;
    h += `<section class="dsec"><h3>技能<small>上限 ${b.cap}</small>${remark(skSpent, b.sk)}</h3><div class="gskills">${SKG_T.map(([g, ks]) => `<div><h5>${g}</h5>${ks.map((k) => statRow('trainer.skills.' + k, C.ZH[k], t.skills[k], b.cap, 0)).join('')}</div>`).join('')}</div></section>`;
    h += `<section class="dsec"><h3>背包</h3><div class="ckbags">${C.BAGS.map((bk) => bagHTML(bk)).join('')}</div>
      <p class="ge">主袋的道具不能在戰鬥中使用；置物口袋的可以（<a href="rules/create-6.html" target="_blank" rel="noopener">訓練家角色卡</a>）。</p></section>`;
    h += `<section class="dsec"><h3>道館徽章盒<button type="button" class="clear rr" data-act="add" data-list="trainer.badges">＋徽章</button></h3>${listInputs('trainer.badges', t.badges, '徽章名稱')}</section>`;
    h += `<section class="dsec"><h3>背景</h3><textarea class="gnote" data-bind="trainer.background" rows="5" placeholder="角色的過往、目標與動機">${esc(t.background)}</textarea></section>`;
    h += customHTML('trainer.custom', t.custom, '原書沒有的欄位（例如房規的修整日、登記地區）放這裡；跑團紀錄工具不會讀。');
    h += `<section class="dsec"><h3>備註</h3><textarea class="gnote" data-bind="trainer.note" rows="2">${esc(t.note)}</textarea></section>`;
    pane.innerHTML = h;
  }
  function bagHTML(bk) {
    const list = card.trainer.bag[bk];
    return `<div class="ckbag"><h4>${C.BAG_ZH[bk]}<button type="button" class="clear" data-act="add" data-list="trainer.bag.${bk}" data-item="1">＋</button></h4>` +
      (list.length ? list.map((it, i) => `<div class="ckrow"><input data-bind="trainer.bag.${bk}.${i}.name" value="${esc(it.name)}" placeholder="道具" aria-label="道具名稱"><input class="ckqty" data-bind="trainer.bag.${bk}.${i}.qty" value="${esc(it.qty)}" inputmode="numeric" aria-label="數量"><button type="button" class="gb" data-act="del" data-list="trainer.bag.${bk}" data-i="${i}" aria-label="刪除">×</button></div>`).join('') : '<p class="ge">（空）</p>') + '</div>';
  }
  function listInputs(path, list, ph) {
    return list.length ? list.map((v, i) => `<div class="ckrow"><input data-bind="${path}.${i}" value="${esc(v)}" placeholder="${ph}"><button type="button" class="gb" data-act="del" data-list="${path}" data-i="${i}" aria-label="刪除">×</button></div>`).join('') : '<p class="ge">（沒有）</p>';
  }
  function customHTML(path, list, hint) {
    return `<section class="dsec"><h3>自訂欄位<button type="button" class="clear rr" data-act="add" data-list="${path}" data-custom="1">＋欄位</button></h3>` +
      (list.length ? list.map((c, i) => `<div class="ckrow"><input class="ckcn" data-bind="${path}.${i}.name" value="${esc(c.name)}" placeholder="名稱" aria-label="欄位名稱"><input data-bind="${path}.${i}.value" value="${esc(c.value)}" placeholder="內容" aria-label="欄位內容"><button type="button" class="gb" data-act="del" data-list="${path}" data-i="${i}" aria-label="刪除">×</button></div>`).join('') : '') +
      `<p class="ge">${hint}</p></section>`;
  }

  // ───────── 寶可夢 ─────────
  let view = null;
  function renderPokemon() {
    if (selId && !card.pokemon.some((p) => p.id === selId)) selId = null;
    if (!selId && card.pokemon.length) selId = card.pokemon[0].id;
    pane.innerHTML = `<div class="cklist" id="cklist"></div>
     <div class="ckadd"><input id="ckadd" list="ckdex" placeholder="新增寶可夢：輸入名稱或編號" aria-label="新增寶可夢"><datalist id="ckdex"></datalist><button type="button" class="clear" data-act="addmon">新增</button></div>
     <div class="ckbtns"><button type="button" class="clear" data-act="paste">貼上 pokepast 文字</button><button type="button" class="clear" data-act="copyparty">複製隊伍的 pokepast 文字</button><a class="clear" href="data/generator.html">到隨機產生器</a></div>
     <div id="ckedit"></div>`;
    $('#ckdex').innerHTML = D.map((x) => `<option value="${esc(x.z || x.n)}">${esc('#' + x.num + ' ' + x.n)}</option>`).join('');
    renderList(); renderEditor();
  }
  function renderList() {
    const el = $('#cklist'); if (!el) return;
    const party = C.party(card), box = C.box(card);
    const item = (p, i, arr) => `<div class="ckmon${p.id === selId ? ' on' : ''}">
       <button type="button" class="ckmsel" data-act="sel" data-id="${p.id}">${monArt(p) ? `<img src="${monArt(p)}" alt="" loading="lazy">` : '<span class="ckav0">？</span>'}<span><b>${esc(monName(p))}</b><small>${esc(dexOf(p) >= 0 ? (D[dexOf(p)].z || p.species) : '認不出物種')}・${RZ[p.rank] || ''}</small></span></button>
       <span class="ckmact"><button type="button" class="gb" data-act="up" data-id="${p.id}"${i === 0 ? ' disabled' : ''} aria-label="往前" title="往前">↑</button><button type="button" class="gb" data-act="down" data-id="${p.id}"${i === arr.length - 1 ? ' disabled' : ''} aria-label="往後" title="往後">↓</button><button type="button" class="clear ckswap" data-act="swap" data-id="${p.id}">${p.place === 'party' ? '放進箱子' : '加入隊伍'}</button><button type="button" class="gb" data-act="delmon" data-id="${p.id}" aria-label="刪除" title="刪除">×</button></span></div>`;
    el.innerHTML = `<h4>隨身隊伍<small>${party.length} / 6</small></h4>${party.map(item).join('') || '<p class="ge">（空）隊伍最多 6 隻，會畫在卡面上。</p>'}
      <h4>箱子<small>${box.length}</small></h4>${box.map(item).join('') || '<p class="ge">（空）</p>'}`;
  }
  function renderEditor() {
    const el = $('#ckedit'); if (!el) return;
    const p = card.pokemon.find((q) => q.id === selId);
    view = null;
    if (!p) { el.innerHTML = '<p class="ge">還沒有寶可夢。在上面輸入名稱新增，或讀取舊的試算表角色卡。</p>'; return; }
    const i = dexOf(p);
    let h = '';
    if (i < 0) {
      h = `<div class="ckwarn"><b>認不出物種「${esc(p.species)}」</b>。輸入正確的名稱後按「改物種」，其他資料會保留。</div>`;
    } else h = '<div id="gsheet"></div>';
    h += `<section class="dsec"><h3>其他欄位</h3><div class="gform">
       ${fld('改物種（進化）', `<span class="grr"><input id="ckspecies" list="ckdex" placeholder="輸入新物種" aria-label="新物種"><button type="button" class="clear" data-act="species">改物種</button></span>`)}
       ${fld('訓練點數', `<input data-bind="mon.tp" data-num="1" inputmode="numeric" value="${esc(p.tp)}">`)}
       ${fld('戰鬥羈絆', `<input data-bind="mon.bond" value="${esc(p.bond)}">`)}
       ${fld('飾品與華麗大賽獎章', `<input data-bind="mon.accessories" value="${esc(p.accessories)}">`)}
      </div></section>${customHTML('mon.custom', p.custom, '原書沒有的欄位（例如性別）放這裡。')}`;
    el.innerHTML = h;
    if (i >= 0) {
      const box = $('#gsheet');
      view = P.view(box, {
        get: () => sheets.get(p.id),
        change: (s, kind) => { fromSheet(s, p); if (kind === 'render') renderList(); else { const b = $(`#cklist [data-id="${p.id}"] b`); if (b) b.textContent = monName(p); } changed(); },
        tools: [['pp', '複製 pokepast 文字']],
        action: (a) => { if (a === 'pp') copyPaste([p], ' ' + monName(p) + ' '); },
      });
      toSheet(p); view.render();
    }
  }
  const selMon = () => card.pokemon.find((q) => q.id === selId);

  function addMon(q) {
    q = (q || '').trim(); if (!q) return;
    let i = P.findDex(q);
    if (i < 0) i = D.findIndex((x) => String(x.num) === q.replace(/^#/, '') || x.z === q);
    if (i < 0) { msg(`找不到「${q}」`); return; }
    const x = D[i], p = C.blankPokemon(C.party(card).length < 6 ? 'party' : 'box');
    p.species = x.n; p.num = x.num; p.name = x.z || x.n; p.rank = card.trainer.rank || 1;
    C.ATTR_POKE.forEach((k, j) => { p.attr[k] = x.st[j][0]; });
    p.ability = P.abName(x.ab[0] || '');
    card.pokemon.push(p); card = C.normCard(card); selId = p.id;
    renderTabs(); renderPokemon(); changed();
    msg(`已新增 ${x.z || x.n}${p.place === 'box' ? '（隊伍已滿，放進箱子）' : ''}`);
  }
  function changeSpecies(p, q) {
    const i = P.findDex((q || '').trim());
    if (i < 0) { msg(`找不到「${q}」`); return; }
    const x = D[i], wasDefault = !p.name || p.name === p.species || (dexOf(p) >= 0 && p.name === D[dexOf(p)].z);
    p.species = x.n; p.num = x.num;
    if (wasDefault) p.name = x.z || x.n;
    if (!x.ab.some((a) => P.abName(a) === p.ability)) p.ability = P.abName(x.ab[0] || '');
    sheets.delete(p.id); renderPokemon(); changed();
    msg(`已改成 ${x.z || x.n}。能力值沒有自動調整，請照新的上下限檢查。`);
  }

  // ───────── 團務 ─────────
  function renderLog() {
    const rows = card.log;
    pane.innerHTML = `<section class="dsec ckfirst"><h3>團務<small>每一團一筆</small><button type="button" class="clear rr" data-act="addlog">＋新增一團</button></h3>` +
      (rows.length ? rows.map((r, i) => `<div class="cklog"><div class="cklogh"><b>${i + 1}.</b><input data-bind="log.${i}.title" value="${esc(r.title)}" placeholder="劇本名稱" aria-label="劇本名稱"><button type="button" class="gb" data-act="del" data-list="log" data-i="${i}" aria-label="刪除這一團">×</button></div>
        <div class="gform">${C.LOG_KEYS.filter((k) => k !== 'title').map((k) => fld(C.LOG_ZH[k], `<input data-bind="log.${i}.${k}" value="${esc(r[k])}">`)).join('')}</div></div>`).reverse().join('') : '<p class="ge">還沒有紀錄。每跑完一團記下獲得的修整日、金錢、寶可夢、道具與 GM。</p>') + '</section>';
  }

  // ───────── 成就 ─────────
  function renderAch() {
    const list = card.achievements;
    let h = `<section class="dsec ckfirst"><h3>成就<small>完成該階級的所有成就就能晉升（<a href="rules/create-10.html" target="_blank" rel="noopener">設定成就</a>）</small></h3>
      <div class="ckadd"><select id="ckachr" aria-label="階級">${Object.keys(RZ).map((r) => opt(r, RZ[r], +r === card.trainer.rank)).join('')}</select><input id="ckacht" placeholder="新增成就，例如：贏得第一個徽章" aria-label="成就內容"><button type="button" class="clear" data-act="addach">新增</button></div>`;
    Object.keys(RZ).map(Number).forEach((r) => {
      const items = list.map((a, i) => [a, i]).filter(([a]) => a.rank === r);
      if (!items.length) return;
      h += `<h4>${RZ[r]}<small>${items.filter(([a]) => a.done).length} / ${items.length}</small></h4>` + items.map(([a, i]) =>
        `<div class="ckrow ckach"><input type="checkbox" data-bind="achievements.${i}.done" data-bool="1"${a.done ? ' checked' : ''} aria-label="已完成"><input data-bind="achievements.${i}.text" value="${esc(a.text)}" aria-label="成就內容"><button type="button" class="gb" data-act="del" data-list="achievements" data-i="${i}" aria-label="刪除">×</button></div>`).join('');
    });
    pane.innerHTML = h + '</section>';
  }

  // ───────── 輸入與按鈕 ─────────
  function bindTarget(path) {
    if (path.startsWith('mon.')) { const p = selMon(); return p ? [p, path.slice(4)] : [null, '']; }
    return [card, path];
  }
  pane.addEventListener('input', (e) => {
    const el = e.target, path = el.dataset.bind; if (!path || el.tagName === 'SELECT' || el.type === 'checkbox') return;
    const [o, pth] = bindTarget(path); if (!o) return;
    let v = el.value;
    if (el.dataset.num) { const n = Number(v); if (v.trim() !== '' && !Number.isFinite(n)) return; v = v.trim() === '' ? 0 : n; }
    if (/\.qty$/.test(pth)) { const n = Number(v); v = v === '' ? '' : Number.isFinite(n) ? n : v; }
    setPath(o, pth, v);
    changed(/trainer\.(name|player|concept)$/.test(path) || path.startsWith('trainer.rank'));
  });
  pane.addEventListener('change', (e) => {
    const el = e.target, path = el.dataset.bind; if (!path) return;
    const [o, pth] = bindTarget(path); if (!o) return;
    if (el.dataset.bool) setPath(o, pth, el.checked);
    else if (el.tagName === 'SELECT') setPath(o, pth, el.dataset.num ? Number(el.value) : el.value);
    else return;
    changed();
    if (el.dataset.re || pth.startsWith('achievements')) render();
  });
  pane.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    if (e.target.id === 'ckadd') { e.preventDefault(); addMon(e.target.value); }
    if (e.target.id === 'ckacht') { e.preventDefault(); act('addach'); }
    if (e.target.id === 'ckspecies') { e.preventDefault(); const p = selMon(); if (p) changeSpecies(p, e.target.value); }
  });
  pane.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) act(b.dataset.act, b); });
  $('.ckl').addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) act(b.dataset.act, b); });

  function act(a, b) {
    const ds = b ? b.dataset : {};
    if (a === 'step') { const v = getPath(card, ds.path) + Number(ds.d); setPath(card, ds.path, Math.max(0, v)); renderTrainer(); changed(); return; }
    if (a === 'add') {
      const [o, pth] = bindTarget(ds.list), list = getPath(o, pth);
      list.push(ds.item ? { name: '', qty: 1 } : ds.custom ? { name: '', value: '' } : '');
      render(); focusLast(ds.list); changed(false); return;
    }
    if (a === 'del') { const [o, pth] = bindTarget(ds.list); getPath(o, pth).splice(Number(ds.i), 1); render(); changed(); return; }
    if (a === 'addlog') { card.log.push(Object.fromEntries(C.LOG_KEYS.map((k) => [k, '']))); renderLog(); const f = pane.querySelector('[data-bind="log.' + (card.log.length - 1) + '.title"]'); if (f) f.focus(); changed(false); return; }
    if (a === 'addach') { const t = $('#ckacht').value.trim(); if (!t) return; card.achievements.push({ rank: Number($('#ckachr').value), text: t, done: false }); renderAch(); changed(false); $('#ckacht').focus(); return; }
    if (a === 'addmon') { addMon($('#ckadd').value); return; }
    if (a === 'species') { const p = selMon(); if (p) changeSpecies(p, $('#ckspecies').value); return; }
    if (a === 'sel') { selId = ds.id; renderList(); renderEditor(); if (window.matchMedia('(max-width:980px)').matches) $('#ckedit').scrollIntoView({ block: 'start' }); return; }
    if (a === 'up' || a === 'down') { moveMon(ds.id, a === 'up' ? -1 : 1); return; }
    if (a === 'swap') {
      const p = card.pokemon.find((q) => q.id === ds.id);
      if (p.place === 'box' && C.party(card).length >= 6) { msg('隊伍已經有 6 隻，先把一隻放進箱子'); return; }
      p.place = p.place === 'party' ? 'box' : 'party';
      card.pokemon = card.pokemon.filter((q) => q !== p); card.pokemon.push(p); card = C.normCard(card);
      renderTabs(); renderList(); changed(); return;
    }
    if (a === 'delmon') {
      const p = card.pokemon.find((q) => q.id === ds.id);
      if (!confirm(`確定要刪除 ${monName(p)}？`)) return;
      card.pokemon = card.pokemon.filter((q) => q !== p); sheets.delete(p.id);
      renderTabs(); renderPokemon(); changed(); return;
    }
    if (a === 'avatar') { openAvatar(); return; }
    if (a === 'open') { $('#ckfile').click(); return; }
    if (a === 'art') { $('#ckimg').click(); return; }
    if (a === 'artclear') { art = ''; card.art.crop = null; syncZoom(); changed(); return; }
    if (a === 'new') { if (hasContent() && !confirm('開新卡會清掉目前編輯中的角色卡（沒下載的部分會不見），確定嗎？')) return; setCard(C.blankCard(), ''); tab = 'trainer'; render(); msg('已開新卡'); return; }
    if (a === 'download') { download(); return; }
    if (a === 'paste') { openPaste(); return; }
    if (a === 'copyparty') { copyPaste(C.party(card), '隨身隊伍'); return; }
    if (a === 'check') { openCheck(); return; }
  }
  function focusLast(list) { const els = pane.querySelectorAll(`[data-bind^="${list.replace(/^mon\./, 'mon.')}."]`); if (els.length) els[els.length - (list.endsWith('custom') || /bag/.test(list) ? 2 : 1)].focus(); }
  function moveMon(id, d) {
    const p = card.pokemon.find((q) => q.id === id), group = card.pokemon.filter((q) => q.place === p.place);
    const j = group.indexOf(p), k = j + d; if (k < 0 || k >= group.length) return;
    [group[j], group[k]] = [group[k], group[j]];
    card.pokemon = p.place === 'party' ? group.concat(C.box(card)) : C.party(card).concat(group);
    renderList(); changed();
  }
  const hasContent = () => !!(card.trainer.name || card.pokemon.length || card.log.length);
  function setCard(k, a) { card = C.normCard(k); art = a || ''; sheets.clear(); selId = null; syncZoom(); changed(); }

  // ───────── 讀檔 ─────────
  async function readFile(f) {
    if (!f) return;
    const buf = await f.arrayBuffer(), u8 = new Uint8Array(buf);
    try {
      if (/\.xlsx$/i.test(f.name) || (u8[0] === 0x50 && u8[1] === 0x4b)) {
        const r = await X.convert(buf, G);
        if (hasContent() && !confirm(`讀入「${f.name}」會取代目前編輯中的角色卡，確定嗎？`)) return;
        setCard(r.card, ''); tab = 'trainer'; render();
        showDialog('已讀入舊的試算表角色卡', `<p>訓練家 <b>${esc(r.card.trainer.name || '（未命名）')}</b>、寶可夢 ${r.card.pokemon.length} 隻（隊伍 ${C.party(r.card).length} 隻）、團務 ${r.card.log.length} 筆、成就 ${r.card.achievements.length} 條。</p>` +
          (r.warnings.length ? `<p>有 ${r.warnings.length} 個地方認不出來，請手動修正：</p><ul>${r.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : '<p>全部欄位都認得。</p>') +
          '<p class="ge">信心值、狀態、臨時能力增減不會搬過來；原書沒有的欄位（登記地區、修整日等）放在「自訂欄位」。確認沒問題後按「下載圖片卡」。</p>');
        return;
      }
      if (N.isPng(u8)) {
        const r = N.extract(u8);
        if (!r) { msg('這張圖片裡沒有角色卡資料。要當作卡面圖片請按「上傳卡面圖片」。', 6000); return; }
        if (hasContent() && card.id !== r.card.id && !confirm(`讀入「${f.name}」會取代目前編輯中的角色卡，確定嗎？`)) return;
        setCard(r.card, r.art); render(); msg(`已讀入 ${card.trainer.name || '角色卡'}`); return;
      }
      if (/\.txt$/i.test(f.name) || /^text\//.test(f.type)) { addPasteText(new TextDecoder().decode(u8)); return; }
      msg('看不懂這個檔案：請選角色卡圖片（.png）、pokepast 文字（.txt）或舊試算表（.xlsx）', 6000);
    } catch (err) { msg('讀取失敗：' + err.message, 8000); }
  }
  $('#ckfile').addEventListener('change', (e) => { readFile(e.target.files[0]); e.target.value = ''; });
  $('#ckimg').addEventListener('change', (e) => { loadArt(e.target.files[0]); e.target.value = ''; });
  $('#ckicon').addEventListener('change', (e) => { loadIcon(e.target.files[0]); e.target.value = ''; });
  document.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  document.addEventListener('drop', (e) => {
    const f = e.dataTransfer && e.dataTransfer.files[0]; if (!f) return;
    e.preventDefault();
    if (e.target.closest && e.target.closest('#ckface') && /^image\//.test(f.type)) {
      // 拖到預覽上：有角色卡資料就讀卡，沒有就當卡面圖片
      f.arrayBuffer().then((b) => { const u = new Uint8Array(b); if (N.isPng(u) && N.extract(u)) readFile(f); else loadArt(f); });
    } else readFile(f);
  });

  // ───────── 圖片 ─────────
  const loadImg = (src, cors) => new Promise((ok, no) => { const im = new Image(); if (cors) im.crossOrigin = 'anonymous'; im.onload = () => ok(im); im.onerror = () => no(new Error('圖片載入失敗')); im.src = src; });
  async function shrink(file, max, type, q) {
    const url = URL.createObjectURL(file);
    try {
      const im = await loadImg(url), k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
      const c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      return c.toDataURL(type, q);
    } finally { URL.revokeObjectURL(url); }
  }
  async function loadArt(f) {
    if (!f || !/^image\//.test(f.type)) return;
    try { art = await shrink(f, 1800, 'image/jpeg', 0.9); card.art.crop = null; syncZoom(); changed(); msg('已換上卡面圖片，可以在預覽上拖動調整位置'); }
    catch (e) { msg('圖片讀不進來：' + e.message, 6000); }
  }
  async function loadIcon(f) {
    if (!f || !/^image\//.test(f.type)) return;
    try { card.trainer.avatar = await shrink(f, 128, 'image/png'); closeDialog(); if (tab === 'trainer') renderTrainer(); changed(); }
    catch (e) { msg('圖片讀不進來：' + e.message, 6000); }
  }

  // ───────── 卡面 ─────────
  const canvas = $('#ckc'), W = 1000, H = 1500;
  const imgCache = new Map();
  function cached(src, cors) {
    if (!src) return Promise.resolve(null);
    if (!imgCache.has(src)) imgCache.set(src, loadImg(src, cors).catch(() => null));
    return imgCache.get(src);
  }
  // 裁切：card.art.crop＝{x,y,w,h}（原圖比例）。沒有時取置中、填滿 2:3
  function cropOf(im) {
    const iw = im.naturalWidth, ih = im.naturalHeight, ar = W / H;
    let c = card.art.crop;
    if (!c) { const w = Math.min(1, (ih * ar) / iw), h = Math.min(1, (iw / ar) / ih); c = { x: (1 - w) / 2, y: (1 - h) / 2, w, h }; }
    return c;
  }
  let drawT = 0, drawing = null;
  function drawSoon() { clearTimeout(drawT); drawT = setTimeout(() => { drawing = drawFace(canvas.getContext('2d')); }, 60); }
  async function drawFace(g) {
    const t = card.trainer, party = C.party(card);
    // 卡面不畫 tracker 用的小圖示（那只存在資料裡給 tracker 當棋子）
    const [im, ...mons] = await Promise.all([cached(art), ...party.map((p) => cached(monArt(p)))]);
    g.save(); g.clearRect(0, 0, W, H);
    if (im) {
      const c = cropOf(im);
      g.drawImage(im, c.x * im.naturalWidth, c.y * im.naturalHeight, c.w * im.naturalWidth, c.h * im.naturalHeight, 0, 0, W, H);
    } else {
      const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#3a3f4d'); bg.addColorStop(0.55, '#7a2523'); bg.addColorStop(1, '#2a1414');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      // 淡淡的寶貝球紋
      g.globalAlpha = 0.08; g.strokeStyle = '#fff'; g.lineWidth = 34;
      g.beginPath(); g.arc(W * 0.78, H * 0.2, 300, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(W * 0.78 - 300, H * 0.2); g.lineTo(W * 0.78 + 300, H * 0.2); g.stroke();
      g.beginPath(); g.arc(W * 0.78, H * 0.2, 80, 0, Math.PI * 2); g.stroke();
      g.globalAlpha = 1;
      {
        // 沒有上傳卡面圖片：畫名字的第一個字
        const ch = [...(t.name || '？')][0];
        g.beginPath(); g.arc(W / 2, 610, 210, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,.1)'; g.fill();
        g.lineWidth = 6; g.strokeStyle = 'rgba(255,255,255,.35)'; g.stroke();
        g.font = `800 220px ${FONT}`; g.fillStyle = 'rgba(255,255,255,.85)'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(ch, W / 2, 622); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      }
    }
    // 下方漸層與文字
    const sh = g.createLinearGradient(0, 860, 0, H); sh.addColorStop(0, 'rgba(10,12,18,0)'); sh.addColorStop(0.35, 'rgba(10,12,18,.78)'); sh.addColorStop(1, 'rgba(10,12,18,.94)');
    g.fillStyle = sh; g.fillRect(0, 860, W, H - 860);
    // 左上角標籤
    pill(g, 44, 44, 'POKÉROLE 3.0 ・ 訓練家', 26, 'rgba(10,12,18,.55)', '#fff');
    // 階級
    const rk = (RZ[t.rank] || '') + '訓練家';
    pill(g, 56, 1040, rk, 30, '#c4302b', '#fff');
    // 名字
    g.fillStyle = '#fff'; g.textBaseline = 'alphabetic';
    let fs = 96; const name = t.name || '（未命名）';
    do { g.font = `800 ${fs}px ${FONT}`; fs -= 4; } while (g.measureText(name).width > W - 112 && fs > 40);
    g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 12; g.fillText(name, 56, 1172); g.shadowBlur = 0;
    const sub = [t.concept, t.player && 'PL ' + t.player].filter(Boolean).join('　・　');
    if (sub) { g.font = `500 30px ${FONT}`; g.fillStyle = 'rgba(255,255,255,.78)'; g.fillText(clip(g, sub, W - 112), 58, 1226); }
    // 隊伍
    const n = 6, slot = 138, gap = 12, x0 = (W - (n * slot + (n - 1) * gap)) / 2, cy = 1352;
    for (let i = 0; i < n; i++) {
      const cx = x0 + i * (slot + gap) + slot / 2, p = party[i];
      g.beginPath(); g.arc(cx, cy, 60, 0, Math.PI * 2);
      g.fillStyle = p ? 'rgba(255,255,255,.16)' : 'rgba(255,255,255,.05)'; g.fill();
      g.lineWidth = 3; g.strokeStyle = p ? 'rgba(255,255,255,.55)' : 'rgba(255,255,255,.18)'; g.stroke();
      if (!p) continue;
      const m = mons[i];
      if (m) { const s = 104; g.drawImage(m, cx - s / 2, cy - s / 2, s, s); }
      g.font = `600 22px ${FONT}`; g.fillStyle = '#fff'; g.textAlign = 'center';
      g.fillText(clip(g, monName(p), slot), cx, cy + 96); g.textAlign = 'left';
    }
    g.restore();
  }
  function pill(g, x, y, text, size, bg, fg) {
    g.font = `700 ${size}px ${FONT}`;
    const w = g.measureText(text).width + size * 1.2, h = size * 1.75;
    g.fillStyle = bg; g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, h / 2); else g.rect(x, y, w, h); g.fill();
    g.fillStyle = fg; g.textBaseline = 'middle'; g.fillText(text, x + size * 0.6, y + h / 2 + 1); g.textBaseline = 'alphabetic';
  }
  function clip(g, s, w) { if (g.measureText(s).width <= w) return s; while (s.length > 1 && g.measureText(s + '…').width > w) s = s.slice(0, -1); return s + '…'; }

  // 拖動與縮放調整裁切
  const zoomEl = $('#ckzoom');
  async function syncZoom() {
    const im = art ? await cached(art) : null;
    zoomEl.disabled = !im; if (!im) { zoomEl.value = 1; return; }
    const c = cropOf(im), base = baseCrop(im);
    zoomEl.value = String(Math.min(4, Math.max(1, base.w / c.w)));
  }
  function baseCrop(im) { const iw = im.naturalWidth, ih = im.naturalHeight, ar = W / H; const w = Math.min(1, (ih * ar) / iw), h = Math.min(1, (iw / ar) / ih); return { w, h }; }
  zoomEl.addEventListener('input', async () => {
    const im = art ? await cached(art) : null; if (!im) return;
    const c = cropOf(im), b = baseCrop(im), z = Number(zoomEl.value);
    const cx = c.x + c.w / 2, cy = c.y + c.h / 2, w = b.w / z, h = b.h / z;
    card.art.crop = clampCrop({ x: cx - w / 2, y: cy - h / 2, w, h }); changed();
  });
  const clampCrop = (c) => Object.assign(c, { x: Math.min(1 - c.w, Math.max(0, c.x)), y: Math.min(1 - c.h, Math.max(0, c.y)) });
  let drag = null;
  canvas.addEventListener('pointerdown', async (e) => {
    const im = art ? await cached(art) : null; if (!im) return;
    drag = { x: e.clientX, y: e.clientY, c: Object.assign({}, cropOf(im)) }; canvas.setPointerCapture(e.pointerId); canvas.classList.add('drag');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const r = canvas.getBoundingClientRect(), dx = (e.clientX - drag.x) / r.width, dy = (e.clientY - drag.y) / r.height;
    card.art.crop = clampCrop({ x: drag.c.x - dx * drag.c.w, y: drag.c.y - dy * drag.c.h, w: drag.c.w, h: drag.c.h });
    drawSoon();
  });
  const endDrag = () => { if (drag) { drag = null; canvas.classList.remove('drag'); changed(); } };
  canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);

  // ───────── 下載 ─────────
  async function download() {
    const fname = (card.trainer.name || '角色卡').replace(/[\\/:*?"<>|]/g, '') + '.png';
    msg('正在產生圖片…', 20000);
    try {
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      await drawFace(c.getContext('2d'));
      const blob = await new Promise((ok, no) => { try { c.toBlob((b) => (b ? ok(b) : no(new Error('產生圖片失敗'))), 'image/png'); } catch (err) { no(err); } });
      card.updated = new Date().toISOString();
      const out = N.embed(new Uint8Array(await blob.arrayBuffer()), card, art);
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([out], { type: 'image/png' })); a.download = fname;
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      changed(false); msg(`已下載 ${fname}`);
    } catch (err) {
      if (err && err.name === 'SecurityError') showDialog('這裡沒辦法下載圖片卡', `<p>你是直接開啟電腦裡的檔案（網址是 <code>file://</code> 開頭），瀏覽器不允許把圖鑑圖片畫進要下載的圖片裡。</p><p>請改用線上版：<a href="https://bpmw0711.github.io/pokerole3.0-zh-TW/card.html" target="_blank" rel="noopener">bpmw0711.github.io/pokerole3.0-zh-TW/card.html</a>。寶可夢可以先「複製 pokepast 文字」，到線上版再貼上。</p>`);
      else msg('下載失敗：' + (err && err.message), 8000);
    }
  }

  // ───────── 對話框 ─────────
  let dlg = null;
  function showDialog(title, body, foot) {
    closeDialog();
    dlg = document.createElement('dialog'); dlg.className = 'ckdlg';
    dlg.innerHTML = `<form method="dialog" class="ckdlgh"><h3>${esc(title)}</h3><button class="gb" aria-label="關閉">×</button></form><div class="ckdlgb">${body}</div>${foot ? `<div class="ckdlgf">${foot}</div>` : ''}`;
    document.body.appendChild(dlg);
    dlg.addEventListener('close', () => { if (dlg) { dlg.remove(); dlg = null; } });
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    dlg.showModal();
    return dlg;
  }
  function closeDialog() { if (dlg) dlg.close(); }

  function openAvatar() {
    const t = card.trainer;
    const grid = (list) => list.map(([f, z]) => `<button type="button" class="ckpick${t.avatar === 'showdown:' + f ? ' on' : ''}" data-av="${esc(f)}" title="${esc(z || f)}"><img src="${T.base}${esc(f)}.png" alt="${esc(z || f)}" loading="lazy" referrerpolicy="no-referrer"><span>${esc(z || f)}</span></button>`).join('');
    const d = showDialog('跑團紀錄工具用的圖示', `      <div class="ckbtns"><button type="button" class="clear" data-x="upload">上傳圖片（縮成 128px）</button><button type="button" class="clear" data-x="none">不用圖示</button><input type="search" id="ckavq" placeholder="搜尋 Showdown 訓練家圖（英文檔名或中文）" aria-label="搜尋"></div>
      <div class="ckpicks" id="ckpicks">${grid(T.featured)}</div><p class="ge">圖片來自 Pokémon Showdown，需要網路才看得到。</p>`);
    d.addEventListener('click', (e) => {
      const b = e.target.closest('[data-av],[data-x]'); if (!b) return;
      if (b.dataset.x === 'upload') { $('#ckicon').click(); return; }
      t.avatar = b.dataset.x === 'none' ? '' : 'showdown:' + b.dataset.av;
      closeDialog(); renderTrainer(); changed();
    });
    $('#ckavq', d).addEventListener('input', (e) => {
      const q = e.target.value.trim().toLowerCase();
      const feat = new Map(T.featured);
      const list = q ? T.all.filter((f) => f.toLowerCase().includes(q) || (feat.get(f) || '').includes(q)).slice(0, 120).map((f) => [f, feat.get(f) || '']) : T.featured;
      $('#ckpicks', d).innerHTML = grid(list) || '<p class="ge">找不到</p>';
    });
  }

  // ───────── pokepast 文字（寶可夢的交換格式）─────────
  function monFromSheet(s, place) {
    const p = C.blankPokemon(place);
    fromSheet(s, p);
    return p;
  }
  // 把 pkcore 的角色卡物件加進卡片：隊伍有空位就進隊伍，滿了放箱子
  function addSheets(list) {
    let last = null, toBox = 0;
    list.forEach((s) => {
      const place = C.party(card).length < 6 ? 'party' : 'box';
      if (place === 'box') toBox++;
      last = monFromSheet(s, place); card.pokemon.push(last); card = C.normCard(card);
    });
    if (last) selId = last.id;
    return toBox;
  }
  function addPasteText(text) {
    const r = P.fromPaste(text);
    if (!r.sets.length) { msg(r.errs.length ? r.errs.join('；') : '沒有讀到寶可夢，請確認是 pokepast 文字', 6000); return false; }
    const toBox = addSheets(r.sets);
    tab = 'pokemon'; render(); changed();
    const extra = r.warns.concat(r.errs);
    msg(`已加入 ${r.sets.length} 隻寶可夢${toBox ? `（${toBox} 隻放進箱子）` : ''}` + (extra.length ? '。注意：' + extra.join('；') : ''), extra.length ? 9000 : 3200);
    return true;
  }
  function openPaste() {
    const d = showDialog('貼上 pokepast 文字', `<p class="ge">從隨機產生器、戰場紀錄板或別人那裡拿到的 pokepast 文字，貼上後加進這張角色卡（不會取代現有的寶可夢）。一次可以貼好幾隻。</p>
      <textarea class="gnote" id="ckpaste" rows="10" spellcheck="false" placeholder="例如：&#10;青嵐 (Mienfoo)&#10;特性: 精神力&#10;階級: 2 (新手級)&#10;- 拍擊"></textarea>`,
      '<button type="button" class="gbtn" data-x="add">加入寶可夢</button>');
    $('#ckpaste', d).focus();
    d.addEventListener('click', (e) => {
      const b = e.target.closest('[data-x]'); if (!b) return;
      if (addPasteText($('#ckpaste', d).value)) closeDialog();
    });
  }
  const sheetsOf = (list) => list.filter((p) => dexOf(p) >= 0).map((p) => toSheet(p));
  function copyPaste(list, what) {
    const ss = sheetsOf(list);
    if (!ss.length) { msg('沒有可以複製的寶可夢'); return; }
    P.copyText(P.toPasteTeam(ss), (ok) => msg(ok ? `已複製${what}的 pokepast 文字` : '無法複製，請手動選取'));
  }
  // 隨機產生器的「加入我的角色卡」：把寶可夢放在 localStorage，這裡開頁時收進來
  function takeInbox() {
    let box = [];
    try { box = JSON.parse(localStorage.getItem('pk-card-inbox') || '[]'); localStorage.removeItem('pk-card-inbox'); } catch (e) { return; }
    const ok = box.filter((s) => P.valid(s));
    if (!ok.length) return;
    const toBox = addSheets(ok);
    tab = 'pokemon'; changed();
    msg(`已從隨機產生器加入 ${ok.length} 隻${toBox ? '（隊伍已滿，放進箱子）' : ''}`, 5000);
  }

  // ───────── 合規檢查（只提示，不擋）─────────
  function check() {
    const out = [], t = card.trainer, b = trainerBudgets(t), who = '訓練家 ' + (t.name || '（未命名）');
    const add = (w, m, level) => out.push({ who: w, msg: m, level: level || 'warn' });
    if (!t.name) add(who, '沒有角色名字');
    if (!t.nature) add(who, '沒有選性格', 'info');
    else if (!P.NA.some((x) => x.n === t.nature)) add(who, `性格「${t.nature}」不在原書的性格表裡`);
    const pts = (keys, o, base) => keys.reduce((n, k) => n + o[k] - base, 0);
    const budgetMsg = (name, spent, budget) => { if (spent > budget) add(who, `${name}超出 ${spent - budget} 點（可分配 ${budget} 點）`); else if (spent < budget) add(who, `${name}還有 ${budget - spent} 點沒分配`, 'info'); };
    budgetMsg('能力值', pts(C.ATTR_TRAINER, t.attr, 1), b.st);
    budgetMsg('社交能力值', pts(C.SOC, t.social, 1), b.so);
    budgetMsg('技能', pts(C.SK_TRAINER, t.skills, 0), b.sk);
    C.ATTR_TRAINER.forEach((k) => { if (t.attr[k] > 5) add(who, `${C.ZH[k]} ${t.attr[k]} 超過上限 5`); if (t.attr[k] < 1) add(who, `${C.ZH[k]} 低於 1`); });
    C.SOC.forEach((k) => { if (t.social[k] > 5) add(who, `${C.ZH[k]} ${t.social[k]} 超過上限 5`); });
    C.SK_TRAINER.forEach((k) => { if (t.skills[k] > b.cap) add(who, `${C.ZH[k]} ${t.skills[k]} 超過${RZ[t.rank]}的技能上限 ${b.cap}`); });
    if (C.party(card).length > 6) add(who, `隨身隊伍有 ${C.party(card).length} 隻，最多 6 隻`);
    card.pokemon.forEach((p) => {
      const w = `${monName(p)}（${p.place === 'party' ? '隊伍' : '箱子'}）`, i = dexOf(p);
      if (i < 0) { add(w, `認不出物種「${p.species}」`); return; }
      const x = D[i], s = toSheet(p), rk = RANK[s.rank];
      const full = x.st.every((a) => a[0] >= a[1]);
      const sp = (g) => P.spent(s, g, x), bu = (g) => P.budget(s, g);
      [['st', '能力值'], ['so', '社交能力值'], ['sk', '技能']].forEach(([g, n]) => {
        const d = sp(g) - bu(g);
        if (d > 0) add(w, `${n}超出 ${d} 點（${RZ[s.rank]}可分配 ${bu(g)} 點）`);
        else if (d < 0 && !(g === 'st' && full)) add(w, `${n}還有 ${-d} 點沒分配`, 'info');
      });
      C.ATTR_POKE.forEach((k, j) => {
        const v = s.st[j], lo = x.st[j][0], hi = x.st[j][1] + (s.rank === 8 ? 2 : 0);
        if (v < lo) add(w, `${C.ZH[k]} ${v} 低於圖鑑下限 ${lo}`);
        if (!full && v > hi) add(w, `${C.ZH[k]} ${v} 超過上限 ${hi}`);
      });
      C.SOC.forEach((k, j) => { if (s.so[j] > 5) add(w, `${C.ZH[k]} ${s.so[j]} 超過上限 5`); });
      C.SK_POKE.forEach((k, j) => { if (s.sk[j] > rk[3]) add(w, `${C.ZH[k]} ${s.sk[j]} 超過${RZ[s.rank]}的技能上限 ${rk[3]}`); });
      const n = P.slots(s), mv = p.moves;
      if (mv.length > n) add(w, `學了 ${mv.length} 招，最多 ${n} 招（洞察 + 3）`);
      const ok = P.pool(x, s.rank, 'rank');
      mv.forEach((k) => {
        if (k.startsWith('?')) add(w, `認不出招式「${k.slice(1)}」`);
        else if (!MV[k]) add(w, `招式「${k}」不在招式表裡`);
        else if (ok.indexOf(k) < 0) add(w, `${MV[k].z || k} 不在${RZ[s.rank]}能學的招式裡（需與說書人討論）`, 'info');
      });
      if (!p.ability) add(w, '沒有特性');
      else if (p.ability.startsWith('?')) add(w, `認不出特性「${p.ability.slice(1)}」`);
      else if (!x.ab.some((a) => P.abName(a) === p.ability)) add(w, `特性 ${(AB[p.ability] && AB[p.ability].z) || p.ability} 不是這隻寶可夢的一般特性（隱藏特性需與說書人討論）`, 'info');
      if (!p.nature) add(w, '沒有選性格', 'info');
    });
    return out;
  }
  function openCheck() {
    const list = check(), warn = list.filter((x) => x.level === 'warn'), info = list.filter((x) => x.level !== 'warn');
    const ul = (a) => '<ul>' + a.map((x) => `<li><b>${esc(x.who)}</b>：${esc(x.msg)}</li>`).join('') + '</ul>';
    showDialog('檢查是否合規', (list.length ? '' : '<p>沒有發現不合規則的地方。</p>') +
      (warn.length ? `<h4>不合規則（${warn.length}）</h4>${ul(warn)}` : '') +
      (info.length ? `<h4>提醒（${info.length}）</h4>${ul(info)}` : '') +
      '<p class="ge">這裡只是提示，角色卡照樣可以下載；說書人同意的特例不必修改。</p>');
  }

  // ───────── 開始 ─────────
  if (!loadDraft()) card = C.blankCard();
  if (location.hash === '#pokemon') tab = 'pokemon';
  takeInbox();
  syncZoom(); render(); drawSoon();
  window.addEventListener('beforeunload', () => { clearTimeout(saveT); try { localStorage.setItem(DRAFT, JSON.stringify(card)); } catch (e) { /* 無所謂 */ } });
  // 給除錯用
  window.PKCARDPAGE = { get card() { return card; }, check, drawFace: () => drawFace(canvas.getContext('2d')) };
})();
